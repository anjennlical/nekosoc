import {
  ArrowRight, Check, CircleDashed, GitCompareArrows, Link2, Lightbulb, List, MessageSquarePlus, Pencil, Plus, Share2, Trash2, Unlink, X,
} from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { caseList, removeItem, reviewRelation, saveLink } from '../../data/actions'
import { useWorkspace } from '../../data/store'
import { correlate, relationTitle, type Relation, type RelationLevel } from '../../domain/correlations/correlate'
import { acrossCases, valueRelations, type ValueRelation } from '../../domain/correlations/links'
import { caseEntities } from '../../domain/entities/catalog'
import { RELATION_KIND, RELATION_LEVEL } from '../../domain/labels'
import { evidenceCode } from '../../domain/report'
import { matches, refang, visible } from '../../domain/text'
import type { Investigation, RelationKind, RelationReview } from '../../domain/types'
import { Button, Collapse, Empty, Field, IconButton, Options, SearchField, Segmented, Tag, ui, type Tone } from '../../ui'
import styles from './insight.module.css'

const LOOK: Record<RelationLevel, [typeof Link2, Tone | undefined]> = {
  hypothesis: [Lightbulb, 'lavender'],
  direct: [Link2, 'rose'],
  contextual: [GitCompareArrows, 'amber'],
  insufficient: [Unlink, undefined],
}
const VERDICT: Record<ValueRelation['status'], [typeof Check, string, Tone | undefined]> = {
  suggested: [CircleDashed, 'Sugerida', 'lavender'],
  confirmed: [Check, 'Confirmada', 'green'],
  rejected: [X, 'Rejeitada', undefined],
}

/** Tudo o que liga uma informação a outra: evidências, valores e investigações. */
export function Correlations({ item }: { item: Investigation }) {
  const [view, setView] = useState<'list' | 'graph'>('list')
  const relations = valueRelations(item)
  return (
    <div className={styles.stack}>
      <p className="muted">Relações mostram o que combina nos registros. Nenhuma prova que uma coisa causou a outra.</p>
      <section aria-labelledby="pairs">
        <h2 id="pairs">Entre evidências</h2>
        <RelationList item={item} />
      </section>
      <section aria-labelledby="values" className={styles.stack}>
        <header className={styles.toolbar}>
          <h2 id="values">Entre valores</h2>
          <Segmented
            label="Forma de ver as relações"
            value={view}
            onChange={setView}
            options={[
              { value: 'list', label: 'Lista', icon: <List aria-hidden="true" /> },
              { value: 'graph', label: 'Mapa', icon: <Share2 aria-hidden="true" /> },
            ]}
          />
        </header>
        {view === 'graph' ? <RelationMap relations={relations} /> : <ValueRelations item={item} relations={relations} />}
      </section>
      <CrossCases item={item} />
    </div>
  )
}

const GROUP = 8

