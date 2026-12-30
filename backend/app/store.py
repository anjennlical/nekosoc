"""Leitura e gravação dos agregados: caso, turno, nota e configurações.

A interface envia o agregado inteiro. Aqui ele é decomposto em tabelas, dentro de uma transação, e só
as linhas que mudaram são escritas.
"""

from collections import defaultdict
from typing import Any
from uuid import uuid4

from sqlalchemy import delete, insert, select
from sqlalchemy.orm import Session

from . import models as m
from . import schemas as s


class Conflict(Exception):
    """A versão enviada não é a que está salva: outra aba gravou antes."""


class Refused(Exception):
    """A gravação contraria uma regra do ciclo de vida do caso ou do turno."""


class Missing(Exception):
    pass


def as_json(model: s.Model) -> dict[str, Any]:
    return model.model_dump(by_alias=True, exclude_unset=True)


def audit(db: Session, key: str, text: str, case_id: str | None = None) -> None:
    db.add(m.AuditEvent(id=str(uuid4()), case_id=case_id, at=m.now_iso(), key=key, text=text))


def _columns(model) -> list[str]:
    return [column.key for column in model.__table__.columns]


# Coluna da tabela: nome no JSON, quando a conversão automática não serve.
def _to_row(model, data: s.Model, skip=()) -> dict[str, Any]:
    fields = type(data).model_fields
    row = {}
    for column in _columns(model):
        if column in fields and column not in skip:
            value = getattr(data, column)
            row[column] = as_json(value) if isinstance(value, s.Model) else value
    return row


def _from_row(schema: type[s.Model], row) -> dict[str, Any]:
    columns = set(_columns(type(row)))
    return {
        (field.alias or name): getattr(row, name)
        for name, field in schema.model_fields.items()
        if name in columns
    }


def _sync(db: Session, model, case_id: str, rows: list[dict[str, Any]]) -> None:
    """Deixa a tabela igual à lista, sem reescrever o que não mudou."""
    saved = {row.id: row for row in db.scalars(select(model).where(model.case_id == case_id))}
    for position, values in enumerate(rows):
        values = {**values, "case_id": case_id, "position": position}
        row = saved.pop(values["id"], None)
        if row is None:
            db.add(model(**values))
            continue
        for name, value in values.items():
            if getattr(row, name) != value:
                setattr(row, name, value)
    for row in saved.values():
        db.delete(row)


def _links(db: Session, model, case_id: str, rows: list[dict[str, Any]]) -> None:
    db.flush()
    db.execute(delete(model).where(model.case_id == case_id))
    if rows:
        db.execute(insert(model), [{"case_id": case_id, **row} for row in rows])


def _evidence_rows(owner: str, ids: list[str]) -> list[dict[str, Any]]:
    return [
        {"owner_id": owner, "position": index, "evidence_id": evidence_id}
        for index, evidence_id in enumerate(ids)
    ]


# --- Playbooks ------------------------------------------------------------------------------------


def register_playbook(db: Session, id: str, version: str, title="", definition=None) -> None:
    """A primeira definição de cada versão fica. Versões publicadas não mudam."""
    known = db.get(m.PlaybookVersion, (id, version))
    if known is None:
        db.add(
            m.PlaybookVersion(playbook_id=id, version=version, title=title, definition=definition)
        )
        db.flush()
    elif known.definition is None and definition is not None:
        known.title, known.definition = title, definition


# --- Casos ----------------------------------------------------------------------------------------

LISTS = (
    ("evidence", m.Evidence, s.Evidence),
    ("indicators", m.Indicator, s.Indicator),
    ("entities", m.RelatedEntity, s.RelatedEntity),
    ("timeline", m.TimelineEvent, s.TimelineEvent),
    ("queries", m.QueryExecution, s.QueryRecord),
    ("actions", m.RemediationAction, s.RemediationAction),
)
DECISIONS = {"classification": m.ClassificationDecision, "escalation": m.EscalationDecision}
VERDICT = {"": "suggested", "confirmed": "confirmed", "rejected": "rejected"}


def _check_revision(row, revision: int | None) -> None:
    if (row is None and revision is not None) or (row is not None and row.revision != revision):
        raise Conflict


