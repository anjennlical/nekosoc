import { correlate, type Relation } from '../correlations/correlate'
import { getPlaybook } from '../playbooks/registry'
import type { TemplateId } from '../query-builder/fields'
import { classify, type ClassificationResult } from '../rules/classification'
import { findContradictions, type Contradiction } from '../rules/contradictions'
import { assessEscalation, getPolicy, type EscalationPolicy, type EscalationResult } from '../rules/escalation'
import type { Facts } from '../rules/facts'
import { assessImpact, type ImpactAssessment } from '../rules/impact'
import { assessScope, type ScopeAssessment } from '../rules/scope'
import type { Investigation, Question, StageId } from '../types'
import { getAnswer, isAnswered, readFacts, visibleQuestions } from './flow'

/** Muda quando uma regra muda. Fica gravada no fechamento do caso. */
export const ENGINE_VERSION = '1.1.0'

export interface NextAction {
  id: string
  text: string
  /** Pergunta que originou a recomendação. */
  because: string
  template?: TemplateId
  stage: StageId
  questionId: string
}

export interface Evaluation {
  engineVersion: string
  facts: Facts
  contradictions: Contradiction[]
  relations: Relation[]
  classification: ClassificationResult
  scope: ScopeAssessment
  impact: ImpactAssessment
  escalation: EscalationResult
  actions: NextAction[]
}

/** Orientação correspondente à resposta atual. */
export function adviceFor(item: Investigation, question: Question) {
  const answer = getAnswer(item, question)
  if (!answer || !isAnswered(item, question)) return null
  if (answer.state) {
    return answer.state === 'unknown'
      ? (question.advice?.inconclusive ?? {
          explain: `Fica registrado como desconhecido.${question.needs ? ` Onde procurar: ${question.needs.toLowerCase()}.` : ''}`,
        })
      : null
  }
  return question.advice?.[String(answer.value)] ?? null
}

function nextActions(item: Investigation, facts: Facts): NextAction[] {
  const executed = new Set(item.queries.filter(({ status }) => status === 'executed').map(({ templateId }) => templateId))
  const seen = new Set<string>()
  return getPlaybook(item.run.playbookId).stages.flatMap((stage) =>
    visibleQuestions(item, stage.id, facts).flatMap((question) =>
      (adviceFor(item, question)?.actions ?? []).flatMap((action, index) => {
        const key = action.template ?? action.text
        if (seen.has(key) || (action.template && executed.has(action.template))) return []
        seen.add(key)
        return [{ ...action, id: `${question.id}.${index}`, because: question.title, stage: stage.id, questionId: question.id }]
      }),
    ),
  )
}

/**
 * Avalia o caso inteiro. Função pura: não usa relógio, acaso nem rede. O mesmo caso, com a mesma
 * versão do motor e do playbook, sempre dá o mesmo resultado.
 */
export function evaluate(item: Investigation, policy: EscalationPolicy = getPolicy(item.report.policyId)): Evaluation {
  const facts = readFacts(item)
  const contradictions = findContradictions(item, facts)
  return {
    engineVersion: ENGINE_VERSION,
    facts,
    contradictions,
    relations: correlate(item),
    classification: classify(item, getPlaybook(item.run.playbookId), facts, contradictions),
    scope: assessScope(item, facts),
    impact: assessImpact(facts),
    escalation: assessEscalation(facts, contradictions, policy),
    actions: nextActions(item, facts),
  }
}
