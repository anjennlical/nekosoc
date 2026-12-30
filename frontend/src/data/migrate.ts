import { newRun } from '../domain/playbooks/registry'
import { newReport } from '../domain/report'
import { LAB_MAPPING } from '../domain/query-builder/fields'
import { pruneReferences, syncEntities } from '../domain/entities/sync'
import type {
  Answer,
  Evidence,
  EvidenceKind,
  Investigation,
  Language,
  Report,
  RichDoc,
  SectionId,
  Shift,
  SourceType,
  StageId,
  TimelineEvent,
  WorkspaceData,
} from '../domain/types'

/** Formato da versão 0.2, só com o que muda na conversão. */
interface AnswerV1 {
  value: string | string[] | string[][]
  remark?: string
  insufficient?: boolean
}
type EvidenceV1 = Omit<Evidence, 'caseId' | 'sourceType' | 'verification'>
type TimelineV2 = Pick<TimelineEvent, 'id' | 'at' | 'icon' | 'title' | 'description' | 'tags'>
type ReportV2 = Omit<Report, 'profileId' | 'policyId' | 'generated' | 'sections'> & {
  sections: Record<Language, Partial<Record<SectionId, string>>>
}
/** Formato da versão 0.3. */
export type CaseV2 = Omit<
  Investigation,
  'entities' | 'timezone' | 'links' | 'actions' | 'decisions' | 'timeline' | 'report'
> & { timeline: TimelineV2[]; report: ReportV2 }
type ShiftV2 = Pick<Shift, 'id' | 'title' | 'startedAt' | 'endedAt' | 'handoff' | 'isDemo'>
export interface WorkspaceV2 extends Omit<WorkspaceData, 'version' | 'cases' | 'shifts' | 'profiles' | 'defaultProfileId'> {
  version: 2
  cases: CaseV2[]
  shifts: ShiftV2[]
}
type CaseV1 = Omit<CaseV2, 'evidence' | 'run' | 'queries' | 'relations' | 'quiz' | 'history' | 'report'> & {
  report: Omit<ReportV2, 'snapshot'>
  evidence: EvidenceV1[]
  run: { stage: StageId; status: Record<string, string>; answers: Record<string, AnswerV1> }
}
export interface WorkspaceV1 extends Omit<WorkspaceV2, 'version' | 'cases' | 'fieldMapping' | 'learning'> {
  version: 1
  cases: CaseV1[]
}

/** Respostas que continuam valendo com o mesmo sentido. */
const SAME: Record<string, string> = {
  'triage.action': 'triage.action',
  'triage.match': 'triage.match',
  'triage.summary': 'triage.summary',
  'entities.user': 'entities.owner',
  'indicators.reputation': 'indicators.reputation',
  'correlation.sequence': 'correlation.sequence',
  'scope.hosts': 'scope.hosts',
  'impact.allowed': 'impact.allowed',
  'impact.activity': 'impact.activity',
  'report.notes': 'report.notes',
}
/** As demais viram texto nas anotações, com o nome que tinham. */
const TITLES: Record<string, string> = {
  'entities.table': 'Entidades do evento',
  'correlation.evidence': 'Evidências que contam a mesma história',
  'scope.evidence': 'Evidências que sustentam o escopo',
  'scope.recipients': 'Outras pessoas receberam o mesmo e-mail?',
  'impact.notes': 'O que mais vale registrar sobre o risco',
  'classification.evidence': 'Evidências que mais pesam na classificação',
  'escalation.reason': 'O que levou à decisão de escalonamento',
  'report.clear': 'Alguém de fora entenderia o caso?',
}
const WORDS: Record<string, string> = { yes: 'Sim', no: 'Não', inconclusive: 'Inconclusivo' }

const sourceTypeOf = (source: string): SourceType => {
  if (/firewall/i.test(source)) return 'firewall'
  if (/splunk|siem|wazuh|elastic/i.test(source)) return 'siem'
  return /e-?mail|caixa de entrada/i.test(source) ? 'email' : 'manual'
}