def _guard_finalized(db: Session, saved: m.CaseReport | None, item: s.Investigation) -> None:
    """Relatório finalizado não muda em silêncio. Para editar, é preciso reabrir."""
    if saved is None or saved.finalized_at is None or item.report.finalized_at is None:
        return
    report = item.report
    texts = {
        (row.language, row.section_id): row.text
        for row in db.scalars(select(m.ReportSection).where(m.ReportSection.case_id == item.id))
    }
    sent = {
        (language, section): text
        for language, sections in report.sections.items()
        for section, text in sections.items()
    }
    if (
        saved.classification != report.classification
        or saved.escalation != report.escalation
        or any(texts.get(key, "") != sent.get(key, "") for key in texts.keys() | sent.keys())
    ):
        raise Refused("O relatório está finalizado. Reabra a investigação para mudar o texto.")


def save_case(db: Session, item: s.Investigation, revision: int | None) -> int:
    row = db.get(m.Investigation, item.id)
    _check_revision(row, revision)
    report_row = db.get(m.CaseReport, item.id)
    _guard_finalized(db, report_row, item)
    # As partes citam umas às outras: a integridade é conferida no fim da transação.
    db.connection().exec_driver_sql("PRAGMA defer_foreign_keys = ON")
    register_playbook(db, item.run.playbook_id, item.run.playbook_version)

    values = {
        **_to_row(m.Investigation, item),
        "window_from": item.window.from_,
        "window_to": item.window.to,
        "playbook_id": item.run.playbook_id,
        "playbook_version": item.run.playbook_version,
        "stage": item.run.stage,
        "question_id": item.run.question_id,
        "stage_flags": item.run.flags,
    }
    if row is None:
        row = m.Investigation(**values, revision=1)
        db.add(row)
        db.flush()
    else:
        for name, value in values.items():
            setattr(row, name, value)
        row.revision += 1

    for name, model, _schema in LISTS:
        _sync(db, model, item.id, [_to_row(model, entry) for entry in getattr(item, name)])
    _sync(
        db,
        m.InvestigationAnswer,
        item.id,
        [
            {"id": id, "value": answer.value, "remark": answer.remark, "state": answer.state}
            for id, answer in item.run.answers.items()
        ],
    )
    _sync(db, m.InvestigationNote, item.id, [{"id": "main", "body": item.notes}])
    _sync(
        db,
        m.Correlation,
        item.id,
        [
            {
                "id": entry.id,
                "origin": "review",
                "status": VERDICT[entry.verdict],
                "note": entry.note,
                "signature": entry.signature,
            }
            for entry in item.relations
        ]
        + [
            {
                "id": link.id,
                "origin": "manual",
                "status": link.status,
                "note": link.note,
                "kind": link.kind,
                "source": link.from_,
                "target": link.to,
                "created_at": link.created_at,
            }
            for link in item.links
        ],
    )
    for kind, model in DECISIONS.items():
        _sync(
            db, model, item.id,
            [_to_row(model, entry) for entry in item.decisions if entry.kind == kind],
        )
    _save_report(db, item, report_row)

    _links(db, m.AnswerEvidence, item.id, [
        row for id, answer in item.run.answers.items()
        for row in _evidence_rows(id, answer.evidence_ids or [])
    ])
    _links(db, m.TimelineEvidence, item.id, [
        row for entry in item.timeline for row in _evidence_rows(entry.id, entry.evidence_ids)
    ])
    _links(db, m.CorrelationEvidence, item.id, [
        row for entry in item.links for row in _evidence_rows(entry.id, entry.evidence_ids)
    ])
    _links(db, m.ReportEvidence, item.id, _evidence_rows(item.id, item.report.evidence_ids))
    _links(db, m.EntityAppearance, item.id, [
        {
            "owner_id": entity.id,
            "position": index,
            "evidence_id": entry.evidence_id,
            "field": entry.field,
            "original": entry.original,
        }
        for entity in item.entities
        for index, entry in enumerate(entity.appearances)
    ])
    _save_history(db, item)
    db.flush()
    return row.revision


