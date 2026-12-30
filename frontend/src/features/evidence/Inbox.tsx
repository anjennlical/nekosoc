import { FileUp, Inbox as InboxIcon, ScanText, TriangleAlert, X } from 'lucide-react'
import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { editCase, importEvidence } from '../../data/actions'
import { readText } from '../../data/files'
import { entitiesIn, entityKey } from '../../domain/entities/sync'
import { sourceTime } from '../../domain/dates'
import { checkInput, interpret, usedColumns, type ImportPreview } from '../../domain/importer/interpret'
import { getTableTemplate, TABLE_TEMPLATES } from '../../domain/importer/templates'
import { EVIDENCE_KIND, IMPORT_FORMAT, SOURCE_TYPE } from '../../domain/labels'
import { evidenceCode } from '../../domain/report'
import { visible } from '../../domain/text'
import { parseStamp } from '../../domain/timestamps'
import type { Dataset, Evidence, EvidenceKind, ImportFormat, Investigation, RelatedEntity, SourceType, TableTemplateId } from '../../domain/types'
import { Button, Chevron, Collapse, Field, IconButton, Options, Tag, ui } from '../../ui'
import { notify } from '../../ui/toasts'
import styles from './inbox.module.css'

const PAGE = 20
const TEMPLATE_LABEL = Object.fromEntries(TABLE_TEMPLATES.map(({ id, title }) => [id, title])) as Record<TableTemplateId, string>
const DEFAULTS: Record<TableTemplateId, { type: SourceType; title: string }> = {
  network: { type: 'firewall', title: 'Eventos de rede' },
  email: { type: 'email', title: 'Registro de e-mail' },
  auth: { type: 'siem', title: 'Eventos de autenticação' },
  intel: { type: 'threat_intel', title: 'Consulta de reputação' },
  generic: { type: 'siem', title: 'Registro importado' },
}

