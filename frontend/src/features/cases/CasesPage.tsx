import { ArrowLeft, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { createCase } from '../../data/actions'
import { mentor } from '../../data/mentor'
import { restoreDemo, usePreferences, useWorkspace } from '../../data/store'
import { sourceTime } from '../../domain/dates'
import { CASE_CATEGORIES, SEVERITY, STATUS } from '../../domain/labels'
import { matches } from '../../domain/text'
import { PLAYBOOKS } from '../../domain/playbooks/registry'
import type { InvestigationMode, Investigation, Severity } from '../../domain/types'
import { Button, Empty, Field, Options, SearchField, ui } from '../../ui'
import { DemoTag, SeverityTag, StatusTag } from '../../ui/tags'
import { USAGE } from '../onboarding/usage'
import list from '../list.module.css'
import page from '../page.module.css'
import styles from './cases.module.css'

export const CaseRow = ({ item }: { item: Investigation }) => (
  <li>
    <Link to={`/investigacoes/${item.id}`}>
      <span className="mono">{item.alertId}</span>
      <span className={list.main}>
        <strong>{item.title}</strong>
        <span>
          {item.category || 'Sem categoria'}
          <span className="mono">{sourceTime(item.eventTime)}</span>
          {item.isDemo && <DemoTag />}
        </span>
      </span>
      <span className={list.tags}>
        <SeverityTag value={item.severity} />
        <StatusTag value={item.status} />
      </span>
    </Link>
  </li>
)

export function CasesPage() {
  const { cases } = useWorkspace()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [severity, setSeverity] = useState('')
  const found = cases
    .filter(
      (item) =>
        (!status || item.status === status) &&
        (!severity || item.severity === severity) &&
        matches(query, item.alertId, item.title, item.category, item.summary),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const open = found.filter((item) => item.status !== 'closed')
  const closed = found.filter((item) => item.status === 'closed')

  return (
    <div className={page.page} data-tour="cases">
      <header className={page.head}>
        <div>
          <h1>Investigações</h1>
          <p>Um caderno para cada alerta.</p>
        </div>
        <Link to="/investigacoes/nova" className={`${ui.button} ${ui.primary}`}>
          <Plus aria-hidden="true" /> Iniciar investigação
        </Link>
      </header>
      {cases.length === 0 ? (
        <Empty
          mood="idle"
          title="Nenhuma investigação por aqui"
          action={<Button onClick={restoreDemo}>Recarregar o caso demonstrativo</Button>}
        >
          Comece um caso quando receber um alerta, ou explore o caso fictício.
        </Empty>
      ) : (
        <>
          <div className={styles.filters}>
            <SearchField
              label="Pesquisar investigações"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <select
              className={ui.input}
              aria-label="Filtrar por status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Qualquer status</option>
              <Options labels={STATUS} />
            </select>
            <select
              className={ui.input}
              aria-label="Filtrar por severidade"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
            >
              <option value="">Qualquer severidade</option>
              <Options labels={SEVERITY} />
            </select>
          </div>
          {found.length === 0 && (
            <Empty mood="searching" title="Nenhuma investigação com esse filtro">
              Tente parte do título, o ID do alerta ou a categoria.
            </Empty>
          )}
          {open.length > 0 && (
            <section className={list.group}>
              <h2>Em aberto</h2>
              <ul className={list.list}>
                {open.map((item) => (
                  <CaseRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          )}
          {closed.length > 0 && (
            <section className={list.group}>
              <h2>Concluídas</h2>
              <ul className={list.list}>
                {closed.map((item) => (
                  <CaseRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export function NewCasePage() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const { usage } = usePreferences()
  const [mode, setMode] = useState<InvestigationMode>(usage ? USAGE[usage].mode : 'guided')
  useEffect(() => mentor('case'), [])
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    if (!data.title.trim()) return setError('Dê um título para reconhecer o caso depois.')
    const id = createCase({
      alertId: data.alertId,
      title: data.title,
      category: data.category.trim(),
      severity: data.severity as Severity,
      eventTime: data.eventTime,
      summary: data.summary.trim(),
      mode,
      playbookId: data.playbook,
      alertSource: data.alertSource.trim(),
      detectedAt: data.detectedAt,
    })
    navigate(`/investigacoes/${id}${mode === 'guided' ? '/guia' : ''}`, { replace: true })
  }

  return (
    <div className={`${page.page} ${styles.newCase}`}>
      <Link to="/investigacoes" className={ui.quiet}>
        <ArrowLeft aria-hidden="true" /> Investigações
      </Link>
      <h1>Nova investigação</h1>
      <form onSubmit={submit} noValidate>
        <Field label="Título" error={error} className={styles.wide}>
          {(control) => (
            <input {...control} name="title" autoFocus maxLength={160} placeholder="Nome do alerta ou da suspeita" />
          )}
        </Field>
        <Field label="Playbook" hint="Dá para trocar depois sem perder respostas." className={styles.wide}>
          {(control) => (
            <select {...control} name="playbook" defaultValue={state?.playbook ?? PLAYBOOKS[0].id}>
              {PLAYBOOKS.map((playbook) => (
                <option key={playbook.id} value={playbook.id}>
                  {playbook.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="ID do alerta" hint="Se ficar vazio, criamos um.">
          {(control) => (
            <input {...control} name="alertId" className={`${control.className} mono`} maxLength={60} placeholder="THM-1024" />
          )}
        </Field>
        <Field label="Categoria">
          {(control) => (
            <>
              <input {...control} name="category" list="case-categories" maxLength={80} />
              <datalist id="case-categories">
                {CASE_CATEGORIES.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Severidade">
          {(control) => (
            <select {...control} name="severity" defaultValue="medium">
              <Options labels={SEVERITY} />
            </select>
          )}
        </Field>
        <Field label="Origem do alerta">
          {(control) => (
            <input {...control} name="alertSource" maxLength={120} placeholder="Ex.: Splunk, firewall, filtro de e-mail" />
          )}
        </Field>
        <Field label="Horário da detecção" hint="Quando o alerta foi gerado.">
          {(control) => <input {...control} name="detectedAt" type="datetime-local" step={1} />}
        </Field>
        <Field label="Horário da atividade" hint="Quando o evento aconteceu, segundo a fonte. Deixe vazio se não souber.">
          {(control) => (
            <input {...control} name="eventTime" type="datetime-local" step={1} />
          )}
        </Field>
        <Field label="O que o alerta diz" className={styles.wide}>
          {(control) => <textarea {...control} name="summary" rows={3} />}
        </Field>
        <fieldset className={styles.modes}>
          <legend>Como você quer investigar?</legend>
          {(
            [
              ['guided', 'Modo guiado', 'Uma pergunta por vez, com o motivo de cada uma.'],
              ['free', 'Modo livre', 'Registre em qualquer ordem, quando já conhece o caminho.'],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} data-checked={mode === value}>
              <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
              <span>
                <strong>{label}</strong>
                {hint}
              </span>
            </label>
          ))}
          <p className={ui.hint}>Dá para trocar a qualquer momento sem perder nada.</p>
        </fieldset>
        <div className={styles.actions}>
          <Button type="submit" variant="primary">
            Começar investigação
          </Button>
        </div>
      </form>
    </div>
  )
}
