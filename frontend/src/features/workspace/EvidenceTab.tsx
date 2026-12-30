import { FileText, Inbox, Network, Pencil, Plus, Rows3, Table2, TerminalSquare, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { removeEvidence, saveEvidence, type EvidenceInput } from '../../data/actions'
import { sourceTime } from '../../domain/dates'
import { EVIDENCE_FORMAT, EVIDENCE_KIND, NETWORK_COLUMNS, SOURCE_TYPE, VERIFICATION } from '../../domain/labels'
import { extract } from '../../domain/entities/extract'
import { FIELD_LABEL, type LogicalField } from '../../domain/query-builder/fields'
import { evidenceCode } from '../../domain/report'
import { evidenceText, matches, parseTable, refang, visible } from '../../domain/text'
import { usedColumns } from '../../domain/importer/interpret'
import type {
  Dataset,
  Evidence,
  EvidenceBody,
  EvidenceKind,
  Investigation,
  NetworkRecord,
  SourceType,
  Verification,
} from '../../domain/types'
import {
  Button,
  Chevron,
  Collapse,
  Empty,
  Field,
  IconButton,
  SearchField,
  Options,
  Segmented,
  ui,
} from '../../ui'
import { EditableTable } from '../../ui/EditableTable'
import { ActionTag, KIND_LOOK, KindTag } from '../../ui/tags'
import { copyText } from '../../ui/toasts'
import { EvidenceInbox } from '../evidence/Inbox'
import { SmartTables } from '../evidence/Tables'
import styles from './evidence.module.css'

type Filter = 'all' | EvidenceKind
type View = 'list' | 'tables'

export function EvidenceTab({ item }: { item: Investigation }) {
  const { state } = useLocation()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setView] = useState<View>(state?.view ?? 'list')
  const [importing, setImporting] = useState(Boolean(state?.import))
  const [editing, setEditing] = useState<Evidence | 'new' | null>(state?.compose ? 'new' : null)
  const [highlight, setHighlight] = useState<string>()

  const found = item.evidence.filter(
    (evidence) =>
      (filter === 'all' || evidence.kind === filter) &&
      matches(
        refang(query),
        evidenceCode(evidence.number),
        evidence.title,
        evidence.source,
        evidence.observation,
        evidenceText(evidence),
      ),
  )
  const filtering = query.trim() !== '' || filter !== 'all'

  return (
    <div>
      <div className={styles.bar}>
        {view === 'list' && (
          <SearchField
            label="Pesquisar nas evidências"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        <Segmented
          label="Visualização"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: 'Lista', icon: <Rows3 aria-hidden="true" /> },
            { value: 'tables', label: 'Tabelas', icon: <Table2 aria-hidden="true" /> },
          ]}
        />
        <span className={styles.add}>
          <Button disabled={editing !== null || importing} onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" /> Adicionar
          </Button>
          <Button variant="primary" disabled={editing !== null || importing} onClick={() => setImporting(true)}>
            <Inbox aria-hidden="true" /> Importar
          </Button>
        </span>
      </div>
      {importing && (
        <EvidenceInbox
          item={item}
          sample={state?.sample}
          onClose={() => setImporting(false)}
          onDone={(id) => {
            setImporting(false)
            setHighlight(id)
            setView('tables')
          }}
        />
      )}
      {view === 'list' && <div className={styles.filters} role="group" aria-label="Filtrar por natureza">
        {(['all', 'evidence', 'reported', 'inference', 'hypothesis', 'conclusion'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === 'all' ? 'Tudo' : EVIDENCE_KIND[value].label}
            <span>
              {value === 'all'
                ? item.evidence.length
                : item.evidence.filter((evidence) => evidence.kind === value).length}
            </span>
          </button>
        ))}
      </div>}

      <Collapse open={editing !== null}>
        {editing && (
          <EvidenceForm
            key={editing === 'new' ? 'new' : editing.id}
            evidence={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSave={(input) => {
              setHighlight(saveEvidence(item.id, input, editing === 'new' ? undefined : editing.id))
              setEditing(null)
              setQuery('')
              setFilter('all')
            }}
          />
        )}
      </Collapse>

      {view === 'tables' ? (
        <SmartTables item={item} />
      ) : found.length === 0 && editing === null ? (
        filtering ? (
          <Empty
            mood="searching"
            title="Nada com esse filtro"
            action={
              <Button
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                Limpar filtros
              </Button>
            }
          >
            Tente parte de um IP, o nome da fonte ou um código como E-02.
          </Empty>
        ) : (
          <Empty
            mood="idle"
            title="Nenhuma evidência ainda"
            action={<Button onClick={() => setImporting(true)}>Importar um log</Button>}
          >
            Importe um log ou escreva o que observou. Cada registro ganha um código para você citar
            depois.
          </Empty>
        )
      ) : (
        <ul className={styles.list}>
          <AnimatePresence initial={false}>
            {found.map((evidence) => (
              <motion.li
                key={evidence.id}
                layout="position"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                data-kind={evidence.kind}
                data-new={evidence.id === highlight}
              >
                <EvidenceItem
                  evidence={evidence}
                  onEdit={() => setEditing(evidence)}
                  onRemove={() => removeEvidence(item.id, evidence.id)}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}

function EvidenceItem(props: { evidence: Evidence; onEdit: () => void; onRemove: () => void }) {
  const { evidence } = props
  const [open, setOpen] = useState(true)
  const code = evidenceCode(evidence.number)
  const Icon = KIND_LOOK[evidence.kind][0]
  return (
    <article className={styles.item}>
      <header>
        <button
          type="button"
          className={styles.itemHead}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon aria-hidden="true" className={styles.kindIcon} />
          <span className={styles.itemTitle}>
            <strong>
              <span className="mono">{code}</span> {evidence.title}
            </strong>
            <span>
              {[SOURCE_TYPE[evidence.sourceType], evidence.source, sourceTime(evidence.observedAt), VERIFICATION[evidence.verification].toLowerCase()]
                .filter(Boolean)
                .join(', ')}
            </span>
          </span>
          <KindTag value={evidence.kind} />
          <Chevron open={open} />
        </button>
        <IconButton label={`Editar ${code}`} onClick={props.onEdit}>
          <Pencil aria-hidden="true" />
        </IconButton>
        <IconButton label={`Excluir ${code}`} onClick={props.onRemove}>
          <Trash2 aria-hidden="true" />
        </IconButton>
      </header>
      <Collapse open={open}>
        <div className={styles.itemBody}>
          <Body evidence={evidence} />
          <FieldsFound evidence={evidence} />
          {evidence.observation && <p className={styles.observation}>{evidence.observation}</p>}
        </div>
      </Collapse>
    </article>
  )
}

/** Campos que o app reconheceu. O conteúdo original continua intacto acima. */
function FieldsFound({ evidence }: { evidence: Evidence }) {
  const [open, setOpen] = useState(false)
  const { records } = extract(evidence)
  if (records.length === 0 || evidence.body.format === 'network' || evidence.body.format === 'records') return null
  return (
    <div>
      <Button variant="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        Campos reconhecidos <Chevron open={open} />
      </Button>
      <Collapse open={open}>
        <div className={ui.tableScroll}>
          <table className={ui.table}>
            <tbody>
              {records.slice(0, 20).flatMap((record, index) =>
                (Object.entries(record) as [LogicalField, string][]).map(([field, value]) => (
                  <tr key={`${index}${field}`}>
                    <th scope="row">{FIELD_LABEL[field]}</th>
                    <td className="mono">{visible(value)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </Collapse>
    </div>
  )
}

function Body({ evidence }: { evidence: Evidence }) {
  const { body } = evidence
  switch (body.format) {
    case 'text':
      return <p className={styles.text}>{visible(body.text)}</p>
    case 'log':
      return <LogText text={body.text} />
    case 'network':
      return <NetworkTable evidence={evidence} />
    case 'records':
      return <ImportedBody dataset={body.dataset} />
    case 'table':
      return (
        <div className={ui.tableScroll}>
          <table className={ui.table}>
            <thead>
              <tr>
                {body.table.columns.map((column, index) => (
                  <th key={index}>{column || `Coluna ${index + 1}`}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="mono">
                      {visible(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

const PREVIEW = 12

/** Log sempre como texto, com linhas numeradas. */
export function LogText({ text }: { text: string }) {
  const [full, setFull] = useState(false)
  const lines = visible(text.replace(/\r\n?/g, '\n')).split('\n')
  const shown = full ? lines : lines.slice(0, PREVIEW)
  return (
    <div className={styles.log}>
      <div className={styles.logScroll} tabIndex={0} role="group" aria-label="Log">
        <pre aria-hidden="true">{shown.map((_, index) => index + 1).join('\n')}</pre>
        <pre>{shown.join('\n')}</pre>
      </div>
      <footer>
        {lines.length > PREVIEW && (
          <Button variant="quiet" onClick={() => setFull(!full)}>
            {full ? 'Mostrar menos' : `Mostrar as ${lines.length} linhas`}
          </Button>
        )}
        <Button variant="quiet" onClick={() => void copyText(text, 'Log copiado.')}>
          Copiar
        </Button>
      </footer>
    </div>
  )
}

const ROWS = 8

function ImportedBody({ dataset }: { dataset: Dataset }) {
  const [original, setOriginal] = useState(dataset.rows.length === 0)
  const columns = usedColumns(dataset)
  return (
    <div>
      {dataset.rows.length > 0 && (
        <div className={ui.tableScroll}>
          <table className={ui.table}>
            <thead>
              <tr>
                {columns.map(({ id, label }) => (
                  <th key={id}>{visible(label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dataset.rows.slice(0, ROWS).map((row) => (
                <tr key={row.id}>
                  {columns.map(({ id }) => (
                    <td key={id} className={`mono ${styles[id] ?? ''}`}>
                      {id === 'action' ? <ActionTag value={visible(row.cells[id] ?? '')} /> : visible(row.cells[id] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Button variant="quiet" aria-expanded={original} onClick={() => setOriginal(!original)}>
        Conteúdo original <Chevron open={original} />
      </Button>
      {dataset.rows.length > ROWS && <span className="muted">Mostrando {ROWS} de {dataset.rows.length} linhas. Veja todas em Tabelas.</span>}
      <Collapse open={original}>
        <LogText text={dataset.raw} />
      </Collapse>
    </div>
  )
}

function NetworkTable({ evidence }: { evidence: Evidence }) {
  const records = evidence.body.format === 'network' ? evidence.body.records : []
  return (
    <div className={ui.tableScroll} tabIndex={0} role="group" aria-label="Registros de rede">
      <table className={ui.table}>
        <thead>
          <tr>
            {NETWORK_COLUMNS.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((record, index) => (
            <tr key={index}>
              {NETWORK_COLUMNS.map((column) => (
                <td key={column.key} className={`mono ${styles[column.key] ?? ''}`}>
                  {column.key === 'action' ? (
                    <ActionTag value={visible(record.action)} />
                  ) : (
                    visible(record[column.key]) || <span className="muted">-</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// --- Formulário -------------------------------------------------------------------------

const emptyRecord = (): NetworkRecord => ({
  timestamp: '',
  sourceIp: '',
  sourcePort: '',
  destinationIp: '',
  destinationPort: '',
  protocol: '',
  url: '',
  action: '',
  datasource: '',
})
const toRow = (record: NetworkRecord) => NETWORK_COLUMNS.map(({ key }) => record[key])
const toRecord = (row: string[]) =>
  Object.fromEntries(
    NETWORK_COLUMNS.map(({ key }, index) => [key, (row[index] ?? '').trim()]),
  ) as unknown as NetworkRecord

type FormFormat = Exclude<EvidenceBody['format'], 'records'>

const BLANK: { [F in FormFormat]: () => Extract<EvidenceBody, { format: F }> } = {
  log: () => ({ format: 'log', text: '' }),
  text: () => ({ format: 'text', text: '' }),
  network: () => ({ format: 'network', records: [emptyRecord()] }),
  table: () => ({ format: 'table', table: { columns: ['', ''], rows: [['', '']] } }),
}

const FORMAT_ICON = {
  log: <TerminalSquare aria-hidden="true" />,
  network: <Network aria-hidden="true" />,
  table: <Table2 aria-hidden="true" />,
  text: <FileText aria-hidden="true" />,
}

function EvidenceForm(props: {
  evidence?: Evidence
  onSave: (input: EvidenceInput) => void
  onCancel: () => void
}) {
  const { evidence } = props
  const [kind, setKind] = useState<EvidenceKind>(evidence?.kind ?? 'evidence')
  const [title, setTitle] = useState(evidence?.title ?? '')
  const [source, setSource] = useState(evidence?.source ?? '')
  const [sourceType, setSourceType] = useState<SourceType>(evidence?.sourceType ?? 'siem')
  const [verification, setVerification] = useState<Verification>(evidence?.verification ?? 'unverified')
  const [observedAt, setObservedAt] = useState(evidence?.observedAt ?? '')
  const [observation, setObservation] = useState(evidence?.observation ?? '')
  const [format, setFormat] = useState<EvidenceBody['format']>(evidence?.body.format ?? 'log')
  // Um rascunho por formato: trocar de formato e voltar não perde o que foi digitado.
  const [drafts, setDrafts] = useState<Partial<Record<EvidenceBody['format'], EvidenceBody>>>(
    evidence ? { [evidence.body.format]: evidence.body } : {},
  )
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({})
  const body = drafts[format] ?? BLANK[format as FormFormat]()
  const setBody = (next: EvidenceBody) => setDrafts({ ...drafts, [next.format]: next })

  function save() {
    const empty = evidenceText({ body } as Evidence).trim() === ''
    const next = {
      title: title.trim() ? undefined : 'Dê um título curto.',
      body: empty ? 'Inclua o conteúdo que sustenta este registro.' : undefined,
    }
    setErrors(next)
    if (next.title || next.body) return
    props.onSave({
      kind,
      title: title.trim(),
      sourceType,
      source: source.trim(),
      verification,
      observedAt,
      body,
      observation: observation.trim(),
    })
  }

  return (
    <form
      className={styles.form}
      aria-label={evidence ? 'Editar evidência' : 'Nova evidência'}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <div className={styles.kind}>
        <Segmented
          label="Natureza do registro"
          value={kind}
          onChange={setKind}
          options={(['evidence', 'reported', 'inference', 'hypothesis', 'conclusion'] as const).map((value) => {
            const Icon = KIND_LOOK[value][0]
            return { value, label: EVIDENCE_KIND[value].label, icon: <Icon aria-hidden="true" /> }
          })}
        />
        <span className={ui.hint}>{EVIDENCE_KIND[kind].hint}</span>
      </div>
      <Field label="Título" error={errors.title} className={styles.wide}>
        {(control) => (
          <input
            {...control}
            autoFocus
            value={title}
            maxLength={160}
            placeholder="Ex.: Conexão bloqueada pelo firewall"
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </Field>
      <Field label="Tipo de fonte">
        {(control) => (
          <select
            {...control}
            value={sourceType}
            onChange={(event) => setSourceType(event.target.value as SourceType)}
          >
            <Options labels={SOURCE_TYPE} />
          </select>
        )}
      </Field>
      <Field
        label="Nome da fonte"
        hint={kind === 'reported' ? 'Diga onde você consultou. O app não confere resultados.' : undefined}
      >
        {(control) => (
          <input
            {...control}
            value={source}
            placeholder="Ex.: Splunk, firewall, e-mail"
            onChange={(event) => setSource(event.target.value)}
          />
        )}
      </Field>
      <Field label="Horário na fonte">
        {(control) => (
          <input
            {...control}
            type="datetime-local"
            step={1}
            value={observedAt}
            onChange={(event) => setObservedAt(event.target.value)}
          />
        )}
      </Field>
      <Field label="Verificação" hint="Uma evidência contestada deixa de sustentar conclusões.">
        {(control) => (
          <select
            {...control}
            value={verification}
            onChange={(event) => setVerification(event.target.value as Verification)}
          >
            <Options labels={VERIFICATION} />
          </select>
        )}
      </Field>
      <div className={styles.wide}>
        <div className={styles.format}>
          <span className={ui.legend}>Conteúdo</span>
          {format !== 'records' && <Segmented
            label="Formato do conteúdo"
            value={format}
            onChange={setFormat}
            options={(['log', 'network', 'table', 'text'] as const).map((value) => ({
              value,
              label: EVIDENCE_FORMAT[value],
              icon: FORMAT_ICON[value],
            }))}
          />}
        </div>
        <BodyInput body={body} invalid={Boolean(errors.body)} onChange={setBody} />
        {errors.body && <p className={ui.error}>{errors.body}</p>}
      </div>
      <Field label="Observações" className={styles.wide}>
        {(control) => (
          <textarea
            {...control}
            rows={2}
            value={observation}
            placeholder="O que isso mostra? O que ainda não prova?"
            onChange={(event) => setObservation(event.target.value)}
          />
        )}
      </Field>
      <div className={styles.formActions}>
        <Button onClick={props.onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary">
          {evidence ? 'Salvar alterações' : `Registrar ${EVIDENCE_KIND[kind].label.toLowerCase()}`}
        </Button>
      </div>
    </form>
  )
}

function BodyInput(props: {
  body: EvidenceBody
  invalid: boolean
  onChange: (body: EvidenceBody) => void
}) {
  const { body, onChange } = props
  switch (body.format) {
    case 'log':
    case 'text':
      return (
        <textarea
          className={`${ui.input} ${body.format === 'log' ? `mono ${styles.logInput}` : ''}`}
          aria-label={body.format === 'log' ? 'Log' : 'Texto'}
          aria-invalid={props.invalid || undefined}
          rows={body.format === 'log' ? 7 : 4}
          wrap={body.format === 'log' ? 'off' : undefined}
          placeholder={
            body.format === 'log'
              ? 'Cole o log aqui. Ele é guardado como texto. Remova senhas e tokens antes.'
              : 'Descreva o que observou ou o que supõe'
          }
          value={body.text}
          onChange={(event) => onChange({ ...body, text: event.target.value })}
        />
      )
    case 'records':
      return <p className="muted">As linhas importadas são editadas em Tabelas. O original não muda.</p>
    case 'network': {
      const current = body.records.map(toRow)
      return (
        <EditableTable
          label="Registros de rede"
          columns={NETWORK_COLUMNS.map((column) => column.label)}
          examples={NETWORK_COLUMNS.map((column) => column.example)}
          rows={current}
          onRows={(rows) =>
            onChange({
              format: 'network',
              // Colunas extras e associações acompanham a linha, mesmo quando outra é removida.
              records: rows.map((row, index) => {
                const from = current.indexOf(row)
                return { ...body.records[from >= 0 ? from : index], ...toRecord(row) }
              }),
            })
          }
        />
      )
    }
    case 'table':
      return (
        <div
          // Uma planilha colada preenche a tabela inteira.
          onPasteCapture={(event) => {
            const table = parseTable(event.clipboardData.getData('text/plain'))
            if (!table) return
            event.preventDefault()
            onChange({ format: 'table', table })
          }}
        >
          <EditableTable
            label="Tabela livre"
            columns={body.table.columns}
            rows={body.table.rows}
            onRows={(rows) => onChange({ format: 'table', table: { ...body.table, rows } })}
            onColumns={(columns, rows) => onChange({ format: 'table', table: { columns, rows } })}
          />
          <p className={ui.hint}>Você pode colar direto de uma planilha ou CSV.</p>
        </div>
      )
  }
}
