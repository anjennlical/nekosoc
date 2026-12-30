import { nowIso } from '../domain/dates'
import { evaluate } from '../domain/investigation-engine/evaluate'
import { closingSnapshot, type ReviewContext } from '../domain/investigation-engine/review'
import {
  currentPosition,
  nextPosition,
  stageStatus,
  type Position,
} from '../domain/investigation-engine/flow'
import { getQuiz } from '../domain/explanations/quizzes'
import { entityKey, restoreReferences } from '../domain/entities/sync'
import { ACTION_STATUS, CLASSIFICATION, ESCALATION, SUGGESTION } from '../domain/labels'
import { getPlaybook, newRun } from '../domain/playbooks/registry'
import { currentDecision, evidenceCode, newReport, type DecisionKind } from '../domain/report'
import { getProfile } from '../domain/reports/profiles'
import { isManual, reportSections, type SectionState } from '../domain/reports/state'
import { networkKey } from '../domain/tables'
import { localZone } from '../domain/timeline'
import { parseStamp } from '../domain/timestamps'
import type {
  ActionStatus,
  Answer,
  Dataset,
  DatasetRow,
  Evidence,
  GeneratedSection,
  Indicator,
  Investigation,
  Language,
  ManualRelation,
  NotebookNote,
  RelatedEntity,
  ReportProfile,
  QueryRecord,
  Question,
  RelationReview,
  SectionId,
  Shift,
  StageId,
  StageStatus,
  TimelineEvent,
  NetworkRecord,
  WorkspaceData,
} from '../domain/types'
import { react } from '../mascot/mood'
import { notify } from '../ui/toasts'
import { emptyDoc } from './demo'
import { mentor } from './mentor'
import { findCase, getWorkspace, mutate } from './store'

const newId = () => crypto.randomUUID()

export function editCase(id: string, recipe: (draft: Investigation) => void) {
  mutate((data) => {
    const item = findCase(data, id)
    if (!item) return
    recipe(item)
    item.updatedAt = nowIso()
    if (item !== data.tutorial) attach(data, id)
  })
}

/** Um caso em que você trabalhou faz parte do turno em andamento. */
function attach(data: WorkspaceData, caseId: string) {
  const shift = activeShift(data)
  if (shift && !isPaused(shift) && !shift.caseIds.includes(caseId)) shift.caseIds.push(caseId)
}

export const activeShift = (data: WorkspaceData) => data.shifts.find(({ endedAt }) => endedAt === null)
export const isPaused = (shift: Shift) => shift.pauses.at(-1)?.to === null

/** Registra a decisão no histórico. Mudanças seguidas na mesma coisa atualizam a última entrada. */
function log(item: Investigation, key: string, text: string) {
  const last = item.history.at(-1)
  if (last?.key === key) Object.assign(last, { text, at: nowIso() })
  else item.history.push({ id: newId(), key, text, at: nowIso() })
}

export function openCase(id: string) {
  mutate((data) => {
    if (data.cases.some((item) => item.id === id)) data.lastCaseId = id
  })
}

type NewCase = Pick<
  Investigation,
  'alertId' | 'title' | 'category' | 'severity' | 'eventTime' | 'summary' | 'mode'
> & {
  playbookId?: string
  alertSource?: string
  detectedAt?: string
}

/** Um caso vazio, com o playbook e o modelo de relatório escolhidos. */
export function blankCase(id: string, fields: NewCase): Investigation {
  const now = nowIso()
  const { playbookId = '', alertSource = '', detectedAt = '', ...rest } = fields
  const playbook = getPlaybook(playbookId)
  const { defaultProfileId, profiles } = getWorkspace()
  const profile = getProfile(defaultProfileId, profiles)
  return {
    ...rest,
    alertSource,
    detectedAt,
    window: { from: '', to: '' },
    title: fields.title.trim(),
    id,
    status: 'open',
    isDemo: false,
    evidenceSeq: 0,
    evidence: [],
    indicators: [],
    entities: [],
    timezone: '',
    timeline: [],
    notes: emptyDoc(),
    run: newRun(playbook),
    queries: [],
    relations: [],
    links: [],
    actions: [],
    decisions: [],
    quiz: {},
    history: [{ id: newId(), key: 'created', at: now, text: `Investigação aberta com o playbook ${playbook.title}` }],
    report: { ...newReport(), language: profile.language, profileId: profile.id, policyId: profile.policyId },
    createdAt: now,
    updatedAt: now,
    closedAt: null,
  }
}

