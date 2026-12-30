import { ArrowLeft, ArrowRight, Check, CornerDownRight, FlaskConical, Hand, LogOut, Sparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { goTo } from '../../data/actions'
import { usePreferences } from '../../data/store'
import { evaluate } from '../../domain/investigation-engine/evaluate'
import { getPlaybook } from '../../domain/playbooks/registry'
import { FACT_LABEL, type FactId } from '../../domain/rules/facts'
import { defang } from '../../domain/text'
import type { Investigation } from '../../domain/types'
import { react } from '../../mascot/mood'
import { NekoArt } from '../../mascot/Neko'
import { Button, Chevron, Tag, ui } from '../../ui'
import { bouncy, soft, spring } from '../../ui/motion'
import styles from './coach.module.css'
import { ALERT, CLUES, SIMULATED, TUTORIAL_ID, type Clue } from './scenario'
import { applySimulation, finishTutorial, mark, registerClue, setOnboarding, STEPS, type Task } from './tutorial'

/**
 * Acompanha o tutorial ao lado da tela real. Mostra uma tarefa por vez, percebe quando ela foi
 * feita e nunca obriga: dá para pedir que a Neko faça, pular a etapa ou sair e voltar depois.
 */
export function Coach({ item }: { item: Investigation }) {
  const { onboarding, mascot } = usePreferences()
  const index = Math.min(onboarding.tutorialStep, STEPS.length - 1)
  const step = STEPS[index]
  const { tutorialDone: marks } = onboarding
  const navigate = useNavigate()
  const isDone = (task: Task) => task.done(item, marks)
  const pending = () => {
    const first = step.tasks.findIndex((task) => !isDone(task))
    return first < 0 ? step.tasks.length : first
  }
  // A tarefa só avança quando a pessoa pede: dá tempo de ver o que a resposta mudou.
  const [at, setAt] = useState({ step: step.id, task: pending() })
  if (at.step !== step.id) setAt({ step: step.id, task: pending() })
  const task = step.tasks[at.task] as Task | undefined
  const done = task ? isDone(task) : false
  const finished = task === undefined
  const last = index === STEPS.length - 1

  useEffect(() => {
    if (item.report.language === 'en') mark('report.en')
  }, [item.report.language])
  useEffect(() => {
    if (done) react('success')
  }, [done, task?.id])
  useEffect(() => {
    if (finished) mark(step.id)
  }, [finished, step.id])

  function move(to: number) {
    if (to < STEPS.length) return setOnboarding({ tutorialStep: Math.max(0, to) })
    finishTutorial()
    navigate('/conclusao')
  }

  // Só faz diferença na tela estreita, onde o painel divide espaço com o caso.
  const [small, setSmall] = useState(false)

  const mood = done || finished ? 'success' : step.mood
  return (
    <aside className={styles.coach} data-small={small} aria-label="Tutorial com a Neko">
      <div className={styles.perch}>{mascot && <NekoArt mood={mood} pose="peek" className={styles.neko} />}</div>
      <div className={styles.sheet}>
        <header>
          <div>
            <Tag tone="demo">
              <FlaskConical aria-hidden="true" /> Simulação
            </Tag>
            <Button variant="quiet" className={styles.leave} onClick={() => navigate('/')}>
              <LogOut aria-hidden="true" /> Sair e continuar depois
            </Button>
            <Button variant="quiet" className={styles.fold} aria-expanded={!small} onClick={() => setSmall(!small)}>
              {small ? 'Ver explicação' : 'Ver a tela'} <Chevron open={!small} />
            </Button>
          </div>
          <ol className={styles.progress} aria-label={`Etapa ${index + 1} de ${STEPS.length}`}>
            {STEPS.map((entry, number) => (
              <li key={entry.id} data-done={marks.includes(entry.id)} data-now={number === index}>
                <motion.i initial={false} animate={{ scaleX: number < index || marks.includes(entry.id) ? 1 : number === index ? Math.max(0.12, at.task / step.tasks.length) : 0 }} transition={spring} />
              </li>
            ))}
          </ol>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step.id}
            className={styles.step}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12, transition: { duration: 0.12 } }}
            transition={soft}
          >
            <p className={styles.count}>Etapa {index + 1} de {STEPS.length}</p>
            <h2>{step.title}</h2>
            <p>{step.intro}</p>
            {step.id === 'alert' && <AlertCard />}
            {step.id === 'conclusion' && <Decisions task={task?.id} />}

            {task ? (
              <CurrentTask key={task.id} task={task} item={item} done={done} number={at.task + 1} total={step.tasks.length} onNext={() => setAt({ step: step.id, task: at.task + 1 })} />
            ) : (
              <motion.div className={styles.takeaway} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={bouncy}>
                <Sparkles aria-hidden="true" />
                <p>{step.takeaway}</p>
              </motion.div>
            )}
            {step.id === 'playbook' && <Engine item={item} />}
          </motion.div>
        </AnimatePresence>

        <footer>
          <Button variant="quiet" disabled={index === 0} onClick={() => move(index - 1)}>
            <ArrowLeft aria-hidden="true" /> Etapa anterior
          </Button>
          <Button variant={finished ? 'primary' : 'quiet'} onClick={() => move(index + 1)}>
            {!finished ? 'Pular etapa' : last ? 'Concluir' : 'Próxima etapa'} <ArrowRight aria-hidden="true" />
          </Button>
        </footer>
      </div>
    </aside>
  )
}

