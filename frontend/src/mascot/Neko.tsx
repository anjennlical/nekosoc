import { AnimatePresence, motion, type TargetAndTransition } from 'motion/react'
import { usePreferences } from '../data/store'
import { FACES } from './faces'
import { useMood, type Mood } from './mood'
import styles from './Neko.module.css'
import { PROPS } from './props'
import { SCENES, type Scene } from './scenes'

const POSTURE: Record<Mood, TargetAndTransition> = {
  idle: { rotate: 0, y: 0 },
  thinking: { rotate: -4, y: 1 },
  searching: { rotate: 4, y: 2 },
  alert: { rotate: 0, y: -4 },
  success: { rotate: 3, y: -2 },
  celebration: { rotate: -3, y: -6 },
  sleeping: { rotate: 7, y: 6 },
}

const spring = { type: 'spring', stiffness: 260, damping: 18 } as const

interface Props {
  mood: Mood
  /** `full`: sentada com o escudo. `peek`: apoiada na borda de um painel. */
  pose?: 'full' | 'peek'
  /** Mostra o objeto do humor (lupa, balão, selo). */
  withProp?: boolean
  /** Objeto ou gesto no lugar do escudo. */
  scene?: Scene
  className?: string
}

/** Desenho da Neko. Cada parte é um grupo independente, trocado conforme o humor. */
export function NekoArt({ mood, pose = 'full', withProp = true, scene, className = '' }: Props) {
  const Face = FACES[mood]
  const Prop = withProp && PROPS[mood]
  const peek = pose === 'peek'
  const Action = scene && SCENES[scene]
  return (
    <svg
      viewBox={peek ? '14 -4 212 162' : '0 -4 240 224'}
      className={`${styles.neko} ${className}`}
      data-mood={mood}
      aria-hidden="true"
      focusable="false"
    >
      {!peek && <Body />}
      <motion.g
        initial={false}
        animate={POSTURE[mood]}
        transition={spring}
        style={{ transformOrigin: '120px 140px' }}
      >
        <Head />
        <AnimatePresence initial={false}>
          <motion.g
            key={mood}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <Face />
          </motion.g>
        </AnimatePresence>
        {!peek && <Microphone />}
      </motion.g>
      {peek ? <PeekPaws /> : Action ? <Action /> : <Shield raised={mood === 'alert'} />}
      <AnimatePresence initial={false}>
        {Prop && (
          <motion.g
            key={mood}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={spring}
          >
            <Prop />
          </motion.g>
        )}
      </AnimatePresence>
    </svg>
  )
}

/** Neko reativa: acompanha o humor global e respeita a preferência de ocultá-la. */
export function Neko({ pose, className }: Pick<Props, 'pose' | 'className'>) {
  const mood = useMood()
  const { mascot, focusMode } = usePreferences()
  if (!mascot || focusMode) return null
  return <NekoArt mood={mood} pose={pose} className={className} />
}

function Body() {
  return (
    <g>
      <path
        className={styles.fur}
        d="M80 196C52 206 28 196 28 172c0-16 12-22 8-36-3-11-17-9-16-21 1-13 22-16 31-1 9 14 1 29-1 42-2 14 8 22 24 18"
      />
      <path className={styles.patch} d="M23 112c3-11 20-12 27 1 3 5 4 10 4 15-6-6-12-6-17-3-2-7-15-5-14-13z" />
      <path
        className={styles.fur}
        d="M82 134c-14 18-22 44-17 64 2 9 9 13 18 13h74c10 0 17-5 18-14 3-22-4-46-18-63z"
      />
      <path className={styles.patch} d="M69 176c10-5 21 1 21 13 0 9-7 14-13 19-9-1-13-20-8-32z" />
      <path className={styles.belly} d="M104 148c-6 16-7 34-4 48h42c3-14 2-32-4-48z" />
      <path className={styles.line} d="M106 184v14M136 184v14" />
      <path
        className={styles.fur}
        d="M92 211c-2-12 5-19 14-19s16 7 14 19zM122 211c-2-12 5-19 14-19s16 7 14 19z"
      />
      <path className={styles.line} d="M103 204v6M110 204v6M133 204v6M140 204v6" />
    </g>
  )
}

