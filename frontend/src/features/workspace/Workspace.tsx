import {
  ChartNoAxesColumnIncreasing,
  Clock,
  FileText,
  House,
  Layers,
  PencilLine,
  History,
  SlidersHorizontal,
  Target,
  TerminalSquare,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, NavLink, useLocation, useParams } from 'react-router-dom'
import { changePlaybook, editCase, openCase } from '../../data/actions'
import { demoCase } from '../../data/demo'
import { findCase, usePreferences, useWorkspace } from '../../data/store'
import { extract, isObservation } from '../../domain/entities/extract'
import { visible } from '../../domain/text'
import { moment } from '../../domain/dates'
import { buildTimeline, localZone } from '../../domain/timeline'
import { evaluate } from '../../domain/investigation-engine/evaluate'
import { PLAYBOOKS } from '../../domain/playbooks/registry'
import type { Investigation } from '../../domain/types'
import { RichEditor } from '../../editor/RichEditor'
import { setBaseMood, type Mood } from '../../mascot/mood'
import { Button, Chevron, Collapse, Empty, Field, SaveIndicator, ui } from '../../ui'
import { ActionTag } from '../../ui/tags'
import { Coach } from '../onboarding/Coach'
import { EXAMPLE_ID, TUTORIAL_ID } from '../onboarding/scenario'
import { openTutorial } from '../onboarding/tutorial'
import { QueriesTab } from '../queries/QueriesTab'
import { IndicatorsTab } from '../indicators/Indicators'
import { ReportBuilder } from '../reports/ReportBuilder'
import { CaseHeader } from './CaseHeader'
import { EvidenceTab } from './EvidenceTab'
import { GuideView } from './GuideView'
import { NextSteps } from './Insight'
import { PlaybookPanel } from './PlaybookPanel'
import { Timeline, TimelineTab, ZoneSelect } from './Timeline'
import styles from './workspace.module.css'

const TABS = [
  { slug: '', label: 'Visão geral', Icon: House },
  { slug: 'evidencias', label: 'Evidências', Icon: Layers },
  { slug: 'indicadores', label: 'Indicadores', Icon: ChartNoAxesColumnIncreasing },
  { slug: 'consultas', label: 'Consultas', Icon: TerminalSquare },
  { slug: 'linha-do-tempo', label: 'Linha do tempo', Icon: Clock },
  { slug: 'anotacoes', label: 'Anotações', Icon: PencilLine },
  { slug: 'relatorio', label: 'Relatório', Icon: FileText },
]

const MOOD: Record<string, Mood> = { guia: 'thinking', consultas: 'searching', indicadores: 'searching' }

