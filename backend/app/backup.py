"""Backup em JSON e restauração. O conteúdo é validado por inteiro antes de qualquer gravação."""

import hashlib
import json
from typing import Any
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import __version__, store
from . import models as m
from . import schemas as s


class InvalidBackup(Exception):
    pass


def checksum(data: Any) -> str:
    text = json.dumps(data, sort_keys=True, ensure_ascii=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()


def export(db: Session, kind: str, id: str | None = None) -> dict[str, Any]:
    loaded = store.load_workspace(db)
    if loaded is None:
        raise store.Missing
    data = loaded["workspace"]
    if kind != "full":
        if kind == "case":
            cases, shifts = {id}, set()
        else:
            shift = next((entry for entry in data["shifts"] if entry["id"] == id), None)
            if shift is None:
                raise store.Missing
            cases, shifts = set(shift["caseIds"]), {id}
        data["cases"] = [item for item in data["cases"] if item["id"] in cases]
        data["shifts"] = [item for item in data["shifts"] if item["id"] in shifts]
        data["notebook"] = [note for note in data["notebook"] if note["caseId"] in cases]
        data |= {"lastCaseId": None, "learning": {}, "tutorial": None}
        if kind == "case" and not data["cases"]:
            raise store.Missing
        # Um relatório pode usar um perfil criado por você. Ele viaja junto.
        used = {item["report"]["profileId"] for item in data["cases"]}
        data["profiles"] = [entry for entry in data["profiles"] if entry["id"] in used]
    return {
        "format": "nekosoc-backup",
        "version": s.FORMAT_VERSION,
        "kind": kind,
        "appVersion": __version__,
        "exportedAt": m.now_iso(),
        "checksum": checksum(data),
        "data": data,
    }


def read(content: dict[str, Any]) -> s.Backup:
    if content.get("format") != "nekosoc-backup":
        raise InvalidBackup("Este arquivo não é um backup do NekoSOC.")
    if content.get("version") != s.FORMAT_VERSION:
        raise InvalidBackup("O backup usa um formato que esta versão não conhece.")
    if checksum(content.get("data")) != content.get("checksum"):
        raise InvalidBackup("O conteúdo mudou depois da exportação. Nada foi importado.")
    try:
        return s.Backup.model_validate(content)
    except ValidationError as error:
        place = ".".join(str(part) for part in error.errors()[0]["loc"][:6])
        raise InvalidBackup(f"O backup tem um campo inválido ({place}). Nada foi importado.") from None


GROUPS = (
    ("cases", m.Investigation, "alert_id"),
    ("shifts", m.Shift, "title"),
    ("notebook", m.KnowledgeNote, "title"),
)


def inspect(db: Session, backup: s.Backup) -> dict[str, Any]:
    result: dict[str, Any] = {
        "kind": backup.kind, "exportedAt": backup.exported_at, "appVersion": backup.app_version,
    }
    for name, model, title in GROUPS:
        items = getattr(backup.data, name)
        known = set(db.scalars(select(model.id)))
        result[name] = {
            "total": len(items),
            "conflicts": [getattr(item, title) for item in items if item.id in known],
        }
    return result


def merge(db: Session, data: s.Workspace, on_conflict: str) -> dict[str, int]:
    """Grava os agregados. Cada conflito é ignorado, copiado ou substituído, conforme o pedido."""
    counts = {"added": 0, "copied": 0, "replaced": 0, "skipped": 0}
    case_ids: dict[str, str] = {}

    def place(model, item) -> int | None | bool:
        """Revisão a usar na gravação, ou False para ignorar o item."""
        row = db.get(model, item.id)
        if row is None:
            counts["added"] += 1
            return None
        if on_conflict == "skip":
            counts["skipped"] += 1
            return False
        if on_conflict == "copy":
            item.id = str(uuid4())
            counts["copied"] += 1
            return None
        counts["replaced"] += 1
        return row.revision

    for item in data.cases:
        original = item.id
        revision = place(m.Investigation, item)
        case_ids[original] = item.id
        if revision is False:
            continue
        if item.id != original:
            item.alert_id = f"{item.alert_id} (cópia)"
            for evidence in item.evidence:
                evidence.case_id = item.id
        if revision is not None:
            # Substituir é uma decisão explícita: a trava do relatório finalizado não se aplica.
            db.execute(delete(m.AuditEvent).where(m.AuditEvent.case_id == item.id))
            db.delete(db.get(m.Investigation, item.id))
            db.flush()
        store.save_case(db, item, None)
        if revision is not None:
            db.get(m.Investigation, item.id).revision = revision + 1
    for shift in data.shifts:
        revision = place(m.Shift, shift)
        if revision is False:
            continue
        shift.case_ids = [case_ids.get(id, id) for id in shift.case_ids]
        if shift.closing:
            shift.closing.done = [case_ids.get(id, id) for id in shift.closing.done]
            shift.closing.pending = [case_ids.get(id, id) for id in shift.closing.pending]
        if shift.ended_at is None and db.scalar(
            select(m.Shift.id).where(m.Shift.ended_at.is_(None), m.Shift.id != shift.id)
        ):
            # Só um turno fica aberto. O importado termina onde começou, sem horário inventado.
            shift.ended_at = max([shift.started_at, *(p.to or p.from_ for p in shift.pauses)])
        store.save_shift(db, shift, revision)
    for note in data.notebook:
        revision = place(m.KnowledgeNote, note)
        if revision is False:
            continue
        note.case_id = case_ids.get(note.case_id, note.case_id) if note.case_id else None
        store.save_note(db, note, revision)
    _merge_settings(db, data, replace=on_conflict == "replace")
    return counts


def _merge_settings(db: Session, data: s.Workspace, replace: bool) -> None:
    current = store.load_settings(db)
    if current is None:
        settings = s.Settings(
            last_case_id=data.last_case_id,
            field_mapping=data.field_mapping,
            learning=data.learning,
            profiles=data.profiles,
            default_profile_id=data.default_profile_id,
            tutorial=data.tutorial,
        )
        store.save_settings(db, settings, None)
        return
    revision, saved = current
    settings = s.Settings.model_validate(saved)
    profiles = {entry.id: entry for entry in settings.profiles}
    for entry in data.profiles:
        if replace or entry.id not in profiles:
            profiles[entry.id] = entry
    settings.profiles = list(profiles.values())
    settings.learning = {**data.learning, **settings.learning}
    settings.tutorial = settings.tutorial or data.tutorial
    store.save_settings(db, settings, revision)