function CurrentTask(props: { task: Task; item: Investigation; done: boolean; number: number; total: number; onNext: () => void }) {
  const { task, item, done } = props
  const { tab = '' } = useParams()
  const navigate = useNavigate()
  const { key } = useLocation()
  const open = () => {
    if (task.question) goTo(TUTORIAL_ID, { stage: task.question.stage, questionId: task.question.id })
    navigate(`/investigacoes/${TUTORIAL_ID}${task.tab && `/${task.tab}`}`, { state: task.state ?? null, replace: true })
  }
  // Uma vez por tarefa: depois disso, a navegação é da pessoa.
  useEffect(open, [task.id])
  useHalo(done ? undefined : task.target, key)
  const away = tab !== task.tab

  return (
    <section className={styles.task} data-done={done} aria-label={`Tarefa ${props.number} de ${props.total}`}>
      <p className={styles.taskText}>
        <span className={styles.mark} aria-hidden="true">
          {done ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={bouncy}><Check /></motion.span> : <Hand />}
        </span>
        <span>
          <strong>{task.text}</strong>
          <span className="sr-only" role="status">{done ? 'Tarefa concluída.' : ''}</span>
        </span>
      </p>
      {task.id === 'clues' && <Clues item={item} />}
      {task.id === 'compare' && <Compare done={done} />}
      {task.id === 'result' && <Simulation done={done} />}
      <div className={styles.taskActions}>
        {done ? (
          <Button variant="primary" onClick={props.onNext}>
            Continuar <ArrowRight aria-hidden="true" />
          </Button>
        ) : (
          <>
            {away && (
              <Button onClick={open}>
                <CornerDownRight aria-hidden="true" /> Voltar para a tarefa
              </Button>
            )}
            {task.assist && (
              <Button variant="quiet" onClick={task.assist.run}>
                {task.assist.label}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** Marca o componente real que a tarefa usa. O contorno não bloqueia nada. */
function useHalo(name: string | undefined, key: string) {
  useEffect(() => {
    if (!name) return
    let current: HTMLElement | null = null
    let shown = false
    const look = () => {
      const found = document.querySelector<HTMLElement>(`[data-tour="${name}"]`)
      if (found === current) return
      current?.removeAttribute('data-halo')
      current = found
      current?.setAttribute('data-halo', '')
      if (current && !shown) {
        shown = true
        const box = current.getBoundingClientRect()
        if (box.top < 60 || box.top > innerHeight * 0.6) current.scrollIntoView({ block: 'center' })
      }
    }
    const timer = setInterval(look, 160)
    return () => {
      clearInterval(timer)
      current?.removeAttribute('data-halo')
    }
  }, [name, key])
}

const AlertCard = () => (
  <div className={styles.alert}>
    <p>
      <span className="mono">{ALERT.id}</span>
      <Tag tone="rose">Severidade {ALERT.severity.toLowerCase()}</Tag>
    </p>
    <strong>{ALERT.title}</strong>
    <p>{ALERT.text}</p>
    <p className={styles.small}>{ALERT.source}, 28/12/2026 às 10:14</p>
  </div>
)

/** Os três campos do registro. Tocar em um explica o que ele diz e oferece o registro. */
function Clues({ item }: { item: Investigation }) {
  const known = (clue: Clue) => item.indicators.some(({ value }) => value === clue.value)
  const [open, setOpen] = useState<Clue['id'] | null>(CLUES.find((clue) => !known(clue))?.id ?? null)
  const clue = CLUES.find(({ id }) => id === open)
  return (
    <div className={styles.clues}>
      {CLUES.map((entry) => (
        <button key={entry.id} type="button" aria-expanded={open === entry.id} data-known={known(entry)} onClick={() => setOpen(entry.id)}>
          {open === entry.id && <motion.i layoutId="clue" className={styles.clueRing} transition={spring} />}
          <span>{entry.field}</span>
          <span className="mono">{defang(entry.value, entry.type)}</span>
          {known(entry) && <Check aria-label="Registrado" />}
        </button>
      ))}
      <AnimatePresence mode="wait" initial={false}>
        {clue && (
          <motion.div key={clue.id} className={styles.explain} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
            <p>{clue.explain}</p>
            {!known(clue) && (
              <Button
                onClick={() => {
                  registerClue(clue)
                  const next = CLUES.find((entry) => entry !== clue && !known(entry))
                  if (next) setOpen(next.id)
                }}
              >
                Registrar {clue.field}
              </Button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Compare({ done }: { done: boolean }) {
  const [picked, setPicked] = useState<Clue['id'] | null>(done ? 'url' : null)
  return (
    <div className={styles.clues}>
      {CLUES.map((clue) => (
        <button
          key={clue.id}
          type="button"
          aria-pressed={picked === clue.id}
          data-known={picked === clue.id && clue.id === 'url'}
          onClick={() => {
            setPicked(clue.id)
            if (clue.id === 'url') mark('compare')
            else react('thinking')
          }}
        >
          <span>{clue.field}</span>
          <span className="mono">{defang(clue.value, clue.type)}</span>
          {picked === clue.id && clue.id === 'url' && <Check aria-hidden="true" />}
        </button>
      ))}
      <p className={styles.small} role="status">
        {picked === 'url' && 'Isso. O firewall de treino já tinha a URL na lista de phishing: existe uma fonte para sustentar.'}
        {picked === 'source' && 'Este é o dispositivo que tentou o acesso. Ele é uma entidade relacionada, talvez até a vítima.'}
        {picked === 'destination' && 'É suspeito, mas nenhuma fonte falou deste IP ainda. Ele pode hospedar outros sites.'}
      </p>
    </div>
  )
}

function Simulation({ done }: { done: boolean }) {
  return (
    <div className={styles.simulation}>
      <p>
        <Tag tone="demo">Resultado simulado</Tag>
      </p>
      <table className={ui.table}>
        <thead>
          <tr>{SIMULATED.columns.map((name) => <th key={name}>{name}</th>)}</tr>
        </thead>
        <tbody>
          {SIMULATED.rows.map((row) => (
            <tr key={row[0]}>{row.map((cell) => <td key={cell} className="mono">{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p>Uma origem só: o mesmo dispositivo tentou duas vezes, e as duas foram bloqueadas.</p>
      {!done && <Button onClick={applySimulation}>Usar o resultado simulado</Button>}
    </div>
  )
}

/** Mostra a ligação entre fato registrado e sugestão, com os dados do motor de verdade. */
function Engine({ item }: { item: Investigation }) {
  const result = useMemo(() => evaluate(item), [item])
  const options = getPlaybook(item.run.playbookId).stages.flatMap(({ questions }) => questions)
  const facts = Object.entries(result.facts).flatMap(([id, fact]) => {
    if (fact?.state !== 'known') return []
    const question = options.find((entry) => entry.id === fact.questionId)
    const label = question?.type === 'choice' ? question.options.find(({ value }) => value === fact.value)?.label : undefined
    return [{ id: id as FactId, label: label ?? fact.value }]
  })
  const next = result.actions[0]
  if (facts.length === 0) return null
  return (
    <section className={styles.engine} aria-label="O que o motor sabe">
      <h3>Fatos que o motor já usa</h3>
      <ul>
        <AnimatePresence initial={false}>
          {facts.map(({ id, label }) => (
            <motion.li key={id} layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={bouncy}>
              {FACT_LABEL[id]}: <strong>{label}</strong>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {next && (
        <p>
          <CornerDownRight aria-hidden="true" /> Por isso ele sugere: <strong>{next.text}</strong>
        </p>
      )}
    </section>
  )
}

const DECISIONS = [
  { name: 'Impacto', text: 'O que chegou a acontecer.', tasks: ['impact.activity'] },
  { name: 'Classificação', text: 'Se o alerta apontou uma ameaça real.', tasks: ['classification.legit', 'classification'] },
  { name: 'Escalonamento', text: 'Se outra equipe precisa agir.', tasks: ['escalation'] },
]
const Decisions = ({ task }: { task?: string }) => (
  <dl className={styles.decisions}>
    {DECISIONS.map(({ name, text, tasks }) => (
      <div key={name} data-now={task !== undefined && tasks.includes(task)}>
        <dt>{name}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
)
