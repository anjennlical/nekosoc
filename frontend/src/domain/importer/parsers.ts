import type { ImportFormat } from '../types'

export interface SourceField {
  name: string
  value: string
}
export interface SourceRecord {
  fields: SourceField[]
  /** Trecho original deste registro. */
  raw: string
  /** O que não foi interpretado. */
  review: string[]
}
export interface ParseResult {
  records: SourceRecord[]
  warnings: string[]
}
export interface Parser {
  format: ImportFormat
  title: string
  /** Muda quando a interpretação muda. Fica gravada na evidência. */
  version: string
  /** 0 a 1: quanto o texto se parece com este formato. */
  score: (text: string) => number
  parse: (text: string) => ParseResult
}

export const LIMITS = { characters: 2_000_000, rows: 5_000, columns: 150, cell: 50_000 }

const lines = (text: string) => text.split(/\r\n?|\n/)
const filled = (text: string) => lines(text).filter((line) => line.trim())

// --- JSON -----------------------------------------------------------------------------------

/** Mantém números grandes como estão escritos: um ID de 19 dígitos perderia os últimos. */
function readJson(text: string): unknown {
  return JSON.parse(text, function (this: unknown, _key: string, value: unknown, context?: { source?: string }) {
    return typeof value === 'number' ? (context?.source ?? String(value)) : value
  } as (key: string, value: unknown) => unknown)
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function flatten(value: unknown, path: string, fields: SourceField[], review: string[], depth = 0) {
  if (value === null) return
  if (isObject(value) && depth < 12) {
    for (const [key, inner] of Object.entries(value)) flatten(inner, path ? `${path}.${key}` : key, fields, review, depth + 1)
  } else if (Array.isArray(value) && value.every((entry) => !isObject(entry) && !Array.isArray(entry))) {
    if (value.length > 0) fields.push({ name: path, value: value.join(', ') })
  } else if (typeof value === 'object') {
    fields.push({ name: path, value: JSON.stringify(value) })
    review.push(`O campo ${path} traz uma estrutura aninhada e ficou como texto.`)
  } else {
    fields.push({ name: path || 'valor', value: String(value) })
  }
}

function fromObject(value: unknown, raw: string): SourceRecord {
  const fields: SourceField[] = []
  const review: string[] = []
  // Exportação do Splunk: cada linha traz o evento em "result". No Wazuh, em "_source".
  const inner = isObject(value)
    ? [value.result, value._source].find(isObject) ?? value
    : value
  flatten(inner, '', fields, review)
  return { fields, raw, review }
}

const jsonParser: Parser = {
  format: 'json',
  title: 'JSON',
  version: '1',
  score: (text) => {
    if (!/^\s*[[{]/.test(text)) return 0
    try {
      readJson(text)
      return 1
    } catch {
      return 0
    }
  },
  parse: (text) => {
    const data = readJson(text)
    const list = Array.isArray(data)
      ? data
      : isObject(data)
        ? ([data.results, data.events, data.hits, data.rows].find((entry) => Array.isArray(entry) && entry.some(isObject)) as unknown[] | undefined) ??
          (isObject(data.hits) && Array.isArray(data.hits.hits) ? data.hits.hits : [data])
        : [data]
    if (list.length === 1) return { records: [fromObject(list[0], text.trim())], warnings: [] }
    return { records: list.map((entry) => fromObject(entry, JSON.stringify(entry, null, 1))), warnings: [] }
  },
}

const ndjsonParser: Parser = {
  format: 'ndjson',
  title: 'JSON, um por linha',
  version: '1',
  score: (text) => {
    const list = filled(text)
    if (list.length < 2) return 0
    const objects = list.filter((line) => /^\s*\{.*\}\s*$/.test(line)).length
    return objects / list.length > 0.5 ? 0.95 : 0
  },
  parse: (text) => ({
    records: filled(text).map((line) => {
      try {
        return fromObject(readJson(line), line)
      } catch {
        return { fields: [], raw: line, review: ['Linha com JSON inválido, mantida como texto.'] }
      }
    }),
    warnings: [],
  }),
}

// --- Tabelas ----------------------------------------------------------------------------------

/** CSV com aspas, aspas duplicadas e quebras de linha dentro da célula. */
export function splitDelimited(text: string, mark: string): { rows: { cells: string[]; raw: string }[]; unclosed: boolean } {
  const rows: { cells: string[]; raw: string }[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let start = 0
  const endRow = (index: number) => {
    cells.push(cell)
    const raw = text.slice(start, index)
    if (raw.trim()) rows.push({ cells: cells.map((entry) => entry.trim()), raw })
    cells = []
    cell = ''
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[index + 1] === '"') {
        cell += '"'
        index++
      } else quoted = false
    } else if (char === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (char === mark) {
      cells.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      endRow(index)
      if (char === '\r' && text[index + 1] === '\n') index++
      start = index + 1
    } else cell += char
  }
  endRow(text.length)
  return { rows, unclosed: quoted }
}

function tabular(rows: { cells: string[]; raw: string }[], unclosed = false): ParseResult {
  if (rows.length === 0) return { records: [], warnings: [] }
  const [head, ...body] = rows
  const warnings = unclosed ? ['Há aspas sem fechamento. Confira as últimas linhas.'] : []
  const names = head.cells.map((name, index) => name || `Coluna ${index + 1}`)
  return {
    records: body.map(({ cells, raw }) => {
      const review: string[] = []
      if (cells.length !== names.length) {
        review.push(`A linha tem ${cells.length} valores para ${names.length} colunas.`)
      }
      const fields = cells
        .map((value, index) => ({ name: names[index] ?? `Valor extra ${index - names.length + 1}`, value }))
        .filter(({ value }) => value !== '')
      return { fields, raw, review }
    }),
    warnings,
  }
}

const delimited = (format: ImportFormat, title: string, marks: string[]): Parser => {
  const best = (text: string) => {
    const sample = lines(text).slice(0, 30).join('\n')
    let found = { mark: '', score: 0 }
    for (const mark of marks) {
      const { rows } = splitDelimited(sample, mark)
      const width = rows[0]?.cells.length ?? 0
      if (rows.length < 2 || width < 2) continue
      // Um cabeçalho tem nomes curtos, sem repetição e sem pares chave=valor.
      const head = rows[0].cells
      if (new Set(head).size !== head.length || head.some((name) => name.length > 60 || /[=<>{}]/.test(name))) continue
      const same = rows.filter(({ cells }) => cells.length === width).length / rows.length
      const score = same * (mark === ',' ? 0.85 : 0.9)
      if (score > found.score) found = { mark, score }
    }
    return found
  }
  return {
    format,
    title,
    version: '1',
    score: (text) => best(text).score,
    parse: (text) => {
      const { rows, unclosed } = splitDelimited(text, best(text).mark || marks[0])
      return tabular(rows, unclosed)
    },
  }
}

const tableParser: Parser = {
  format: 'table',
  title: 'Tabela de texto',
  version: '1',
  score: (text) => {
    const list = filled(text)
    if (list.length < 2) return 0
    if (list.every((line) => line.trim().startsWith('|'))) return 0.95
    const widths = list.map((line) => line.trim().split(/ {2,}/).length)
    return widths[0] >= 3 && widths.filter((width) => width === widths[0]).length / widths.length > 0.8 ? 0.7 : 0
  },
  parse: (text) => {
    const list = filled(text)
    const pipes = list.every((line) => line.trim().startsWith('|'))
    const rows = list
      .filter((line) => !/^[\s|:+-]+$/.test(line))
      .map((line) => ({
        raw: line,
        cells: pipes
          ? line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
          : line.trim().split(/ {2,}/),
      }))
    return tabular(rows)
  },
}

// --- Pares e cabeçalhos -------------------------------------------------------------------------

const PAIR = /(^|[\s,;|[({])([A-Za-z_@][\w.@-]{0,80})=(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|((?:(?![,;|][A-Za-z_@][\w.@-]*=)[^\s"])*))/g

/** Pares de uma linha. Parâmetros de URL não contam, porque vêm depois de ? ou &. */
function pairsOf(line: string) {
  const fields: SourceField[] = []
  let rest = line
  for (const match of line.matchAll(PAIR)) {
    const value = match[3] !== undefined ? match[3].replace(/\\(["\\])/g, '$1') : (match[4] ?? (match[5] ?? '').replace(/[,;|]+$/, ''))
    fields.push({ name: match[2], value })
    rest = rest.replace(match[0].slice(match[1].length), ' ')
  }
  return { fields, rest: rest.replace(/[\s,;|]+/g, ' ').trim() }
}

const kvParser: Parser = {
  format: 'kv',
  title: 'Pares chave=valor',
  version: '1',
  score: (text) => {
    const list = filled(text)
    if (list.length === 0) return 0
    const matched = list.filter((line) => pairsOf(line).fields.length > 0).length
    return matched / list.length >= 0.5 ? 0.8 : matched > 0 ? 0.4 : 0
  },
  parse: (text) => {
    const records: SourceRecord[] = []
    // Um campo por linha, como no exemplo do SIEM, forma um registro só até repetir um nome.
    let open: SourceRecord | null = null
    for (const line of lines(text)) {
      if (!line.trim()) {
        open = null
        continue
      }
      const { fields, rest } = pairsOf(line)
      if (fields.length === 1 && !rest) {
        if (!open || open.fields.some(({ name }) => name === fields[0].name)) {
          open = { fields: [], raw: '', review: [] }
          records.push(open)
        }
        open.fields.push(fields[0])
        open.raw += `${open.raw && '\n'}${line}`
        continue
      }
      open = null
      const review: string[] = []
      if (fields.length === 0) review.push('Nenhum campo reconhecido nesta linha.')
      else if (rest) {
        // Data no início da linha, como no syslog, é um horário e não sobra.
        const stamp = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}\S*|\w{3} {1,2}\d{1,2} \d{2}:\d{2}:\d{2})(?=\s|$)/.exec(rest)
        const known = fields.some(({ name }) => /^(_?time|timestamp|date|datetime)$/i.test(name))
        if (stamp && !known) fields.unshift({ name: 'timestamp', value: stamp[1] })
        const left = stamp && !known ? rest.slice(stamp[1].length).trim() : rest
        if (left) fields.push({ name: 'Texto sem campo', value: left })
      }
      const seen = new Set<string>()
      for (const field of fields) {
        if (seen.has(field.name)) review.push(`O campo ${field.name} aparece mais de uma vez.`)
        seen.add(field.name)
      }
      records.push({ fields, raw: line, review })
    }
    return { records, warnings: [] }
  },
}

const HEADER = /^\s*([\p{L}_][\p{L}\p{N} _./-]{0,40}?)\s*:\s+(\S.*)$/u

const headersParser: Parser = {
  format: 'headers',
  title: 'Campos "Nome: valor"',
  version: '1',
  score: (text) => {
    const list = filled(text)
    const matched = list.filter((line) => HEADER.test(line)).length
    return matched >= 2 && matched / list.length >= 0.3 ? 0.6 : 0
  },
  parse: (text) => {
    const fields: SourceField[] = []
    const review: string[] = []
    const rest: string[] = []
    let body = false
    for (const line of lines(text)) {
      const match = body ? null : HEADER.exec(line)
      if (match) fields.push({ name: match[1], value: match[2].trim() })
      else if (!line.trim()) {
        // Em um e-mail, a linha em branco separa os cabeçalhos do corpo.
        if (fields.length > 0 && /^(from|to|subject|de|para|assunto|remetente)$/i.test(fields[0].name)) body = true
      } else rest.push(line)
    }
    if (rest.length > 0) fields.push({ name: 'Texto sem campo', value: rest.join('\n') })
    const names = fields.map(({ name }) => name)
    for (const name of new Set(names.filter((entry, index) => names.indexOf(entry) !== index))) {
      review.push(`O campo ${name} aparece mais de uma vez.`)
    }
    return { records: [{ fields, raw: text.trim(), review }], warnings: [] }
  },
}

const textParser: Parser = {
  format: 'text',
  title: 'Texto livre',
  version: '1',
  score: () => 0.1,
  parse: () => ({ records: [], warnings: [] }),
}

/** Para reconhecer um formato novo, acrescente um item aqui. */
export const PARSERS: Parser[] = [
  jsonParser,
  ndjsonParser,
  delimited('tsv', 'TSV ou colado de planilha', ['\t']),
  delimited('csv', 'CSV', [',', ';']),
  tableParser,
  kvParser,
  headersParser,
  textParser,
]

export const getParser = (format: ImportFormat) => PARSERS.find((parser) => parser.format === format)!

/** O formato mais provável. Empates ficam com o primeiro da lista. */
export function detectFormat(text: string): ImportFormat {
  let best: { format: ImportFormat; score: number } = { format: 'text', score: 0 }
  for (const parser of PARSERS) {
    const score = parser.score(text)
    if (score > best.score) best = { format: parser.format, score }
  }
  return best.format
}
