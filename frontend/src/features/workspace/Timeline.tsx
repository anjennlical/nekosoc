import { EllipsisVertical, Eye, Laptop, Link2, Mail, Pencil, PencilLine, Plus, Search, ShieldCheck, Trash2, UserRound, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { addEvent, caseList, editCase, editEvent, removeItem } from '../../data/actions'
import { sourceTime } from '../../domain/dates'
import { VERIFICATION } from '../../domain/labels'
import { evidenceCode } from '../../domain/report'
import { visible } from '../../domain/text'
import { buildTimeline, localZone, type TimelineEntry } from '../../domain/timeline'
import { isZone } from '../../domain/timestamps'
import type { Investigation, TimelineEvent, TimelineIcon, Verification } from '../../domain/types'
import { Button, Collapse, Empty, Field, Menu, Options, Segmented, Tag, type MenuItem } from '../../ui'
import styles from './timeline.module.css'

const ICON: Record<TimelineIcon, LucideIcon> = {
  mail: Mail,
  search: Search,
  shield: ShieldCheck,
  host: Laptop,
  user: UserRound,
  note: PencilLine,
}
const ICON_LABEL: Record<TimelineIcon, string> = {
  mail: 'E-mail',
  shield: 'Controle de segurança',
  host: 'Dispositivo',
  user: 'Autenticação',
  search: 'Consulta',
  note: 'Outro',
}
const KIND: Record<TimelineEvent['kind'], string> = { observed: 'Evento observado', action: 'Ação da análise' }

export function Timeline(props: { events: TimelineEntry[]; highlight?: string; menu?: (event: TimelineEntry) => MenuItem[] }) {
  return (
    <ol className={styles.timeline}>
      <AnimatePresence initial={false}>
        {props.events.map((event, index) => {
          const Icon = ICON[event.icon]
          const day = event.clock.slice(0, 10)
          const newDay = props.menu && day !== (props.events[index - 1]?.clock.slice(0, 10) ?? null)
          const items = props.menu?.(event) ?? []
          return (
            <motion.li
              key={event.id}
              layout="position"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              data-new={event.id === props.highlight}
              data-kind={event.kind}
            >
              {newDay && <h3>{day ? sourceTime(day) : 'Sem horário informado'}</h3>}
              <div className={styles.event}>
                <time className="mono" dateTime={event.utc ?? (event.clock || undefined)}>
                  {event.clock.slice(11, 16) || '--:--'}
                </time>
                <Icon aria-hidden="true" />
                <div>
                  <strong>{visible(event.title)}</strong>
                  {event.description && <p>{visible(event.description)}</p>}
                  {props.menu && <Origin event={event} />}
                  <div className={styles.tags}>
                    <Tag tone={event.kind === 'observed' ? 'rose' : 'lavender'}>{KIND[event.kind]}</Tag>
                    {event.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}
                    {props.menu && event.verification !== 'unverified' && (
                      <Tag tone={event.verification === 'verified' ? 'green' : 'amber'}>{VERIFICATION[event.verification]}</Tag>
                    )}
                  </div>
                  {props.menu && event.connections.length > 0 && (
                    <ul className={styles.connections}>
                      {[...new Set(event.connections)].slice(0, 4).map((text) => (
                        <li key={text}><Link2 aria-hidden="true" /> {text}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {items.length > 0 && <Menu label={`Ações de ${event.title}`} icon={<EllipsisVertical aria-hidden="true" />} items={items} />}
              </div>
            </motion.li>
          )
        })}
      </AnimatePresence>
    </ol>
  )
}

/** Fonte e horário original. O fuso nunca é presumido. */
function Origin({ event }: { event: TimelineEntry }) {
  const zone = event.timezone === 'Z' ? 'UTC' : event.timezone && `UTC${event.timezone}`
  const original = event.kind === 'action' && event.automatic ? '' : event.original
  const parts = [
    event.source,
    original && `na fonte: ${visible(original.replace('T', ' '))}${zone && !original.includes(event.timezone) ? ` ${zone}` : ''}`,
    event.utc && event.kind === 'observed' && `UTC: ${event.utc.replace('T', ' ').replace('Z', '')}`,
    !event.utc && event.at && 'fuso não informado',
  ].filter(Boolean)
  return parts.length > 0 ? <p className={styles.origin}>{parts.join(', ')}</p> : null
}

type Filter = 'all' | TimelineEvent['kind']

export function TimelineTab({ item }: { item: Investigation }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const [composing, setComposing] = useState<TimelineEvent | 'new' | null>(state?.compose ? 'new' : null)
  const [added, setAdded] = useState<string>()
  const [filter, setFilter] = useState<Filter>('all')
  const all = buildTimeline(item, { zone: localZone() })
  const events = all.filter(({ kind }) => filter === 'all' || kind === filter)
  const mixed = events.some(({ utc, at }) => at && !utc) && events.some(({ utc, kind }) => utc && kind === 'observed')

  function menu(event: TimelineEntry): MenuItem[] {
    const evidence: MenuItem[] = event.evidenceIds.length > 0
      ? [{ label: 'Ver evidências', icon: <Eye />, run: () => navigate(`/investigacoes/${item.id}/evidencias`) }]
      : []
    if (event.automatic) return evidence
    const saved = item.timeline.find(({ id }) => id === event.id)
    return [
      ...(saved ? [{ label: 'Editar evento', icon: <Pencil />, run: () => setComposing(saved) }] : []),
      ...evidence,
      { label: 'Excluir evento', icon: <Trash2 />, run: () => removeItem(caseList(item.id, 'timeline'), event.id, 'Evento excluído.') },
    ]
  }

  return (
    <div data-tour="timeline">
      <div className={styles.bar}>
        <Segmented
          label="Filtrar eventos"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Tudo (${all.length})` },
            { value: 'observed', label: 'Observados' },
            { value: 'action', label: 'Ações da análise' },
          ]}
        />
        {!composing && (
          <Button variant="primary" onClick={() => setComposing('new')}>
            <Plus aria-hidden="true" /> Adicionar evento
          </Button>
        )}
      </div>
      <Zone item={item} mixed={mixed} />
      <Collapse open={composing !== null}>
        {composing && (
          <EventForm
            key={composing === 'new' ? 'new' : composing.id}
            item={item}
            event={composing === 'new' ? undefined : composing}
            onClose={(id) => {
              setComposing(null)
              if (id) setAdded(id)
            }}
          />
        )}
      </Collapse>
      {events.length ? (
        <Timeline events={events} highlight={added} menu={menu} />
      ) : (
        !composing && (
          <Empty title="A história ainda não começou" mood="idle">
            Adicione o primeiro evento. Colocar os fatos em ordem costuma revelar o que falta investigar.
          </Empty>
        )
      )}
    </div>
  )
}

const ZONES = ['Z', ...Array.from({ length: 27 }, (_, index) => index - 12).filter(Boolean).map((hour) => `${hour < 0 ? '-' : '+'}${String(Math.abs(hour)).padStart(2, '0')}:00`), '+03:30', '+05:30']
const zoneLabel = (zone: string) => (zone === 'Z' ? 'UTC' : `UTC${zone}`)

export const ZoneSelect = ({ item, ...control }: { item: Investigation; id?: string; className?: string }) => (
  <select {...control} value={item.timezone} onChange={(event) => editCase(item.id, (draft) => void (draft.timezone = event.target.value))}>
    <option value="">Não informado</option>
    {[...new Set([...ZONES, ...(item.timezone ? [item.timezone] : [])])].map((zone) => (
      <option key={zone} value={zone}>{zoneLabel(zone)}</option>
    ))}
  </select>
)

function Zone({ item, mixed }: { item: Investigation; mixed: boolean }) {
  return (
    <div className={styles.zone}>
      <Field label="Fuso das fontes">{(control) => <ZoneSelect item={item} {...control} />}</Field>
      <p className="muted">
        {item.timezone
          ? 'Horários convertidos para o relógio deste computador. O original aparece em cada evento.'
          : 'Sem fuso informado, os horários aparecem como estão em cada fonte.'}
        {mixed && ' Alguns eventos têm fuso e outros não, então a ordem entre eles pode não ser exata.'}
      </p>
    </div>
  )
}

function EventForm({ item, event, onClose }: { item: Investigation; event?: TimelineEvent; onClose: (id?: string) => void }) {
  const [errors, setErrors] = useState<{ title?: string; zone?: string }>({})
  function submit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault()
    const form = new FormData(submitted.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    const next = {
      title: text('title') ? undefined : 'Diga o que aconteceu.',
      zone: isZone(text('timezone')) ? undefined : 'Use Z ou um valor como -03:00.',
    }
    setErrors(next)
    if (next.title || next.zone) return
    const input: Omit<TimelineEvent, 'id'> = {
      at: text('at'),
      timezone: text('at') ? text('timezone') : '',
      icon: text('icon') as TimelineIcon,
      title: text('title'),
      description: text('description'),
      kind: text('kind') as TimelineEvent['kind'],
      source: text('source'),
      verification: text('verification') as Verification,
      evidenceIds: form.getAll('evidence').map(String),
      tags: [...new Set(text('tags').split(',').map((tag) => tag.trim()).filter(Boolean))],
    }
    if (event) editEvent(item.id, event.id, input)
    onClose(event ? event.id : addEvent(item.id, input))
  }
  return (
    <form className={styles.form} aria-label={event ? 'Editar evento' : 'Novo evento'} onSubmit={submit} noValidate>
      <Field label="O que aconteceu" error={errors.title} className={styles.wide}>
        {(control) => <input {...control} name="title" autoFocus maxLength={300} defaultValue={event?.title} placeholder="Ex.: E-mail recebido" />}
      </Field>
      <Field label="Tipo">
        {(control) => <select {...control} name="kind" defaultValue={event?.kind ?? 'observed'}><Options labels={KIND} /></select>}
      </Field>
      <Field label="Categoria">
        {(control) => <select {...control} name="icon" defaultValue={event?.icon ?? 'shield'}><Options labels={ICON_LABEL} /></select>}
      </Field>
      <Field label="Horário na fonte" hint="Deixe vazio se a fonte não informa.">
        {(control) => <input {...control} name="at" type="datetime-local" step={1} defaultValue={event?.at} />}
      </Field>
      <Field label="Fuso, se conhecido" error={errors.zone}>
        {(control) => <input {...control} name="timezone" defaultValue={event?.timezone} placeholder="Ex.: Z ou -03:00" maxLength={6} />}
      </Field>
      <Field label="Fonte">
        {(control) => <input {...control} name="source" defaultValue={event?.source} placeholder="Ex.: Splunk" maxLength={160} />}
      </Field>
      <Field label="Verificação">
        {(control) => <select {...control} name="verification" defaultValue={event?.verification ?? 'unverified'}><Options labels={VERIFICATION} /></select>}
      </Field>
      <Field label="Detalhes" className={styles.wide}>
        {(control) => <textarea {...control} name="description" rows={2} defaultValue={event?.description} />}
      </Field>
      <Field label="Tags" hint="Separe por vírgula" className={styles.wide}>
        {(control) => <input {...control} name="tags" defaultValue={event?.tags.join(', ')} placeholder="SIEM, Phishing" />}
      </Field>
      {item.evidence.length > 0 && (
        <fieldset className={`${styles.wide} ${styles.checks}`}>
          <legend>Evidências vinculadas</legend>
          {item.evidence.map(({ id, number, title }) => (
            <label key={id}>
              <input type="checkbox" name="evidence" value={id} defaultChecked={event?.evidenceIds.includes(id)} />
              <span className="mono">{evidenceCode(number)}</span> {title}
            </label>
          ))}
        </fieldset>
      )}
      <div className={styles.formActions}>
        <Button onClick={() => onClose()}>Cancelar</Button>
        <Button type="submit" variant="primary">{event ? 'Salvar evento' : 'Adicionar evento'}</Button>
      </div>
    </form>
  )
}