export function createCase(fields: NewCase): string {
  const id = newId()
  mutate((data) => {
    const alertId = fields.alertId.trim() || `CASO-${String(data.cases.length + 1).padStart(3, '0')}`
    data.cases.unshift({ ...blankCase(id, fields), alertId })
    data.lastCaseId = id
    attach(data, id)
  })
  return id
}

/** Exclui na hora e oferece "Desfazer", em vez de interromper com uma confirmação. */
export function removeItem<T extends { id: string }>(
  select: (data: WorkspaceData) => T[] | undefined,
  id: string,
  message: string,
) {
  const items = select(getWorkspace()) ?? []
  const index = items.findIndex((item) => item.id === id)
  if (index < 0) return
  const removed = items[index]
  mutate((data) => void select(data)?.splice(index, 1))
  notify(message, {
    action: {
      label: 'Desfazer',
      run: () =>
        mutate((data) => {
          const target = select(data)
          if (target && !target.some((item) => item.id === id)) target.splice(index, 0, removed)
        }),
    },
  })
}

export const caseList =
  <K extends 'indicators' | 'timeline' | 'queries' | 'links' | 'actions'>(caseId: string, key: K) =>
  (data: WorkspaceData) =>
    findCase(data, caseId)?.[key]

/** Excluir uma evidência tira as citações a ela. Desfazer devolve as duas coisas. */
export function removeEvidence(caseId: string, id: string) {
  const before = findCase(getWorkspace(), caseId)
  const index = before?.evidence.findIndex((entry) => entry.id === id) ?? -1
  if (!before || index < 0) return
  const removed = before.evidence[index]
  const code = evidenceCode(removed.number)
  editCase(caseId, (item) => {
    item.evidence.splice(index, 1)
    log(item, `evidence-${id}-removed`, `${code} excluída: ${removed.title}`)
  })
  notify(`${code} excluída.`, {
    action: {
      label: 'Desfazer',
      run: () =>
        editCase(caseId, (item) => {
          if (item.evidence.some((entry) => entry.id === id)) return
          item.evidence.splice(index, 0, removed)
          restoreReferences(before, item, id)
          log(item, `evidence-${id}-restored`, `${code} restaurada`)
        }),
    },
  })
}

// --- Partes do caso ---------------------------------------------------------------------

export type EvidenceInput = Omit<Evidence, 'id' | 'caseId' | 'number' | 'createdAt'>

export function saveEvidence(caseId: string, input: EvidenceInput, id?: string): string {
  const target = id ?? newId()
  editCase(caseId, (item) => {
    const existing = item.evidence.find((entry) => entry.id === id)
    if (existing) {
      Object.assign(existing, input)
      log(item, `evidence-${target}`, `${evidenceCode(existing.number)} atualizada`)
    } else {
      item.evidenceSeq += 1
      item.evidence.push({ ...input, id: target, caseId, number: item.evidenceSeq, createdAt: nowIso() })
      log(item, `evidence-${target}`, `${evidenceCode(item.evidenceSeq)} registrada: ${input.title}`)
    }
  })
  react('success')
  if (!id && getWorkspace().tutorial?.id !== caseId) mentor('evidence')
  return target
}

export interface ImportInput {
  title: string
  source: string
  sourceType: Evidence['sourceType']
  kind: Evidence['kind']
  observation: string
  dataset: Dataset
  /** Decisão tomada na revisão, por tipo e valor da entidade. */
  entities: Map<string, RelatedEntity['status']>
}

