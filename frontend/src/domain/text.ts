import type { FreeTable, IndicatorType, Investigation, RichDoc } from './types'

/** Deixa o indicador inofensivo para exibir e colar. */
export function defang(value: string, type: IndicatorType): string {
  if (type === 'hash') return value
  if (type === 'email') return value.replace('@', '[@]').replaceAll('.', '[.]')
  const url = /^([a-z]+):\/\/([^/?#]*)(.*)$/is.exec(value)
  if (!url) return value.replaceAll('.', '[.]')
  return `${url[1].replace(/^http/i, 'hxxp')}://${url[2].replaceAll('.', '[.]')}${url[3]}`
}

/** Desfaz o desarme usual, para guardar cada indicador de uma forma só. */
export const refang = (value: string) =>
  value
    .trim()
    .replace(/^hxxp/i, 'http')
    .replace(/[[({](?:\.|dot)[\])}]/gi, '.')
    .replace(/[[({](?:@|at)[\])}]/gi, '@')
    .replaceAll('[:]', ':')
    .replaceAll('[://]', '://')

const DECEPTIVE =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

/** Mostra caracteres invisíveis ou que invertem o texto de um log. */
export const visible = (text: string) =>
  text.replace(
    DECEPTIVE,
    (char) => `⟨U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`,
  )

/** Forma de comparação para pesquisas: sem acentos nem caixa. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export const matches = (query: string, ...fields: string[]) => {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const haystack = fold(fields.join(' \n '))
  return words.every((word) => haystack.includes(word))
}

export function docToText(doc: RichDoc): string {
  if (doc.text) return doc.text
  if (doc.type === 'hardBreak') return '\n'
  const inner = (doc.content ?? []).map(docToText).join('')
  if (doc.type === 'tableCell' || doc.type === 'tableHeader') return `${inner.trim()} `
  return ['paragraph', 'heading', 'codeBlock', 'tableRow'].includes(doc.type ?? '')
    ? `${inner}\n`
    : inner
}

/** Lê uma planilha ou CSV colado: tabulação, ponto e vírgula ou vírgula. */
export function parseTable(text: string): FreeTable | null {
  const lines = text.trim().split(/\r?\n/)
  const separator = ['\t', ';', ','].find((mark) => lines[0].includes(mark))
  if (!separator || lines.length < 2) return null
  const cells = lines.map((line) => line.split(separator).map((cell) => cell.trim()))
  const width = Math.max(...cells.map((row) => row.length))
  const [columns, ...rows] = cells.map((row) => [
    ...row,
    ...Array<string>(width - row.length).fill(''),
  ])
  return { columns, rows }
}

export const evidenceText = (evidence: Investigation['evidence'][number]) => {
  const { body } = evidence
  switch (body.format) {
    case 'network':
      return body.records
        .map(({ extra, links: _links, ...record }) => [...Object.values(record), ...Object.values(extra ?? {})].join(' ')).join('\n')
    case 'table':
      return [body.table.columns, ...body.table.rows].map((row) => row.join(' ')).join('\n')
    case 'records':
      // Uma célula corrigida também conta, mas o original nunca some.
      return [body.dataset.raw, ...body.dataset.rows.flatMap((row) => Object.keys(row.edited).map((id) => row.cells[id] ?? ''))].join('\n')
    default:
      return body.text
  }
}
