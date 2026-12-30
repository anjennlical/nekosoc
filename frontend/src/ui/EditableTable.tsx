import { Plus, Trash2 } from 'lucide-react'
import { Button, IconButton, ui } from '.'

/** Grade editável usada em evidências de rede, tabelas livres e perguntas do playbook. */
export function EditableTable(props: {
  label: string
  columns: string[]
  rows: string[][]
  examples?: string[]
  onRows: (rows: string[][]) => void
  /** Quando presente, as colunas também podem ser renomeadas e adicionadas. */
  onColumns?: (columns: string[], rows: string[][]) => void
}) {
  const { columns, rows, onRows, onColumns } = props
  const setCell = (row: number, column: number, value: string) =>
    onRows(rows.map((cells, r) => (r === row ? columns.map((_, c) => (c === column ? value : (cells[c] ?? ''))) : cells)))

  return (
    <div>
      <div className={ui.tableScroll}>
        <table className={`${ui.table} ${ui.editable}`} aria-label={props.label}>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={index} scope="col" style={onColumns && { padding: 0 }}>
                  {onColumns ? (
                    <input
                      className={ui.cellInput}
                      aria-label={`Nome da coluna ${index + 1}`}
                      value={column}
                      placeholder={`Coluna ${index + 1}`}
                      onChange={(event) =>
                        onColumns(columns.map((name, i) => (i === index ? event.target.value : name)), rows)
                      }
                    />
                  ) : (
                    column
                  )}
                </th>
              ))}
              <th className={ui.rowAction}>
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, row) => (
              <tr key={row}>
                {columns.map((column, index) => (
                  <td key={index}>
                    <input
                      className={ui.cellInput}
                      aria-label={`${column || `Coluna ${index + 1}`}, linha ${row + 1}`}
                      value={cells[index] ?? ''}
                      placeholder={row === 0 ? props.examples?.[index] : undefined}
                      onChange={(event) => setCell(row, index, event.target.value)}
                    />
                  </td>
                ))}
                <td className={ui.rowAction}>
                  <IconButton
                    label={`Remover linha ${row + 1}`}
                    disabled={rows.length === 1}
                    onClick={() => onRows(rows.filter((_, r) => r !== row))}
                  >
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={ui.tableActions}>
        <Button variant="quiet" onClick={() => onRows([...rows, columns.map(() => '')])}>
          <Plus aria-hidden="true" /> Linha
        </Button>
        {onColumns && (
          <Button
            variant="quiet"
            onClick={() => onColumns([...columns, ''], rows.map((cells) => [...cells, '']))}
          >
            <Plus aria-hidden="true" /> Coluna
          </Button>
        )}
      </div>
    </div>
  )
}