function convertCase(old: CaseV1): CaseV2 {
  const codes = new Map(old.evidence.map((entry) => [entry.id, `E-${String(entry.number).padStart(2, '0')}`]))
  const answers: Record<string, Answer> = {}
  const kept: string[] = []
  const report = {
    ...newReport(),
    ...old.report,
    sections: {
      pt: { ...newReport().sections.pt, ...old.report.sections.pt },
      en: { ...newReport().sections.en, ...old.report.sections.en },
    },
    snapshot: null,
  }
  for (const [id, answer] of Object.entries(old.run.answers)) {
    const plain = typeof answer.value === 'string' ? answer.value : ''
    const target = SAME[id]
    if (target) {
      answers[target] = {
        value: id === 'impact.activity' && plain === 'found' ? 'signs' : plain,
        ...(answer.remark && { remark: answer.remark }),
        ...(answer.insufficient && { state: 'unknown' as const }),
      }
      continue
    }
    if (id === 'escalation.reason' && plain.trim() && !report.sections.pt.escalationReason.trim()) {
      report.sections.pt.escalationReason = plain
      if (!answer.remark) continue
    }
    const lines = Array.isArray(answer.value)
      ? answer.value.map((entry) =>
          Array.isArray(entry) ? entry.filter((cell) => cell.trim()).join(', ') : (codes.get(entry) ?? ''),
        )
      : [WORDS[plain] ?? plain]
    const text = [...lines, answer.remark ? `Observação: ${answer.remark}` : ''].filter((line) => line.trim())
    if (text.length > 0) kept.push(`${TITLES[id] ?? id}: ${text.join('; ')}`)
  }
  const line = (text: string): RichDoc => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const notes: RichDoc = kept.length
    ? { ...old.notes, content: [...(old.notes.content ?? []), line('Respostas do roteiro anterior:'), ...kept.map(line)] }
    : old.notes
  const flags: Investigation['run']['flags'] = {}
  for (const [stage, status] of Object.entries(old.run.status)) {
    if (status === 'review') flags[stage as StageId] = 'review'
    if (status === 'done' && old.mode === 'free') flags[stage as StageId] = 'done'
  }
  return {
    ...old,
    alertSource: '',
    detectedAt: '',
    window: { from: '', to: '' },
    evidence: old.evidence.map((entry) => ({
      ...entry,
      kind: entry.kind as EvidenceKind,
      caseId: old.id,
      sourceType: sourceTypeOf(entry.source),
      verification: 'unverified',
    })),
    notes,
    // A pergunta exata muda de lugar: o caso reabre no início da mesma etapa.
    run: { ...newRun(), stage: old.run.stage, questionId: '', answers, flags },
    queries: [],
    relations: [],
    quiz: {},
    history: [
      { id: `${old.id}-migrated`, at: old.updatedAt, key: 'migrated', text: 'Caso convertido para o motor de investigação 1.0' },
    ],
    report,
  }
}

const LANGUAGES: Language[] = ['pt', 'en']

/** Traz um caso da 0.3 para o formato relacional. Os seus textos e decisões não mudam. */
export function upgradeCase(old: CaseV2): Investigation {
  const base = newReport()
  const history = [...old.history]
  const note = (key: string, text: string) => history.push({ id: `${old.id}-${key}`, at: old.updatedAt, key, text })
  let { status, closedAt } = old
  let { finalizedAt } = old.report
  const decided = Boolean(old.report.classification && old.report.escalation)
  if ((finalizedAt || status === 'closed') && !decided) {
    // Um relatório finalizado agora exige as duas decisões. O caso volta para a fila, com aviso.
    status = 'waiting'
    finalizedAt = null
    closedAt = null
    note('migrated-open', 'Caso reaberto na conversão: faltava confirmar a classificação ou o escalonamento')
  } else if (finalizedAt || status === 'closed') {
    status = 'closed'
    finalizedAt ??= closedAt ?? old.updatedAt
    closedAt ??= finalizedAt
  }
  const report: Report = {
    ...base,
    ...old.report,
    finalizedAt,
    sections: {
      pt: { ...base.sections.pt, ...old.report.sections.pt },
      en: { ...base.sections.en, ...old.report.sections.en },
    },
    generated: { pt: {}, en: {} },
  }
  if (finalizedAt) {
    // O que estava vazio em um relatório finalizado continua vazio, em vez de ganhar um texto novo.
    for (const language of LANGUAGES) {
      for (const [id, text] of Object.entries(report.sections[language])) {
        if (!text.trim()) {
          report.sections[language][id as SectionId] = ''
          report.generated[language][id as SectionId] = { text: '', trace: [], templateVersion: '0', at: finalizedAt }
        }
      }
    }
  }
  const decisions = (['classification', 'escalation'] as const).flatMap((kind) => {
    const at = old.history.findLast(({ key }) => key === kind)?.at
    const value = old.report[kind]
    return at && value ? [{ id: `${old.id}-${kind}`, kind, value, justification: '', suggestion: '', at }] : []
  })
  const item: Investigation = {
    ...old,
    status,
    closedAt,
    history,
    report,
    decisions,
    timezone: '',
    links: [],
    actions: [],
    entities: [],
    timeline: old.timeline.map((event) => ({
      ...event,
      timezone: '',
      kind: event.icon === 'search' ? 'action' : 'observed',
      source: '',
      evidenceIds: [],
      verification: 'unverified',
    })),
  }
  // Citações a evidências excluídas podiam sobrar na 0.3. O banco não aceita.
  const clean = structuredClone(item)
  pruneReferences(clean)
  clean.evidenceSeq = Math.max(clean.evidenceSeq, 0, ...clean.evidence.map(({ number }) => number))
  clean.entities = syncEntities(clean, () => crypto.randomUUID())
  return clean
}

export function migrate(data: { version?: number }): WorkspaceData {
  if (data.version === 3) return data as WorkspaceData
  if (data.version !== 1 && data.version !== 2) throw new Error('Formato desconhecido')
  let old = data as WorkspaceV2
  if (data.version === 1) {
    const first = data as unknown as WorkspaceV1
    old = { ...first, version: 2, cases: first.cases.map(convertCase), fieldMapping: LAB_MAPPING, learning: {} }
  }
  if (!Array.isArray(old.cases) || !Array.isArray(old.notebook)) throw new Error('Formato desconhecido')
  const known = new Set(old.cases.map(({ id }) => id))
  return {
    ...old,
    version: 3,
    lastCaseId: old.lastCaseId && known.has(old.lastCaseId) ? old.lastCaseId : null,
    cases: old.cases.map(upgradeCase),
    shifts: old.shifts.map((shift) => ({ ...shift, pauses: [], caseIds: [], notes: '', activities: [], closing: null })),
    profiles: [],
    defaultProfileId: 'tryhackme',
  }
}
