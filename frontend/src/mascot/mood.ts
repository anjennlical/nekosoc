import { createSignal } from '../data/signal'

export type Mood =
  | 'idle'
  | 'thinking'
  | 'searching'
  | 'alert'
  | 'success'
  | 'celebration'
  | 'sleeping'

/**
 * O humor da Neko tem duas camadas: a base, definida pela tela aberta, e uma reação breve a algo
 * que a analista acabou de fazer. Sem atividade por um tempo, ela dorme.
 */
const base = createSignal<Mood>('idle')
const reaction = createSignal<Mood | null>(null)
const asleep = createSignal(false)

const SLEEP_AFTER = 120_000
let reactionTimer: ReturnType<typeof setTimeout> | undefined
let sleepTimer: ReturnType<typeof setTimeout> | undefined

export const setBaseMood = base.set

export function react(mood: Mood, duration = 2200) {
  clearTimeout(reactionTimer)
  reaction.set(mood)
  reactionTimer = setTimeout(() => reaction.set(null), duration)
}

export function useMood(): Mood {
  const current = base.use()
  const reacting = reaction.use()
  const sleeping = asleep.use()
  return reacting ?? (sleeping ? 'sleeping' : current)
}

export function watchActivity(delay = SLEEP_AFTER) {
  const wake = () => {
    asleep.set(false)
    clearTimeout(sleepTimer)
    sleepTimer = setTimeout(() => asleep.set(true), delay)
  }
  const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
  events.forEach((name) => window.addEventListener(name, wake, { passive: true }))
  wake()
  return () => {
    clearTimeout(sleepTimer)
    events.forEach((name) => window.removeEventListener(name, wake))
  }
}