def _save_report(db: Session, item: s.Investigation, row: m.CaseReport | None) -> None:
    report = item.report
    values = {
        "classification": report.classification,
        "escalation": report.escalation,
        "language": report.language,
        "profile_id": report.profile_id,
        "policy_id": report.policy_id,
        "finalized_at": report.finalized_at,
        "snapshot": as_json(report.snapshot) if report.snapshot else None,
    }
    if row is None:
        db.add(m.CaseReport(case_id=item.id, **values))
        db.flush()
    else:
        for name, value in values.items():
            setattr(row, name, value)
    saved = {
        (entry.language, entry.section_id): entry
        for entry in db.scalars(select(m.ReportSection).where(m.ReportSection.case_id == item.id))
    }
    for language in ("pt", "en"):
        texts = report.sections.get(language, {})
        generated = report.generated.get(language, {})
        for section in sorted(texts.keys() | generated.keys()):
            base = as_json(generated[section]) if section in generated else None
            entry = saved.get((language, section))
            if entry is None:
                entry = m.ReportSection(case_id=item.id, language=language, section_id=section)
                db.add(entry)
            entry.text, entry.generated = texts.get(section, ""), base


def _save_history(db: Session, item: s.Investigation) -> None:
    """A trilha só cresce. A interface junta edições seguidas, então a última pode mudar de texto."""
    saved = {
        row.id: row
        for row in db.scalars(select(m.AuditEvent).where(m.AuditEvent.case_id == item.id))
    }
    for entry in item.history:
        row = saved.get(entry.id)
        if row is None:
            db.add(m.AuditEvent(case_id=item.id, **entry.model_dump()))
        elif (row.text, row.at) != (entry.text, entry.at):
            row.text, row.at = entry.text, entry.at


def _group(db: Session, model, cases: list[str] | None) -> dict[str, list]:
    query = select(model)
    if cases is not None:
        query = query.where(model.case_id.in_(cases))
    if "position" in _columns(model):
        query = query.order_by(model.position)
    groups: dict[str, list] = defaultdict(list)
    for row in db.scalars(query):
        groups[row.case_id].append(row)
    return groups


def load_cases(db: Session, ids: list[str] | None = None) -> list[tuple[int, dict[str, Any]]]:
    query = select(m.Investigation).order_by(
        m.Investigation.created_at.desc(), m.Investigation.id
    )
    if ids is not None:
        query = query.where(m.Investigation.id.in_(ids))
    parts = {
        model: _group(db, model, ids)
        for model in (
            m.Evidence, m.Indicator, m.RelatedEntity, m.TimelineEvent, m.QueryExecution,
            m.RemediationAction, m.InvestigationAnswer, m.InvestigationNote, m.Correlation,
            m.ClassificationDecision, m.EscalationDecision, m.CaseReport, m.ReportSection,
            m.AnswerEvidence, m.TimelineEvidence, m.CorrelationEvidence, m.ReportEvidence,
            m.EntityAppearance,
        )
    }
    history = defaultdict(list)
    trail = select(m.AuditEvent).where(m.AuditEvent.case_id.is_not(None)).order_by(m.AuditEvent.seq)
    if ids is not None:
        trail = trail.where(m.AuditEvent.case_id.in_(ids))
    for row in db.scalars(trail):
        history[row.case_id].append(row)
    return [(row.revision, _case_json(row, parts, history[row.id])) for row in db.scalars(query)]


