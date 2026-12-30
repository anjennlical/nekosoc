import { ArrowDown, ArrowUp, Check, Columns3, Copy, CopyCheck, Download, Eye, Link2, Pencil, TriangleAlert, X } from 'lucide-react'
import { Fragment, useMemo, useState, type FormEvent } from 'react'
import { addColumn, editCell, linkRows, reviewRows, type RowRef } from '../../data/actions'
import { fileName, saveFile } from '../../data/files'
import { getTableTemplate } from '../../domain/importer/templates'
import { evidenceCode } from '../../domain/report'
import { buildTables, filterRows, sortRows, tableToCsv, type SmartTable, type TableRow } from '../../domain/tables'
import { visible } from '../../domain/text'
import type { Investigation, TableTemplateId } from '../../domain/types'
import { Button, Empty, IconButton, SearchField, Segmented, Tag, ui } from '../../ui'
import { ActionTag } from '../../ui/tags'
import { copyText, notify } from '../../ui/toasts'
import styles from './tables.module.css'

const PAGE = 50

/** Todas as evidências tabulares do caso, reunidas por assunto. */
export function SmartTables({ item }: { item: Investigation }) {
  const tables = useMemo(() => buildTables(item), [item.evidence])
  const [chosen, setChosen] = useState<TableTemplateId>()
  const table = tables.find(({ template }) => template === chosen) ?? tables[0]
  if (!table) {
    return (
      <Empty mood="idle" title="Nenhuma tabela ainda">
        Importe um log, um CSV ou uma tabela do SIEM. As linhas aparecem aqui, separadas por assunto.
      </Empty>
    )
  }
  return (
    <div className={styles.tables} data-tour="tables">
      {tables.length > 1 && (
        <Segmented
          label="Tabela"
          value={table.template}
          onChange={setChosen}
          options={tables.map(({ template, rows }) => ({ value: template, label: `${getTableTemplate(template).title} (${rows.length})` }))}
        />
      )}
      <SmartTableView key={table.template} item={item} table={table} />
    </div>
  )
}

