import { useReducedMotion, type Variants } from 'motion/react'
import { usePreferences } from '../data/store'

/** Curvas do app. Uma mola moderada para o que chega, uma curva suave para o que troca. */
export const spring = { type: 'spring', stiffness: 210, damping: 22 } as const
export const bouncy = { type: 'spring', stiffness: 260, damping: 15 } as const
export const soft = { duration: 0.32, ease: [0.25, 0.8, 0.35, 1] } as const

/** Um grupo que entra em cascata. Os filhos usam `rise` ou `pop`. */
export const cascade: Variants = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
  gone: { transition: { staggerChildren: 0.02 } },
}
export const rise: Variants = {
  hidden: { opacity: 0, y: 16 },
  shown: { opacity: 1, y: 0, transition: spring },
  gone: { opacity: 0, y: -8, transition: { duration: 0.14 } },
}
export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  shown: { opacity: 1, scale: 1, transition: bouncy },
  gone: { opacity: 0, scale: 0.9, transition: { duration: 0.14 } },
}

/** Pelo sistema ou pelas configurações. O Motion já corta deslocamentos; isto corta esperas e coreografias. */
export function useCalm() {
  const system = useReducedMotion()
  return usePreferences().motion === 'reduced' || Boolean(system)
}