def _case_json(row: m.Investigation, parts: dict, history: list) -> dict[str, Any]:
    def of(model):
        return parts[model].get(row.id, [])

    def cited(model) -> dict[str, list[str]]:
        found = defaultdict(list)
        for link in of(model):
            found[link.owner_id].append(link.evidence_id)
        return found

    lists = {
        name: [_from_row(schema, entry) for entry in of(model)] for name, model, schema in LISTS
    }
    for entry in lists["evidence"]:
        entry["caseId"] = row.id
    events = cited(m.TimelineEvidence)
    for entry in lists["timeline"]:
        entry["evidenceIds"] = events[entry["id"]]
    appearances = defaultdict(list)
    for link in of(m.EntityAppearance):
        appearances[link.owner_id].append(_from_row(s.Appearance, link))
    for entry in lists["entities"]:
        entry["appearances"] = appearances[entry["id"]]

    answer_links = cited(m.AnswerEvidence)
    answers = {}
    for answer in of(m.InvestigationAnswer):
        value = {"value": answer.value}
        if answer.remark is not None:
            value["remark"] = answer.remark
        if answer.state is not None:
            value["state"] = answer.state
        if answer_links[answer.id]:
            value["evidenceIds"] = answer_links[answer.id]
        answers[answer.id] = value

    verdicts = {value: key for key, value in VERDICT.items()}
    correlation_links = cited(m.CorrelationEvidence)
    relations, links = [], []
    for entry in of(m.Correlation):
        if entry.origin == "review":
            relations.append({
                "id": entry.id, "signature": entry.signature,
                "verdict": verdicts[entry.status], "note": entry.note,
            })
        else:
            links.append({
                "id": entry.id, "kind": entry.kind, "from": entry.source, "to": entry.target,
                "evidenceIds": correlation_links[entry.id], "status": entry.status,
                "note": entry.note, "createdAt": entry.created_at,
            })

    decisions = sorted(
        (
            {**_from_row(s.DecisionRecord, entry), "kind": kind}
            for kind, model in DECISIONS.items()
            for entry in of(model)
        ),
        key=lambda entry: entry["at"],
    )
    report = of(m.CaseReport)[0]
    sections = {"pt": {}, "en": {}}
    generated = {"pt": {}, "en": {}}
    for section in of(m.ReportSection):
        sections[section.language][section.section_id] = section.text
        if section.generated is not None:
            generated[section.language][section.section_id] = section.generated
    return {
        **_from_row(s.Investigation, row),
        "window": {"from": row.window_from, "to": row.window_to},
        **lists,
        "notes": of(m.InvestigationNote)[0].body,
        "run": {
            "playbookId": row.playbook_id,
            "playbookVersion": row.playbook_version,
            "stage": row.stage,
            "questionId": row.question_id,
            "answers": answers,
            "flags": row.stage_flags,
        },
        "relations": relations,
        "links": links,
        "decisions": decisions,
        "history": [_from_row(s.HistoryEntry, entry) for entry in history],
        "report": {
            **_from_row(s.Report, report),
            "sections": sections,
            "generated": generated,
            "evidenceIds": cited(m.ReportEvidence)[row.id],
        },
    }


# --- Turnos, notas e configurações ------------------------------------------------------------------


def save_shift(db: Session, item: s.Shift, revision: int | None) -> int:
    row = db.get(m.Shift, item.id)
    _check_revision(row, revision)
    if item.ended_at is None:
        other = db.scalar(
            select(m.Shift.id).where(m.Shift.ended_at.is_(None), m.Shift.id != item.id)
        )
        if other:
            raise Refused("Já existe um turno em andamento. Encerre-o antes de começar outro.")
    values = _to_row(m.Shift, item)
    values["pauses"] = [as_json(entry) for entry in item.pauses]
    values["activities"] = [as_json(entry) for entry in item.activities]
    if row is None:
        row = m.Shift(**values, revision=1)
        db.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)
        row.revision += 1
    db.flush()
    known = set(db.scalars(select(m.Investigation.id).where(m.Investigation.id.in_(item.case_ids))))
    db.execute(delete(m.shift_investigations).where(m.shift_investigations.c.shift_id == item.id))
    rows = [
        {"shift_id": item.id, "case_id": case_id, "position": f"{index:06d}"}
        for index, case_id in enumerate(dict.fromkeys(item.case_ids))
        # Um caso excluído depois do turno sai da lista, mas o turno continua.
        if case_id in known
    ]
    if rows:
        db.execute(insert(m.shift_investigations), rows)
    return row.revision


def load_shifts(db: Session) -> list[tuple[int, dict[str, Any]]]:
    links = m.shift_investigations
    cases = defaultdict(list)
    for shift_id, case_id in db.execute(
        select(links.c.shift_id, links.c.case_id).order_by(links.c.position)
    ):
        cases[shift_id].append(case_id)
    return [
        (row.revision, {**_from_row(s.Shift, row), "caseIds": cases[row.id]})
        for row in db.scalars(select(m.Shift).order_by(m.Shift.started_at.desc(), m.Shift.id))
    ]


