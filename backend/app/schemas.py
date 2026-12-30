"""Contrato da API: o mesmo formato de `frontend/src/domain/types.ts`, validado campo a campo."""

import re
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic.alias_generators import to_camel

FORMAT_VERSION = 3

MAX_RAW = 2_000_000
MAX_ROWS = 5_000
MAX_CASES = 5_000


class Model(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, extra="forbid", strict=True
    )


Id = Annotated[str, StringConstraints(min_length=1, max_length=200, pattern=r"^[^\s/\\<>\"']+$")]
Short = Annotated[str, StringConstraints(max_length=2_000)]
Text = Annotated[str, StringConstraints(max_length=200_000)]
Raw = Annotated[str, StringConstraints(max_length=MAX_RAW)]
Verification = Literal["unverified", "verified", "disputed"]
Classification = Literal["", "true_positive", "false_positive", "inconclusive"]
Escalation = Literal["", "yes", "no"]
Language = Literal["pt", "en"]
Stage = Literal[
    "triage", "entities", "indicators", "correlation", "scope", "impact",
    "classification", "escalation", "report",
]
SectionId = Literal[
    "time", "entities", "classificationReason", "escalationReason", "remediation",
    "attackIndicators", "limitations", "executiveSummary", "alertDetails", "scope", "timeline",
    "findings", "impact", "references",
]


def _instant(value: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})", value):
        raise ValueError("Horário inválido.")
    return value


Instant = Annotated[str, AfterValidator(_instant)]
# Horário como está na fonte. Vazio quando ela não informa.
Stamp = Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?)?$")]
Zone = Annotated[str, StringConstraints(pattern=r"^(Z|[+-]\d{2}:\d{2})?$")]


def _document(value: Any) -> Any:
    """Documento do editor: nós conhecidos, sem links e com profundidade limitada."""
    nodes = 0
    stack = [(value, 0)]
    while stack:
        node, depth = stack.pop()
        nodes += 1
        if not isinstance(node, dict) or depth > 60 or nodes > 50_000:
            raise ValueError("Documento inválido.")
        if set(node) - {"type", "text", "attrs", "marks", "content"}:
            raise ValueError("Documento inválido.")
        names = [node.get("type", "")]
        marks = node.get("marks", [])
        content = node.get("content", [])
        attrs = node.get("attrs") or {}
        if not isinstance(marks, list) or not isinstance(content, list) or not isinstance(attrs, dict):
            raise ValueError("Documento inválido.")
        for mark in marks:
            if not isinstance(mark, dict):
                raise ValueError("Documento inválido.")
            names.append(mark.get("type", ""))
        if any(not isinstance(n, str) or not re.fullmatch(r"[A-Za-z]{0,40}", n) for n in names):
            raise ValueError("Documento inválido.")
        if any(name in {"link", "image", "iframe", "html"} for name in names):
            raise ValueError("Links, imagens e HTML não são aceitos.")
        if not isinstance(node.get("text", ""), str):
            raise ValueError("Documento inválido.")
        stack.extend((child, depth + 1) for child in content)
    return value


RichDoc = Annotated[dict[str, Any], BeforeValidator(_document)]


# --- Evidências ---------------------------------------------------------------------------------


class NetworkRecord(Model):
    timestamp: Short
    source_ip: Short
    source_port: Short
    destination_ip: Short
    destination_port: Short
    protocol: Short
    url: Text
    action: Short
    datasource: Short
    extra: dict[Short, Text] | None = None
    links: list[Id] | None = None


class FreeTable(Model):
    columns: list[Short] = Field(max_length=200)
    rows: list[list[Text]] = Field(max_length=MAX_ROWS)


class DatasetColumn(Model):
    id: Id
    label: Short


class DatasetRow(Model):
    id: Id
    cells: dict[Id, Text]
    raw: Raw
    edited: dict[Id, Text]
    review: list[Short]
    links: list[Id]


class Dataset(Model):
    template: Literal["network", "email", "auth", "intel", "generic"]
    format: Literal["json", "ndjson", "csv", "tsv", "table", "kv", "headers", "text"]
    parser: Short
    raw: Raw
    columns: list[DatasetColumn] = Field(max_length=200)
    rows: list[DatasetRow] = Field(max_length=MAX_ROWS)

    @model_validator(mode="after")
    def known_columns(self):
        ids = {column.id for column in self.columns}
        if len(ids) != len(self.columns) or any(set(row.cells) - ids for row in self.rows):
            raise ValueError("Colunas inconsistentes.")
        return self