/** Grava uma importação já revisada. Nada do que existe é substituído. */
export function importEvidence(caseId: string, input: ImportInput): string {
  const { entities, dataset, ...fields } = input
  const id = saveEvidence(caseId, {
    ...fields,
    verification: 'unverified',
    observedAt: dataset.rows.length === 1 ? (parseStamp(dataset.rows[0].cells.time ?? '')?.local ?? '') : '',
    body: { format: 'records', dataset },
  })
  // As entidades passam a existir quando a evidência é gravada. Uma já revisada mantém a decisão.
  editCase(caseId, (item) => {
    for (const entity of item.entities) {
      const status = entities.get(entityKey(entity))
      if (status && entity.status === 'suggested') entity.status = status
    }
  })
  return id
}

// --- Linhas das tabelas -------------------------------------------------------------------

export interface RowRef {
  evidenceId: string
  rowId: string
}

function editRows(caseId: string, rows: RowRef[], dataset: (row: DatasetRow, data: Dataset) => void, network: (record: NetworkRecord) => void) {
  editCase(caseId, (item) => {
    for (const { evidenceId, rowId } of rows) {
      const body = item.evidence.find(({ id }) => id === evidenceId)?.body
      if (body?.format === 'records') {
        const row = body.dataset.rows.find(({ id }) => id === rowId)
        if (row) dataset(row, body.dataset)
      } else if (body?.format === 'network') {
        const record = body.records[Number(rowId)]
        if (record) network(record)
      }
    }
  })
}

/** Colunas próprias de uma importação aparecem na tabela como "extra:nome". */
const datasetColumn = (data: Dataset, column: string) =>
  column.startsWith('extra:') ? data.columns.find(({ id, label }) => /^x\d+$/.test(id) && label === column.slice(6))?.id : column

/** O valor importado fica guardado ao lado do corrigido. */
export function editCell(caseId: string, ref: RowRef, column: string, value: string) {
  editRows(
    caseId,
    [ref],
    (row, data) => {
      let id = datasetColumn(data, column)
      if (!id) {
        id = nextColumn(data)
        data.columns.push({ id, label: column.slice(6) })
      } else if (!data.columns.some((entry) => entry.id === id)) data.columns.push({ id, label: id })
      const original = row.edited[id] ?? row.cells[id] ?? ''
      if (value) row.cells[id] = value
      else delete row.cells[id]
      if (value === original) delete row.edited[id]
      else row.edited[id] = original
    },
    (record) => {
      if (column.startsWith('extra:')) record.extra = { ...record.extra, [column.slice(6)]: value }
      else Object.assign(record, { [networkKey(column)]: value })
    },
  )
}

const nextColumn = (data: Dataset) => `x${1 + Math.max(0, ...data.columns.map(({ id }) => Number(/^x(\d+)$/.exec(id)?.[1] ?? 0)))}`

/** Acrescenta uma coluna às evidências que formam a tabela. */
export function addColumn(caseId: string, evidenceIds: string[], label: string) {
  editCase(caseId, (item) => {
    for (const { id, body } of item.evidence) {
      if (!evidenceIds.includes(id)) continue
      if (body.format === 'records') {
        if (!body.dataset.columns.some((column) => column.label === label)) {
          body.dataset.columns.push({ id: nextColumn(body.dataset), label })
        }
      } else if (body.format === 'network') {
        for (const record of body.records) record.extra = { [label]: '', ...record.extra }
      }
    }
  })
}

export function linkRows(caseId: string, rows: RowRef[], evidenceId: string, linked: boolean) {
  const change = (links: string[] = []) => [...links.filter((id) => id !== evidenceId), ...(linked ? [evidenceId] : [])]
  const own = rows.filter((row) => row.evidenceId !== evidenceId)
  editRows(caseId, own, (row) => void (row.links = change(row.links)), (record) => void (record.links = change(record.links)))
}

/** Você conferiu a linha no original: o aviso sai, o valor fica. */
export const reviewRows = (caseId: string, rows: RowRef[]) =>
  editRows(caseId, rows, (row) => void (row.review = []), () => undefined)

// --- Entidades e relações -----------------------------------------------------------------

export function reviewEntities(caseId: string, ids: string[], status: RelatedEntity['status']) {
  const chosen = new Set(ids)
  editCase(caseId, (item) => {
    for (const entity of item.entities) if (chosen.has(entity.id)) entity.status = status
  })
}