/** Colar ou abrir um arquivo, conferir o que foi entendido e só então registrar. */
export function EvidenceInbox({ item, sample, onDone, onClose }: {
  item: Investigation
  /** Arquivo de exemplo, já aberto. */
  sample?: { name: string; text: string }
  onDone: (id: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState(sample?.text ?? '')
  const [file, setFile] = useState(sample?.name ?? '')
  const [error, setError] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function open(chosen: File | undefined) {
    if (!chosen) return
    try {
      const content = await readText(chosen)
      setText(content)
      setFile(chosen.name)
      start(content)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Não foi possível ler o arquivo.')
    }
  }

  function start(content = text) {
    const problem = checkInput(content)
    setError(problem ?? '')
    setReviewing(!problem)
  }

  return (
    <section className={styles.inbox} data-tour="inbox" aria-label="Evidence Inbox">
      <header>
        <InboxIcon aria-hidden="true" />
        <div>
          <h2>Evidence Inbox</h2>
          <p className="muted">
            {reviewing ? 'Confira o que foi entendido. Nada foi registrado ainda.' : 'Logs, JSON, CSV, TSV, tabelas do SIEM, chave=valor ou texto. Remova senhas e tokens antes de colar.'}
          </p>
        </div>
        <IconButton label="Fechar a importação" onClick={onClose}>
          <X aria-hidden="true" />
        </IconButton>
      </header>
      {reviewing ? (
        <Review item={item} raw={text} file={file} onBack={() => setReviewing(false)} onDone={onDone} />
      ) : (
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            void open(event.dataTransfer.files[0])
          }}
        >
          <textarea
            className={`${ui.input} mono ${styles.raw}`}
            aria-label="Conteúdo para importar"
            aria-invalid={error ? true : undefined}
            autoFocus
            rows={8}
            wrap="off"
            spellCheck={false}
            placeholder="Cole aqui ou solte um arquivo"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setFile('')
              setError('')
            }}
          />
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <input
              ref={input}
              type="file"
              className="sr-only"
              aria-label="Arquivo para importar"
              tabIndex={-1}
              accept=".txt,.log,.csv,.tsv,.json,.jsonl,.ndjson,.eml"
              onChange={(event) => {
                void open(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            <Button onClick={() => input.current?.click()}>
              <FileUp aria-hidden="true" /> Abrir arquivo
            </Button>
            <Button variant="primary" onClick={() => start()}>
              <ScanText aria-hidden="true" /> Interpretar
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

function Review(props: { item: Investigation; raw: string; file: string; onBack: () => void; onDone: (id: string) => void }) {
  const { item, raw } = props
  const [format, setFormat] = useState<ImportFormat>()
  const [template, setTemplate] = useState<TableTemplateId>()
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const preview = useMemo(() => interpret(raw, { format, template, mapping }), [raw, format, template, mapping])
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [mapped, setMapped] = useState(false)
  const dataset = useMemo(() => applyEdits(preview, edits, excluded), [preview, edits, excluded])

  const preset = DEFAULTS[preview.dataset.template]
  const [title, setTitle] = useState('')
  const [source, setSource] = useState('')
  const [sourceType, setSourceType] = useState<SourceType>()
  const [kind, setKind] = useState<EvidenceKind>()
  const [observation, setObservation] = useState('')

  // A lista de entidades pode esperar: digitar em uma célula continua fluido.
  const settled = useDeferredValue(dataset)
  const entities = useMemo(() => groupEntities(settled), [settled])
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const known = new Map(item.entities.map((entity) => [entityKey(entity), entity.status]))

  const same = item.evidence.find(({ body }) => body.format === 'records' && body.dataset.raw === raw)
  const stamps = dataset.rows.map((row) => parseStamp(row.cells.time ?? ''))
  const first = stamps.filter((stamp) => stamp !== null).toSorted((a, b) => (a.local < b.local ? -1 : 1))[0]
  const zones = new Set(stamps.flatMap((stamp) => (stamp?.offset ? [stamp.offset] : [])))
  const fills = [
    ...(first && !item.eventTime ? [{ id: 'eventTime', label: `Horário da atividade: ${sourceTime(first.local)}`, value: first.local }] : []),
    ...(zones.size === 1 && !item.timezone ? [{ id: 'timezone', label: `Fuso das fontes: ${[...zones][0] === 'Z' ? 'UTC' : `UTC${[...zones][0]}`}`, value: [...zones][0] }] : []),
  ] as { id: 'eventTime' | 'timezone'; label: string; value: string }[]
  const [filling, setFilling] = useState<Set<string>>(new Set())

  /** Trocar a interpretação refaz as linhas, então as correções antigas não se aplicam. */
  function reinterpret(change: () => void) {
    change()
    setEdits({})
    setExcluded(new Set())
  }

  function confirm() {
    const id = importEvidence(item.id, {
      title: title.trim() || `${preset.title}${props.file && ` (${props.file.slice(0, 80)})`}`,
      source: source.trim(),
      sourceType: sourceType ?? preset.type,
      kind: kind ?? (dataset.template === 'intel' ? 'reported' : 'evidence'),
      observation: observation.trim(),
      dataset,
      entities: new Map([...accepted].map((key) => [key, 'accepted'] as const)),
    })
    const chosen = fills.filter((fill) => filling.has(fill.id))
    if (chosen.length > 0) editCase(item.id, (draft) => chosen.forEach((fill) => void (draft[fill.id] = fill.value)))
    notify(dataset.rows.length === 1 ? '1 registro importado.' : `${dataset.rows.length} registros importados.`)
    props.onDone(id)
  }

  const flagged = dataset.rows.filter((row) => row.review.length > 0).length
  return (
    <div className={styles.review}>
      <div className={styles.grid}>
        <Field label="Formato" hint={format ? undefined : 'Detectado automaticamente'}>
          {(control) => (
            <select {...control} data-auto={!format} value={format ?? preview.dataset.format} onChange={(event) => reinterpret(() => setFormat(event.target.value as ImportFormat))}>
              <Options labels={IMPORT_FORMAT} />
            </select>
          )}
        </Field>
        <Field label="Tabela" hint={template ? undefined : 'Escolhida pelos campos presentes'}>
          {(control) => (
            <select
              {...control}
              data-auto={!template}
              value={template ?? preview.dataset.template}
              onChange={(event) =>
                reinterpret(() => {
                  setTemplate(event.target.value as TableTemplateId)
                  setMapping({})
                })
              }
            >
              <Options labels={TEMPLATE_LABEL} />
            </select>
          )}
        </Field>
      </div>

      {(preview.warnings.length > 0 || same) && (
        <ul className={styles.warnings}>
          {same && (
            <li>
              <TriangleAlert aria-hidden="true" /> Este mesmo conteúdo já está em {evidenceCode(same.number)}. Importar de novo cria outra evidência.
            </li>
          )}
          {preview.warnings.map((warning) => (
            <li key={warning}>
              <TriangleAlert aria-hidden="true" /> {warning}
            </li>
          ))}
        </ul>
      )}

      {Object.keys(preview.sources).length > 0 && (
        <div>
          <Button variant="quiet" aria-expanded={mapped} onClick={() => setMapped(!mapped)}>
            Correspondência dos campos <Chevron open={mapped} />
          </Button>
          <Collapse open={mapped}>
            <MappingFields preview={preview} onChange={(name, column) => reinterpret(() => setMapping({ ...mapping, [name]: column }))} />
          </Collapse>
        </div>
      )}

      <PreviewTable
        dataset={dataset}
        total={preview.dataset.rows.length}
        onCell={(row, column, value) => setEdits({ ...edits, [row]: { ...edits[row], [column]: value } })}
        onRemove={(row) => setExcluded(new Set(excluded).add(row))}
      />
      <p className="muted">
        {flagged > 0 && `${flagged} ${flagged === 1 ? 'linha pede' : 'linhas pedem'} revisão manual. `}
        O conteúdo original é guardado inteiro, mesmo o que não foi interpretado.
      </p>

      {entities.length > 0 && (
        <fieldset className={styles.entities}>
          <legend>Entidades encontradas ({entities.length})</legend>
          <p className="muted">Marque as que fazem parte do caso. As outras ficam para revisar depois. Nenhuma é tratada como maliciosa.</p>
          <div className={styles.actions}>
            <Button variant="quiet" onClick={() => setAccepted(new Set(entities.map(({ key }) => key)))}>Marcar todas</Button>
            <Button variant="quiet" onClick={() => setAccepted(new Set())}>Desmarcar</Button>
          </div>
          <ul>
            {entities.slice(0, 60).map(({ key, value, context, count }) => {
              const status = known.get(key)
              const decided = status !== undefined && status !== 'suggested'
              return (
                <li key={key}>
                  <label>
                    <input
                      type="checkbox"
                      checked={status === 'accepted' || (!decided && accepted.has(key))}
                      disabled={decided}
                      onChange={(event) => {
                        const next = new Set(accepted)
                        if (event.target.checked) next.add(key)
                        else next.delete(key)
                        setAccepted(next)
                      }}
                    />
                    <span className="mono">{visible(value)}</span>
                    <span className="muted">
                      {context}
                      {count > 1 && `, ${count} vezes`}
                      {status === 'accepted' && ', já está no caso'}
                      {status === 'dismissed' && ', descartada antes'}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          {entities.length > 60 && <p className="muted">Mostrando 60. As outras aparecem em Indicadores, Entidades.</p>}
        </fieldset>
      )}

      <div className={styles.grid}>
        <Field label="Título da evidência">
          {(control) => <input {...control} value={title} maxLength={160} placeholder={preset.title} onChange={(event) => setTitle(event.target.value)} />}
        </Field>
        <Field label="Nome da fonte">
          {(control) => <input {...control} value={source} maxLength={160} placeholder="Ex.: Splunk, firewall" onChange={(event) => setSource(event.target.value)} />}
        </Field>
        <Field label="Tipo de fonte">
          {(control) => (
            <select {...control} value={sourceType ?? preset.type} onChange={(event) => setSourceType(event.target.value as SourceType)}>
              <Options labels={SOURCE_TYPE} />
            </select>
          )}
        </Field>
        <Field label="Natureza">
          {(control) => (
            <select
              {...control}
              value={kind ?? (dataset.template === 'intel' ? 'reported' : 'evidence')}
              onChange={(event) => setKind(event.target.value as EvidenceKind)}
            >
              <option value="evidence">{EVIDENCE_KIND.evidence.label}</option>
              <option value="reported">{EVIDENCE_KIND.reported.label}</option>
            </select>
          )}
        </Field>
        <Field label="O que ela mostra" hint="Entra no relatório completo, junto do código da evidência." className={styles.wide}>
          {(control) => <textarea {...control} rows={2} value={observation} onChange={(event) => setObservation(event.target.value)} />}
        </Field>
      </div>
      {fills.length > 0 && (
        <fieldset className={styles.entities}>
          <legend>Preencher no caso o que está vazio</legend>
          <ul>
            {fills.map((fill) => (
              <li key={fill.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={filling.has(fill.id)}
                    onChange={(event) => {
                      const next = new Set(filling)
                      if (event.target.checked) next.add(fill.id)
                      else next.delete(fill.id)
                      setFilling(next)
                    }}
                  />
                  {fill.label}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className={styles.actions}>
        <Button onClick={props.onBack}>Voltar ao texto</Button>
        <Button variant="primary" onClick={confirm}>
          Registrar evidência
        </Button>
      </div>
    </div>
  )
}

function applyEdits(preview: ImportPreview, edits: Record<string, Record<string, string>>, excluded: Set<string>): Dataset {
  const { dataset } = preview
  if (Object.keys(edits).length === 0 && excluded.size === 0) return dataset
  return {
    ...dataset,
    rows: dataset.rows
      .filter((row) => !excluded.has(row.id))
      .map((row) => {
        const changed = Object.entries(edits[row.id] ?? {}).filter(([id, value]) => value !== (row.cells[id] ?? ''))
        if (changed.length === 0) return row
        const cells = { ...row.cells, ...Object.fromEntries(changed) }
        for (const [id, value] of changed) if (!value) delete cells[id]
        return { ...row, cells, edited: Object.fromEntries(changed.map(([id]) => [id, row.cells[id] ?? ''])) }
      }),
  }
}

function groupEntities(dataset: Dataset) {
  const evidence: Evidence = {
    id: 'preview', caseId: '', number: 1, kind: 'evidence', title: '', sourceType: 'siem', source: '', verification: 'unverified',
    observedAt: '', body: { format: 'records', dataset }, observation: '', createdAt: '',
  }
  const found = new Map<string, Pick<RelatedEntity, 'value' | 'context'> & { key: string; count: number }>()
  for (const entity of entitiesIn(evidence)) {
    const key = entityKey(entity)
    const known = found.get(key)
    if (known) known.count += 1
    else found.set(key, { key, value: entity.value, context: entity.context, count: 1 })
  }
  return [...found.values()]
}

function MappingFields({ preview, onChange }: { preview: ImportPreview; onChange: (name: string, column: string) => void }) {
  const options = getTableTemplate(preview.dataset.template).columns
  return (
    <ul className={styles.mapping}>
      {Object.entries(preview.sources).flatMap(([column, names]) =>
        names.map((name) => (
          <li key={name}>
            <label>
              <span className="mono">{visible(name)}</span>
              <select className={ui.input} value={options.some(({ id }) => id === column) ? column : ''} onChange={(event) => onChange(name, event.target.value)}>
                <option value="">Coluna própria</option>
                {options.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </li>
        )),
      )}
    </ul>
  )
}

function PreviewTable(props: {
  dataset: Dataset
  total: number
  onCell: (row: string, column: string, value: string) => void
  onRemove: (row: string) => void
}) {
  const { dataset } = props
  const [shown, setShown] = useState(PAGE)
  const columns = usedColumns(dataset)
  if (dataset.rows.length === 0) {
    return <p className={styles.nothing}>Nenhuma linha para a tabela. O texto será guardado como está.</p>
  }
  return (
    <div>
      <div className={ui.tableScroll}>
        <table className={`${ui.table} ${ui.editable}`} aria-label="Prévia da importação">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.id} scope="col">{visible(column.label)}</th>
              ))}
              <th className={ui.rowAction}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {dataset.rows.slice(0, shown).map((row, index) => (
              <tr key={row.id} data-review={row.review.length > 0}>
                {columns.map((column, position) => (
                  <td key={column.id}>
                    <input
                      className={ui.cellInput}
                      aria-label={`${column.label}, linha ${index + 1}`}
                      value={row.cells[column.id] ?? ''}
                      onChange={(event) => props.onCell(row.id, column.id, event.target.value)}
                    />
                    {position === 0 && row.review.map((note) => (
                      <p key={note} className={styles.note}>
                        <TriangleAlert aria-hidden="true" /> {visible(note)}
                      </p>
                    ))}
                  </td>
                ))}
                <td className={ui.rowAction}>
                  <IconButton label={`Tirar a linha ${index + 1} da tabela`} onClick={() => props.onRemove(row.id)}>
                    <X aria-hidden="true" />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.count}>
        <Tag>{dataset.rows.length === props.total ? `${props.total} ${props.total === 1 ? 'linha' : 'linhas'}` : `${dataset.rows.length} de ${props.total} linhas`}</Tag>
        {dataset.rows.length > shown && (
          <Button variant="quiet" onClick={() => setShown(shown + 100)}>Mostrar mais linhas</Button>
        )}
      </div>
    </div>
  )
}