class PlainBody(Model):
    format: Literal["text", "log"]
    text: Raw


class NetworkBody(Model):
    format: Literal["network"]
    records: list[NetworkRecord] = Field(max_length=MAX_ROWS)


class TableBody(Model):
    format: Literal["table"]
    table: FreeTable


class RecordsBody(Model):
    format: Literal["records"]
    dataset: Dataset


class Evidence(Model):
    id: Id
    case_id: Id
    number: int = Field(ge=1)
    kind: Literal["evidence", "reported", "inference", "hypothesis", "conclusion"]
    title: Short
    source_type: Literal["siem", "firewall", "email", "threat_intel", "inventory", "manual"]
    source: Short
    verification: Verification
    observed_at: Stamp
    body: PlainBody | NetworkBody | TableBody | RecordsBody = Field(discriminator="format")
    observation: Text
    created_at: Instant


class Indicator(Model):
    id: Id
    type: Literal["ip", "domain", "url", "hash", "email"]
    value: Annotated[str, StringConstraints(min_length=1, max_length=8_000)]
    reputation: Literal["malicious", "suspicious", "clean", "unknown"]
    source: Short
    notes: Text
    created_at: Instant


class Appearance(Model):
    evidence_id: Id
    field: Short
    original: Text


class RelatedEntity(Model):
    id: Id
    type: Literal["ip", "domain", "url", "hash", "email", "port", "user", "host", "event"]
    original: Text
    value: Text
    context: Short
    status: Literal["suggested", "accepted", "dismissed"]
    verification: Verification
    notes: Text
    appearances: list[Appearance] = Field(max_length=MAX_ROWS)


class TimelineEvent(Model):
    id: Id
    at: Stamp
    timezone: Zone
    icon: Literal["mail", "search", "shield", "host", "user", "note"]
    title: Short
    description: Text
    tags: list[Short] = Field(max_length=100)
    kind: Literal["observed", "action"]
    source: Short
    evidence_ids: list[Id]
    verification: Verification


# --- Raciocínio ---------------------------------------------------------------------------------


class Answer(Model):
    value: Text | list[Text]
    remark: Text | None = None
    state: Literal["unknown", "not_applicable"] | None = None
    evidence_ids: list[Id] | None = None


class PlaybookRun(Model):
    playbook_id: Id
    playbook_version: Short
    stage: Stage
    question_id: Short
    answers: dict[Id, Answer]
    flags: dict[Stage, Literal["review", "done"]]


class QueryRecord(Model):
    id: Id
    template_id: Short | None
    title: Short
    spl: Text
    status: Literal["planned", "executed"]
    executed_at: Instant | None
    result_count: Short
    result: Raw
    evidence_id: Id | None
    created_at: Instant


class RelationReview(Model):
    id: Id
    signature: Text
    verdict: Literal["confirmed", "rejected", ""]
    note: Text


class ManualRelation(Model):
    id: Id
    kind: Literal[
        "email-url", "url-connection", "ip-asset", "user-device", "hash-file", "indicator-case",
        "other",
    ]
    from_: Annotated[Text, Field(alias="from")]
    to: Text
    evidence_ids: list[Id]
    status: Literal["suggested", "confirmed", "rejected"]
    note: Text
    created_at: Instant


class RemediationAction(Model):
    id: Id
    text: Text
    status: Literal["recommended", "pending", "done", "not_applicable"]
    note: Text
    updated_at: Instant


class DecisionRecord(Model):
    id: Id
    kind: Literal["classification", "escalation"]
    value: Short
    justification: Text
    suggestion: Short
    at: Instant


class HistoryEntry(Model):
    id: Id
    at: Instant
    key: Short
    text: Text


# --- Relatório ----------------------------------------------------------------------------------


class TraceRef(Model):
    kind: Literal[
        "evidence", "answer", "indicator", "entity", "field", "decision", "query", "event",
        "action", "rule",
    ]
    id: Short


class TraceEntry(Model):
    template: Short
    text: Text
    refs: list[TraceRef]


class GeneratedSection(Model):
    text: Text
    trace: list[TraceEntry]
    template_version: Short
    at: Instant


