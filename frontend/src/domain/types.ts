import type { EntityType } from './entities/analyze'
import type { FieldMapping, LogicalField, TemplateId } from './query-builder/fields'
import type { Condition, FactId } from './rules/facts'

/**
 * Vocabulário do produto. Nada aqui depende de React. O backend guarda este mesmo formato em
 * tabelas: ao mudar um campo, mude também `backend/app/schemas.py` e crie uma migration.
 */

export type Severity = 'low' | 'medium' | 'high' | 'critical'
export type CaseStatus = 'open' | 'investigating' | 'waiting' | 'closed'
export type InvestigationMode = 'guided' | 'free'
/** Decisão final, sempre da analista. '' significa que ela ainda não decidiu. */
export type Classification = '' | 'true_positive' | 'false_positive' | 'inconclusive'
export type Escalation = '' | 'yes' | 'no'

/** Documento do editor (JSON do ProseMirror). Nunca é HTML. */
export interface RichDoc {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: RichDoc[]
}

/**
 * Natureza da informação: fato observado em uma fonte, resultado informado pela analista,
 * inferência, hipótese ou conclusão confirmada.
 */
export type EvidenceKind = 'evidence' | 'reported' | 'inference' | 'hypothesis' | 'conclusion'
export type SourceType =
  | 'siem'
  | 'firewall'
  | 'email'
  | 'threat_intel'
  | 'inventory'
  | 'manual'
export type Verification = 'unverified' | 'verified' | 'disputed'

export interface NetworkRecord {
  timestamp: string
  sourceIp: string
  sourcePort: string
  destinationIp: string
  destinationPort: string
  protocol: string
  url: string
  action: string
  datasource: string
  /** Colunas acrescentadas em Tabelas. */
  extra?: Record<string, string>
  /** Outras evidências ligadas a esta linha. */
  links?: string[]
}

export type TableTemplateId = 'network' | 'email' | 'auth' | 'intel' | 'generic'
export type ImportFormat = 'json' | 'ndjson' | 'csv' | 'tsv' | 'table' | 'kv' | 'headers' | 'text'

export interface DatasetColumn {
  /** Campo lógico, ou um id próprio para o que a fonte trouxe a mais. */
  id: string
  label: string
}

export interface DatasetRow {
  id: string
  cells: Record<string, string>
  /** Trecho original que deu origem à linha. */
  raw: string
  /** Valor importado de cada célula que você alterou depois. */
  edited: Record<string, string>
  /** O que não foi interpretado e pede revisão manual. */
  review: string[]
  links: string[]
}

export interface Dataset {
  template: TableTemplateId
  format: ImportFormat
  parser: string
  /** Texto colado, intacto. */
  raw: string
  columns: DatasetColumn[]
  rows: DatasetRow[]
}

export interface FreeTable {
  columns: string[]
  rows: string[][]
}

export type EvidenceBody =
  | { format: 'text'; text: string }
  | { format: 'log'; text: string }
  | { format: 'network'; records: NetworkRecord[] }
  | { format: 'table'; table: FreeTable }
  | { format: 'records'; dataset: Dataset }

export interface Evidence {
  id: string
  caseId: string
  /** Número estável dentro do caso: E-01, E-02… Não é reutilizado. */
  number: number
  kind: EvidenceKind
  title: string
  sourceType: SourceType
  /** Nome da fonte, como a analista a descreve. */
  source: string
  verification: Verification
  /** Horário como aparece na fonte, sem conversão de fuso. */
  observedAt: string
  body: EvidenceBody
  observation: string
  createdAt: string
}

export type IndicatorType = 'ip' | 'domain' | 'url' | 'hash' | 'email'
export type Reputation = 'malicious' | 'suspicious' | 'clean' | 'unknown'

export interface Indicator {
  id: string
  type: IndicatorType
  value: string
  reputation: Reputation
  source: string
  notes: string
  createdAt: string
}