export function editEntity(caseId: string, id: string, change: Partial<Pick<RelatedEntity, 'notes' | 'verification' | 'context'>>) {
  editCase(caseId, (item) => {
    const entity = item.entities.find((entry) => entry.id === id)
    if (entity) Object.assign(entity, change)
  })
}

export function saveLink(caseId: string, input: Omit<ManualRelation, 'id' | 'createdAt'>, id?: string) {
  const target = id ?? newId()
  editCase(caseId, (item) => {
    const known = item.links.find((entry) => entry.id === id)
    if (known) Object.assign(known, input)
    else item.links.push({ ...input, id: target, createdAt: nowIso() })
    log(item, `link-${target}`, `Relação registrada: ${input.from} e ${input.to}`)
  })
  react('success')
}

export function addIndicator(caseId: string, input: Omit<Indicator, 'id' | 'createdAt'>): string {
  const id = newId()
  editCase(caseId, (item) => void item.indicators.push({ ...input, id, createdAt: nowIso() }))
  react(input.reputation === 'malicious' ? 'alert' : 'success')
  return id
}

export function addEvent(caseId: string, input: Omit<TimelineEvent, 'id'>): string {
  const id = newId()
  editCase(caseId, (item) => void item.timeline.push({ ...input, id }))
  react('success')
  return id
}

export function editEvent(caseId: string, id: string, change: Omit<TimelineEvent, 'id'>) {
  editCase(caseId, (item) => {
    const event = item.timeline.find((entry) => entry.id === id)
    if (event) Object.assign(event, change)
  })
}

// --- Playbook ---------------------------------------------------------------------------

export function answerQuestion(caseId: string, question: Question, change: Partial<Answer>) {
  editCase(caseId, (item) => {
    const answer: Answer = { ...(item.run.answers[question.id] ?? { value: '' }), ...change }
    if (change.value !== undefined) delete answer.state
    if (answer.state === undefined) delete answer.state
    item.run.answers[question.id] = answer
    if (question.type === 'text' && question.section && typeof change.value === 'string' && !item.report.finalizedAt) {
      setJustification(item, question.section === 'escalationReason' ? 'escalation' : 'classification', change.value)
    }
    if (change.value !== undefined || 'state' in change) {
      const option = 'options' in question ? question.options.find(({ value }) => value === answer.value) : undefined
      const text = answer.state === 'unknown' ? 'desconhecido' : answer.state === 'not_applicable' ? 'não se aplica' : option?.label
      log(item, `answer-${question.id}`, text ? `${question.title} ${text}` : `Resposta atualizada: ${question.title}`)
    }
    if (item.status === 'open') item.status = 'investigating'
  })
}

/** Decisão da analista. A sugestão do motor nunca passa por aqui. */
export function decide(
  caseId: string,
  change: Partial<Pick<Investigation['report'], 'classification' | 'escalation'>>,
) {
  const current = findCase(getWorkspace(), caseId)
  if (!current) return
  const result = evaluate(current)
  editCase(caseId, (item) => {
    if (item.report.finalizedAt) return
    for (const kind of ['classification', 'escalation'] as const) {
      const value = change[kind]
      if (!value || value === item.report[kind]) continue
      const suggestion = kind === 'classification' ? SUGGESTION[result.classification.suggestion] : result.escalation.summary
      // O que foi escrito antes da primeira decisão passa a ser a justificativa dela.
      const written = item.report[kind] ? '' : item.run.answers[`${kind}.reason`]?.value
      const justification = typeof written === 'string' ? written : ''
      item.decisions.push({ id: newId(), kind, value, justification, suggestion, at: nowIso() })
    }
    Object.assign(item.report, change)
    if (change.classification) {
      log(item, 'classification', `Sua classificação: ${CLASSIFICATION[change.classification]}`)
    }
    if (change.escalation) log(item, 'escalation', `Sua decisão: ${ESCALATION[change.escalation].toLowerCase()}`)
    if (item.status === 'open') item.status = 'investigating'
  })
}

/** Justificativa da decisão que está valendo. */
export function justify(caseId: string, kind: DecisionKind, justification: string) {
  editCase(caseId, (item) => {
    if (!item.report.finalizedAt) setJustification(item, kind, justification)
  })
}

