import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { usePreferences } from '../../data/store'
import { react } from '../../mascot/mood'
import { NekoArt } from '../../mascot/Neko'
import { Button, IconButton } from '../../ui'
import { spring, useCalm } from '../../ui/motion'
import { notify } from '../../ui/toasts'
import { findTarget, placeBalloon, useTargetRect } from './spotlight'
import { TOUR } from './steps'
import styles from './tour.module.css'
import { setOnboarding } from './tutorial'

export function Tour() {
  const { onboarding } = usePreferences()
  return onboarding.tourActive && TOUR[onboarding.tourStep] ? <Guide index={onboarding.tourStep} /> : null
}

function Guide({ index }: { index: number }) {
  const step = TOUR[index]
  const last = index === TOUR.length - 1
  const { mascot } = usePreferences()
  const calm = useCalm()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const rect = useTargetRect(step.target, step.id)
  const balloon = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [size, setSize] = useState({ width: 360, height: 210 })
  const [view, setView] = useState({ width: innerWidth, height: innerHeight })
  const here = pathname === step.to

  // Cada parada abre a própria tela.
  useEffect(() => void navigate(step.to, { state: step.state, replace: true }), [navigate, step])
  useEffect(() => {
    if (!here || !rect) return
    const target = findTarget(step.target)
    const tall = (target?.offsetHeight ?? 0) > innerHeight * 0.5
    target?.scrollIntoView({ block: tall ? 'start' : 'center' })
  }, [here, rect === null, step])
  useEffect(() => {
    const resize = () => setView({ width: innerWidth, height: innerHeight })
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useLayoutEffect(() => {
    next.current?.focus({ preventScroll: true })
  }, [index])
  // O texto troca no meio da transição, então a altura do balão é observada, não suposta.
  useLayoutEffect(() => {
    const box = balloon.current
    if (!box) return
    const measure = () => setSize({ width: box.offsetWidth, height: box.offsetHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  // O resto da tela é só para olhar: nem o clique nem o Tab saem do balão.
  useEffect(() => {
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    return () => root?.removeAttribute('inert')
  }, [])

  function move(to: number) {
    if (to < 0) return
    if (to < TOUR.length) return setOnboarding({ tourStep: to })
    setOnboarding({ tourActive: false, tourDone: true, tourStep: 0 })
    navigate('/')
    react('celebration', 3000)
    notify('Tour concluído. Agora a mesa é sua.')
  }
  function stop() {
    // Sai do caso de exemplo e guarda a parada, para continuar depois.
    setOnboarding({ tourActive: false })
    navigate('/')
    notify('Tour pausado. Ele continua em Configurações, Aprendizado e ajuda.', { tone: 'info' })
  }
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stop()
      else if (event.key === 'ArrowRight') move(index + 1)
      else if (event.key === 'ArrowLeft') move(index - 1)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })

  const center = { x: (view.width - size.width) / 2, y: (view.height - size.height) / 2 }
  const place = here && rect ? placeBalloon(rect, size, view) : null
  const transition = calm ? { duration: 0 } : spring
  const spot = place?.spot ?? { x: view.width / 2, y: view.height / 2, width: 0, height: 0 }

  return createPortal(
    <motion.div className={styles.tour} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
      <motion.i
        aria-hidden="true"
        className={styles.spot}
        data-on={place !== null}
        initial={false}
        animate={{ left: spot.x, top: spot.y, width: spot.width, height: spot.height }}
        transition={transition}
      />
      <motion.div
        ref={balloon}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        className={styles.balloon}
        data-side={place?.side}
        initial={false}
        animate={{ left: place?.x ?? center.x, top: place?.y ?? center.y }}
        transition={transition}
      >
        {place && place.side !== 'over' && (
          <motion.i
            aria-hidden="true"
            className={styles.arrow}
            initial={false}
            animate={place.side === 'below' || place.side === 'above' ? { left: place.arrow } : { top: place.arrow }}
            transition={transition}
          />
        )}
        <IconButton label="Encerrar o tour" className={styles.close} onClick={stop}>
          <X aria-hidden="true" />
        </IconButton>
        <div className={styles.content} data-plain={!mascot}>
          {mascot && <NekoArt mood={step.mood} pose="peek" className={styles.neko} />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
              <h2 id="tour-title">{step.title}</h2>
              <p id="tour-text">{step.text}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <footer>
          <Button variant="quiet" disabled={index === 0} onClick={() => move(index - 1)}>
            <ArrowLeft aria-hidden="true" /> Voltar
          </Button>
          <span className={styles.count}>
            {index + 1} de {TOUR.length}
            <span className={styles.bar} aria-hidden="true">
              {TOUR.map(({ id }, number) => <i key={id} data-on={number <= index} />)}
            </span>
          </span>
          <Button ref={next} variant="primary" onClick={() => move(index + 1)}>
            {last ? 'Concluir' : 'Avançar'} {!last && <ArrowRight aria-hidden="true" />}
          </Button>
        </footer>
      </motion.div>
    </motion.div>,
    document.body,
  )
}
