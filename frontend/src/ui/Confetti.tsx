import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '../data/store'
import { ui } from '.'

const SHAPES = [
  'M12 21C3 14 2 9 4 6c3-4 7-2 8 1 1-3 5-5 8-1 2 3 1 8-8 15z',
  'M12 2l2.600 7.400L22 12l-7.400 2.600L12 22l-2.600-7.400L2 12l7.400-2.600z',
  'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
]
const COLORS = ['var(--primary)', 'var(--lavender)', 'var(--spark)', 'var(--secondary)']

// Posições fixas, calculadas uma vez: o desenho não muda a cada renderização.
const PARTICLES = Array.from({ length: 32 }, (_, index) => {
  const angle = (index / 32) * Math.PI * 2
  const distance = 170 + ((index * 67) % 210)
  return {
    x: Math.cos(angle) * distance * 1.4,
    y: Math.sin(angle) * distance - 90,
    rotate: ((index * 53) % 240) - 120,
    scale: 0.6 + ((index * 37) % 70) / 100,
    shape: SHAPES[index % SHAPES.length],
    color: COLORS[index % COLORS.length],
  }
})

/** Celebração curta ao finalizar um caso. Some sozinha e respeita as preferências. */
export function Confetti({ onDone }: { onDone: () => void }) {
  const systemReduced = useReducedMotion()
  const { motion: preference, decorations, focusMode } = usePreferences()
  const skip = systemReduced || preference === 'reduced' || !decorations || focusMode

  useEffect(() => {
    const timer = setTimeout(onDone, skip ? 0 : 1700)
    return () => clearTimeout(timer)
  }, [onDone, skip])

  if (skip) return null
  // No body: um ancestral com contenção mudaria a referência da posição fixa.
  return createPortal(
    <div className={ui.confetti} aria-hidden="true" data-testid="confetti">
      {PARTICLES.map((particle, index) => (
        <motion.svg
          key={index}
          viewBox="0 0 24 24"
          initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
          animate={{
            x: [0, particle.x * 0.85, particle.x],
            y: [0, particle.y, particle.y + 170],
            scale: [0, particle.scale, particle.scale],
            rotate: [0, particle.rotate / 2, particle.rotate],
            opacity: [1, 1, 0],
          }}
          transition={{ duration: 1.6, ease: 'easeOut', times: [0, 0.45, 1] }}
        >
          <path d={particle.shape} fill={particle.color} />
        </motion.svg>
      ))}
    </div>,
    document.body,
  )
}
