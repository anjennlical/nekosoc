import { evaluate, type Evaluation } from '../investigation-engine/evaluate'
import type { GeneratedSection, Investigation, Language, ReportProfile, SectionId } from '../types'
import { generateSection } from './compose'

export interface SectionState {
  id: SectionId
  /** Texto que vale agora. */
  text: string
  /** O que o compositor escreveria com os dados de agora. */
  automatic: GeneratedSection
  /** Você escreveu ou mudou este texto. Ele nunca é substituído sem confirmação. */
  manual: boolean
  /** Os dados do caso mudaram depois da sua edição. */
  outdated: boolean
}

export interface ReportOptions {
  profile: ReportProfile
  zone: number
  now: string
  result?: Evaluation
}

export const isManual = (item: Investigation, section: SectionId, language: Language) => {
  const text = item.report.sections[language][section] ?? ''
  const base = item.report.generated[language][section]
  return base ? text !== base.text : text.trim() !== ''
}

/**
 * Uma seção sem edição acompanha o caso: o texto é recomposto a cada mudança. Ao ser editada, ela
 * congela junto com a versão automática daquele momento. Finalizar congela todas.
 */
export function sectionState(item: Investigation, section: SectionId, language: Language, options: ReportOptions): SectionState {
  const { sections, generated, finalizedAt } = item.report
  const automatic = generateSection(
    item, section, language,
    { defang: options.profile.defang, zone: options.zone, result: options.result ?? evaluate(item) },
    options.now,
  )
  const manual = isManual(item, section, language)
  const base = generated[language][section]
  const frozen = finalizedAt !== null && base !== undefined
  return {
    id: section,
    text: manual || frozen ? (sections[language][section] ?? '') : automatic.text,
    automatic: frozen ? base : automatic,
    manual,
    outdated: manual && !frozen && base !== undefined && base.text !== automatic.text,
  }
}

export function reportSections(item: Investigation, language: Language, options: ReportOptions): SectionState[] {
  const result = options.result ?? evaluate(item)
  return options.profile.sections.map(({ id }) => sectionState(item, id, language, { ...options, result }))
}

export type Difference = { kind: 'same' | 'added' | 'removed'; text: string }

const MAX_WORDS = 2_500

/** Diferença por palavra entre duas versões. Textos muito longos são comparados por linha. */
export function compareTexts(before: string, after: string): Difference[] {
  const split = (text: string): string[] => text.match(/\n|[^\S\n]+|[^\s]+/g) ?? []
  let [a, b] = [split(before), split(after)]
  if (a.length > MAX_WORDS || b.length > MAX_WORDS) {
    ;[a, b] = [before.split(/(?<=\n)/), after.split(/(?<=\n)/)]
    if (a.length > MAX_WORDS || b.length > MAX_WORDS) return [{ kind: 'removed', text: before }, { kind: 'added', text: after }]
  }
  const width = b.length + 1
  const table = new Uint16Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }
  const parts: Difference[] = []
  const push = (kind: Difference['kind'], text: string) => {
    const last = parts.at(-1)
    if (last?.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push('same', a[i++])
      j++
    } else if (j >= b.length || (i < a.length && table[(i + 1) * width + j] >= table[i * width + j + 1])) push('removed', a[i++])
    else push('added', b[j++])
  }
  return parts
}
