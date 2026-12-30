"""Rotas da API local. Só validação, transação e resposta: a lógica fica em `store` e `backup`."""

import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from threading import Lock
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import Engine, delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import __version__, backup, legacy, pdf, store
from . import models as m
from . import schemas as s
from .database import copy_database

LEGACY_NAME = "nekosoc.db"


def _file_name(kind: str, extension: str) -> str:
    return f"{kind}-{datetime.now().strftime('%Y%m%d-%H%M%S-%f')}.{extension}"


def build(engine: Engine, path: Path) -> APIRouter:
    api = APIRouter(prefix="/api")
    data = path.parent
    backups = data / "backups"
    lock = Lock()

    @contextmanager
    def writing() -> Iterator[Session]:
        """Uma gravação por vez, tudo ou nada."""
        with lock, Session(engine) as db:
            try:
                yield db
                db.commit()
            except store.Conflict:
                raise HTTPException(409, "O conteúdo mudou em outra aba.") from None
            except store.Refused as error:
                raise HTTPException(422, str(error)) from None
            except store.Missing:
                raise HTTPException(404, "Registro não encontrado.") from None
            except IntegrityError:
                raise HTTPException(422, "O conteúdo cita um registro que não existe.") from None

    @contextmanager
    def reading() -> Iterator[Session]:
        with Session(engine) as db:
            try:
                yield db
            except store.Missing:
                raise HTTPException(404, "Registro não encontrado.") from None

    @api.get("/health")
    def health():
        return {"status": "ok", "app": "nekosoc", "version": __version__}

    @api.get("/workspace")
    def workspace():
        with reading() as db:
            return store.load_workspace(db) or {"workspace": None}

    # --- Agregados -------------------------------------------------------------------------------

    def resource(name: str, body, model, save: Callable, load: Callable, remove: Callable) -> None:
        def listing():
            with reading() as db:
                return [item for _, item in load(db)]

        def read(id: str):
            with reading() as db:
                for revision, item in load(db):
                    if item["id"] == id:
                        return {"revision": revision, "data": item}
                raise store.Missing

        def write(id: str, content: body):
            if content.data.id != id:
                raise HTTPException(422, "O id do endereço difere do conteúdo.")
            with writing() as db:
                return {"revision": save(db, content.data, content.revision)}

        def erase(id: str):
            with writing() as db:
                remove(db, id)
            return Response(status_code=204)

        api.add_api_route(f"/{name}", listing, methods=["GET"])
        api.add_api_route(f"/{name}/{{id}}", read, methods=["GET"])
        api.add_api_route(f"/{name}/{{id}}", write, methods=["PUT"])
        api.add_api_route(f"/{name}/{{id}}", erase, methods=["DELETE"])

    resource("cases", s.CaseSave, m.Investigation, store.save_case, store.load_cases, store.delete_case)
    resource(
        "shifts", s.ShiftSave, m.Shift, store.save_shift, store.load_shifts,
        lambda db, id: store.delete_simple(db, m.Shift, id),
    )
    resource(
        "notes", s.NoteSave, m.KnowledgeNote, store.save_note, store.load_notes,
        lambda db, id: store.delete_simple(db, m.KnowledgeNote, id),
    )

    @api.put("/settings")
    def settings(content: s.SettingsSave):
        with writing() as db:
            return {"revision": store.save_settings(db, content.data, content.revision)}

    @api.post("/playbooks")
    def playbooks(content: list[s.PlaybookDefinition]):
        with writing() as db:
            for item in content[:100]:
                store.register_playbook(db, item.id, item.version, item.title, item.definition)
        return {"registered": len(content)}

    @api.get("/audit")
    def audit(limit: int = 200):
        with reading() as db:
            rows = db.scalars(
                select(m.AuditEvent)
                .where(m.AuditEvent.case_id.is_(None))
                .order_by(m.AuditEvent.seq.desc())
                .limit(min(max(limit, 1), 1000))
            )
            return [{"at": row.at, "key": row.key, "text": row.text} for row in rows]

    # --- Migração ----------------------------------------------------------------------------------

    @api.get("/legacy")
    def old_database():
        """Conteúdo do banco da v0.1, se ele estiver na mesma pasta de dados."""
        return {"tables": legacy.read(data / LEGACY_NAME)}

    @api.post("/migration")
    def migrate(content: s.Migration):
        # O original vai para o disco antes de qualquer gravação no banco.
        backups.mkdir(parents=True, exist_ok=True)
        copy = backups / _file_name("navegador", "json")
        copy.write_text(content.original, encoding="utf-8")
        copy_database(path, backups, "antes da importacao")
        with writing() as db:
            counts = backup.merge(db, content.workspace, "skip")
            store.audit(db, "migrated", f"Dados convertidos. Cópia do original em {copy.name}")
        return {"backup": copy.name, **counts}

    # --- Backup ------------------------------------------------------------------------------------

    @api.get("/backup")
    def export(kind: Literal["case", "shift", "full"] = "full", id: str | None = None):
        with reading() as db:
            return backup.export(db, kind, id)

    def checked(content: dict[str, Any]) -> s.Backup:
        try:
            return backup.read(content)
        except (backup.InvalidBackup, RecursionError) as error:
            message = str(error) if isinstance(error, backup.InvalidBackup) else "Backup inválido."
            raise HTTPException(422, message) from None

    @api.post("/backup/inspect")
    def inspect(content: dict[str, Any]):
        found = checked(content)
        with reading() as db:
            return backup.inspect(db, found)

    @api.post("/backup/import")
    def restore(content: s.BackupImport):
        found = checked(content.backup)
        copied = copy_database(path, backups, "antes da restauracao")
        with writing() as db:
            counts = backup.merge(db, found.data, content.on_conflict)
            store.audit(db, "restored", f"Backup de {found.exported_at} importado")
        return {"backup": copied.name if copied else None, **counts}

    @api.get("/backups")
    def copies():
        if not backups.is_dir():
            return {"folder": str(backups), "files": []}
        files = sorted(
            (entry for entry in backups.iterdir() if re.search(r"\.(db|json)$", entry.name)),
            key=lambda entry: entry.stat().st_mtime,
            reverse=True,
        )
        return {
            "folder": str(backups),
            "files": [{"name": entry.name, "size": entry.stat().st_size} for entry in files],
        }

    @api.post("/backups")
    def copy_now():
        return {"name": copy_database(path, backups, "manual").name}

    # --- Exportação e exclusão -----------------------------------------------------------------------

    @api.post("/export/pdf")
    def export_pdf(document: pdf.Document):
        return Response(pdf.render(document), media_type="application/pdf")

    @api.post("/erase")
    def erase(_confirmation: s.Erase):
        """Apaga o conteúdo e as cópias automáticas. O banco da v0.1 não é tocado."""
        with writing() as db:
            for table in reversed(m.Base.metadata.sorted_tables):
                db.execute(delete(table))
        with lock, engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
            connection.execute(text("VACUUM"))
            connection.execute(text("PRAGMA wal_checkpoint(TRUNCATE)"))
        if backups.is_dir():
            for entry in backups.iterdir():
                if entry.is_file() and re.fullmatch(r"(nekosoc|navegador)-[\w-]+\.(db|json)", entry.name):
                    entry.unlink()
        return {"erased": True}

    return api
