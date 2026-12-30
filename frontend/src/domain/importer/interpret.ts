import { parseStamp } from '../timestamps'
import type { Dataset, DatasetColumn, DatasetRow, ImportFormat, TableTemplateId } from '../types'
import { detectFormat, getParser, LIMITS } from './parsers'
import { columnFor, getTableTemplate, guessTemplate } from './templates'

export interface ImportPreview {
  dataset: Dataset
  /** Nome na fonte de cada coluna, para conferir a correspondência. */
  sources: Record<string, string[]>
  warnings: string[]
}

/** Recusa o que não é texto ou passa do limite, antes de interpretar. */
export function checkInput(text: string): string | null {
  if (!text.trim()) return 'Cole ou escolha um conteúdo.'
  if (text.length > LIMITS.characters) return 'O conteúdo passa de 2 milhões de caracteres. Exporte um período menor.'
  if (text.includes('\u0000')) return 'O arquivo parece binário. Só texto é aceito.'
  return null
}

/**
 * Transforma o texto em tabela. Função pura e previsível: o mesmo texto sempre dá o mesmo resultado.
 * Nada é preenchido: um campo ausente fica vazio.
 */
export function interpret(
  text: string,
  options: { format?: ImportFormat; template?: TableTemplateId; mapping?: Record<string, string> } = {},
): ImportPreview {
  const format = options.format ?? detectFormat(text)
  const parser = getParser(format)
  const warnings: string[] = []
  let result
  try {
    result = parser.parse(text)
  } catch {
    result = { records: [], warnings: ['O conteúdo não é válido neste formato e ficou como texto.'] }
  }
  warnings.push(...result.warnings)
  let records = result.records
  if (records.length > LIMITS.rows) {
    warnings.push(`Só as primeiras ${LIMITS.rows} de ${records.length} linhas entram na tabela. O original fica inteiro.`)
    records = records.slice(0, LIMITS.rows)
  }
  const names = [...new Set(records.flatMap((record) => record.fields.map(({ name }) => name)))]
  const template = options.template ?? guessTemplate(names)
  const base = getTableTemplate(template).columns

  const columns: DatasetColumn[] = base.map((column) => ({ ...column }))
  const sources: Record<string, string[]> = {}
  const target = new Map<string, string>()
  let extra = 0
  for (const name of names) {
    const chosen = options.mapping?.[name]
    const guess = chosen === undefined ? columnFor(template, name) : chosen
    const taken = guess && [...target.values()].includes(guess) && !chosen
    let id = guess && !taken && columns.some((column) => column.id === guess) ? guess : ''
    if (!id && guess && !taken && template === 'generic') {
      id = guess
      columns.push({ id, label: name })
    }
    if (!id) {
      if (columns.length >= LIMITS.columns) {
        warnings.push(`O campo ${name} passa do limite de colunas. Ele continua no original.`)
        continue
      }
      id = `x${++extra}`
      columns.push({ id, label: name.slice(0, 120) })
    }
    target.set(name, id)
    ;(sources[id] ??= []).push(name)
  }

  const rows: DatasetRow[] = records.map((record, index) => {
    const cells: Record<string, string> = {}
    const review = [...record.review]
    for (const { name, value } of record.fields) {
      const id = target.get(name)
      if (!id || value.trim() === '') continue
      if (cells[id] !== undefined) {
        // Dois valores para a mesma coluna: os dois ficam visíveis.
        if (cells[id] !== value) cells[id] = `${cells[id]}, ${value}`
        continue
      }
      if (value.length > LIMITS.cell) review.push(`O campo ${name} foi encurtado na tabela. O original está inteiro.`)
      cells[id] = value.slice(0, LIMITS.cell)
    }
    if (cells.time && !parseStamp(cells.time)) {
      review.push(`Horário mantido como está, sem interpretação: ${cells.time.slice(0, 60)}`)
    }
    return { id: `r${index + 1}`, cells, raw: record.raw.slice(0, LIMITS.characters), edited: {}, review, links: [] }
  })
  if (format !== 'text' && rows.length === 0) warnings.push('Nenhum registro foi reconhecido neste formato.')
  return {
    dataset: { template, format, parser: `${parser.format}@${parser.version}`, raw: text, columns, rows },
    sources,
    warnings,
  }
}

/** Colunas que aparecem de fato, para não mostrar um cabeçalho inteiro vazio. */
export const usedColumns = (dataset: Dataset) =>
  dataset.columns.filter((column) => dataset.rows.some((row) => row.cells[column.id]))
