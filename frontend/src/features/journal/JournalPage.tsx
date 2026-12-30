import { CirclePause, CirclePlay, CircleCheck, Download, FileText, FolderClock, Play, Plus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { activeShift, addActivity, endShift, isPaused, linkCase, pauseShift, removeActivity, resumeCases, resumeShift, startShift, writeShift } from '../../data/actions'
import { downloadBackup } from '../../data/backup'
import { fileName, saveFile } from '../../data/files'
import { useWorkspace } from '../../data/store'
import { moment, relativeDay, time } from '../../domain/dates'
import { shiftToMarkdown } from '../../domain/reports/document'
import { duration, searchShifts, shiftCases, shiftSummary, workedMinutes } from '../../domain/shift'
import type { Shift, WorkspaceData } from '../../domain/types'
import { Neko } from '../../mascot/Neko'
import { Button, Empty, Field, IconButton, Menu, SearchField, Tag, ui } from '../../ui'
import { DemoTag, StatusTag } from '../../ui/tags'
import page from '../page.module.css'
import styles from './journal.module.css'

/** Todos os turnos, do atual ao mais antigo. Nada some: um turno só é encerrado, nunca apagado. */
export function JournalPage() {
  const data = useWorkspace()
  const { shiftId } = useParams()
  const [query, setQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [category, setCategory] = useState('')
  const current = activeShift(data)
  const found = searchShifts(data, { query, from, to, category })
  const shift = data.shifts.find(({ id }) => id === shiftId) ?? current ?? found[0]
  const categories = [...new Set(data.cases.map((item) => item.category).filter(Boolean))].sort()
  const filtering = Boolean(query.trim() || from || to || category)

  return (
    <div className={page.page}>
      <header className={page.head}>
        <div>
          <h1>Diário de turnos</h1>
          <p>O que você fez, o que terminou e o que ficou para depois.</p>
        </div>
        <Neko className={page.neko} />
      </header>
      {!current && <StartShift data={data} />}
      {data.shifts.length === 0 ? (
        <Empty mood="idle" title="Nenhum turno registrado">
          Inicie um turno para acompanhar casos, atividades e pendências em um lugar só.
        </Empty>
      ) : (
        <div className={styles.columns}>
          <aside aria-label="Turnos">
            <div className={styles.filters}>
              <SearchField label="Caso, indicador ou palavra" value={query} onChange={(event) => setQuery(event.target.value)} />
              <div className={styles.dates}>
                <Field label="De">{(control) => <input {...control} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />}</Field>
                <Field label="Até">{(control) => <input {...control} type="date" value={to} onChange={(event) => setTo(event.target.value)} />}</Field>
              </div>
              {categories.length > 0 && (
                <select className={ui.input} aria-label="Categoria dos casos" value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">Qualquer categoria</option>
                  {categories.map((name) => <option key={name}>{name}</option>)}
                </select>
              )}
              {filtering && (
                <Button variant="quiet" onClick={() => { setQuery(''); setFrom(''); setTo(''); setCategory('') }}>
                  Limpar filtros
                </Button>
              )}
            </div>
            <ul className={styles.list}>
              {found.map((entry) => (
                <li key={entry.id}>
                  <Link to={`/diario/${entry.id}`} aria-current={entry.id === shift?.id ? 'page' : undefined}>
                    <strong>{entry.title}</strong>
                    <span>{moment(entry.startedAt)}{entry.endedAt ? `, ${duration(workedMinutes(entry))}` : ', em andamento'}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {found.length === 0 && <p className="muted">Nenhum turno com esse filtro.</p>}
          </aside>
          {shift && <ShiftDetail key={shift.id} shift={shift} data={data} />}
        </div>
      )}
    </div>
  )
}

export function StartShift({ data }: { data: WorkspaceData }) {
  const [title, setTitle] = useState('')
  const last = data.shifts.filter(({ endedAt }) => endedAt).toSorted((a, b) => b.endedAt!.localeCompare(a.endedAt!))[0]
  const pending = last ? shiftCases(last, data.cases).pending.filter(({ status }) => status !== 'closed') : []
  const [carry, setCarry] = useState(true)
  return (
    <form
      className={styles.start}
      onSubmit={(event) => {
        event.preventDefault()
        startShift(title, carry ? pending.map(({ id }) => id) : [])
        setTitle('')
      }}
    >
      <h2>Começar um turno</h2>
      {last?.handoff && (
        <p className={styles.reminder}>
          <strong>Do turno anterior:</strong> {last.handoff}
        </p>
      )}
      <div className={styles.startRow}>
        <input
          className={ui.input}
          aria-label="Nome do turno"
          placeholder="Ex.: SOC Simulator, noite"
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button type="submit" variant="primary">
          <Play aria-hidden="true" /> Iniciar turno
        </Button>
      </div>
      {pending.length > 0 && (
        <label className={styles.carry}>
          <input type="checkbox" checked={carry} onChange={(event) => setCarry(event.target.checked)} />
          Retomar {pending.length === 1 ? `o caso pendente (${pending[0].alertId})` : `os ${pending.length} casos pendentes`}
        </label>
      )}
    </form>
  )
}

export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function ShiftDetail({ shift, data }: { shift: Shift; data: WorkspaceData }) {
  const now = useNow()
  const navigate = useNavigate()
  const current = activeShift(data)
  const running = !shift.endedAt
  const paused = running && isPaused(shift)
  const { done, pending, missing } = shiftCases(shift, data.cases)
  const others = data.cases.filter(({ id }) => !shift.caseIds.includes(id))
  const carry = pending.filter(({ id, status }) => status !== 'closed' && !current?.caseIds.includes(id))

  function note(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = String(new FormData(event.currentTarget).get('activity')).trim()
    if (!text) return
    addActivity(shift.id, text)
    event.currentTarget.reset()
  }

  return (
    <article className={styles.detail} aria-label={`Turno ${shift.title}`}>
      <header>
        <div>
          <input
            className={styles.title}
            aria-label="Nome do turno"
            value={shift.title}
            maxLength={80}
            onChange={(event) => writeShift(shift.id, { title: event.target.value })}
          />
          <p className={styles.meta}>
            <span>
              {relativeDay(shift.startedAt)}, {time(shift.startedAt)} {shift.endedAt ? `às ${time(shift.endedAt)}` : 'até agora'}
            </span>
            <span>{duration(workedMinutes(shift, now))} de trabalho</span>
            {shift.pauses.length > 0 && <span>{shift.pauses.length === 1 ? '1 pausa' : `${shift.pauses.length} pausas`}</span>}
            {paused && <Tag tone="amber"><CirclePause aria-hidden="true" /> Pausado</Tag>}
            {running && !paused && <Tag tone="green"><CirclePlay aria-hidden="true" /> Em andamento</Tag>}
            {shift.isDemo && <DemoTag />}
          </p>
        </div>
        <Menu
          label="Exportar turno"
          icon={<Download aria-hidden="true" />}
          items={[
            { label: 'Resumo em Markdown', icon: <FileText />, run: () => saveFile(`${fileName('turno', shift.title, shift.startedAt.slice(0, 10))}.md`, shiftToMarkdown(shift, data), 'text/markdown') },
            { label: 'Turno e casos, para restaurar', icon: <FolderClock />, run: () => void downloadBackup('shift', shift.id, shift.title) },
          ]}
        />
      </header>
      <p>{shiftSummary(shift, data)}</p>
      {running && <ShiftControls shift={shift} />}

      <section>
        <h3>Casos do turno</h3>
        {[...pending, ...done].length === 0 && <p className="muted">Os casos em que você trabalha entram aqui sozinhos.</p>}
        <ul className={styles.cases}>
          {[...pending, ...done].map((item) => (
            <li key={item.id}>
              <Link to={`/investigacoes/${item.id}`}>
                <span className="mono">{item.alertId}</span> {item.title}
              </Link>
              {shift.closing ? <Tag tone={done.includes(item) ? 'green' : 'amber'}>{done.includes(item) ? 'Concluído' : 'Ficou pendente'}</Tag> : <StatusTag value={item.status} />}
              {running && (
                <IconButton label={`Tirar ${item.alertId} do turno`} onClick={() => linkCase(shift.id, item.id, false)}>
                  <X aria-hidden="true" />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
        {missing > 0 && <p className="muted">{missing === 1 ? '1 caso deste turno foi excluído depois.' : `${missing} casos deste turno foram excluídos depois.`}</p>}
        {running && others.length > 0 && (
          <select
            className={`${ui.input} ${styles.link}`}
            aria-label="Associar um caso ao turno"
            value=""
            onChange={(event) => event.target.value && linkCase(shift.id, event.target.value, true)}
          >
            <option value="">Associar outro caso</option>
            {others.map((item) => <option key={item.id} value={item.id}>{item.alertId} {item.title}</option>)}
          </select>
        )}
        {!running && current && carry.length > 0 && (
          <Button
            onClick={() => {
              resumeCases(carry.map(({ id }) => id))
              navigate(`/diario/${current.id}`)
            }}
          >
            <Play aria-hidden="true" /> Retomar no turno atual
          </Button>
        )}
      </section>

      <section>
        <h3>Atividades fora dos alertas</h3>
        {shift.activities.length === 0 && <p className="muted">Estudo, reunião, ajuste de regra: registre o que não virou caso.</p>}
        <ul className={styles.activities}>
          {shift.activities.map((entry) => (
            <li key={entry.id}>
              <time className="mono">{time(entry.at)}</time>
              <span>{entry.text}</span>
              {running && (
                <IconButton label={`Excluir atividade: ${entry.text.slice(0, 40)}`} onClick={() => removeActivity(shift.id, entry.id)}>
                  <X aria-hidden="true" />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
        {running && (
          <form className={styles.startRow} onSubmit={note}>
            <input className={ui.input} name="activity" aria-label="Nova atividade" placeholder="Ex.: Revisei as regras de phishing" maxLength={500} />
            <Button type="submit"><Plus aria-hidden="true" /> Registrar</Button>
          </form>
        )}
      </section>

      <Field label="Observações do turno">
        {(control) => <textarea {...control} rows={3} value={shift.notes} onChange={(event) => writeShift(shift.id, { notes: event.target.value })} />}
      </Field>
      <Field label="Para o próximo turno" hint="Aparece quando você iniciar o seguinte.">
        {(control) => <textarea {...control} rows={2} placeholder="O que ficou pendente?" value={shift.handoff} onChange={(event) => writeShift(shift.id, { handoff: event.target.value })} />}
      </Field>
    </article>
  )
}

/** Pausar, retomar e encerrar. Usado aqui e no início. */
export function ShiftControls({ shift }: { shift: Shift }) {
  return (
    <div className={styles.controls}>
      {isPaused(shift) ? (
        <Button onClick={() => resumeShift(shift.id)}>
          <CirclePlay aria-hidden="true" /> Retomar turno
        </Button>
      ) : (
        <Button onClick={() => pauseShift(shift.id)}>
          <CirclePause aria-hidden="true" /> Pausar
        </Button>
      )}
      <Button onClick={() => endShift(shift.id)}>
        <CircleCheck aria-hidden="true" /> Encerrar turno
      </Button>
    </div>
  )
}
