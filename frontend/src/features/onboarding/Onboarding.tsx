import { ArrowLeft, ArrowRight, Leaf, Moon, Sun } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { PixelHearts, useDecorations } from '../../app/Decor'
import { setPreferences, usePreferences } from '../../data/store'
import type { Onboarding as State, UsageProfile } from '../../domain/types'
import type { Mood } from '../../mascot/mood'
import { NekoArt } from '../../mascot/Neko'
import type { Scene } from '../../mascot/scenes'
import { Button, IconButton, ui } from '../../ui'
import { bouncy, cascade, pop, rise, soft, spring, useCalm } from '../../ui/motion'
import { Heart, Mug, PawPrint, Pile, Star, USAGE_ART } from './Art'
import styles from './onboarding.module.css'
import { startTour } from './steps'
import { openTutorial, setOnboarding } from './tutorial'
import { applyUsage, USAGE, USAGES } from './usage'

const STEPS = ['name', 'usage', 'path'] as const
const go = (screen: State['screen']) => setOnboarding({ screen })

/** Abertura, personalização e escolha do caminho. Dá para sair em qualquer ponto e voltar depois. */
export function Onboarding() {
  const { onboarding, motion: reduced, theme } = usePreferences()
  const { screen } = onboarding
  const calm = useCalm()
  // A marca aparece sozinha por um instante. Qualquer tecla ou toque adianta a cena.
  const [intro, setIntro] = useState(screen === 'opening' && !calm)
  const playing = intro && !calm && screen === 'opening'
  const step = STEPS.indexOf(screen as (typeof STEPS)[number])

  useEffect(() => {
    if (!playing) return
    const end = () => setIntro(false)
    const timer = setTimeout(end, 1150)
    window.addEventListener('keydown', end)
    window.addEventListener('pointerdown', end)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', end)
      window.removeEventListener('pointerdown', end)
    }
  }, [playing])

  return (
    <motion.div className={styles.stage} data-screen={screen} exit={{ opacity: 0 }} transition={{ duration: 0.28 }}>
      <Backdrop />
      <header className={styles.top}>
        {!playing && <Brand small />}
        {step >= 0 && (
          <ol className={styles.dots} aria-label={`Passo ${step + 1} de ${STEPS.length}`}>
            {STEPS.map((id, index) => (
              <li key={id} data-on={index <= step}>
                {index === step && <motion.i layoutId="onboarding-dot" transition={spring} />}
              </li>
            ))}
          </ol>
        )}
        <div className={styles.tools}>
          <IconButton
            label={reduced === 'reduced' ? 'Voltar com as animações' : 'Reduzir animações'}
            aria-pressed={reduced === 'reduced'}
            onClick={() => setPreferences({ motion: reduced === 'reduced' ? 'system' : 'reduced' })}
          >
            <Leaf aria-hidden="true" />
          </IconButton>
          <IconButton
            label={theme === 'midnight' ? 'Usar o tema Strawberry Milk' : 'Usar o tema Midnight Strawberry'}
            onClick={() => setPreferences({ theme: theme === 'midnight' ? 'strawberry' : 'midnight' })}
          >
            {theme === 'midnight' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </IconButton>
          <Button variant="quiet" onClick={() => go('done')}>
            Pular introdução
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        <AnimatePresence mode="wait" initial={false}>
          {playing ? (
            <motion.div key="brand" className={styles.reveal} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
              <Brand />
            </motion.div>
          ) : (
            <motion.div
              key={screen}
              className={styles.screen}
              variants={cascade}
              initial="hidden"
              animate="shown"
              exit="gone"
            >
              {screen === 'opening' && <Opening />}
              {screen === 'name' && <Name />}
              {screen === 'usage' && <UsageChoice />}
              {screen === 'path' && <Paths />}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </motion.div>
  )
}

const LETTERS = [...'nekosoc']

/** A marca se forma letra por letra no centro e depois viaja para o topo. */
function Brand({ small = false }: { small?: boolean }) {
  return (
    <motion.span layoutId="onboarding-brand" className={styles.brand} data-small={small} transition={spring} role="img" aria-label="NekoSOC">
      {LETTERS.map((letter, index) => (
        <motion.span
          key={index}
          aria-hidden="true"
          data-soc={index > 3}
          initial={small ? false : { opacity: 0, y: 26, rotate: index % 2 ? 8 : -8 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ ...bouncy, delay: 0.1 + index * 0.06 }}
        >
          {letter}
        </motion.span>
      ))}
      <motion.span
        aria-hidden="true"
        className={styles.brandStar}
        initial={small ? false : { opacity: 0, scale: 0, rotate: -90 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ ...bouncy, delay: 0.62 }}
      >
        <Star />
      </motion.span>
    </motion.span>
  )
}

const FLOATS = [
  { Shape: Star, x: 9, y: 20, size: 22, tone: 'spark' },
  { Shape: Heart, x: 17, y: 44, size: 15, tone: 'pink' },
  { Shape: PawPrint, x: 5, y: 68, size: 34, tone: 'cloud' },
  { Shape: Star, x: 31, y: 9, size: 14, tone: 'violet' },
  { Shape: PawPrint, x: 93, y: 26, size: 40, tone: 'cloud' },
  { Shape: Star, x: 95, y: 50, size: 18, tone: 'spark' },
  { Shape: Heart, x: 95, y: 74, size: 17, tone: 'pink' },
]

function Backdrop() {
  const decorated = useDecorations()
  return (
    <div className={styles.backdrop} aria-hidden="true">
      <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path d="M0 160c120-70 260-60 340 20 90-80 250-70 330 10 110-90 300-80 380 10 100-70 280-70 390 0v120H0z" opacity=".5" />
        <path d="M0 240c100-60 220-50 300 10 110-70 260-50 330 20 120-80 300-70 390 0 110-60 300-60 420-20v70H0z" />
      </svg>
      {decorated &&
        FLOATS.map(({ Shape, x, y, size, tone }, index) => (
          <motion.span
            key={index}
            className={styles.float}
            data-tone={tone}
            style={{ left: `${x}%`, top: `${y}%`, width: size }}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...bouncy, delay: 0.08 * index }}
          >
            <Shape />
          </motion.span>
        ))}
    </div>
  )
}