/** Onde a entidade aparece. Recalculado do conteúdo das evidências. */
export interface Appearance {
  evidenceId: string
  field: string
  original: string
}

/** Entidade reconhecida. Fazer parte do caso não a torna um indicador de ameaça. */
export interface RelatedEntity {
  id: string
  type: EntityType
  /** Como apareceu pela primeira vez. */
  original: string
  value: string
  context: string
  status: 'suggested' | 'accepted' | 'dismissed'
  verification: Verification
  notes: string
  appearances: Appearance[]
}

export type TimelineIcon = 'mail' | 'search' | 'shield' | 'host' | 'user' | 'note'

export interface TimelineEvent {
  id: string
  /** Horário como está na fonte: AAAA-MM-DDTHH:MM:SS. Vazio quando a fonte não informa. */
  at: string
  /** Deslocamento informado pela fonte, como "Z" ou "-03:00". */
  timezone: string
  icon: TimelineIcon
  title: string
  description: string
  tags: string[]
  /** observed: aconteceu no ambiente. action: você fez durante a investigação. */
  kind: 'observed' | 'action'
  source: string
  evidenceIds: string[]
  verification: Verification
}

// --- Playbook ---------------------------------------------------------------------------

export type StageId =
  | 'triage'
  | 'entities'
  | 'indicators'
  | 'correlation'
  | 'scope'
  | 'impact'
  | 'classification'
  | 'escalation'
  | 'report'

/** Valor que alimenta consultas e correlações. */
export type ParamType = 'ip' | 'port' | 'url' | 'email' | 'user' | 'host' | 'text'

export interface Option {
  value: string
  label: string
  /** A opção registra uma lacuna, e não uma resposta conclusiva. */
  gap?: boolean
}

/** Orientação mostrada depois da resposta. */
export interface Advice {
  explain: string
  actions?: { text: string; template?: TemplateId }[]
}

interface QuestionBase {
  id: string
  title: string
  help?: string
  /** Justificativa investigativa: "Por que estamos investigando isso?". */
  why: string
  /** Explicação técnica, visível no modo aprendizado. */
  concept?: string
  /** Fato que a resposta registra. */
  sets?: FactId
  /** Quando a pergunta aparece. Sem condição, sempre. */
  when?: Condition
  /** Campos do registro que ajudam a responder. */
  fields?: LogicalField[]
  /** Onde costuma estar a evidência que sustenta a resposta. */
  needs?: string
  /** Orientação por valor de resposta. `*` vale para qualquer uma. */
  advice?: Record<string, Advice>
  /** Pergunta de raciocínio exibida antes da orientação. Nunca vira fato do caso. */
  quiz?: string
  /** Não conta para o progresso. */
  optional?: boolean
}

export type Question =
  | (QuestionBase & { type: 'choice'; options: Option[] })
  | (QuestionBase & { type: 'value'; param: ParamType; placeholder: string })
  | (QuestionBase & { type: 'text' | 'notes'; placeholder: string; section?: SectionId })
  | (QuestionBase & { type: 'indicators' | 'relations' | 'review' })
  | (QuestionBase & { type: 'classification' | 'escalation' })

export interface Stage {
  id: StageId
  title: string
  short: string
  description: string
  questions: Question[]
}

export interface Playbook {
  id: string
  /** Muda sempre que perguntas, condições ou fatos mudam. */
  version: string
  title: string
  summary: string
  /** Fatos sem os quais a classificação fica em aberto. */
  critical: FactId[]
  stages: Stage[]
}

export interface Answer {
  value: string | string[]
  remark?: string
  /** unknown: ainda não sei. not_applicable: não se aplica a este caso. */
  state?: 'unknown' | 'not_applicable'
  /** Evidências que sustentam a resposta. */
  evidenceIds?: string[]
}

export type StageStatus = 'pending' | 'partial' | 'done' | 'insufficient' | 'review'