class ClosingSnapshot(Model):
    engine_version: Short
    playbook: Short
    policy: Short
    suggestion: Short
    impact: Short
    escalation: Short
    rules: list[Short]
    pending: list[Text]


class Report(Model):
    classification: Classification
    escalation: Escalation
    language: Language
    profile_id: Id
    policy_id: Id
    sections: dict[Language, dict[SectionId, Text]]
    generated: dict[Language, dict[SectionId, GeneratedSection]]
    evidence_ids: list[Id]
    finalized_at: Instant | None
    snapshot: ClosingSnapshot | None


class SectionTitle(Model):
    pt: Short
    en: Short


class ProfileSection(Model):
    id: SectionId
    title: SectionTitle
    required: bool


class ProfileRules(Model):
    require_evidence: bool
    require_window: bool
    block_on_contradiction: bool


class ReportProfile(Model):
    id: Id
    version: Short
    builtin: Literal[False]
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    description: Text
    sections: list[ProfileSection] = Field(min_length=1, max_length=14)
    language: Language
    classifications: list[Literal["true_positive", "false_positive", "inconclusive"]] = Field(
        min_length=1
    )
    policy_id: Id
    rules: ProfileRules
    defang: bool


# --- Agregados ----------------------------------------------------------------------------------


class Window(Model):
    from_: Annotated[Stamp, Field(alias="from")]
    to: Stamp


class Investigation(Model):
    id: Annotated[Id, StringConstraints(max_length=64)]
    alert_id: Short
    title: Short
    category: Short
    severity: Literal["low", "medium", "high", "critical"]
    status: Literal["open", "investigating", "waiting", "closed"]
    alert_source: Short
    event_time: Stamp
    detected_at: Stamp
    window: Window
    timezone: Zone
    summary: Text
    is_demo: bool
    mode: Literal["guided", "free"]
    evidence_seq: int = Field(ge=0)
    evidence: list[Evidence] = Field(max_length=2_000)
    indicators: list[Indicator] = Field(max_length=MAX_ROWS)
    entities: list[RelatedEntity] = Field(max_length=20_000)
    timeline: list[TimelineEvent] = Field(max_length=MAX_ROWS)
    notes: RichDoc
    run: PlaybookRun
    queries: list[QueryRecord] = Field(max_length=2_000)
    relations: list[RelationReview] = Field(max_length=MAX_ROWS)
    links: list[ManualRelation] = Field(max_length=2_000)
    actions: list[RemediationAction] = Field(max_length=500)
    decisions: list[DecisionRecord] = Field(max_length=2_000)
    quiz: dict[Short, Short]
    history: list[HistoryEntry] = Field(max_length=100_000)
    report: Report
    created_at: Instant
    updated_at: Instant
    closed_at: Instant | None

    @model_validator(mode="after")
    def consistent(self):
        lists = (
            self.evidence, self.indicators, self.entities, self.timeline, self.queries,
            [*self.relations, *self.links], self.actions, self.decisions, self.history,
        )
        for items in lists:
            if len({item.id for item in items}) != len(items):
                raise ValueError("Há ids repetidos no caso.")
        known = {item.id for item in self.evidence}
        if any(item.case_id != self.id for item in self.evidence):
            raise ValueError("Uma evidência pertence a outro caso.")
        if self.evidence_seq < max((item.number for item in self.evidence), default=0):
            raise ValueError("A numeração das evidências está inconsistente.")
        cited = [
            *(ids for answer in self.run.answers.values() for ids in answer.evidence_ids or []),
            *(ids for event in self.timeline for ids in event.evidence_ids),
            *(ids for link in self.links for ids in link.evidence_ids),
            *(entry.evidence_id for item in self.entities for entry in item.appearances),
            *(query.evidence_id for query in self.queries if query.evidence_id),
            *self.report.evidence_ids,
        ]
        for item in self.evidence:
            if isinstance(item.body, RecordsBody):
                cited += [link for row in item.body.dataset.rows for link in row.links]
            elif isinstance(item.body, NetworkBody):
                cited += [link for row in item.body.records for link in row.links or []]
        if set(cited) - known:
            raise ValueError("O caso cita uma evidência que não existe.")
        report = self.report
        if report.finalized_at and not (report.classification and report.escalation):
            raise ValueError("Um relatório só é finalizado com classificação e escalonamento confirmados.")
        if (self.status == "closed") != (report.finalized_at is not None):
            raise ValueError("A situação do caso não combina com a do relatório.")
        return self