function setJustification(item: Investigation, kind: DecisionKind, justification: string) {
  const value = item.report[kind]
  if (!value) return
  const last = currentDecision(item, kind)
  if (last) last.justification = justification
  else item.decisions.push({ id: newId(), kind, value, justification, suggestion: '', at: nowIso() })
}

/** Só alimenta a revisão de conceitos. Não toca em respostas, evidências nem fatos. */
export function answerQuiz(caseId: string, quizId: string, value: string) {
  const quiz = getQuiz(quizId)
  if (!quiz) return
  mutate((data) => {
    const item = findCase(data, caseId)
    if (!item) return
    const first = item.quiz[quizId] === undefined
    item.quiz[quizId] = value
    // O tutorial não conta como estudo registrado.
    if (!first || item === data.tutorial) return
    const right = value === quiz.correct
    const record = data.learning[quizId] ?? { right: 0, wrong: 0, lastRight: right, lastAt: '' }
    record[right ? 'right' : 'wrong'] += 1
    Object.assign(record, { lastRight: right, lastAt: nowIso() })
    data.learning[quizId] = record
  })
}

export function goTo(caseId: string, position: Position) {
  editCase(caseId, ({ run }) => void Object.assign(run, position))
}

export function setFlag(caseId: string, stage: StageId, flag: 'review' | 'done' | null) {
  editCase(caseId, ({ run }) => {
    if (flag) run.flags[stage] = flag
    else delete run.flags[stage]
  })
}

/** Avança uma pergunta. Ao sair de uma etapa, informa como ela ficou. */
export function advance(caseId: string): { finishedStage: StageStatus | null; ended: boolean } {
  const item = findCase(getWorkspace(), caseId)!
  const { stage } = currentPosition(item)
  const next = nextPosition(item)
  const status = next?.stage !== stage ? stageStatus(item, stage) : null
  if (next) goTo(caseId, next)
  if (status === 'done') react('success')
  return { finishedStage: status, ended: next === null }
}

/** As respostas ficam guardadas: as perguntas em comum continuam respondidas. */
export function changePlaybook(caseId: string, playbookId: string) {
  editCase(caseId, (item) => {
    const playbook = getPlaybook(playbookId)
    item.run = { ...newRun(playbook), answers: item.run.answers }
    log(item, 'playbook', `Playbook alterado para ${playbook.title} ${playbook.version}`)
  })
}

export function reviewRelation(caseId: string, review: RelationReview, title: string) {
  editCase(caseId, (item) => {
    item.relations = [...item.relations.filter(({ id }) => id !== review.id), review]
    const verdict = { confirmed: 'confirmada', rejected: 'rejeitada', '': 'sem avaliação' }[review.verdict]
    log(item, `relation-${review.id}`, `Relação entre ${title}: ${verdict}`)
  })
}

export function addQuery(caseId: string, input: Pick<QueryRecord, 'templateId' | 'title' | 'spl'>): string {
  const id = newId()
  editCase(caseId, (item) => {
    item.queries.unshift({
      ...input,
      id,
      status: 'planned',
      executedAt: null,
      resultCount: '',
      result: '',
      evidenceId: null,
      createdAt: nowIso(),
    })
    log(item, `query-${id}`, `Consulta planejada: ${input.title}`)
  })
  return id
}

/** A analista declara que executou a consulta fora do app e traz o resultado. */
export function recordResult(
  caseId: string,
  queryId: string,
  input: { spl: string; resultCount: string; result: string; asEvidence: boolean },
) {
  const query = findCase(getWorkspace(), caseId)
    ?.queries.find((entry) => entry.id === queryId)
  if (!query) return
  const count = input.resultCount.trim()
  const evidenceId = input.asEvidence
    ? saveEvidence(
        caseId,
        {
          kind: 'reported',
          title: `Resultado: ${query.title}`,
          sourceType: 'siem',
          source: 'SIEM, consulta executada fora do app',
          verification: 'unverified',
          observedAt: '',
          body: { format: 'log', text: input.result.trim() || `${count || '0'} resultado(s)` },
          observation: `Consulta: ${input.spl}`,
        },
        query.evidenceId ?? undefined,
      )
    : query.evidenceId
  editCase(caseId, (item) => {
    const target = item.queries.find((entry) => entry.id === queryId)
    if (!target) return
    Object.assign(target, {
      status: 'executed',
      executedAt: target.executedAt ?? nowIso(),
      spl: input.spl,
      resultCount: count,
      result: input.result,
      evidenceId,
    })
    log(item, `query-${queryId}-done`, `Você executou a consulta: ${query.title}`)
  })
}