/** Ocultar a Neko nas configurações também vale aqui. */
function Cat(props: { mood: Mood; scene?: Scene; withProp?: boolean; className?: string }) {
  if (!usePreferences().mascot) return null
  return <NekoArt withProp={false} {...props} />
}

/** Título de cada tela. Recebe o foco, para a leitura e o teclado continuarem daqui. */
function Title({ children, still = false }: { children: ReactNode; still?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!still) ref.current?.focus({ preventScroll: true })
  }, [still])
  return (
    <motion.h1 ref={ref} tabIndex={-1} variants={rise}>
      {children}
    </motion.h1>
  )
}

function Opening() {
  return (
    <div className={styles.opening}>
      <motion.div
        className={styles.desk}
        variants={{ hidden: { opacity: 0, y: 70 }, shown: { opacity: 1, y: 0, transition: { ...spring, damping: 19 } } }}
      >
        <PixelHearts className={styles.hearts} />
        <Cat mood="success" scene="wave" className={styles.hero} />
        <motion.span className={styles.mug} variants={pop}>
          <Mug />
        </motion.span>
        <motion.span className={styles.pile} variants={pop}>
          <Pile />
        </motion.span>
        <i className={styles.table} />
      </motion.div>
      <div className={styles.hello}>
        <Title>Oi! Que bom ter você aqui.</Title>
        <motion.p variants={rise}>
          Eu sou a Neko, sua companheira de investigação SOC. Vamos descobrir, investigar e aprender juntas?
        </motion.p>
        <motion.div variants={rise}>
          <Button variant="primary" className={styles.big} onClick={() => go('name')}>
            <PawPrint className={styles.pawIcon} /> Vamos começar! <ArrowRight aria-hidden="true" />
          </Button>
        </motion.div>
      </div>
    </div>
  )
}

function Name() {
  const { analystName } = usePreferences()
  const [name, setName] = useState(analystName)
  const clean = name.trim()
  function submit(event: FormEvent) {
    event.preventDefault()
    setPreferences({ analystName: clean })
    go('usage')
  }
  return (
    <form className={styles.name} onSubmit={submit}>
      <motion.div className={styles.meet} variants={rise}>
        <Cat mood={clean ? 'success' : 'thinking'} className={styles.portrait} />
        <p className={styles.bubble} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={clean ? 'known' : 'unknown'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.14 }}
            >
              {clean ? `Prazer, ${clean}!` : 'Pode ser nome ou apelido.'}
            </motion.span>
          </AnimatePresence>
        </p>
      </motion.div>
      <Title still>Como posso chamar você?</Title>
      <motion.input
        variants={rise}
        className={`${ui.input} ${styles.nameInput}`}
        aria-label="Nome ou apelido"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        maxLength={40}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <motion.p variants={rise} className="muted">Fica só neste computador.</motion.p>
      <motion.div variants={rise} className={styles.actions}>
        <Back to="opening" />
        <Button type="submit" variant="primary" className={styles.big}>
          {clean ? 'Continuar' : 'Continuar sem nome'} <ArrowRight aria-hidden="true" />
        </Button>
      </motion.div>
    </form>
  )
}