export interface PlaybookRun {
  playbookId: string
  playbookVersion: string
  stage: StageId
  questionId: string
  answers: Record<string, Answer>
  /** Marcas feitas pela analista, que prevalecem sobre a situação calculada. */
  flags: Partial<Record<StageId, 'review' | 'done'>>
}

// --- Consultas, relações e histórico -------------------------------------------------------

export interface QueryRecord {
  id: string
  templateId: TemplateId | null
  title: string
  spl: string
  /** O app nunca executa consultas. Só a analista diz que executou. */
  status: 'planned' | 'executed'
  executedAt: string | null
  resultCount: string
  result: string
  evidenceId: string | null
  createdAt: string
}

export interface RelationReview {
  id: string
  /** Base da relação quando foi avaliada. Se ela mudar, a avaliação deixa de valer. */
  signature: string
  verdict: 'confirmed' | 'rejected' | ''
  note: string
}

export type RelationKind =
  | 'email-url'
  | 'url-connection'
  | 'ip-asset'
  | 'user-device'
  | 'hash-file'
  | 'indicator-case'
  | 'other'

/** Relação registrada por você. As sugeridas são recalculadas e só a avaliação é salva. */
export interface ManualRelation {
  id: string
  kind: RelationKind
  from: string
  to: string
  evidenceIds: string[]
  status: 'suggested' | 'confirmed' | 'rejected'
  note: string
  createdAt: string
}

export type ActionStatus = 'recommended' | 'pending' | 'done' | 'not_applicable'

/** Situação de uma ação de remediação. Recomendar não é executar. */
export interface RemediationAction {
  /** ID da regra, ou um id próprio para ações escritas por você. */
  id: string
  /** Preenchido só nas ações escritas por você. */
  text: string
  status: ActionStatus
  note: string
  updatedAt: string
}

/** Cada decisão confirmada fica guardada, inclusive as que você mudou depois. */
export interface DecisionRecord {
  id: string
  kind: 'classification' | 'escalation'
  value: string
  justification: string
  suggestion: string
  at: string
}

export interface HistoryEntry {
  id: string
  at: string
  /** Edições seguidas do mesmo campo ocupam uma entrada só. */
  key: string
  text: string
}

/** Retrato das recomendações no momento da finalização, para auditoria. */
export interface ClosingSnapshot {
  engineVersion: string
  playbook: string
  policy: string
  suggestion: string
  impact: string
  escalation: string
  rules: string[]
  pending: string[]
}

// --- Relatório --------------------------------------------------------------------------

export type Language = 'pt' | 'en'
export type SectionId =
  | 'time'
  | 'entities'
  | 'classificationReason'
  | 'escalationReason'
  | 'remediation'
  | 'attackIndicators'
  | 'limitations'
  | 'executiveSummary'
  | 'alertDetails'
  | 'scope'
  | 'timeline'
  | 'findings'
  | 'impact'
  | 'references'

/** De onde saiu um trecho gerado. */
export interface TraceRef {
  kind: 'evidence' | 'answer' | 'indicator' | 'entity' | 'field' | 'decision' | 'query' | 'event' | 'action' | 'rule'
  id: string
}

export interface TraceEntry {
  /** Template que gerou o trecho, como "SUM-02". */
  template: string
  text: string
  refs: TraceRef[]
}

/** Última versão automática aplicada a uma seção. O texto editável fica em `sections`. */
export interface GeneratedSection {
  text: string
  trace: TraceEntry[]
  templateVersion: string
  at: string
}

export interface ReportProfile {
  id: string
  version: string
  builtin: boolean
  name: string
  description: string
  sections: { id: SectionId; title: Record<Language, string>; required: boolean }[]
  language: Language
  classifications: Exclude<Classification, ''>[]
  policyId: string
  rules: { requireEvidence: boolean; requireWindow: boolean; blockOnContradiction: boolean }
  defang: boolean
}

