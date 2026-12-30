import { isObservation } from '../entities/extract'
import { SUGGESTION } from '../labels'
import { getPlaybook } from '../playbooks/registry'
import { evidenceCode, type ReportField } from '../report'
import { sectionTitle } from '../reports/profiles'
import type { SectionState } from '../reports/state'
import type { ClosingSnapshot, Investigation, ReportProfile, StageId } from '../types'
import { evaluate, type Evaluation } from './evaluate'

export interface ReviewPoint {
  id: string
  level: 'missing' | 'warning'
  /** O perfil do relatório exige resolver antes de finalizar. */
  blocking?: boolean
  text: string
  /** Para onde ir: uma pergunta do playbook, uma aba ou um campo do relatório. */
  target: { stage: StageId; questionId: string } | { tab: string; view?: string } | { field: ReportField }
}

export interface ReviewContext {
  profile: ReportProfile
  /** Seções no idioma em uso. */
  sections: SectionState[]
}

/** O que merece atenção antes de finalizar. Só impede a conclusão o que o perfil exige. */
export function reviewCase(item: Investigation, result: Evaluation = evaluate(item), context?: ReviewContext): ReviewPoint[] {
  const { report } = item
  const rules = context?.profile.rules
  const points: ReviewPoint[] = []
  const playbook = getPlaybook(item.run.playbookId)
  const stageOf = (questionId: string): StageId =>
    playbook.stages.find((stage) => stage.questions.some((question) => question.id === questionId))?.id ?? 'triage'

  for (const entry of result.contradictions) {
    points.push({ id: entry.id, level: 'warning', blocking: rules?.blockOnContradiction, text: entry.text, target: { stage: entry.stage, questionId: entry.questionId } })
  }
  if (!item.evidence.some(isObservation)) {
    points.push({ id: 'no-evidence', level: 'missing', blocking: rules?.requireEvidence, text: 'O caso não tem nenhuma evidência de uma fonte.', target: { tab: 'evidencias' } })
  }
  const gaps = [...result.classification.gaps, ...result.scope.gaps, ...result.impact.gaps]
  for (const gap of new Map(gaps.map((entry) => [entry.fact, entry])).values()) {
    if (gap.questionId) {
      points.push({ id: `gap-${gap.fact}`, level: 'missing', text: gap.text, target: { stage: stageOf(gap.questionId), questionId: gap.questionId } })
    }
  }
  for (const rule of result.classification.rules) {
    const fact = result.facts[rule.facts[0]]
    if (rule.evidenceIds.length === 0 && fact) {
      points.push({ id: `unlinked-${rule.id}`, level: 'warning', text: `Sem evidência vinculada: ${rule.text}`, target: { stage: stageOf(fact.questionId), questionId: fact.questionId } })
    }
  }
  if (!report.classification) points.push({ id: 'classification', level: 'missing', blocking: true, text: 'Falta a sua classificação.', target: { field: 'classification' } })
  if (!report.escalation) points.push({ id: 'escalation', level: 'missing', blocking: true, text: 'Falta a sua decisão de escalonamento.', target: { field: 'escalation' } })
  const { suggestion } = result.classification
  if (
    (report.classification === 'true_positive' && suggestion !== 'true_positive' && suggestion !== 'benign_positive') ||
    (report.classification === 'false_positive' && suggestion === 'true_positive')
  ) {
    points.push({ id: 'differs', level: 'warning', text: `Sua classificação difere da sugestão (${SUGGESTION[suggestion].toLowerCase()}). Explique o motivo.`, target: { field: 'classificationReason' } })
  }
  if (report.escalation === 'no' && result.escalation.suggestion === 'escalate') {
    points.push({ id: 'escalation-differs', level: 'warning', text: 'Há critérios de escalonamento atingidos, e a decisão é não escalonar. Explique o motivo.', target: { field: 'escalationReason' } })
  }
  if (item.evidence.length > 0 && report.evidenceIds.length === 0) {
    points.push({ id: 'report-evidence', level: 'warning', text: 'Nenhuma evidência está vinculada ao relatório.', target: { tab: 'relatorio' } })
  }
  const pending = item.evidence.filter((entry) => entry.kind === 'hypothesis' && entry.verification === 'unverified')
  for (const entry of pending) {
    points.push({ id: `hypothesis-${entry.id}`, level: 'warning', text: `Hipótese sem verificação: ${evidenceCode(entry.number)} ${entry.title}`, target: { tab: 'evidencias' } })
  }
  if (!item.window.from || !item.window.to) {
    points.push({ id: 'window', level: 'missing', blocking: rules?.requireWindow, text: 'Falta a janela de tempo consultada.', target: { tab: '' } })
  }
  if (context && report.classification && !context.profile.classifications.includes(report.classification)) {
    points.push({ id: 'classification-profile', level: 'warning', blocking: true, text: `O perfil ${context.profile.name} não aceita esta classificação. Mude a decisão ou o perfil.`, target: { field: 'classification' } })
  }
  const waiting = item.entities.filter(({ status }) => status === 'suggested').length
  if (waiting > 0) {
    points.push({ id: 'entities', level: 'warning', text: waiting === 1 ? '1 entidade reconhecida aguarda sua revisão.' : `${waiting} entidades reconhecidas aguardam sua revisão.`, target: { tab: 'indicadores', view: 'entities' } })
  }
  const rows = item.evidence.reduce((total, { body }) => total + (body.format === 'records' ? body.dataset.rows.filter(({ review }) => review.length > 0).length : 0), 0)
  if (rows > 0) {
    points.push({ id: 'rows', level: 'warning', text: rows === 1 ? '1 linha importada pede revisão manual.' : `${rows} linhas importadas pedem revisão manual.`, target: { tab: 'evidencias', view: 'tables' } })
  }
  for (const [index, section] of (context?.sections ?? []).entries()) {
    const entry = context!.profile.sections[index]
    const title = sectionTitle(entry, report.language, report)
    if (!section.text.trim()) {
      points.push({ id: `section-${section.id}`, level: 'missing', text: `Relatório sem “${title}”.`, target: { field: section.id } })
    } else if (section.outdated) {
      points.push({ id: `outdated-${section.id}`, level: 'warning', text: `Os dados mudaram depois da sua edição em “${title}”.`, target: { field: section.id } })
    }
  }
  return points
}

export function closingSnapshot(item: Investigation, result: Evaluation = evaluate(item), context?: ReviewContext): ClosingSnapshot {
  return {
    engineVersion: result.engineVersion,
    playbook: `${getPlaybook(item.run.playbookId).title} ${item.run.playbookVersion}`,
    policy: result.escalation.policy,
    suggestion: result.classification.suggestion,
    impact: result.impact.level,
    escalation: result.escalation.suggestion,
    rules: [...result.classification.rules, ...result.impact.rules, ...result.escalation.rules].map((rule) => rule.id),
    pending: reviewCase(item, result, context).map((point) => point.text),
  }
}

