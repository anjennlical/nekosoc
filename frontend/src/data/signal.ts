import { useSyncExternalStore } from 'react'

/** Valor observável, com um hook para as telas. */
export function createSignal<T>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  const get = () => state
  return {
    get,
    set(next: T) {
      if (Object.is(next, state)) return
      state = next
      listeners.forEach((listener) => listener())
    },
    use: () => useSyncExternalStore(subscribe, get),
  }
}
