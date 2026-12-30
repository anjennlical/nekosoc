import { isObservation } from '../entities/extract'
import { getPlaybook, getStage } from '../playbooks/registry'
import { holds, type Facts } from '../rules/facts'
import { currentDecision } from '../report'
import type { Answer, Investigation, Question, StageId, StageStatus } from '../types'

export interface Position {
  stage: StageId
  questionId: string
}

/** Lê a resposta, inclusive a que mora em outra parte do caso. */
export function getAnswer(item: Investigation, question: Question): Answer | undefined {
  const answer = item.run.answers[question.id]
  if (answer?.state) return answer
  switch (question.type) {
    case 'classification':
    case 'escalation': {
      const value = item.report[question.type]
      return value ? { ...answer, value } : undefined
    }
    case 'text': {
      if (!question.section) return answer
      // A justificativa acompanha a decisão. Antes de decidir, fica na resposta.
      const kind = question.section === 'escalationReason' ? 'escalation' : 'classification'
      const decision = currentDecision(item, kind)
      if (decision?.justification || (decision && item.run.answers[question.id])) return { ...answer, value: decision.justification }
      const value = answer?.value || item.report.sections[item.report.language][question.section]
      return value ? { ...answer, value } : undefined
    }
    case 'indicators':
      return item.indicators.length > 0 ? { ...answer, value: item.indicators.map(({ id }) => id) } : undefined
    default:
      return answer
  }
}

export function isAnswered(item: Investigation, question: Question): boolean {
  const answer = getAnswer(item, question)
  if (!answer) return false
  if (answer.state) return true
  return typeof answer.value === 'string' ? answer.value.trim() !== '' : answer.value.length > 0
}

/** Respondida, mas registrando que a informação falta. */
export function isGap(item: Investigation, question: Question): boolean {
  const answer = getAnswer(item, question)
  if (!answer) return false
  if (answer.state) return answer.state === 'unknown'
  return 'options' in question && question.options.some((option) => option.gap && option.value === answer.value)
}

/**
 * Percorre o playbook na ordem e registra os fatos das perguntas visíveis. Uma resposta escondida
 * por uma mudança no caminho continua salva, mas deixa de valer como fato.
 */
export function readFacts(item: Investigation): Facts {
  const facts: Facts = {}
  const observed = new Set(item.evidence.filter(isObservation).map(({ id }) => id))
  for (const stage of getPlaybook(item.run.playbookId).stages) {
    for (const question of stage.questions) {
      if (!question.sets || (question.when && !holds(question.when, facts))) continue
      const answer = getAnswer(item, question)
      const base = { questionId: question.id, evidenceIds: (answer?.evidenceIds ?? []).filter((id) => observed.has(id)) }
      if (!isAnswered(item, question)) {
        facts[question.sets] = { ...base, state: 'unverified', value: '', label: '' }
      } else if (answer!.state) {
        facts[question.sets] = { ...base, state: answer!.state, value: '', label: '' }
      } else {
        const value = String(answer!.value)
        const option = 'options' in question ? question.options.find((entry) => entry.value === value) : undefined
        facts[question.sets] = {
          ...base,
          state: option?.gap ? 'inconclusive' : 'known',
          value,
          label: option?.label ?? value,
        }
      }
    }
  }
  return facts
}

export function visibleQuestions(item: Investigation, stage: StageId, facts = readFacts(item)): Question[] {
  return getStage(getPlaybook(item.run.playbookId), stage).questions.filter(
    (question) => !question.when || holds(question.when, facts),
  )
}

const path = (item: Investigation): Position[] => {
  const facts = readFacts(item)
  return getPlaybook(item.run.playbookId).stages.flatMap((stage) =>
    visibleQuestions(item, stage.id, facts).map((question) => ({ stage: stage.id, questionId: question.id })),
  )
}

/** Posição atual, corrigida se a pergunta deixou de aparecer. */
export function currentPosition(item: Investigation): Position {
  const steps = path(item)
  return (
    steps.find((step) => step.questionId === item.run.questionId && step.stage === item.run.stage) ??
    steps.find((step) => step.stage === item.run.stage) ??
    steps[0]
  )
}

function move(item: Investigation, offset: number): Position | null {
  const steps = path(item)
  const { questionId, stage } = currentPosition(item)
  const index = steps.findIndex((step) => step.questionId === questionId && step.stage === stage)
  return steps[index + offset] ?? null
}

export const nextPosition = (item: Investigation) => move(item, 1)
export const previousPosition = (item: Investigation) => move(item, -1)

/** Calculada das respostas a cada leitura, para nunca ficar desatualizada. */
export function stageStatus(item: Investigation, stage: StageId, facts = readFacts(item)): StageStatus {
  const flag = item.run.flags[stage]
  if (flag === 'review') return 'review'
  if (stage === 'report') return item.report.finalizedAt || flag === 'done' ? 'done' : 'pending'
  if (item.mode === 'free' && flag === 'done') return 'done'
  const questions = visibleQuestions(item, stage, facts).filter((question) => !question.optional)
  const answered = questions.filter((question) => isAnswered(item, question))
  if (answered.length === 0) return 'pending'
  if (answered.length < questions.length) return 'partial'
  return answered.some((question) => isGap(item, question)) ? 'insufficient' : 'done'
}

/** Etapas percorridas. Uma etapa com lacuna registrada conta como percorrida, mas não como concluída. */
export function progress(item: Investigation) {
  const facts = readFacts(item)
  const { stages } = getPlaybook(item.run.playbookId)
  const statuses = stages.map((stage) => stageStatus(item, stage.id, facts))
  const done = statuses.filter((status) => status === 'done').length
  return { done, total: stages.length, ratio: done / stages.length }
}