function ValueRelations({ item, relations }: { item: Investigation; relations: ValueRelation[] }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'' | ValueRelation['status']>('')
  const [composing, setComposing] = useState<ValueRelation | 'new'>()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const found = relations.filter((entry) => (!status || entry.status === status) && matches(refang(query), entry.from, entry.to, entry.note))
  const groups = Object.keys(RELATION_KIND).flatMap((kind) => {
    const list = found.filter((entry) => entry.kind === kind)
    return list.length > 0 ? [{ kind: kind as RelationKind, list }] : []
  })
  return (
    <>
      <div className={styles.toolbar}>
        <SearchField label="Pesquisar relações" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className={`${ui.input} ${styles.auto}`} aria-label="Filtrar por situação" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
          <option value="">Qualquer situação</option>
          {Object.entries(VERDICT).map(([value, [, label]]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <Button disabled={composing !== undefined} onClick={() => setComposing('new')}>
          <Plus aria-hidden="true" /> Registrar relação
        </Button>
      </div>
      {composing && (
        <RelationForm
          key={composing === 'new' ? 'new' : composing.id}
          item={item}
          relation={composing === 'new' ? undefined : composing}
          onClose={() => setComposing(undefined)}
        />
      )}
      {groups.length === 0 && (
        <p className="muted">
          {relations.length ? 'Nada com esse filtro.' : 'Os registros ainda não ligam valores entre si. Você pode anotar uma relação à mão.'}
        </p>
      )}
      {groups.map(({ kind, list }) => {
        const all = open.has(kind)
        return (
          <section key={kind} aria-label={RELATION_KIND[kind]}>
            <h3>{RELATION_KIND[kind]} ({list.length})</h3>
            <ul>
              {(all ? list : list.slice(0, GROUP)).map((entry) => (
                <ValueItem key={entry.id} item={item} relation={entry} onEdit={() => setComposing(entry)} />
              ))}
            </ul>
            {list.length > GROUP && (
              <Button
                variant="quiet"
                onClick={() => {
                  const next = new Set(open)
                  if (!next.delete(kind)) next.add(kind)
                  setOpen(next)
                }}
              >
                {all ? 'Mostrar menos' : `Mostrar as ${list.length}`}
              </Button>
            )}
          </section>
        )
      })}
    </>
  )
}

function ValueItem({ item, relation, onEdit }: { item: Investigation; relation: ValueRelation; onEdit: () => void }) {
  const [noting, setNoting] = useState(false)
  const [Icon, label, tone] = VERDICT[relation.status]
  const name = `${visible(relation.from)} e ${visible(relation.to)}`
  const codes = item.evidence.filter(({ id }) => relation.evidenceIds.includes(id)).map(({ number }) => evidenceCode(number))
  function save(change: { status?: ValueRelation['status']; note?: string }) {
    const status = change.status ?? relation.status
    const note = change.note ?? relation.note
    if (relation.origin === 'manual') {
      saveLink(item.id, { kind: relation.kind, from: relation.from, to: relation.to, evidenceIds: relation.evidenceIds, status, note }, relation.id)
    } else {
      reviewRelation(item.id, { id: relation.id, signature: relation.signature, verdict: status === 'suggested' ? '' : status, note }, name)
    }
  }
  const toggle = (status: 'confirmed' | 'rejected') => save({ status: relation.status === status ? 'suggested' : status })
  return (
    <li className={styles.relation} data-verdict={relation.status}>
      <div className={styles.valueRow}>
        <span className={`mono ${styles.pair}`}>
          <span>{visible(relation.from)}</span>
          <ArrowRight aria-label="e" />
          <span>{visible(relation.to)}</span>
        </span>
        <Tag tone={tone}><Icon aria-hidden="true" /> {label}</Tag>
      </div>
      <p className={styles.small}>
        {relation.basis} {codes.length > 0 ? `Evidências: ${codes.join(', ')}.` : 'Sem evidência vinculada.'}
      </p>
      {relation.note && !noting && <p className={styles.small}>Nota: {relation.note}</p>}
      <div className={styles.tight} role="group" aria-label={`Avaliar relação entre ${name}`}>
        <Button variant="quiet" aria-pressed={relation.status === 'confirmed'} onClick={() => toggle('confirmed')}>
          <Check aria-hidden="true" /> Confirmar
        </Button>
        <Button variant="quiet" aria-pressed={relation.status === 'rejected'} onClick={() => toggle('rejected')}>
          <X aria-hidden="true" /> Rejeitar
        </Button>
        <Button variant="quiet" aria-expanded={noting} onClick={() => setNoting(!noting)}>
          <MessageSquarePlus aria-hidden="true" /> Anotar
        </Button>
        {relation.origin === 'manual' && (
          <>
            <IconButton label={`Editar relação entre ${name}`} onClick={onEdit}><Pencil aria-hidden="true" /></IconButton>
            <IconButton label={`Excluir relação entre ${name}`} onClick={() => removeItem(caseList(item.id, 'links'), relation.id, 'Relação excluída.')}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          </>
        )}
      </div>
      <Collapse open={noting}>
        <textarea
          className={ui.input}
          rows={2}
          aria-label={`Anotação sobre ${name}`}
          placeholder="O que confirma ou enfraquece esta relação?"
          value={relation.note}
          onChange={(event) => save({ note: event.target.value })}
        />
      </Collapse>
    </li>
  )
}

function RelationForm({ item, relation, onClose }: { item: Investigation; relation?: ValueRelation; onClose: () => void }) {
  const list = useId()
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => refang(String(form.get(name) ?? ''))
    if (!text('from') || !text('to')) return setError('Preencha os dois lados da relação.')
    saveLink(
      item.id,
      {
        kind: form.get('kind') as RelationKind,
        from: text('from'),
        to: text('to'),
        note: String(form.get('note')).trim(),
        evidenceIds: form.getAll('evidence').map(String),
        status: relation?.status ?? 'suggested',
      },
      relation?.id,
    )
    onClose()
  }
  return (
    <form className={styles.relationForm} aria-label={relation ? 'Editar relação' : 'Nova relação'} onSubmit={submit} noValidate>
      <datalist id={list}>
        {caseEntities(item).slice(0, 200).map(({ key, value }) => <option key={key} value={value} />)}
      </datalist>
      <Field label="Tipo">
        {(control) => (
          <select {...control} name="kind" defaultValue={relation?.kind ?? 'other'}><Options labels={RELATION_KIND} /></select>
        )}
      </Field>
      <Field label="De" error={error}>
        {(control) => <input {...control} name="from" list={list} defaultValue={relation?.from} autoComplete="off" autoFocus maxLength={2000} />}
      </Field>
      <Field label="Para">
        {(control) => <input {...control} name="to" list={list} defaultValue={relation?.to} autoComplete="off" maxLength={2000} />}
      </Field>
      <Field label="Observação" className={styles.wide}>
        {(control) => <input {...control} name="note" defaultValue={relation?.note} />}
      </Field>
      {item.evidence.length > 0 && (
        <fieldset className={styles.wide}>
          <legend>Evidências que sustentam</legend>
          <div className={styles.checks}>
            {item.evidence.map(({ id, number, title }) => (
              <label key={id}>
                <input type="checkbox" name="evidence" value={id} defaultChecked={relation?.evidenceIds.includes(id)} />
                <span className="mono">{evidenceCode(number)}</span> {title}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className={`${styles.wide} ${styles.formActions}`}>
        <Button onClick={onClose}>Cancelar</Button>
        <Button type="submit" variant="primary">{relation ? 'Salvar relação' : 'Registrar relação'}</Button>
      </div>
    </form>
  )
}

const MAP_LIMIT = 14

/** Duas colunas ligadas por linhas. A lista ao lado tem a mesma informação, e mais. */
function RelationMap({ relations }: { relations: ValueRelation[] }) {
  const active = relations.filter(({ status }) => status !== 'rejected')
  const order = { confirmed: 0, suggested: 1, rejected: 2 }
  const shown = active.toSorted((a, b) => order[a.status] - order[b.status]).slice(0, MAP_LIMIT)
  if (shown.length === 0) return <p className="muted">Sem relações para desenhar.</p>
  const left = [...new Set(shown.map(({ from }) => from))]
  const right = [...new Set(shown.map(({ to }) => to))]
  const height = Math.max(left.length, right.length) * 44 + 12
  const y = (list: string[], value: string) => (height / (list.length + 1)) * (list.indexOf(value) + 1)
  const cut = (value: string) => { const text = visible(value); return text.length > 38 ? `${text.slice(0, 36)}…` : text }
  return (
    <figure className={styles.map}>
      <svg viewBox={`0 0 760 ${height}`} role="img" aria-label={`Mapa com ${shown.length} relações. A visão em lista traz os detalhes.`}>
        {shown.map(({ id, from, to, status }) => (
          <path key={id} d={`M292 ${y(left, from)} C 380 ${y(left, from)}, 380 ${y(right, to)}, 468 ${y(right, to)}`} data-status={status} />
        ))}
        {left.map((value) => <Node key={value} x={4} y={y(left, value)} text={cut(value)} title={visible(value)} />)}
        {right.map((value) => <Node key={value} x={468} y={y(right, value)} text={cut(value)} title={visible(value)} />)}
      </svg>
      <figcaption className="muted">
        Linha cheia: confirmada. Linha tracejada: sugerida.
        {active.length > shown.length && ` Mostrando ${shown.length} de ${active.length}.`}
      </figcaption>
    </figure>
  )
}

const Node = ({ x, y, text, title }: { x: number; y: number; text: string; title: string }) => (
  <g>
    <title>{title}</title>
    <rect x={x} y={y - 16} width="288" height="32" rx="9" />
    <text x={x + 12} y={y + 4}>{text}</text>
  </g>
)

function CrossCases({ item }: { item: Investigation }) {
  const { cases } = useWorkspace()
  const shared = acrossCases(item, cases)
  return (
    <section aria-labelledby="across">
      <h2 id="across">Em outras investigações</h2>
      {shared.length === 0 ? (
        <p className="muted">Nenhum indicador deste caso aparece em outra investigação.</p>
      ) : (
        <ul>
          {shared.map(({ value, cases: found }) => (
            <li key={value} className={styles.relation}>
              <span className="mono">{visible(value)}</span>
              <p className={styles.small}>
                Também em{' '}
                {found.map((entry, index) => (
                  <span key={entry.id}>
                    {index > 0 && ', '}
                    <Link to={`/investigacoes/${entry.id}/indicadores`}>{entry.alertId}</Link>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function RelationList({ item }: { item: Investigation }) {
  const relations = correlate(item)
  if (relations.length === 0) {
    return (
      <Empty mood="searching" title="Nenhuma relação encontrada">
        Registre evidências de pelo menos duas fontes. Hipóteses e conclusões não entram na comparação.
      </Empty>
    )
  }
  return (
    <ul>
      {relations.map((relation) => (
        <RelationItem key={relation.id} caseId={item.id} relation={relation} />
      ))}
    </ul>
  )
}

function RelationItem({ caseId, relation }: { caseId: string; relation: Relation }) {
  const [Icon, tone] = LOOK[relation.level]
  const { review } = relation
  const [noting, setNoting] = useState(Boolean(review?.note))
  const save = (change: Partial<RelationReview>) =>
    reviewRelation(
      caseId,
      { id: relation.id, signature: relation.signature, verdict: review?.verdict ?? '', note: review?.note ?? '', ...change },
      relationTitle(relation),
    )
  const toggle = (verdict: 'confirmed' | 'rejected') =>
    save({ verdict: review?.verdict === verdict ? '' : verdict })

  return (
    <li className={styles.relation} data-verdict={review?.verdict}>
      <header>
        <Tag tone={tone}>
          <Icon aria-hidden="true" /> {RELATION_LEVEL[relation.level]}
        </Tag>
        <span className={styles.pair}>
          <span>
            <span className="mono">{evidenceCode(relation.a.number)}</span> {relation.a.title}
          </span>
          <ArrowRight aria-label="e" />
          <span>
            <span className="mono">{evidenceCode(relation.b.number)}</span> {relation.b.title}
          </span>
        </span>
      </header>
      <p>{relation.explanation}</p>
      {relation.shared.length > 0 && (
        <p className={styles.shared}>
          {relation.shared.map((entry) => (
            <span key={`${entry.label}${entry.value}`}>
              {entry.label}: <span className="mono">{visible(entry.value)}</span>
            </span>
          ))}
        </p>
      )}
      <div className={styles.actionsRow} role="group" aria-label={`Avaliar relação ${relationTitle(relation)}`}>
        <Button aria-pressed={review?.verdict === 'confirmed'} onClick={() => toggle('confirmed')}>
          <Check aria-hidden="true" /> {review?.verdict === 'confirmed' ? 'Confirmada' : 'Confirmar'}
        </Button>
        <Button aria-pressed={review?.verdict === 'rejected'} onClick={() => toggle('rejected')}>
          <X aria-hidden="true" /> {review?.verdict === 'rejected' ? 'Rejeitada' : 'Rejeitar'}
        </Button>
        <Button variant="quiet" aria-expanded={noting} onClick={() => setNoting(!noting)}>
          <MessageSquarePlus aria-hidden="true" /> Anotar
        </Button>
      </div>
      <Collapse open={noting}>
        <textarea
          className={ui.input}
          style={{ marginTop: 10 }}
          rows={2}
          aria-label={`Anotação sobre ${relationTitle(relation)}`}
          placeholder="O que confirma ou enfraquece esta relação?"
          value={review?.note ?? ''}
          onChange={(event) => save({ note: event.target.value })}
        />
      </Collapse>
    </li>
  )
}
