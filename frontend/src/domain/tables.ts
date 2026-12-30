import { analyzeEntity } from './entities/analyze'
import { getTableTemplate } from './importer/templates'
import { NETWORK_COLUMNS } from './labels'
import { evidenceCode } from './report'
import { parseStamp } from './timestamps'
import { matches, refang } from './text'
import type { Evidence, Investigation, TableTemplateId } from './types'

/** Uma linha de qualquer evidência tabular, com o caminho de volta até ela. */
export interface TableRow {
  key: string
  evidenceId: string
  code: string
  /** Id da linha no conjunto importado, ou a posição em um registro de rede. */
  rowId: string
  cells: Record<string, string>
  edited: Record<string, string>
  review: string[]
  links: string[]
  raw: string
  /** Código das linhas iguais a esta. */
  duplicates: string[]
}

export interface SmartTable {
  template: TableTemplateId
  columns: { id: string; label: string; extra: boolean }[]
  rows: TableRow[]
}

const NETWORK_FIELD: Record<string, string> = { timestamp: 'time' }
export const networkKey = (column: string) => (column === 'time' ? 'timestamp' : column)

function rowsOf(evidence: Evidence): { template: TableTemplateId; columns: { id: string; label: string }[]; rows: TableRow[] } | null {
  const base = { evidenceId: evidence.id, code: evidenceCode(evidence.number), duplicates: [] }
  if (evidence.body.format === 'records') {
    const { template, columns, rows } = evidence.body.dataset
    // Colunas próprias de cada importação só se juntam quando têm o mesmo nome.
    const name = new Map(columns.map(({ id, label }) => [id, /^x\d+$/.test(id) ? `extra:${label}` : id]))
    return {
      template,
      columns: columns.map(({ id, label }) => ({ id: name.get(id)!, label })),
      rows: rows.map((row) => ({
        ...base,
        key: `${evidence.id}:${row.id}`,
        rowId: row.id,
        cells: Object.fromEntries(Object.entries(row.cells).map(([id, value]) => [name.get(id)!, value])),
        edited: Object.fromEntries(Object.entries(row.edited).map(([id, value]) => [name.get(id)!, value])),
        review: row.review,
        links: row.links,
        raw: row.raw,
      })),
    }
  }
  if (evidence.body.format !== 'network') return null
  const { records } = evidence.body
  const extra = [...new Set(records.flatMap((record) => Object.keys(record.extra ?? {})))]
  return {
    template: 'network',
    columns: extra.map((label) => ({ id: `extra:${label}`, label })),
    rows: records.map((record, index) => ({
      ...base,
      key: `${evidence.id}:${index}`,
      rowId: String(index),
      cells: {
        ...Object.fromEntries(NETWORK_COLUMNS.map(({ key }) => [NETWORK_FIELD[key] ?? key, record[key]])),
        ...Object.fromEntries(Object.entries(record.extra ?? {}).map(([label, value]) => [`extra:${label}`, value])),
      },
      edited: {},
      review: [],
      links: record.links ?? [],
      raw: NETWORK_COLUMNS.filter(({ key }) => record[key]).map(({ key, label }) => `${label}: ${record[key]}`).join('\n'),
    })),
  }
}

/** Forma de comparação: 10.0.0.5 e um horário escrito de outro jeito não viram linhas diferentes. */
const normal = (column: string, value: string) => {
  if (column === 'time') {
    const stamp = parseStamp(value)
    return stamp ? `${stamp.local}${stamp.offset}` : value.trim()
  }
  return analyzeEntity(value)?.value ?? refang(value).toLowerCase()
}

/** Reúne as evidências do caso em tabelas por assunto. */
export function buildTables(item: Investigation): SmartTable[] {
  const tables = new Map<TableTemplateId, SmartTable>()
  for (const evidence of item.evidence) {
    const part = rowsOf(evidence)
    if (!part || part.rows.length === 0) continue
    let table = tables.get(part.template)
    if (!table) {
      const columns = getTableTemplate(part.template).columns.map((column) => ({ ...column, extra: false }))
      table = { template: part.template, columns, rows: [] }
      tables.set(part.template, table)
    }
    for (const column of part.columns) {
      if (!table.columns.some(({ id }) => id === column.id)) table.columns.push({ ...column, extra: true })
    }
    table.rows.push(...part.rows)
  }
  for (const table of tables.values()) markDuplicates(table.rows)
  return [...tables.values()]
}

function markDuplicates(rows: TableRow[]) {
  const groups = new Map<string, TableRow[]>()
  for (const row of rows) {
    const filled = Object.entries(row.cells).filter(([, value]) => value.trim())
    if (filled.length === 0) continue
    const key = JSON.stringify(filled.map(([column, value]) => [column, normal(column, value)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    for (const row of group) row.duplicates = [...new Set(group.filter((other) => other !== row).map(({ code }) => code))]
  }
}

const byText = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

/** Vazios ficam sempre no fim, na ordem crescente e na decrescente. */
export function sortRows(rows: TableRow[], column: string, descending: boolean): TableRow[] {
  const value = (row: TableRow) => {
    const text = row.cells[column] ?? ''
    return column === 'time' ? (parseStamp(text)?.local ?? text) : text
  }
  return rows.toSorted((a, b) => {
    const [left, right] = [value(a), value(b)]
    if (!left || !right) return left ? -1 : right ? 1 : 0
    return byText.compare(left, right) * (descending ? -1 : 1)
  })
}

export function filterRows(rows: TableRow[], query: string, filters: Record<string, string>): TableRow[] {
  const active = Object.entries(filters).filter(([, value]) => value)
  return rows.filter(
    (row) =>
      active.every(([column, value]) => (row.cells[column] ?? '') === value) &&
      (!query.trim() || matches(refang(query), row.code, ...Object.values(row.cells))),
  )
}

/** Uma célula que começa com fórmula seria executada ao abrir o CSV em uma planilha. */
export const csvCell = (value: string) => {
  const safe = /^[=+@\t\r]|^-(?!\d+([.,]\d+)?$)/.test(value) ? `'${value}` : value
  return /[",;\r\n]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe
}

export const toCsv = (rows: string[][]) => `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`

export function tableToCsv(table: Pick<SmartTable, 'columns'>, rows: TableRow[]): string {
  return toCsv([
    ['Evidência', ...table.columns.map(({ label }) => label)],
    ...rows.map((row) => [row.code, ...table.columns.map(({ id }) => row.cells[id] ?? '')]),
  ])
}