// --- Relatório ----------------------------------------------------------------------------

export const reportOptions = (item: Investigation) => ({
  profile: getProfile(item.report.profileId, getWorkspace().profiles),
  zone: localZone(),
  now: nowIso(),
})

/** Sua edição congela a seção, junto com a versão automática daquele momento. */
export function editSection(caseId: string, language: Language, section: SectionId, text: string, automatic: GeneratedSection) {
  editCase(caseId, (item) => {
    if (item.report.finalizedAt) return
    if (!isManual(item, section, language)) item.report.generated[language][section] = automatic
    item.report.sections[language][section] = text
  })
}

/** Troca o texto pela versão automática. A tela mostra a diferença antes de chamar. */
export function regenerateSection(caseId: string, language: Language, section: SectionId, automatic: GeneratedSection) {
  const before = findCase(getWorkspace(), caseId)
  if (!before || before.report.finalizedAt) return
  const text = before.report.sections[language][section]
  const generated = before.report.generated[language][section]
  editCase(caseId, (item) => {
    item.report.sections[language][section] = automatic.text
    item.report.generated[language][section] = automatic
    log(item, `section-${language}-${section}`, 'Seção do relatório refeita a partir dos dados')
  })
  notify('Seção refeita.', {
    action: {
      label: 'Desfazer',
      run: () =>
        editCase(caseId, (item) => {
          item.report.sections[language][section] = text
          if (generated) item.report.generated[language][section] = generated
          else delete item.report.generated[language][section]
        }),
    },
  })
}

/** Mantém o seu texto e assume a versão de agora como base de comparação. */
export function keepSection(caseId: string, language: Language, section: SectionId, automatic: GeneratedSection) {
  editCase(caseId, (item) => void (item.report.generated[language][section] = automatic))
}

export function chooseProfile(caseId: string, profile: ReportProfile) {
  editCase(caseId, (item) => {
    if (item.report.finalizedAt) return
    Object.assign(item.report, { profileId: profile.id, policyId: profile.policyId })
    log(item, 'profile', `Perfil de relatório: ${profile.name}`)
  })
}

export function setActionStatus(caseId: string, action: { id: string; text: string }, change: { status?: ActionStatus; note?: string }) {
  editCase(caseId, (item) => {
    if (item.report.finalizedAt) return
    const known = item.actions.find(({ id }) => id === action.id)
    if (known) Object.assign(known, change, { updatedAt: nowIso() })
    else item.actions.push({ id: action.id, text: '', status: 'recommended', note: '', ...change, updatedAt: nowIso() })
    if (change.status) log(item, `action-${action.id}`, `Ação ${ACTION_STATUS[change.status].toLowerCase()}: ${action.text}`)
  })
}

export function addAction(caseId: string, text: string) {
  editCase(caseId, (item) => {
    item.actions.push({ id: newId(), text, status: 'recommended', note: '', updatedAt: nowIso() })
  })
}

/** Finalizar grava o texto dos dois idiomas. Depois disso ele só muda se você reabrir o caso. */
export function finalizeReport(caseId: string) {
  const current = findCase(getWorkspace(), caseId)
  if (!current?.report.classification || !current.report.escalation || current.report.finalizedAt) return
  const result = evaluate(current)
  const options = { ...reportOptions(current), result }
  const states: Record<Language, SectionState[]> = {
    pt: reportSections(current, 'pt', options),
    en: reportSections(current, 'en', options),
  }
  const context: ReviewContext = { profile: options.profile, sections: states[current.report.language] }
  const snapshot = closingSnapshot(current, result, context)
  editCase(caseId, (item) => {
    item.report.snapshot = snapshot
    for (const language of ['pt', 'en'] as const) {
      for (const { id, manual, automatic } of states[language]) {
        if (manual) {
          item.report.generated[language][id] ??= automatic
          continue
        }
        item.report.sections[language][id] = automatic.text
        item.report.generated[language][id] = automatic
      }
    }
    item.report.finalizedAt = nowIso()
    item.closedAt = item.report.finalizedAt
    item.status = 'closed'
    log(item, 'finalized', 'Investigação finalizada')
  })
  react('celebration', 4500)
}