class Pause(Model):
    from_: Annotated[Instant, Field(alias="from")]
    to: Instant | None


class Activity(Model):
    id: Id
    at: Instant
    text: Text


class Closing(Model):
    done: list[Id]
    pending: list[Id]


class Shift(Model):
    id: Annotated[Id, StringConstraints(max_length=64)]
    title: Short
    started_at: Instant
    ended_at: Instant | None
    pauses: list[Pause] = Field(max_length=1_000)
    case_ids: list[Id] = Field(max_length=MAX_CASES)
    notes: Text
    activities: list[Activity] = Field(max_length=MAX_ROWS)
    handoff: Text
    closing: Closing | None
    is_demo: bool


class NotebookNote(Model):
    id: Annotated[Id, StringConstraints(max_length=64)]
    title: Short
    category: Short
    tags: list[Short] = Field(max_length=100)
    favorite: bool
    case_id: Id | None
    body: RichDoc
    is_demo: bool
    created_at: Instant
    updated_at: Instant


class ConceptRecord(Model):
    right: int = Field(ge=0)
    wrong: int = Field(ge=0)
    last_right: bool
    last_at: Short


class Onboarding(Model):
    """Onde a introdução, o tutorial e o tour pararam, e as dicas que já apareceram."""

    screen: Literal["opening", "name", "usage", "path", "done"] = "opening"
    tutorial_step: int = Field(default=0, ge=0, le=50)
    tutorial_done: list[Short] = Field(default=[], max_length=100)
    tour_step: int = Field(default=0, ge=0, le=50)
    tour_active: bool = False
    tour_done: bool = False
    tips: list[Short] = Field(default=[], max_length=100)


class Preferences(Model):
    analyst_name: Short
    theme: Literal["strawberry", "midnight"]
    motion: Literal["system", "reduced"]
    mascot: bool
    decorations: bool
    focus_mode: bool
    learning: bool
    sidebar_collapsed: bool
    panel_collapsed: bool
    # Desde a 0.5. Com valor padrão, para as preferências e os backups anteriores continuarem válidos.
    usage: Literal["learning", "labs", "work"] | None = None
    mentoring: bool = True
    onboarding: Onboarding = Field(default_factory=Onboarding)


class Settings(Model):
    last_case_id: Id | None
    field_mapping: dict[Short, Short]
    learning: dict[Short, ConceptRecord]
    profiles: list[ReportProfile] = Field(max_length=100)
    default_profile_id: Id
    preferences: Preferences | None = None
    # A investigação do tutorial mora aqui, fora da tabela de casos.
    tutorial: Investigation | None = None


class Workspace(Model):
    version: Literal[3]
    last_case_id: Id | None
    shifts: list[Shift] = Field(max_length=MAX_CASES)
    cases: list[Investigation] = Field(max_length=MAX_CASES)
    notebook: list[NotebookNote] = Field(max_length=MAX_CASES)
    field_mapping: dict[Short, Short]
    learning: dict[Short, ConceptRecord]
    profiles: list[ReportProfile] = Field(max_length=100)
    default_profile_id: Id
    tutorial: Investigation | None = None


class PlaybookDefinition(Model):
    id: Id
    version: Short
    title: Short
    definition: dict[str, Any]


# --- Pedidos ------------------------------------------------------------------------------------


class CaseSave(Model):
    revision: int | None
    data: Investigation


class ShiftSave(Model):
    revision: int | None
    data: Shift


class NoteSave(Model):
    revision: int | None
    data: NotebookNote


class SettingsSave(Model):
    revision: int | None
    data: Settings


class Migration(Model):
    """`original` é o conteúdo do navegador, byte a byte, guardado antes de qualquer gravação."""

    original: Annotated[str, StringConstraints(max_length=30_000_000)]
    workspace: Workspace


class Backup(Model):
    format: Literal["nekosoc-backup"]
    version: Literal[3]
    kind: Literal["case", "shift", "full"]
    app_version: Short
    exported_at: Instant
    checksum: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    data: Workspace


class BackupImport(Model):
    backup: dict[str, Any]
    on_conflict: Literal["skip", "copy", "replace"] = "skip"


class Erase(Model):
    confirm: Literal["EXCLUIR TUDO"]
