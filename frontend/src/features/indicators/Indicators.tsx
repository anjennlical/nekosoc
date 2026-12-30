import { Copy, Plus, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { addIndicator, caseList, removeItem } from '../../data/actions'
import { useWorkspace } from '../../data/store'
import { INDICATOR_TYPE, REPUTATION } from '../../domain/labels'
import { defang, matches, refang, visible } from '../../domain/text'
import type { Indicator, IndicatorType, Investigation, Reputation } from '../../domain/types'
import { setBaseMood } from '../../mascot/mood'
import { Neko } from '../../mascot/Neko'
import { Button, Collapse, Empty, Field, IconButton, Options, SearchField, ui, Segmented } from '../../ui'
import { ReputationTag } from '../../ui/tags'
import { copyText } from '../../ui/toasts'
import page from '../page.module.css'
import { EntityList } from '../workspace/Entities'
import { Correlations } from '../workspace/Relations'
import { isTraining } from '../onboarding/scenario'
import styles from './indicators.module.css'

type Row = Indicator & { caseId: string; alertId: string }

const rowsOf = (item: Investigation): Row[] =>
  item.indicators.map((indicator) => ({ ...indicator, caseId: item.id, alertId: item.alertId }))

/** Pesquisa e filtro compartilhados pela aba do caso e pela área geral. */
function useIndicatorFilter(rows: Row[]) {
  const [query, setQuery] = useState('')
  const [reputation, setReputation] = useState('')
  const found = rows.filter(
    (row) =>
      (!reputation || row.reputation === reputation) &&
      matches(refang(query), row.value, row.source, row.notes, INDICATOR_TYPE[row.type], row.alertId),
  )
  const clear = () => {
    setQuery('')
    setReputation('')
  }
  const controls = (
    <>
      <SearchField
        label="Pesquisar indicadores"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <select
        className={`${ui.input} ${styles.filter}`}
        aria-label="Filtrar por reputação"
        value={reputation}
        onChange={(event) => setReputation(event.target.value)}
      >
        <option value="">Qualquer reputação</option>
        <Options labels={REPUTATION} />
      </select>
    </>
  )
  return { found, controls, clear, filtering: Boolean(query.trim() || reputation) }
}

const NoMatch = ({ onClear }: { onClear: () => void }) => (
  <Empty
    mood="searching"
    title="Nenhum indicador com esse filtro"
    action={<Button onClick={onClear}>Limpar filtros</Button>}
  >
    A pesquisa aceita valores desarmados, como 203[.]0[.]113[.]11.
  </Empty>
)

type View = 'indicators' | 'entities' | 'relations'

export function IndicatorsTab({ item }: { item: Investigation }) {
  const { state } = useLocation()
  const [view, setView] = useState<View>(state?.view ?? 'indicators')
  const [value, setValue] = useState('')
  return (
    <div data-tour="indicators">
      <div className={styles.views}>
        <Segmented
          label="O que ver"
          value={view}
          onChange={setView}
          options={[
            { value: 'indicators', label: 'Indicadores' },
            { value: 'entities', label: 'Entidades' },
            { value: 'relations', label: 'Relações' },
          ]}
        />
      </div>
      {view === 'indicators' && <CaseIndicators item={item} value={value} onDone={() => setValue('')} />}
      {view === 'entities' && (
        <EntityList
          item={item}
          onReputation={(chosen) => {
            setValue(chosen)
            setView('indicators')
          }}
        />
      )}
      {view === 'relations' && <Correlations item={item} />}
    </div>
  )
}

function CaseIndicators({ item, value, onDone }: { item: Investigation; value: string; onDone: () => void }) {
  const { state } = useLocation()
  const [adding, setAdding] = useState(Boolean(state?.compose || value))
  const { found, controls, clear, filtering } = useIndicatorFilter(rowsOf(item))
  return (
    <div>
      <div className={styles.bar}>
        {controls}
        <Button variant="primary" disabled={adding} onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> Adicionar
        </Button>
      </div>
      <Collapse open={adding}>
        <div className={styles.formWrap}>
          <IndicatorForm
            caseId={item.id}
            value={value}
            onClose={() => {
              setAdding(false)
              onDone()
            }}
          />
        </div>
      </Collapse>
      {found.length > 0 ? (
        <IndicatorList caseId={item.id} items={found} />
      ) : filtering ? (
        <NoMatch onClear={clear} />
      ) : (
        !adding && (
          <Empty mood="idle" title="Nenhum indicador ainda">
            IPs, domínios, URLs, hashes e e-mails do caso ficam aqui. Nada é consultado ou aberto
            automaticamente.
          </Empty>
        )
      )}
    </div>
  )
}

export function IndicatorsPage() {
  const { cases } = useWorkspace()
  const { found, controls, clear, filtering } = useIndicatorFilter(cases.flatMap(rowsOf))
  useEffect(() => setBaseMood(filtering ? 'searching' : 'idle'), [filtering])
  return (
    <div className={page.page}>
      <header className={page.head}>
        <div>
          <h1>Indicadores</h1>
          <p>Tudo o que apareceu nas suas investigações, em formato seguro para copiar.</p>
        </div>
        <Neko className={page.neko} />
      </header>
      <div className={styles.bar}>{controls}</div>
      {found.length > 0 ? (
        <IndicatorList items={found} />
      ) : filtering ? (
        <NoMatch onClear={clear} />
      ) : (
        <Empty
          title="Nenhum indicador registrado"
          action={
            <Link className={ui.button} to="/investigacoes">
              Abrir uma investigação
            </Link>
          }
        >
          Indicadores nascem dentro de um caso e aparecem aqui para você cruzar investigações.
        </Empty>
      )}
    </div>
  )
}

export function IndicatorList(props: {
  items: (Indicator | Row)[]
  caseId?: string
  compact?: boolean
}) {
  const { cases } = useWorkspace()
  return (
    <ul className={styles.list} data-compact={props.compact}>
      <AnimatePresence initial={false}>
        {props.items.map((item) => {
          const safe = visible(defang(item.value, item.type))
          const caseId = props.caseId ?? (item as Row).caseId
          const others = cases.filter(
            (entry) =>
              !isTraining(caseId) && entry.id !== caseId && entry.indicators.some((other) => other.value === item.value),
          )
          return (
            <motion.li
              key={`${caseId}-${item.id}`}
              layout="position"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <span className={styles.type}>{INDICATOR_TYPE[item.type]}</span>
              <div className={styles.value}>
                <span className="mono">{safe}</span>
                {!props.compact && (item.source || item.notes) && (
                  <p>{[item.notes, item.source && `Fonte: ${item.source}`].filter(Boolean).join(' ')}</p>
                )}
                {others.length > 0 && (
                  <p>
                    Também em{' '}
                    {others.map((other) => (
                      <Link key={other.id} to={`/investigacoes/${other.id}/indicadores`}>
                        {other.alertId}
                      </Link>
                    ))}
                  </p>
                )}
              </div>
              <ReputationTag value={item.reputation} />
              {!props.caseId && (
                <Link className="mono" to={`/investigacoes/${caseId}/indicadores`}>
                  {(item as Row).alertId}
                </Link>
              )}
              <span className={styles.actions}>
                <IconButton
                  label={`Copiar ${safe}`}
                  onClick={() => void copyText(safe, 'Copiado em formato seguro.')}
                >
                  <Copy aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Excluir ${safe}`}
                  onClick={() =>
                    removeItem(caseList(caseId, 'indicators'), item.id, 'Indicador excluído.')
                  }
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </span>
            </motion.li>
          )
        })}
      </AnimatePresence>
    </ul>
  )
}

/** Sugere o tipo pelo formato do valor. A analista sempre pode trocar. */
function guessType(value: string): IndicatorType | null {
  const text = refang(value)
  if (/^[a-z]+:\/\//i.test(text)) return 'url'
  if (text.includes('@')) return 'email'
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(text) || /^[0-9a-f]*:[0-9a-f:]+$/i.test(text)) return 'ip'
  if (/^[0-9a-f]{32}$|^[0-9a-f]{40}$|^[0-9a-f]{64}$/i.test(text)) return 'hash'
  return /^[\w-]+(\.[\w-]+)+$/.test(text) ? 'domain' : null
}

export function IndicatorForm({ caseId, onClose, value: initial = '' }: { caseId: string; onClose: () => void; value?: string }) {
  const { cases } = useWorkspace()
  const [type, setType] = useState<IndicatorType>(guessType(initial) ?? 'ip')
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const value = refang(data.value)
    if (!value) return setError('Informe o valor.')
    const existing = cases.find((item) => item.id === caseId)?.indicators
    if (existing?.some((item) => item.value === value && item.type === type)) {
      return setError('Esse indicador já está neste caso.')
    }
    addIndicator(caseId, {
      type,
      value,
      reputation: data.reputation as Reputation,
      source: data.source.trim(),
      notes: data.notes.trim(),
    })
    onClose()
  }

  return (
    <form className={styles.form} aria-label="Novo indicador" onSubmit={submit} noValidate>
      <Field
        label="Valor"
        error={error}
        hint="Pode colar desarmado. Nada é aberto ou consultado."
        className={styles.wide}
      >
        {(control) => (
          <input
            {...control}
            name="value"
            defaultValue={initial}
            className={`${control.className} mono`}
            autoFocus
            autoComplete="off"
            placeholder="203[.]0[.]113[.]11"
            onChange={(event) => {
              setError('')
              const guess = guessType(event.target.value)
              if (guess) setType(guess)
            }}
          />
        )}
      </Field>
      <Field label="Tipo">
        {(control) => (
          <select
            {...control}
            value={type}
            onChange={(event) => setType(event.target.value as IndicatorType)}
          >
            <Options labels={INDICATOR_TYPE} />
          </select>
        )}
      </Field>
      <Field label="Reputação">
        {(control) => (
          <select {...control} name="reputation" defaultValue="unknown">
            <Options labels={REPUTATION} />
          </select>
        )}
      </Field>
      <Field label="Onde verificou">
        {(control) => <input {...control} name="source" placeholder="Ex.: VirusTotal, log" />}
      </Field>
      <Field label="Observação">{(control) => <input {...control} name="notes" />}</Field>
      <div className={styles.formActions}>
        <Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary">
          Registrar indicador
        </Button>
      </div>
    </form>
  )
}