export function reopenCase(caseId: string) {
  editCase(caseId, (item) => {
    item.report.finalizedAt = null
    item.closedAt = null
    item.status = 'investigating'
    log(item, 'reopened', 'Investigação reaberta')
  })
}

// --- Turno e caderno --------------------------------------------------------------------

export function startShift(title: string, caseIds: string[] = []) {
  mutate((data) => {
    if (activeShift(data)) return
    data.shifts.unshift({
      id: newId(),
      title: title.trim() || 'Turno de estudos',
      startedAt: nowIso(),
      endedAt: null,
      pauses: [],
      caseIds,
      notes: '',
      activities: [],
      handoff: '',
      closing: null,
      isDemo: false,
    })
  })
}

function editShift(id: string, recipe: (shift: Shift) => void) {
  mutate((data) => {
    const shift = data.shifts.find((entry) => entry.id === id)
    if (shift) recipe(shift)
  })
}

export const writeShift = (id: string, change: Partial<Pick<Shift, 'title' | 'notes' | 'handoff'>>) =>
  editShift(id, (shift) => void Object.assign(shift, change))

export const pauseShift = (id: string) =>
  editShift(id, (shift) => {
    if (!shift.endedAt && !isPaused(shift)) shift.pauses.push({ from: nowIso(), to: null })
  })

export const resumeShift = (id: string) =>
  editShift(id, (shift) => {
    const last = shift.pauses.at(-1)
    if (last?.to === null) last.to = nowIso()
  })

/** Encerra e guarda como cada caso ficou, para o próximo turno. */
export function endShift(id: string) {
  mutate((data) => {
    const shift = data.shifts.find((entry) => entry.id === id)
    if (!shift || shift.endedAt) return
    const now = nowIso()
    const last = shift.pauses.at(-1)
    if (last?.to === null) last.to = now
    const closed = new Set(data.cases.filter(({ status }) => status === 'closed').map((item) => item.id))
    shift.closing = {
      done: shift.caseIds.filter((entry) => closed.has(entry)),
      pending: shift.caseIds.filter((entry) => !closed.has(entry)),
    }
    shift.endedAt = now
  })
}

export const addActivity = (id: string, text: string) =>
  editShift(id, (shift) => void shift.activities.push({ id: newId(), at: nowIso(), text }))

export const removeActivity = (id: string, activityId: string) =>
  editShift(id, (shift) => void (shift.activities = shift.activities.filter((entry) => entry.id !== activityId)))

export const linkCase = (id: string, caseId: string, linked: boolean) =>
  editShift(id, (shift) => {
    shift.caseIds = shift.caseIds.filter((entry) => entry !== caseId)
    if (linked) shift.caseIds.push(caseId)
  })

/** Continua no turno de agora os casos que ficaram pendentes em outro. */
export function resumeCases(caseIds: string[]) {
  mutate((data) => {
    const shift = activeShift(data)
    if (shift) shift.caseIds = [...new Set([...shift.caseIds, ...caseIds])]
  })
}

export function createNote(fields: Partial<NotebookNote> = {}): string {
  const id = newId()
  const now = nowIso()
  mutate((data) => {
    data.notebook.unshift({
      title: '',
      category: 'Procedimentos SOC',
      tags: [],
      favorite: false,
      caseId: null,
      body: emptyDoc(),
      isDemo: false,
      ...fields,
      id,
      createdAt: now,
      updatedAt: now,
    })
  })
  return id
}

export function editNote(id: string, change: Partial<NotebookNote>) {
  mutate((data) => {
    const note = data.notebook.find((entry) => entry.id === id)
    if (note) Object.assign(note, change, { updatedAt: nowIso() })
  })
}
