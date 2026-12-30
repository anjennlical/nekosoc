import { evidenceCode } from '../report'
import { defang } from '../text'
import { buildTimeline } from '../timeline'
import type { Investigation, Language, SectionId, Shift, WorkspaceData } from '../types'
import { DECISION, ENTITY_TYPE, REPUTATION_PHRASE, say, SEVERITY_PHRASE, type Phrase } from './phrases'
import { SECTION_LIBRARY, sectionTitle } from './profiles'
import { reportSections, type ReportOptions } from './state'

export type Block =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; columns: string[]; rows: string[][] }

/** Relatório pronto para sair. Markdown, texto e PDF partem deste mesmo objeto. */
export interface ReportDocument {
  title: string
  subtitle: string
  language: Language
  draft: boolean
  meta: [string, string][]
  sections: { title: string; blocks: Block[] }[]
  footer: string
}

export const REPORT_WORDS = {
  title: say('Relatório de caso', 'Case Report'),
  alert: say('Alerta', 'Alert'),
  severity: say('Severidade', 'Severity'),
  classification: say('Classificação', 'Classification'),
  escalation: say('Precisa de escalonamento', 'Escalation required'),
  profile: say('Modelo', 'Template'),
  finalized: say('Finalizado em', 'Finalized on'),
  pending: say('Não confirmado', 'Not confirmed'),
  empty: say('Não preenchido.', 'Not provided.'),
  draft: say('RASCUNHO', 'DRAFT'),
} satisfies Record<string, Phrase>