def save_note(db: Session, item: s.NotebookNote, revision: int | None) -> int:
    row = db.get(m.KnowledgeNote, item.id)
    _check_revision(row, revision)
    values = _to_row(m.KnowledgeNote, item)
    if item.case_id and db.get(m.Investigation, item.case_id) is None:
        values["case_id"] = None
    if row is None:
        row = m.KnowledgeNote(**values, revision=1)
        db.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)
        row.revision += 1
    db.flush()
    return row.revision


def load_notes(db: Session) -> list[tuple[int, dict[str, Any]]]:
    return [
        (row.revision, _from_row(s.NotebookNote, row))
        for row in db.scalars(
            select(m.KnowledgeNote).order_by(m.KnowledgeNote.created_at.desc(), m.KnowledgeNote.id)
        )
    ]


def save_settings(db: Session, item: s.Settings, revision: int | None) -> int:
    row = db.get(m.AnalystProfile, 1)
    _check_revision(row, revision)
    if row is None:
        row = m.AnalystProfile(id=1, revision=1)
        db.add(row)
    else:
        row.revision += 1
    known = item.last_case_id and db.get(m.Investigation, item.last_case_id)
    row.last_case_id = item.last_case_id if known else None
    row.field_mapping = item.field_mapping
    row.learning = {key: as_json(value) for key, value in item.learning.items()}
    row.default_profile_id = item.default_profile_id
    row.tutorial = as_json(item.tutorial) if item.tutorial else None
    row.updated_at = m.now_iso()
    if item.preferences is not None:
        row.name = item.preferences.analyst_name
        row.preferences = as_json(item.preferences)
    db.execute(delete(m.ReportProfile))
    for position, profile in enumerate(item.profiles):
        db.add(
            m.ReportProfile(
                id=profile.id, position=position, version=profile.version, name=profile.name,
                definition=as_json(profile),
            )
        )
    db.flush()
    return row.revision


def load_settings(db: Session) -> tuple[int, dict[str, Any]] | None:
    row = db.get(m.AnalystProfile, 1)
    if row is None:
        return None
    profiles = db.scalars(select(m.ReportProfile).order_by(m.ReportProfile.position))
    return row.revision, {
        "lastCaseId": row.last_case_id,
        "fieldMapping": row.field_mapping,
        "learning": row.learning,
        "profiles": [profile.definition for profile in profiles],
        "defaultProfileId": row.default_profile_id,
        "tutorial": row.tutorial,
        "preferences": row.preferences or None,
    }


LOADERS = {"cases": load_cases, "shifts": load_shifts, "notebook": load_notes}


def load_workspace(db: Session) -> dict[str, Any] | None:
    """Tudo o que a interface precisa, com a versão de cada agregado. None se nada foi gravado."""
    settings = load_settings(db)
    if settings is None:
        return None
    revision, data = settings
    preferences = data.pop("preferences")
    workspace: dict[str, Any] = {"version": s.FORMAT_VERSION, **data}
    revisions: dict[str, Any] = {"settings": revision}
    for name, load in LOADERS.items():
        rows = load(db)
        workspace[name] = [item for _, item in rows]
        revisions[name] = {item["id"]: number for number, item in rows}
    return {"workspace": workspace, "revisions": revisions, "preferences": preferences}


def delete_case(db: Session, id: str) -> None:
    """Apaga o caso e a trilha dele. Fica só o registro de que houve uma exclusão."""
    row = db.get(m.Investigation, id)
    if row is None:
        raise Missing
    alert_id = row.alert_id
    db.delete(row)
    db.execute(delete(m.AuditEvent).where(m.AuditEvent.case_id == id))
    db.flush()
    audit(db, "deleted", f"Investigação excluída: {alert_id}")


def delete_simple(db: Session, model, id: str) -> None:
    row = db.get(model, id)
    if row is None:
        raise Missing
    db.delete(row)
