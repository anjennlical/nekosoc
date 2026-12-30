"""Modelo relacional. Todo texto é dado não confiável: nunca é HTML nem código.

Os ids vêm da interface (UUID) e valem dentro de cada caso. Por isso as partes do caso usam a chave
composta (case_id, id): restaurar um caso como cópia não colide com o original.
"""

from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Column,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    MetaData,
    String,
    Table,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column


class Base(DeclarativeBase):
    # Nomes fixos: o SQLite só altera constraints que têm nome.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_name)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _in(column: str, *values: str) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


VERIFICATION = ("unverified", "verified", "disputed")
VERDICT = ("suggested", "confirmed", "rejected")


# --- Perfil, turnos e caderno -------------------------------------------------------------


class AnalystProfile(Base):
    """Uma linha só: o NekoSOC é de uma pessoa, neste computador."""

    __tablename__ = "analyst_profile"
    __table_args__ = (CheckConstraint("id = 1", name="single"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    revision: Mapped[int] = mapped_column(default=1)
    name: Mapped[str] = mapped_column(default="")
    preferences: Mapped[dict] = mapped_column(JSON, default=dict)
    last_case_id: Mapped[str | None] = mapped_column(
        ForeignKey("investigations.id", ondelete="SET NULL")
    )
    field_mapping: Mapped[dict] = mapped_column(JSON, default=dict)
    learning: Mapped[dict] = mapped_column(JSON, default=dict)
    default_profile_id: Mapped[str] = mapped_column(default="tryhackme")
    tutorial: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    updated_at: Mapped[str] = mapped_column(default=now_iso)


class Shift(Base):
    __tablename__ = "shifts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    revision: Mapped[int] = mapped_column(default=1)
    title: Mapped[str]
    started_at: Mapped[str] = mapped_column(index=True)
    ended_at: Mapped[str | None]
    pauses: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(default="")
    activities: Mapped[list] = mapped_column(JSON, default=list)
    handoff: Mapped[str] = mapped_column(default="")
    closing: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    is_demo: Mapped[bool] = mapped_column(default=False)


shift_investigations = Table(
    "shift_investigations",
    Base.metadata,
    Column("shift_id", ForeignKey("shifts.id", ondelete="CASCADE"), primary_key=True),
    Column(
        "case_id",
        ForeignKey("investigations.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    ),
    Column("position", String(8), nullable=False),
)


class KnowledgeNote(Base):
    __tablename__ = "knowledge_notes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    revision: Mapped[int] = mapped_column(default=1)
    title: Mapped[str] = mapped_column(default="")
    category: Mapped[str] = mapped_column(default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)
    favorite: Mapped[bool] = mapped_column(default=False)
    case_id: Mapped[str | None] = mapped_column(
        ForeignKey("investigations.id", ondelete="SET NULL"), index=True
    )
    body: Mapped[dict] = mapped_column(JSON)
    is_demo: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[str]
    updated_at: Mapped[str] = mapped_column(index=True)


# --- Investigação ---------------------------------------------------------------------------


class PlaybookVersion(Base):
    """Conteúdo de cada playbook usado, para que um caso antigo continue explicável."""

    __tablename__ = "playbook_versions"

    playbook_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    version: Mapped[str] = mapped_column(String(32), primary_key=True)
    title: Mapped[str] = mapped_column(default="")
    definition: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    created_at: Mapped[str] = mapped_column(default=now_iso)


class Investigation(Base):
    __tablename__ = "investigations"
    __table_args__ = (
        CheckConstraint(_in("severity", "low", "medium", "high", "critical"), name="severity"),
        CheckConstraint(_in("status", "open", "investigating", "waiting", "closed"), name="status"),
        CheckConstraint(_in("mode", "guided", "free"), name="mode"),
        ForeignKeyConstraint(
            ["playbook_id", "playbook_version"],
            ["playbook_versions.playbook_id", "playbook_versions.version"],
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    revision: Mapped[int] = mapped_column(default=1)
    alert_id: Mapped[str] = mapped_column(index=True)
    title: Mapped[str]
    category: Mapped[str] = mapped_column(default="", index=True)
    severity: Mapped[str]
    status: Mapped[str] = mapped_column(index=True)
    alert_source: Mapped[str] = mapped_column(default="")
    event_time: Mapped[str] = mapped_column(default="")
    detected_at: Mapped[str] = mapped_column(default="")
    window_from: Mapped[str] = mapped_column(default="")
    window_to: Mapped[str] = mapped_column(default="")
    timezone: Mapped[str] = mapped_column(default="")
    summary: Mapped[str] = mapped_column(default="")
    is_demo: Mapped[bool] = mapped_column(default=False)
    mode: Mapped[str]
    # Mantém E-01, E-02… estáveis mesmo depois de exclusões.
    evidence_seq: Mapped[int] = mapped_column(default=0)
    playbook_id: Mapped[str]
    playbook_version: Mapped[str]
    stage: Mapped[str]
    question_id: Mapped[str] = mapped_column(default="")
    stage_flags: Mapped[dict] = mapped_column(JSON, default=dict)
    quiz: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[str] = mapped_column(index=True)
    updated_at: Mapped[str]
    closed_at: Mapped[str | None]


class CasePart:
    """Base das partes do caso: chave composta e posição na lista."""

    @declared_attr
    def case_id(cls) -> Mapped[str]:
        return mapped_column(
            ForeignKey("investigations.id", ondelete="CASCADE"), primary_key=True
        )

    id: Mapped[str] = mapped_column(String(200), primary_key=True)
    position: Mapped[int] = mapped_column(default=0)


class Evidence(CasePart, Base):
    __tablename__ = "evidence"
    __table_args__ = (
        UniqueConstraint("case_id", "number"),
        CheckConstraint(
            _in("kind", "evidence", "reported", "inference", "hypothesis", "conclusion"), name="kind"
        ),
        CheckConstraint(_in("verification", *VERIFICATION), name="verification"),
    )

    number: Mapped[int]
    kind: Mapped[str]
    title: Mapped[str]
    source_type: Mapped[str]
    source: Mapped[str] = mapped_column(default="")
    verification: Mapped[str]
    observed_at: Mapped[str] = mapped_column(default="")
    body: Mapped[dict] = mapped_column(JSON)
    observation: Mapped[str] = mapped_column(default="")
    created_at: Mapped[str]


class Indicator(CasePart, Base):
    __tablename__ = "indicators"
    __table_args__ = (
        CheckConstraint(_in("type", "ip", "domain", "url", "hash", "email"), name="type"),
        CheckConstraint(
            _in("reputation", "malicious", "suspicious", "clean", "unknown"), name="reputation"
        ),
        Index("ix_indicators_value", "value"),
    )

    type: Mapped[str]
    value: Mapped[str]
    reputation: Mapped[str]
    source: Mapped[str] = mapped_column(default="")
    notes: Mapped[str] = mapped_column(default="")
    created_at: Mapped[str]


class RelatedEntity(CasePart, Base):
    __tablename__ = "related_entities"
    __table_args__ = (
        CheckConstraint(_in("status", "suggested", "accepted", "dismissed"), name="status"),
        CheckConstraint(_in("verification", *VERIFICATION), name="verification"),
        Index("ix_related_entities_value", "value"),
    )

    type: Mapped[str]
    original: Mapped[str]
    value: Mapped[str]
    context: Mapped[str] = mapped_column(default="")
    status: Mapped[str]
    verification: Mapped[str]
    notes: Mapped[str] = mapped_column(default="")


class InvestigationAnswer(CasePart, Base):
    """`id` é o id da pergunta no playbook."""

    __tablename__ = "investigation_answers"

    value: Mapped[str | list] = mapped_column(JSON)
    remark: Mapped[str | None]
    state: Mapped[str | None]


class QueryExecution(CasePart, Base):
    __tablename__ = "query_executions"
    __table_args__ = (
        CheckConstraint(_in("status", "planned", "executed"), name="status"),
        ForeignKeyConstraint(
            ["case_id", "evidence_id"],
            ["evidence.case_id", "evidence.id"],
            name="fk_query_executions_evidence",
        ),
    )

    template_id: Mapped[str | None]
    title: Mapped[str]
    spl: Mapped[str]
    status: Mapped[str]
    executed_at: Mapped[str | None]
    result_count: Mapped[str] = mapped_column(default="")
    result: Mapped[str] = mapped_column(default="")
    evidence_id: Mapped[str | None]
    created_at: Mapped[str]


class Correlation(CasePart, Base):
    """origin='review' avalia uma relação sugerida pelo motor; 'manual' foi registrada à mão."""

    __tablename__ = "correlations"
    __table_args__ = (
        CheckConstraint(_in("origin", "review", "manual"), name="origin"),
        CheckConstraint(_in("status", *VERDICT), name="status"),
    )

    origin: Mapped[str]
    status: Mapped[str]
    note: Mapped[str] = mapped_column(default="")
    signature: Mapped[str] = mapped_column(default="")
    kind: Mapped[str] = mapped_column(default="")
    source: Mapped[str] = mapped_column(default="")
    target: Mapped[str] = mapped_column(default="")
    created_at: Mapped[str] = mapped_column(default="")


class TimelineEvent(CasePart, Base):
    __tablename__ = "timeline_events"
    __table_args__ = (
        CheckConstraint(_in("kind", "observed", "action"), name="kind"),
        CheckConstraint(_in("verification", *VERIFICATION), name="verification"),
    )

    at: Mapped[str] = mapped_column(default="")
    timezone: Mapped[str] = mapped_column(default="")
    icon: Mapped[str]
    title: Mapped[str]
    description: Mapped[str] = mapped_column(default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)
    kind: Mapped[str]
    source: Mapped[str] = mapped_column(default="")
    verification: Mapped[str]


class InvestigationNote(CasePart, Base):
    __tablename__ = "investigation_notes"

    body: Mapped[dict] = mapped_column(JSON)


class _Decision(CasePart):
    value: Mapped[str]
    justification: Mapped[str] = mapped_column(default="")
    suggestion: Mapped[str] = mapped_column(default="")
    at: Mapped[str]


class ClassificationDecision(_Decision, Base):
    __tablename__ = "classification_decisions"
    __table_args__ = (
        CheckConstraint(
            _in("value", "true_positive", "false_positive", "inconclusive"), name="value"
        ),
    )


class EscalationDecision(_Decision, Base):
    __tablename__ = "escalation_decisions"
    __table_args__ = (CheckConstraint(_in("value", "yes", "no"), name="value"),)


class RemediationAction(CasePart, Base):
    __tablename__ = "remediation_actions"
    __table_args__ = (
        CheckConstraint(
            _in("status", "recommended", "pending", "done", "not_applicable"), name="status"
        ),
    )

    text: Mapped[str] = mapped_column(default="")
    status: Mapped[str]
    note: Mapped[str] = mapped_column(default="")
    updated_at: Mapped[str]


class CaseReport(Base):
    __tablename__ = "case_reports"

    case_id: Mapped[str] = mapped_column(
        ForeignKey("investigations.id", ondelete="CASCADE"), primary_key=True
    )
    classification: Mapped[str] = mapped_column(default="")
    escalation: Mapped[str] = mapped_column(default="")
    language: Mapped[str]
    profile_id: Mapped[str]
    policy_id: Mapped[str]
    finalized_at: Mapped[str | None]
    snapshot: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))


class ReportSection(Base):
    """Texto editável ao lado da última versão automática, por idioma."""

    __tablename__ = "report_sections"

    case_id: Mapped[str] = mapped_column(
        ForeignKey("case_reports.case_id", ondelete="CASCADE"), primary_key=True
    )
    language: Mapped[str] = mapped_column(String(2), primary_key=True)
    section_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    text: Mapped[str] = mapped_column(default="")
    generated: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))


class ReportProfile(Base):
    """Perfis criados por você. Os que vêm com o app ficam no código da interface."""

    __tablename__ = "report_profiles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    position: Mapped[int] = mapped_column(default=0)
    version: Mapped[str]
    name: Mapped[str]
    definition: Mapped[dict] = mapped_column(JSON)


class AuditEvent(Base):
    """Trilha que só cresce. As entradas de um caso somem apenas quando ele é excluído."""

    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_events_case", "case_id"),)

    seq: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(String(200))
    case_id: Mapped[str | None] = mapped_column(String(64))
    at: Mapped[str]
    key: Mapped[str]
    text: Mapped[str]


# --- Vínculos com evidências ------------------------------------------------------------------


class _EvidenceLink:
    case_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    position: Mapped[int] = mapped_column(primary_key=True)
    evidence_id: Mapped[str] = mapped_column(String(200))


def _link_args(table: str, owner: str, owner_columns: tuple[str, ...]):
    return (
        ForeignKeyConstraint(
            ["case_id", "evidence_id"],
            ["evidence.case_id", "evidence.id"],
            ondelete="CASCADE",
            name=f"fk_{table}_evidence",
        ),
        ForeignKeyConstraint(
            ["case_id", "owner_id"][: len(owner_columns)],
            [f"{owner}.{column}" for column in owner_columns],
            ondelete="CASCADE",
            name=f"fk_{table}_owner",
        ),
        Index(f"ix_{table}_evidence", "case_id", "evidence_id"),
    )


class AnswerEvidence(_EvidenceLink, Base):
    __tablename__ = "answer_evidence"
    __table_args__ = _link_args("answer_evidence", "investigation_answers", ("case_id", "id"))


class CorrelationEvidence(_EvidenceLink, Base):
    __tablename__ = "correlation_evidence"
    __table_args__ = _link_args("correlation_evidence", "correlations", ("case_id", "id"))


class TimelineEvidence(_EvidenceLink, Base):
    __tablename__ = "timeline_evidence"
    __table_args__ = _link_args("timeline_evidence", "timeline_events", ("case_id", "id"))


class ReportEvidence(_EvidenceLink, Base):
    __tablename__ = "report_evidence"
    __table_args__ = _link_args("report_evidence", "case_reports", ("case_id",))


class EntityAppearance(_EvidenceLink, Base):
    __tablename__ = "entity_appearances"
    __table_args__ = _link_args("entity_appearances", "related_entities", ("case_id", "id"))

    field: Mapped[str] = mapped_column(default="")
    original: Mapped[str] = mapped_column(default="")
