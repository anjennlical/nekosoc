import type { ComponentType } from 'react'
import type { Mood } from './mood'
import styles from './Neko.module.css'

/** Objeto que acompanha cada humor. Sempre reforça o contexto, nunca é o único aviso. */
export const PROPS: Partial<Record<Mood, ComponentType>> = {
  thinking: () => (
    <g className={styles.bubble} transform="translate(16 24)">
      <circle cx="184" cy="42" r="4" />
      <circle cx="195" cy="29" r="6" />
      <path d="M200 6h14a10 10 0 0 1 0 20h-14a10 10 0 0 1 0-20z" transform="translate(-6 -4)" />
      <path className={styles.dots} d="M194 12h.01M201 12h.01M208 12h.01" />
    </g>
  ),
  searching: () => (
    <g>
      <path className={styles.handle} d="M164 120l17 21" />
      <circle className={styles.lens} cx="150" cy="100" r="23" />
      <path className={styles.lensShine} d="M137 91c3-6 8-9 14-9" />
    </g>
  ),
  alert: () => (
    <g className={styles.alarm}>
      <path d="M120 4v10M99 7l4 9M141 7l-4 9" />
    </g>
  ),
  success: () => (
    <g>
      <circle className={styles.badge} cx="200" cy="34" r="14" />
      <path className={styles.check} d="M193 34l5 5 9-10" />
    </g>
  ),
  celebration: () => (
    <g>
      <path className={styles.spark} d="M206 12l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
      <path className={styles.spark} d="M30 24l2.500 7 7 2.500-7 2.500-2.500 7-2.500-7-7-2.500 7-2.500z" />
      <path className={styles.heart} transform="translate(200 56) scale(1.300)" d="M0 6.500C-9-.5-5.500-7 0-3c5.500-4 9 2.500 0 9.500z" />
      <path className={styles.heart} transform="translate(38 58)" d="M0 6.500C-9-.5-5.500-7 0-3c5.500-4 9 2.500 0 9.500z" />
    </g>
  ),
  sleeping: () => (
    <g className={styles.zzz}>
      <path d="M184 34h10l-10 11h10" />
      <path d="M202 12h14l-14 15h14" />
    </g>
  ),
}