const stamp = (iso: string, language: Language) => {
  const text = `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
  return language === 'pt' ? `${iso.slice(0, 10).split('-').reverse().join('/')} ${iso.slice(11, 16)} UTC` : text
}

export const isDraft = ({ report }: Investigation) => !report.finalizedAt || !report.classification || !report.escalation

/** Tabela no lugar da lista, só quando o texto é o automático: uma edição sua sempre prevalece. */
function tableFor(item: Investigation, id: SectionId, language: Language, options: ReportOptions): Block | null {
  const safe = (value: string, type: Parameters<typeof defang>[1]) => (options.profile.defang ? defang(value, type) : value)
  if (id === 'attackIndicators') {
    const rows = item.indicators
      .filter(({ reputation }) => reputation === 'malicious' || reputation === 'suspicious')
      .map((entry) => [ENTITY_TYPE[entry.type][language], safe(entry.value, entry.type), REPUTATION_PHRASE[entry.reputation][language], entry.source])
    return { type: 'table', columns: language === 'pt' ? ['Tipo', 'Valor', 'Reputação', 'Fonte'] : ['Type', 'Value', 'Reputation', 'Source'], rows }
  }
  if (id === 'references') {
    const rows = item.evidence.map((entry) => [evidenceCode(entry.number), entry.title, entry.source, entry.observedAt.replace('T', ' ')])
    return { type: 'table', columns: language === 'pt' ? ['Código', 'Evidência', 'Fonte', 'Horário na fonte'] : ['Code', 'Evidence', 'Source', 'Source time'], rows }
  }
  return null
}

export function buildDocument(item: Investigation, language: Language, options: ReportOptions): ReportDocument {
  const { report } = item
  const word = (key: keyof typeof REPORT_WORDS) => REPORT_WORDS[key][language]
  const states = reportSections(item, language, options)
  return {
    title: `${word('title')}: ${item.alertId}`,
    subtitle: item.title,
    language,
    draft: isDraft(item),
    meta: [
      [word('alert'), item.alertId],
      [word('severity'), SEVERITY_PHRASE[item.severity][language]],
      [word('classification'), report.classification ? DECISION[report.classification][language] : word('pending')],
      [word('escalation'), report.escalation ? DECISION[report.escalation][language] : word('pending')],
      ...(report.finalizedAt ? [[word('finalized'), stamp(report.finalizedAt, language)] as [string, string]] : []),
      [word('profile'), `${options.profile.name} ${options.profile.version}`],
    ],
    sections: options.profile.sections.map((entry, index) => {
      const { text, manual } = states[index]
      const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
      const table = manual || lines.length === 0 ? null : tableFor(item, entry.id, language, options)
      const blocks: Block[] =
        lines.length === 0
          ? [{ type: 'paragraph', text: word('empty') }]
          : table
            ? [table]
            : SECTION_LIBRARY[entry.id].layout === 'list' && lines.length > 1
              ? [{ type: 'list', items: lines.map((line) => line.replace(/^[-*•]\s+/, '')) }]
              : lines.map((line) => ({ type: 'paragraph', text: line }))
      return { title: sectionTitle(entry, language, report), blocks }
    }),
    footer: `${item.alertId}, ${options.profile.name} ${options.profile.version}, NekoSOC`,
  }
}

// --- Texto e Markdown ---------------------------------------------------------------------------------------

export function toText(document: ReportDocument): string {
  const block = (entry: Block) =>
    entry.type === 'paragraph'
      ? entry.text
      : entry.type === 'list'
        ? entry.items.map((line) => `- ${line}`).join('\n')
        : [entry.columns, ...entry.rows].map((row) => row.join(' | ')).join('\n')
  return [
    document.draft ? `[${REPORT_WORDS.draft[document.language]}]\n${document.title}` : document.title,
    document.subtitle,
    '',
    ...document.meta.map(([label, value]) => `${label}: ${value}`),
    ...document.sections.map((section) => `\n${section.title}\n${section.blocks.map(block).join('\n')}`),
    '',
  ].join('\n')
}

/** Escapa o que o Markdown ou o HTML embutido nele interpretariam. */
export const escapeMarkdown = (text: string) =>
  text
    .replace(/[\\`*_{}[\]<>|#~]/g, (char) => `\\${char}`)
    .replace(/&/g, '&amp;')
    .replace(/^(\s*)([-+]|\d+[.)])(\s)/gm, (_all, space: string, mark: string, gap: string) => `${space}\\${mark}${gap}`)
    // Alguns leitores transformam endereços soltos em link.
    .replace(/(https?):\/\//gi, '$1&#58;//')
    .replace(/\bwww\./gi, 'www&#46;')
    .replaceAll('@', '&#64;')

export function toMarkdown(document: ReportDocument): string {
  const safe = escapeMarkdown
  const cell = (text: string) => safe(text).replace(/\r?\n/g, ' ')
  const block = (entry: Block) =>
    entry.type === 'paragraph'
      ? safe(entry.text)
      : entry.type === 'list'
        ? entry.items.map((line) => `- ${safe(line)}`).join('\n')
        : [
            `| ${entry.columns.map(cell).join(' | ')} |`,
            `| ${entry.columns.map(() => '---').join(' | ')} |`,
            ...entry.rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
          ].join('\n')
  return [
    `# ${cell(document.title)}`,
    ...(document.draft ? [`**${REPORT_WORDS.draft[document.language]}**`] : []),
    safe(document.subtitle),
    document.meta.map(([label, value]) => `- **${label}:** ${cell(value)}`).join('\n'),
    ...document.sections.flatMap((section) => [`## ${cell(section.title)}`, ...section.blocks.map(block)]),
    '',
  ].join('\n\n')
}

/** Dados estruturados do relatório, com a origem de cada trecho. */
export function toStructured(item: Investigation, options: ReportOptions) {
  const versions = (language: Language) =>
    reportSections(item, language, options).map((state, index) => ({
      id: state.id,
      title: sectionTitle(options.profile.sections[index], language, item.report),
      text: state.text,
      origin: state.manual ? 'manual' : 'automatic',
      templateVersion: state.automatic.templateVersion,
      trace: state.manual ? [] : state.automatic.trace,
    }))
  return {
    format: 'nekosoc-report',
    version: 1,
    alertId: item.alertId,
    title: item.title,
    draft: isDraft(item),
    severity: item.severity,
    classification: item.report.classification || null,
    escalation: item.report.escalation || null,
    finalizedAt: item.report.finalizedAt,
    profile: { id: options.profile.id, version: options.profile.version, policyId: options.profile.policyId },
    sections: { pt: versions('pt'), en: versions('en') },
    indicators: item.indicators.map(({ type, value, reputation, source }) => ({ type, value, reputation, source })),
    timeline: buildTimeline(item, options).map(({ at, timezone, utc, title, description, kind, source, evidenceIds }) => ({
      at, timezone, utc, title, description, kind, source, evidence: evidenceIds,
    })),
    evidence: item.evidence.map(({ id, number, title, kind, source, verification, observedAt }) => ({
      id, code: evidenceCode(number), title, kind, source, verification, observedAt,
    })),
  }
}

/** Resumo de um turno, para guardar ou passar adiante. */
export function shiftToMarkdown(shift: Shift, data: WorkspaceData): string {
  const safe = escapeMarkdown
  const name = (id: string) => {
    const item = data.cases.find((entry) => entry.id === id)
    return item ? `${item.alertId} ${item.title}` : 'Investigação excluída'
  }
  const local = (iso: string) => {
    const date = new Date(iso)
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', ' ')
  }
  const done = shift.closing?.done ?? shift.caseIds.filter((id) => data.cases.find((entry) => entry.id === id)?.status === 'closed')
  const pending = shift.closing?.pending ?? shift.caseIds.filter((id) => !done.includes(id))
  const list = (title: string, lines: string[]) => (lines.length ? [`## ${title}`, lines.map((line) => `- ${safe(line)}`).join('\n')] : [])
  return [
    `# ${safe(shift.title)}`,
    `Início: ${local(shift.startedAt)}\\\nFim: ${shift.endedAt ? local(shift.endedAt) : 'em andamento'}`,
    ...list('Casos concluídos', done.map(name)),
    ...list('Casos pendentes', pending.map(name)),
    ...list('Atividades', shift.activities.map(({ at, text }) => `${local(at)}: ${text}`)),
    ...(shift.notes.trim() ? ['## Observações', safe(shift.notes)] : []),
    ...(shift.handoff.trim() ? ['## Pendências para o próximo turno', safe(shift.handoff)] : []),
    '',
  ].join('\n\n')
}
