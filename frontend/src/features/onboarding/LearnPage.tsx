import { BookOpen, ChartNoAxesColumnIncreasing, GraduationCap, Plus, Shuffle } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { setPreferences, usePreferences } from '../../data/store'
import { QUIZZES } from '../../domain/explanations/quizzes'
import { INDICATOR_TYPE } from '../../domain/labels'
import { PLAYBOOKS } from '../../domain/playbooks/registry'
import type { IndicatorType } from '../../domain/types'
import { NekoArt } from '../../mascot/Neko'
import { Button, Segmented, ui } from '../../ui'
import { soft, spring } from '../../ui/motion'
import page from '../page.module.css'
import insight from '../workspace/insight.module.css'
import styles from './learn.module.css'
import { openTutorial } from './tutorial'

type Topic = 'indicators' | 'questions' | 'playbooks'

const TYPES: Record<IndicatorType, { sample: string; answers: string; care: string }> = {
  ip: { sample: '203.0.113[.]58', answers: 'Com qual máquina houve conversa.', care: 'Um IP pode mudar de dono e hospedar muitos sites.' },
  domain: { sample: 'conta-verificada[.]example', answers: 'Qual nome foi procurado.', care: 'O mesmo domínio pode apontar para vários IPs.' },
  url: { sample: 'hxxp://conta-verificada[.]example/entrar', answers: 'Qual página exata foi aberta.', care: 'É específica: uma letra diferente já é outra URL.' },
  email: { sample: 'suporte@conta-verificada[.]example', answers: 'Quem aparece como remetente ou destinatário.', care: 'O remetente exibido pode ser falsificado.' },
  hash: { sample: 'e3b0c44298fc1c14…', answers: 'Se dois arquivos são idênticos.', care: 'Qualquer mudança no arquivo gera outro hash.' },
}

/** Conceitos em pequenas doses. Nada aqui é gravado como estudo nem entra em um caso. */
export function LearnPage() {
  const { mascot } = usePreferences()
  const [topic, setTopic] = useState<Topic>('indicators')
  return (
    <div className={page.page}>
      <header className={page.head}>
        <div>
          <h1>Aprender conceitos SOC</h1>
          <p>Um assunto por vez, no seu ritmo.</p>
        </div>
        {mascot && <NekoArt mood="idle" scene="book" className={styles.neko} />}
      </header>
      <Segmented
        label="Assunto"
        value={topic}
        onChange={setTopic}
        options={[
          { value: 'indicators', label: 'Indicadores', icon: <ChartNoAxesColumnIncreasing aria-hidden="true" /> },
          { value: 'questions', label: 'Perguntas', icon: <GraduationCap aria-hidden="true" /> },
          { value: 'playbooks', label: 'Playbooks', icon: <BookOpen aria-hidden="true" /> },
        ]}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.section key={topic} className={styles.topic} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={soft}>
          {topic === 'indicators' && <Indicators />}
          {topic === 'questions' && <Questions />}
          {topic === 'playbooks' && <Playbooks />}
        </motion.section>
      </AnimatePresence>
    </div>
  )
}

function Indicators() {
  const [type, setType] = useState<IndicatorType>('ip')
  const info = TYPES[type]
  return (
    <>
      <h2>Que pergunta cada pista responde?</h2>
      <div className={styles.types} role="group" aria-label="Tipo de indicador">
        {(Object.keys(TYPES) as IndicatorType[]).map((id) => (
          <button key={id} type="button" aria-pressed={type === id} onClick={() => setType(id)}>
            {type === id && <motion.i layoutId="learn-type" transition={spring} />}
            <span>{INDICATOR_TYPE[id]}</span>
          </button>
        ))}
      </div>
      <motion.div key={type} className={styles.info} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        <p className={`mono ${styles.sample}`}>{info.sample}</p>
        <p><strong>Responde:</strong> {info.answers}</p>
        <p><strong>Cuidado:</strong> {info.care}</p>
      </motion.div>
      <p className={styles.rule}>
        Participar do evento não é ser malicioso. Um valor só vira indicador malicioso quando uma fonte ou evidência sustenta isso.
      </p>
      <p className="muted">Os colchetes desarmam o endereço, para ninguém abrir por engano.</p>
    </>
  )
}

/** Um treino solto: usa as mesmas perguntas do modo aprendizado, sem gravar a resposta. */
function Questions() {
  const { learning } = usePreferences()
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<string>()
  const quiz = QUIZZES[index]
  return (
    <>
      <h2>Experimente uma pergunta</h2>
      <p className="muted">
        No modo aprendizado, elas aparecem durante a investigação e explicam cada opção. Nunca entram no caso.
      </p>
      <motion.div key={quiz.id} className={`${insight.card} ${insight.lavender}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={soft}>
        <h3>
          <GraduationCap aria-hidden="true" /> {quiz.question}
        </h3>
        <div className={insight.options}>
          {quiz.options.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={chosen !== undefined}
              data-chosen={option.value === chosen}
              data-correct={chosen !== undefined && option.value === quiz.correct}
              onClick={() => setChosen(option.value)}
            >
              <span>
                {option.label}
                {chosen !== undefined && option.value === quiz.correct && <span className="sr-only"> (resposta)</span>}
              </span>
              {chosen !== undefined && <small>{option.why}</small>}
            </button>
          ))}
        </div>
      </motion.div>
      <div className={styles.row}>
        <Button
          onClick={() => {
            setIndex((index + 1) % QUIZZES.length)
            setChosen(undefined)
          }}
        >
          <Shuffle aria-hidden="true" /> Outra pergunta
        </Button>
        <Button variant="quiet" aria-pressed={learning} onClick={() => setPreferences({ learning: !learning })}>
          {learning ? 'Modo aprendizado ligado' : 'Ligar o modo aprendizado'}
        </Button>
      </div>
    </>
  )
}

function Playbooks() {
  return (
    <>
      <h2>Um roteiro para cada tipo de alerta</h2>
      <p className="muted">O playbook lembra as perguntas por você. As respostas viram fatos, e regras fixas sugerem o próximo passo.</p>
      <ul className={styles.playbooks}>
        {PLAYBOOKS.map((playbook) => (
          <li key={playbook.id}>
            <div>
              <strong>{playbook.title}</strong>
              <p>{playbook.summary}</p>
            </div>
            <Link className={ui.quiet} to="/investigacoes/nova" state={{ playbook: playbook.id }}>
              <Plus aria-hidden="true" /> Usar em um caso
            </Link>
          </li>
        ))}
      </ul>
      <div className={styles.row}>
        <Link className={ui.button} to="/playbooks">Ver as perguntas de cada um</Link>
        <TutorialLink />
      </div>
    </>
  )
}

const TutorialLink = () => (
  <Link className={ui.quiet} to="/investigacoes/tutorial" onClick={() => openTutorial()}>
    Praticar em um caso fictício
  </Link>
)
