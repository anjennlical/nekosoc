import { createSignal } from '../data/signal'

export interface Toast {
  id: number
  text: string
  tone: 'success' | 'info' | 'error'
  action?: { label: string; run: () => void }
}

const toasts = createSignal<Toast[]>([])
let nextId = 1

export const dismiss = (id: number) =>
  toasts.set(toasts.get().filter((toast) => toast.id !== id))

export function notify(text: string, options: Partial<Pick<Toast, 'tone' | 'action'>> = {}) {
  const id = nextId++
  // Um aviso por vez. Só o que ainda dá para desfazer continua na tela.
  const undoable = toasts.get().filter((toast) => toast.action).slice(-1)
  toasts.set([...undoable, { id, text, tone: 'success', ...options }])
  setTimeout(() => dismiss(id), options.action ? 8000 : 3200)
}

export const useToasts = toasts.use

export async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(message)
  } catch {
    notify('O navegador não permitiu copiar.', { tone: 'error' })
  }
}