function UsageChoice() {
  const saved = usePreferences().usage
  const [usage, setUsage] = useState<UsageProfile | null>(saved)
  const chosen = usage && USAGE[usage]
  return (
    <div className={styles.split}>
      <motion.div className={styles.side} variants={rise}>
        <p className={styles.bubble} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={usage ?? 'none'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
              {chosen ? chosen.reply : 'Assim eu me adapto ao seu jeito.'}
            </motion.span>
          </AnimatePresence>
        </p>
        <Cat mood={chosen ? 'success' : 'thinking'} scene="laptop" className={styles.sideNeko} />
      </motion.div>
      <form
        className={styles.choose}
        onSubmit={(event) => {
          event.preventDefault()
          if (!usage) return
          applyUsage(usage)
          go('path')
        }}
      >
        <Title>Como você pretende utilizar o NekoSOC?</Title>
        <div role="radiogroup" aria-label="Como você pretende utilizar o NekoSOC?" className={styles.usages}>
          {USAGES.map((id) => {
            const Art = USAGE_ART[id]
            const checked = usage === id
            return (
              <motion.label key={id} variants={rise} data-checked={checked} data-usage={id}>
                <input type="radio" name="usage" className="sr-only" checked={checked} onChange={() => setUsage(id)} />
                {checked && <motion.i layoutId="usage-choice" className={styles.chosen} transition={spring} />}
                <span className={styles.usageArt}>
                  <Art />
                </span>
                <span className={styles.usageText}>
                  <strong>{USAGE[id].title}</strong>
                  <span>{USAGE[id].text}</span>
                </span>
                <span className={styles.radio} aria-hidden="true">
                  {checked && <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} transition={bouncy} />}
                </span>
              </motion.label>
            )
          })}
        </div>
        <motion.div variants={rise} className={styles.changes} aria-live="polite">
          {chosen ? (
            <>
              <span className="muted">Vou deixar assim:</span>
              <ul>
                {chosen.changes.map((change) => (
                  <motion.li key={change} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={soft}>
                    {change}
                  </motion.li>
                ))}
              </ul>
            </>
          ) : (
            <span className="muted">Você pode mudar isso depois, em Configurações.</span>
          )}
        </motion.div>
        <motion.div variants={rise} className={styles.actions}>
          <Back to="name" />
          <Button type="submit" variant="primary" className={styles.big} disabled={!usage}>
            Continuar <ArrowRight aria-hidden="true" />
          </Button>
        </motion.div>
      </form>
    </div>
  )
}

const PATHS: { id: 'first' | 'tour' | 'learn' | 'work'; title: string; text: string; scene: Scene; mood: Mood }[] = [
  { id: 'first', title: 'Minha primeira investigação', text: 'Um caso fictício, passo a passo, na tela de verdade.', scene: 'case', mood: 'idle' },
  { id: 'tour', title: 'Conhecer o workspace', text: 'Uma volta rápida por onde cada coisa fica.', scene: 'laptop', mood: 'success' },
  { id: 'learn', title: 'Aprender conceitos SOC', text: 'Indicadores, perguntas e playbooks, sem pressa.', scene: 'book', mood: 'idle' },
  { id: 'work', title: 'Ir direto ao trabalho', text: 'Abrir meu workspace agora.', scene: 'rocket', mood: 'success' },
]
const SUGGESTED: Record<UsageProfile, string> = { learning: 'first', labs: 'first', work: 'work' }

function Paths() {
  const navigate = useNavigate()
  const { analystName, usage } = usePreferences()
  const choose = (id: (typeof PATHS)[number]['id']) => {
    if (id === 'tour') return void navigate(startTour())
    const to = id === 'first' ? openTutorial() : id === 'learn' ? '/aprender' : '/'
    setOnboarding({ screen: 'done' })
    navigate(to)
  }
  return (
    <div className={styles.paths}>
      <Title>Por onde começamos{analystName && `, ${analystName}`}?</Title>
      <motion.p variants={rise} className="muted">Escolha uma parada. As outras continuam em Configurações.</motion.p>
      <div className={styles.trail}>
        <svg className={styles.trailLine} viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          <motion.path
            d="M10 70C90 20 180 30 250 100s170 90 250 10 170-80 250 0 170 60 240 0"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: 'easeInOut', delay: 0.15 }}
          />
        </svg>
        {PATHS.map((path) => (
          <motion.button key={path.id} type="button" variants={rise} data-path={path.id} onClick={() => choose(path.id)}>
            <span className={styles.spot}>
              <i />
              <Cat mood={path.mood} scene={path.scene} />
            </span>
            <strong>{path.title}</strong>
            <span>{path.text}</span>
            {usage && SUGGESTED[usage] === path.id && <em>Boa para começar</em>}
          </motion.button>
        ))}
      </div>
      <motion.div variants={rise}>
        <Back to="usage" />
      </motion.div>
    </div>
  )
}

const Back = ({ to }: { to: State['screen'] }) => (
  <Button variant="quiet" onClick={() => go(to)}>
    <ArrowLeft aria-hidden="true" /> Voltar
  </Button>
)
