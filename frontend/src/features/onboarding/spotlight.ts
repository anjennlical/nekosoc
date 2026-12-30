import { useEffect, useState } from 'react'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
interface Size {
  width: number
  height: number
}

export interface Placement {
  x: number
  y: number
  side: 'below' | 'above' | 'right' | 'left' | 'over'
  /** Parte destacada do componente, já sem o espaço que o balão ocupa. */
  spot: Rect
  /** Posição da seta ao longo da borda do balão. */
  arrow: number
}

const GAP = 16
const EDGE = 12
const PAD = 8
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

/**
 * Procura um lado em que o balão caiba inteiro sem encostar no componente. Se ele ocupa a tela
 * toda, o balão fica embaixo e o destaque encolhe: um nunca cobre o outro.
 */
export function placeBalloon(target: Rect, balloon: Size, view: Size): Placement {
  const left = clamp(target.x - PAD, 0, view.width)
  const top = clamp(target.y - PAD, 0, view.height)
  const right = clamp(target.x + target.width + PAD, left, view.width)
  const bottom = clamp(target.y + target.height + PAD, top, view.height)
  const spot = { x: left, y: top, width: right - left, height: bottom - top }
  const x = clamp((left + right - balloon.width) / 2, EDGE, view.width - balloon.width - EDGE)
  const y = clamp((top + bottom - balloon.height) / 2, EDGE, view.height - balloon.height - EDGE)
  const alongX = clamp((left + right) / 2 - x, 28, balloon.width - 28)
  const alongY = clamp((top + bottom) / 2 - y, 28, balloon.height - 28)

  if (view.height - bottom >= balloon.height + GAP + EDGE) return { x, y: bottom + GAP, side: 'below', spot, arrow: alongX }
  if (top >= balloon.height + GAP + EDGE) return { x, y: top - GAP - balloon.height, side: 'above', spot, arrow: alongX }
  if (view.width - right >= balloon.width + GAP + EDGE) return { x: right + GAP, y, side: 'right', spot, arrow: alongY }
  if (left >= balloon.width + GAP + EDGE) return { x: left - GAP - balloon.width, y, side: 'left', spot, arrow: alongY }

  const under = view.height - balloon.height - EDGE
  return { x, y: under, side: 'over', spot: { ...spot, height: Math.max(0, Math.min(bottom, under - GAP) - top) }, arrow: alongX }
}

export const findTarget = (name: string) => document.querySelector<HTMLElement>(`[data-tour="${name}"]`)

/** Acompanha a posição de um componente enquanto ele estiver na tela. */
export function useTargetRect(name: string | undefined, key = ''): Rect | null {
  const [found, setFound] = useState<{ id: string; rect: Rect } | null>(null)
  const id = `${name}|${key}`
  useEffect(() => {
    if (!name) return
    let frame = 0
    let last = ''
    const look = () => {
      const box = findTarget(name)?.getBoundingClientRect()
      const next = box && box.width > 0 ? `${box.x},${box.y},${box.width},${box.height}` : ''
      if (next !== last) {
        last = next
        setFound(next ? { id, rect: { x: box!.x, y: box!.y, width: box!.width, height: box!.height } } : null)
      }
      frame = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [name, id])
  return found?.id === id ? found.rect : null
}