function SmartTableView({ item, table }: { item: Investigation; table: SmartTable }) {
  const [query, setQuery] = useState('')
  const [column, setColumn] = useState('')
  const [value, setValue] = useState('')
  const [sort, setSort] = useState<{ column: string; descending: boolean }>()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string>()
  const [shown, setShown] = useState(PAGE)

  const title = getTableTemplate(table.template).title
  const columns = table.columns
  const values = useMemo(
    () => (column ? [...new Set(table.rows.map((row) => row.cells[column]).filter(Boolean))].sort().slice(0, 300) : []),
    [table, column],
  )
  const found = useMemo(() => {
    const rows = filterRows(table.rows, query, column && value ? { [column]: value } : {})
    return sort ? sortRows(rows, sort.column, sort.descending) : rows
  }, [table, query, column, value, sort])
  const chosen = table.rows.filter((row) => selected.has(row.key))
  const refs = (rows: TableRow[]): RowRef[] => rows.map(({ evidenceId, rowId }) => ({ evidenceId, rowId }))
  const filtering = query.trim() !== '' || value !== ''

  function toggle(key: string) {
    const next = new Set(selected)
    if (!next.delete(key)) next.add(key)
    setSelected(next)
  }

  function exportCsv() {
    const rows = chosen.length > 0 ? sort ? sortRows(chosen, sort.column, sort.descending) : chosen : found
    saveFile(`${fileName(item.alertId, title)}.csv`, tableToCsv(table, rows), 'text/csv')
    notify(rows.length === 1 ? '1 linha exportada.' : `${rows.length} linhas exportadas.`)
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const label = String(new FormData(event.currentTarget).get('label')).trim()
    if (!label) return
    if (columns.some((entry) => entry.label.toLowerCase() === label.toLowerCase())) {
      return notify('Já existe uma coluna com esse nome.', { tone: 'error' })
    }
    addColumn(item.id, [...new Set(table.rows.map(({ evidenceId }) => evidenceId))], label)
    setAdding(false)
    setEditing(true)
  }

  return (
    <section aria-label={title}>
      <div className={styles.bar}>
        <SearchField label="Pesquisar na tabela" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select
          className={ui.input}
          aria-label="Filtrar pela coluna"
          value={column}
          onChange={(event) => {
            setColumn(event.target.value)
            setValue('')
          }}
        >
          <option value="">Filtrar por coluna</option>
          {columns.map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
        {column && (
          <select className={ui.input} aria-label="Valor do filtro" value={value} onChange={(event) => setValue(event.target.value)}>
            <option value="">Qualquer valor</option>
            {values.map((entry) => (
              <option key={entry} value={entry}>{visible(entry).slice(0, 80)}</option>
            ))}
          </select>
        )}
        <span className={styles.tools}>
          <Button variant="quiet" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? <Check aria-hidden="true" /> : <Pencil aria-hidden="true" />}
            {editing ? 'Concluir edição' : 'Editar'}
          </Button>
          <Button variant="quiet" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            <Columns3 aria-hidden="true" /> Coluna
          </Button>
          <Button variant="quiet" onClick={exportCsv}>
            <Download aria-hidden="true" /> CSV
          </Button>
        </span>
      </div>
      {adding && (
        <form className={styles.newColumn} onSubmit={create}>
          <input className={ui.input} name="label" aria-label="Nome da coluna" placeholder="Nome da coluna" maxLength={80} autoFocus />
          <Button type="submit" variant="primary">Criar coluna</Button>
          <Button onClick={() => setAdding(false)}>Cancelar</Button>
        </form>
      )}
      {chosen.length > 0 && (
        <div className={styles.selection} role="group" aria-label="Linhas selecionadas">
          <strong>{chosen.length === 1 ? '1 linha' : `${chosen.length} linhas`}</strong>
          <select
            className={ui.input}
            aria-label="Associar a uma evidência"
            value=""
            onChange={(event) => {
              const target = event.target.value
              if (!target) return
              linkRows(item.id, refs(chosen), target, true)
              notify('Linhas associadas.')
            }}
          >
            <option value="">Associar a uma evidência</option>
            {item.evidence.map((evidence) => (
              <option key={evidence.id} value={evidence.id}>
                {evidenceCode(evidence.number)} {evidence.title}
              </option>
            ))}
          </select>
          {chosen.some((row) => row.review.length > 0) && (
            <Button variant="quiet" onClick={() => reviewRows(item.id, refs(chosen))}>
              <CopyCheck aria-hidden="true" /> Marcar como conferidas
            </Button>
          )}
          <Button variant="quiet" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
        </div>
      )}
      {found.length === 0 ? (
        <Empty
          mood="searching"
          title={filtering ? 'Nenhuma linha com esse filtro' : 'Tabela vazia'}
          action={filtering && <Button onClick={() => { setQuery(''); setColumn(''); setValue('') }}>Limpar filtros</Button>}
        >
          A pesquisa olha todas as colunas, inclusive os códigos das evidências.
        </Empty>
      ) : (
        <div className={ui.tableScroll} tabIndex={0} role="group" aria-label={`Tabela ${title}`}>
          <table className={`${ui.table} ${editing ? ui.editable : ''} ${styles.table}`}>
            <thead>
              <tr>
                <th className={styles.check}>
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas as linhas filtradas"
                    checked={found.every((row) => selected.has(row.key))}
                    onChange={(event) => setSelected(event.target.checked ? new Set(found.map(({ key }) => key)) : new Set())}
                  />
                </th>
                <th scope="col">Evidência</th>
                {columns.map(({ id, label }) => {
                  const active = sort?.column === id
                  return (
                    <th key={id} scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}>
                      <button type="button" className={styles.sort} onClick={() => setSort({ column: id, descending: active ? !sort.descending : false })}>
                        {visible(label)}
                        {active && (sort.descending ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)}
                      </button>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {found.slice(0, shown).map((row) => (
                <Fragment key={row.key}>
                  <tr data-selected={selected.has(row.key)}>
                    <td className={styles.check}>
                      <input type="checkbox" aria-label={`Selecionar linha de ${row.code}`} checked={selected.has(row.key)} onChange={() => toggle(row.key)} />
                    </td>
                    <td className={styles.origin}>
                      <span className={styles.originRow}>
                        <span className="mono">{row.code}</span>
                        <IconButton label={`Ver o registro original de ${row.code}`} aria-expanded={open === row.key} onClick={() => setOpen(open === row.key ? undefined : row.key)}>
                          <Eye aria-hidden="true" />
                        </IconButton>
                      </span>
                      {row.review.length > 0 && <Tag tone="amber"><TriangleAlert aria-hidden="true" /> Revisar</Tag>}
                      {row.duplicates.length > 0 && <Tag tone="lavender"><Copy aria-hidden="true" /> Repetida em {row.duplicates.join(', ')}</Tag>}
                      {row.links.length > 0 && (
                        <Tag><Link2 aria-hidden="true" /> {codesOf(item, row.links).join(', ')}</Tag>
                      )}
                    </td>
                    {columns.map(({ id, label }) => {
                      const text = row.cells[id] ?? ''
                      const edited = row.edited[id] !== undefined
                      return (
                        <td key={id} className={`mono ${id === 'url' ? styles.url : ''}`} data-edited={edited}>
                          {editing ? (
                            <input
                              className={ui.cellInput}
                              aria-label={`${label}, ${row.code}`}
                              value={text}
                              onChange={(event) => editCell(item.id, row, id, event.target.value)}
                            />
                          ) : (
                            <span className={styles.cell}>
                              {!text ? <span className="muted">-</span> : id === 'action' ? <ActionTag value={visible(text)} /> : <span>{visible(text)}</span>}
                              {edited && <Pencil className={styles.mark} role="img" aria-label={`Corrigido. Importado: ${row.edited[id] || 'vazio'}`} />}
                              {text && (
                                <IconButton label={`Copiar ${visible(text).slice(0, 60)}`} className={styles.copy} onClick={() => void copyText(text, 'Valor copiado.')}>
                                  <Copy aria-hidden="true" />
                                </IconButton>
                              )}
                            </span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                  {open === row.key && (
                    <tr className={styles.detail}>
                      <td colSpan={columns.length + 2}>
                        <RowDetail item={item} table={table} row={row} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className={styles.footer}>
        <span className="muted">
          {filtering ? `${found.length} de ${table.rows.length} linhas` : table.rows.length === 1 ? '1 linha' : `${table.rows.length} linhas`}
        </span>
        {found.length > shown && <Button variant="quiet" onClick={() => setShown(shown + 200)}>Mostrar mais</Button>}
      </footer>
    </section>
  )
}

const codesOf = (item: Investigation, ids: string[]) =>
  item.evidence.filter(({ id }) => ids.includes(id)).map(({ number }) => evidenceCode(number))

function RowDetail({ item, table, row }: { item: Investigation; table: SmartTable; row: TableRow }) {
  const label = new Map(table.columns.map(({ id, label }) => [id, label]))
  return (
    <div className={styles.detailBody}>
      <h3>Registro original em {row.code}</h3>
      <pre className="mono">{visible(row.raw)}</pre>
      {Object.entries(row.edited).map(([id, before]) => (
        <p key={id}>
          <strong>{label.get(id) ?? id}:</strong> importado como <span className="mono">{visible(before) || 'vazio'}</span>, corrigido para{' '}
          <span className="mono">{visible(row.cells[id] ?? '') || 'vazio'}</span>
        </p>
      ))}
      {row.review.map((note) => (
        <p key={note} className={styles.warning}>
          <TriangleAlert aria-hidden="true" /> {visible(note)}
        </p>
      ))}
      <div className={styles.detailActions}>
        <Button variant="quiet" onClick={() => void copyText(row.raw, 'Registro copiado.')}>
          <Copy aria-hidden="true" /> Copiar original
        </Button>
        {row.review.length > 0 && (
          <Button variant="quiet" onClick={() => reviewRows(item.id, [row])}>
            <CopyCheck aria-hidden="true" /> Já conferi
          </Button>
        )}
        {item.evidence.filter(({ id }) => row.links.includes(id)).map((evidence) => (
          <Button key={evidence.id} variant="quiet" onClick={() => linkRows(item.id, [row], evidence.id, false)}>
            <X aria-hidden="true" /> Desassociar de {evidenceCode(evidence.number)}
          </Button>
        ))}
      </div>
    </div>
  )
}