export function WorkspacePage() {
  const { id = '', tab = '' } = useParams()
  const data = useWorkspace()
  const { onboarding } = usePreferences()
  const training = id === TUTORIAL_ID
  const example = useMemo(() => ({ ...demoCase(), id: EXAMPLE_ID }), [])
  // O caso de exemplo só existe na tela, durante o tour.
  const item = id === EXAMPLE_ID ? example : findCase(data, id)
  const found = Boolean(item)

  useEffect(() => {
    if (found) openCase(id)
  }, [found, id])
  useEffect(() => setBaseMood(MOOD[tab] ?? 'idle'), [tab])

  if (id === EXAMPLE_ID && !onboarding.tourActive) return <Navigate to="/investigacoes" replace />
  if (training && !item) {
    return (
      <Empty
        mood="searching"
        title="O caso de treino ainda não começou"
        action={
          <Button variant="primary" onClick={() => openTutorial()}>
            Começar tutorial
          </Button>
        }
      >
        Ele é fictício e fica separado das suas investigações.
      </Empty>
    )
  }
  if (!item) {
    return (
      <Empty
        mood="searching"
        title="Investigação não encontrada"
        action={
          <Link className={ui.button} to="/investigacoes">
            Ver investigações
          </Link>
        }
      >
        Ela pode ter sido excluída.
      </Empty>
    )
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.center}>
        <CaseHeader item={item} />
        <nav className={styles.tabs} aria-label="Seções da investigação">
          {TABS.map(({ slug, label, Icon }) => (
            <NavLink key={slug} to={`/investigacoes/${id}${slug && `/${slug}`}`} end>
              {slug === tab && (
                <motion.i layoutId="case-tab" className={styles.tabThumb} transition={{ duration: 0.22 }} />
              )}
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            className={styles.tabContent}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <TabContent tab={tab} item={item} />
          </motion.div>
        </AnimatePresence>
      </div>
      {training ? <Coach item={item} /> : <PlaybookPanel item={item} />}
    </div>
  )
}

function TabContent({ tab, item }: { tab: string; item: Investigation }) {
  const { state } = useLocation()
  switch (tab) {
    case '':
      return <Overview item={item} />
    case 'guia':
      return <GuideView item={item} />
    case 'evidencias':
      // Chegar com outro pedido (importar, ver tabelas) reabre a aba no lugar certo.
      return <EvidenceTab key={JSON.stringify([state?.import, state?.view, state?.sample?.name])} item={item} />
    case 'indicadores':
      return <IndicatorsTab item={item} />
    case 'consultas':
      return <QueriesTab item={item} />
    case 'linha-do-tempo':
      return <TimelineTab item={item} />
    case 'anotacoes':
      return <NotesEditor item={item} tall />
    case 'relatorio':
      return <ReportBuilder item={item} />
    default:
      return <Empty title="Seção inexistente">Escolha uma das abas acima.</Empty>
  }
}

function Overview({ item }: { item: Investigation }) {
  const record = item.evidence
    .filter(isObservation)
    .flatMap((evidence) => extract(evidence).records)
    .find((entry) => entry.sourceIp && entry.destinationIp)
  const base = `/investigacoes/${item.id}`
  const recent = buildTimeline(item, { zone: localZone() }).filter(({ kind, clock }) => kind === 'observed' && clock).slice(-3)
  return (
    <div className={styles.overview}>
      <textarea
        className={styles.summary}
        data-tour="case-summary"
        aria-label="Resumo do alerta"
        rows={1}
        placeholder="Resuma o alerta em uma ou duas frases"
        value={item.summary}
        onChange={(event) => editCase(item.id, (draft) => void (draft.summary = event.target.value))}
      />
      {item.status !== 'closed' && <NextSteps item={item} result={evaluate(item)} />}
      <section aria-labelledby="main-evidence">
        <header className={styles.sectionHead}>
          <Target aria-hidden="true" />
          <h2 id="main-evidence">Evidência principal</h2>
          <Link to={`${base}/evidencias`} className={ui.quiet}>
            {item.evidence.length ? `Ver as ${item.evidence.length}` : 'Adicionar'}
          </Link>
        </header>
        {record ? (
          <div className={ui.tableScroll}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Source IP</th>
                  <th>Destination IP</th>
                  <th>Porta</th>
                  <th>Protocolo</th>
                  <th>Ação</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="mono">{visible(record.sourceIp!)}</td>
                  <td className="mono">{visible(record.destinationIp!)}</td>
                  <td className="mono">{visible(record.destinationPort ?? '')}</td>
                  <td className="mono">{visible(record.protocol ?? '')}</td>
                  <td>
                    <ActionTag value={visible(record.action ?? '')} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            Registre uma evidência de rede para ver aqui quem falou com quem e qual foi o resultado.
          </p>
        )}
      </section>
      <section aria-labelledby="recent-events">
        <header className={styles.sectionHead}>
          <Clock aria-hidden="true" />
          <h2 id="recent-events">Linha do tempo</h2>
          <Link to={`${base}/linha-do-tempo`} className={ui.quiet}>
            Ver completa
          </Link>
        </header>
        {recent.length ? (
          <Timeline events={recent} />
        ) : (
          <p className="muted">Os eventos do caso aparecem aqui, em ordem de horário.</p>
        )}
      </section>
      <section aria-labelledby="my-notes">
        <header className={styles.sectionHead}>
          <PencilLine aria-hidden="true" />
          <h2 id="my-notes">Minhas anotações</h2>
        </header>
        <NotesEditor item={item} />
      </section>
      <CaseContext item={item} />
      <CaseHistory item={item} />
    </div>
  )
}

/** Dados do alerta. Detecção, atividade e janela consultada são coisas diferentes. */
function CaseContext({ item }: { item: Investigation }) {
  const [open, setOpen] = useState(false)
  const edit = (recipe: (draft: Investigation) => void) => editCase(item.id, recipe)
  const stamps = [
    { label: 'Atividade', value: item.eventTime, set: (draft: Investigation, value: string) => (draft.eventTime = value) },
    { label: 'Detecção do alerta', value: item.detectedAt, set: (draft: Investigation, value: string) => (draft.detectedAt = value) },
    { label: 'Consultado de', value: item.window.from, set: (draft: Investigation, value: string) => (draft.window.from = value) },
    { label: 'Consultado até', value: item.window.to, set: (draft: Investigation, value: string) => (draft.window.to = value) },
  ]
  return (
    <section>
      <Button variant="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal aria-hidden="true" /> Dados do alerta e janela consultada <Chevron open={open} />
      </Button>
      <Collapse open={open}>
        <fieldset className={styles.context} disabled={item.status === 'closed'}>
          <legend className="sr-only">Dados do alerta</legend>
          <Field label="Origem do alerta">
            {(control) => (
              <input
                {...control}
                value={item.alertSource}
                maxLength={120}
                onChange={(event) => edit((draft) => void (draft.alertSource = event.target.value))}
              />
            )}
          </Field>
          <Field label="Playbook" hint="As respostas em comum continuam valendo.">
            {(control) => (
              <select {...control} value={item.run.playbookId} onChange={(event) => changePlaybook(item.id, event.target.value)}>
                {PLAYBOOKS.map((playbook) => (
                  <option key={playbook.id} value={playbook.id}>
                    {playbook.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Fuso das fontes">{(control) => <ZoneSelect item={item} {...control} />}</Field>
          {stamps.map((stamp) => (
            <Field key={stamp.label} label={stamp.label}>
              {(control) => (
                <input
                  {...control}
                  type="datetime-local"
                  step={1}
                  value={stamp.value}
                  onChange={(event) => edit((draft) => void stamp.set(draft, event.target.value))}
                />
              )}
            </Field>
          ))}
        </fieldset>
      </Collapse>
    </section>
  )
}

function CaseHistory({ item }: { item: Investigation }) {
  const [open, setOpen] = useState(false)
  return (
    <section>
      <Button variant="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        <History aria-hidden="true" /> Histórico do caso <Chevron open={open} />
      </Button>
      <Collapse open={open}>
        <ol className={styles.history}>
          {item.history.toReversed().map((entry) => (
            <li key={entry.id}>
              <span className="muted">{moment(entry.at)}</span>
              <span>{entry.text}</span>
            </li>
          ))}
        </ol>
      </Collapse>
    </section>
  )
}

const NotesEditor = ({ item, tall }: { item: Investigation; tall?: boolean }) => (
  <RichEditor
    key={item.id}
    label="Anotações da investigação"
    placeholder="Registre aqui suas análises, hipóteses, próximos passos…"
    value={item.notes}
    evidence={item.evidence}
    minHeight={tall ? 380 : 110}
    aside={<SaveIndicator />}
    onChange={(notes) => editCase(item.id, (draft) => void (draft.notes = notes))}
  />
)
