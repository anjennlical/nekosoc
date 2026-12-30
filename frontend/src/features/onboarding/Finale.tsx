import { ArrowRight, Check, Compass, FolderHeart, RotateCcw, Trash2 } from 'lucide-react'
import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { PixelHearts } from '../../app/Decor'
import { usePreferences, useWorkspace } from '../../data/store'
import { NekoArt } from '../../mascot/Neko'
import { Button } from '../../ui'
import { Confetti } from '../../ui/Confetti'
import { bouncy, cascade, pop, rise } from '../../ui/motion'
import { Mug, Pile, Star } from './Art'
import styles from './finale.module.css'
import { discardTutorial, isFinished, keepTutorial, openTutorial, setOnboarding } from './tutorial'

/** Cena final do tutorial. Celebra o caminho, sem prometer certificado nem domínio do assunto. */
export function Finale() {
  const { onboarding, mascot } = usePreferences()
  const { tutorial } = useWorkspace()
  const navigate = useNavigate()
  const title = useRef<HTMLHeadingElement>(null)
  const [celebrating, setCelebrating] = useState(true)
  const [choice, setChoice] = useState<'kept' | 'discarded' | null>(null)
  const endCelebration = useCallback(() => setCelebrating(false), [])
  useEffect(() => title.current?.focus(), [])
  if (!isFinished(onboarding)) return <Navigate to="/" replace />

  function review() {
    if (tutorial) setOnboarding({ tutorialStep: 0 })
    navigate(openTutorial())
  }

  return (
    <motion.section className={styles.finale} variants={cascade} initial="hidden" animate="shown" aria-labelledby="finale-title">
      {celebrating && <Confetti onDone={endCelebration} />}
      <div className={styles.scene}>
        <svg className={styles.rays} viewBox="-100 -100 200 200" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => (
            <motion.path
              key={index}
              d="M0-66V-82"
              transform={`rotate(${index * 30})`}
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.35 + index * 0.03 }}
            />
          ))}
        </svg>
        <motion.i className={styles.halo} variants={pop} />
        <PixelHearts className={styles.hearts} />
        {[0, 1, 2].map((index) => (
          <motion.span key={index} className={styles.star} data-star={index} variants={pop}>
            <Star />
          </motion.span>
        ))}
        {mascot && (
          <motion.div className={styles.neko} initial={{ y: 60, scale: 0.8, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ ...bouncy, delay: 0.1 }}>
            <NekoArt mood="celebration" scene="wave" />
          </motion.div>
        )}
        <motion.span className={styles.mug} variants={pop}><Mug /></motion.span>
        <motion.span className={styles.pile} variants={pop}><Pile /></motion.span>
      </div>
      <motion.h1 id="finale-title" ref={title} tabIndex={-1} variants={rise}>
        Você está pronta para sua próxima investigação!
      </motion.h1>
      <motion.p variants={rise} className={styles.text}>
        Cada evidência conta uma parte da história. Vamos descobrir o restante, uma investigação de cada vez.
      </motion.p>
      <motion.div variants={rise} className={styles.actions}>
        <Button variant="primary" onClick={() => navigate('/investigacoes/nova')}>
          Iniciar uma investigação <ArrowRight aria-hidden="true" />
        </Button>
        <Button onClick={() => navigate('/')}>
          <Compass aria-hidden="true" /> Explorar meu workspace
        </Button>
        <Button onClick={review}>
          <RotateCcw aria-hidden="true" /> Revisar o tutorial
        </Button>
      </motion.div>
      <motion.div variants={rise} className={styles.copy} role="status">
        {choice ? (
          <p>
            <Check aria-hidden="true" />{' '}
            {choice === 'kept' ? 'Guardei uma cópia em Investigações, marcada como demonstração.' : 'O caso de treino foi descartado. Nada seu mudou.'}
          </p>
        ) : (
          tutorial && (
            <>
              <p>O caso de treino está separado dos seus. O que faço com ele?</p>
              <Button variant="quiet" onClick={() => (keepTutorial(), setChoice('kept'))}>
                <FolderHeart aria-hidden="true" /> Guardar uma cópia
              </Button>
              <Button variant="quiet" onClick={() => (discardTutorial(), setChoice('discarded'))}>
                <Trash2 aria-hidden="true" /> Descartar
              </Button>
            </>
          )
        )}
      </motion.div>
    </motion.section>
  )
}