export interface Report {
  classification: Classification
  escalation: Escalation
  language: Language
  profileId: string
  /** Política de escalonamento do perfil escolhido. */
  policyId: string
  sections: Record<Language, Record<SectionId, string>>
  generated: Record<Language, Partial<Record<SectionId, GeneratedSection>>>
  evidenceIds: string[]
  finalizedAt: string | null
  snapshot: ClosingSnapshot | null
}

// --- Caso, turno e caderno ---------------------------------------------------------------

export interface Investigation {
  id: string
  alertId: string
  title: string
  category: string
  severity: Severity
  status: CaseStatus
  /** Ferramenta ou regra que gerou o alerta. */
  alertSource: string
  /** Horário em que a atividade aconteceu, segundo a fonte. */
  eventTime: string
  /** Horário em que o alerta foi gerado. O início da investigação é `createdAt`. */
  detectedAt: string
  /** Período coberto pelas consultas. */
  window: { from: string; to: string }
  summary: string
  isDemo: boolean
  mode: InvestigationMode
  evidenceSeq: number
  evidence: Evidence[]
  indicators: Indicator[]
  entities: RelatedEntity[]
  timeline: TimelineEvent[]
  /** Fuso das fontes, quando você o conhece. Vazio significa não informado. */
  timezone: string
  notes: RichDoc
  run: PlaybookRun
  queries: QueryRecord[]
  relations: RelationReview[]
  links: ManualRelation[]
  actions: RemediationAction[]
  decisions: DecisionRecord[]
  /** Respostas das perguntas de raciocínio. Separadas de `run`: não são fatos do caso. */
  quiz: Record<string, string>
  history: HistoryEntry[]
  report: Report
  createdAt: string
  updatedAt: string
  closedAt: string | null
}

export interface Shift {
  id: string
  title: string
  startedAt: string
  endedAt: string | null
  /** Intervalos em pausa. O último sem `to` significa que o turno está pausado. */
  pauses: { from: string; to: string | null }[]
  caseIds: string[]
  notes: string
  activities: { id: string; at: string; text: string }[]
  handoff: string
  /** Situação dos casos no encerramento. */
  closing: { done: string[]; pending: string[] } | null
  isDemo: boolean
}

export interface NotebookNote {
  id: string
  title: string
  category: string
  tags: string[]
  favorite: boolean
  caseId: string | null
  body: RichDoc
  isDemo: boolean
  createdAt: string
  updatedAt: string
}

/** Desempenho por conceito, só para sugerir revisão. */
export interface ConceptRecord {
  right: number
  wrong: number
  lastRight: boolean
  lastAt: string
}

export interface WorkspaceData {
  version: 3
  lastCaseId: string | null
  shifts: Shift[]
  cases: Investigation[]
  notebook: NotebookNote[]
  fieldMapping: FieldMapping
  learning: Record<string, ConceptRecord>
  profiles: ReportProfile[]
  defaultProfileId: string
  /** Investigação do tutorial. Fica fora de `cases`, então nunca entra em listas, turnos ou buscas. */
  tutorial?: Investigation | null
}

export type UsageProfile = 'learning' | 'labs' | 'work'

/** Onde a introdução, o tutorial e o tour pararam. */
export interface Onboarding {
  screen: 'opening' | 'name' | 'usage' | 'path' | 'done'
  tutorialStep: number
  /** Etapas e tarefas do tutorial já cumpridas. */
  tutorialDone: string[]
  tourStep: number
  tourActive: boolean
  tourDone: boolean
  /** Dicas da mentoria que já apareceram. */
  tips: string[]
}

export interface Preferences {
  analystName: string
  theme: 'strawberry' | 'midnight'
  motion: 'system' | 'reduced'
  mascot: boolean
  decorations: boolean
  focusMode: boolean
  /** Perguntas de raciocínio e explicações técnicas. */
  learning: boolean
  sidebarCollapsed: boolean
  panelCollapsed: boolean
  usage: UsageProfile | null
  /** Dicas da Neko na primeira vez de cada coisa. */
  mentoring: boolean
  onboarding: Onboarding
}