function Head() {
  return (
    <g>
      <path className={styles.fur} d="M55 78C45 46 48 14 60 6c14-4 34 12 46 32z" />
      <path className={styles.inner} d="M63 54c-4-17-3-32 2-36 8 0 19 11 27 23z" />
      <path className={styles.fur} d="M185 78c10-32 7-64-5-72-14-4-34 12-46 32z" />
      <path className={styles.inner} d="M177 54c4-17 3-32-2-36-8 0-19 11-27 23z" />
      <path
        className={styles.fur}
        d="M120 38c42 0 70 22 70 58 0 32-27 50-70 50s-70-18-70-50c0-36 28-58 70-58z"
      />
      <path
        className={styles.patch}
        d="M92 45c18-7 38-7 56 0 1 9-5 15-12 13-2 9-13 11-16 3-4 7-14 5-15-3-7 2-14-4-13-13z"
      />
      <path className={styles.whiskers} d="M176 104l18-3M175 112l17 4M64 104l-18-3M65 112l-17 4" />
      <path className={styles.band} d="M52 96C48 50 78 27 120 27s72 23 68 69" />
      <path className={styles.bandShine} d="M57 82C60 50 84 33 120 33s60 17 63 49" />
      {[50, 190].map((x) => (
        <g key={x}>
          <ellipse className={styles.cup} cx={x} cy="96" rx="17" ry="23" />
          <ellipse className={styles.cupInner} cx={x} cy="96" rx="10.5" ry="15" />
          <path
            className={styles.heart}
            transform={`translate(${x} 96)`}
            d="M0 6.5C-9-0.5-5.500-7 0-3c5.500-4 9 2.500 0 9.500z"
          />
        </g>
      ))}
    </g>
  )
}

const Microphone = () => (
  <g>
    <path className={styles.mic} d="M56 116c4 13 16 19 32 19" />
    <rect className={styles.micTip} x="86" y="129" width="16" height="11" rx="5.500" />
  </g>
)

function PeekPaws() {
  return (
    <g>
      {[74, 166].map((x) => (
        <g key={x} transform={`translate(${x} 142)`}>
          <path className={styles.fur} d="M-20 2c0-12 9-17 20-17S20-10 20 2c0 8-8 11-20 11S-20 10-20 2z" />
          <path className={styles.line} d="M-7 5v7M7 5v7" />
        </g>
      ))}
    </g>
  )
}

function Shield({ raised }: { raised: boolean }) {
  return (
    <motion.g initial={false} animate={{ y: raised ? -10 : 0, scale: raised ? 1.05 : 1 }} transition={spring}>
      <path
        className={styles.shieldRim}
        d="M184 126c10 8 20 11 32 12 2 33-6 58-32 72-26-14-34-39-32-72 12-1 22-4 32-12z"
      />
      <path
        className={styles.shield}
        d="M184 138c7 5 14 7 22 8 0 24-5 41-22 52-17-11-22-28-22-52 8-1 15-3 22-8z"
      />
      <g className={styles.paw}>
        <path d="M184 166c7 0 12 6 12 11 0 6-6 6-12 5-6 1-12 1-12-5 0-5 5-11 12-11z" />
        <ellipse cx="171.500" cy="163" rx="3.500" ry="4.500" />
        <ellipse cx="179.500" cy="157.500" rx="3.600" ry="4.700" />
        <ellipse cx="188.500" cy="157.500" rx="3.600" ry="4.700" />
        <ellipse cx="196.500" cy="163" rx="3.500" ry="4.500" />
      </g>
    </motion.g>
  )
}
