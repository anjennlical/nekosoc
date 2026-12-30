import type { Investigation, Report, SectionId } from './types'

/** Seções existentes, na ordem usada para criar um relatório vazio. */
const EMPTY: SectionId[] = [
  'time', 'entities', 'classificationReason', 'escalationReason', 'remediation', 'attackIndicators', 'limitations',
  'executiveSummary', 'alertDetails', 'scope', 'timeline', 'findings', 'impact', 'references',
]

export const emptySections = () => Object.fromEntries(EMPTY.map((id) => [id, ''])) as Record<SectionId, string>

export const newReport = (): Report => ({
  classification: '',
  escalation: '',
  language: 'pt',
  profileId: 'tryhackme',
  policyId: 'lab',
  sections: { pt: emptySections(), en: emptySections() },
  generated: { pt: {}, en: {} },
  evidenceIds: [],
  finalizedAt: null,
  snapshot: null,
})

export type ReportField = 'classification' | 'escalation' | SectionId

export const evidenceCode = (number: number) => `E-${String(number).padStart(2, '0')}`

export type DecisionKind = 'classification' | 'escalation'

/** Registro da decisão que está valendo. */
export const currentDecision = (item: Investigation, kind: DecisionKind) =>
  item.decisions.findLast((entry) => entry.kind === kind && entry.value === item.report[kind])
