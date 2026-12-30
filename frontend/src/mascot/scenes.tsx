import { motion } from 'motion/react'
import type { ComponentType } from 'react'
import styles from './Neko.module.css'

/** O que a Neko está fazendo. Entra no lugar do escudo, com o mesmo traço do desenho original. */
export type Scene = 'wave' | 'laptop' | 'book' | 'case' | 'rocket' | 'point'

const HEART = 'M0 6.500C-9-0.500-5.500-7 0-3c5.500-4 9 2.500 0 9.500z'

const Pads = ({ x, y }: { x: number; y: number }) => (
  <g className={styles.pads} transform={`translate(${x} ${y})`}>
    <ellipse cy="4" rx="5.500" ry="4.500" />
    <circle cx="-7" cy="-3" r="2.200" />
    <circle cy="-6.500" r="2.200" />
    <circle cx="7" cy="-3" r="2.200" />
  </g>
)

/** Patas apoiadas sobre um objeto à frente do corpo. */
const Paws = ({ y, left = 78, right = 162 }: { y: number; left?: number; right?: number }) => (
  <g>
    {[left, right].map((x) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <path className={styles.fur} d="M-15 3c0-10 7-14 15-14S15-7 15 3c0 7-7 9-15 9S-15 10-15 3z" />
        <path className={styles.line} d="M-5 4v5M5 4v5" />
      </g>
    ))}
  </g>
)

export const PlainShield = ({ transform }: { transform?: string }) => (
  <g transform={transform}>
    <path className={styles.shieldRim} d="M184 126c10 8 20 11 32 12 2 33-6 58-32 72-26-14-34-39-32-72 12-1 22-4 32-12z" />
    <path className={styles.shield} d="M184 138c7 5 14 7 22 8 0 24-5 41-22 52-17-11-22-28-22-52 8-1 15-3 22-8z" />
    <g className={styles.paw}>
      <path d="M184 166c7 0 12 6 12 11 0 6-6 6-12 5-6 1-12 1-12-5 0-5 5-11 12-11z" />
      <ellipse cx="171.500" cy="163" rx="3.500" ry="4.500" />
      <ellipse cx="179.500" cy="157.500" rx="3.600" ry="4.700" />
      <ellipse cx="188.500" cy="157.500" rx="3.600" ry="4.700" />
      <ellipse cx="196.500" cy="163" rx="3.500" ry="4.500" />
    </g>
  </g>
)

export const SCENES: Record<Scene, ComponentType> = {
  wave: () => (
    <g>
      <PlainShield transform="translate(-112 14) scale(.93)" />
      <g className={styles.wave}>
        <path className={styles.fur} d="M156 176c14 6 34-4 44-26 2-5 5-9 9-13 8-8 4-22-8-23-11-1-17 6-19 16-3 13-10 22-24 27" />
        <Pads x={199} y={129} />
      </g>
    </g>
  ),
  point: () => (
    <g>
      <PlainShield transform="translate(-112 14) scale(.93)" />
      <path className={styles.fur} d="M154 178c18 4 40 0 58-9 9-4 9-18-2-20-7-1-14 3-22 6-10 4-20 5-34 4" />
      <path className={styles.line} d="M211 158l-8 2" />
    </g>
  ),
  laptop: () => (
    <g>
      <path className={styles.device} d="M70 158c0-6 4-9 9-9h82c5 0 9 3 9 9l5 48H65z" />
      <path className={styles.deviceBase} d="M54 206h132c0 6-4 9-9 9H63c-5 0-9-3-9-9z" />
      <path className={styles.badgeHeart} transform="translate(120 177) scale(1.700)" d={HEART} />
      <Paws y={150} left={72} right={168} />
    </g>
  ),
  book: () => (
    <g>
      <path className={styles.cover} d="M50 164c26-8 52-6 70 5 18-11 44-13 70-5v46c-26-7-52-5-70 5-18-10-44-12-70-5z" />
      <path className={styles.page} d="M59 160c23-6 45-4 61 6v43c-16-9-38-11-61-6zM181 160c-23-6-45-4-61 6v43c16-9 38-11 61-6z" />
      <path className={styles.thin} d="M70 172c13-2 26-1 38 4M70 182c13-2 26-1 38 4M170 172c-13-2-26-1-38 4M170 182c-10-2-18-1-28 2" />
      <Paws y={166} left={54} right={186} />
    </g>
  ),
  case: () => (
    <g>
      <path className={styles.fur} d="M148 162c16 6 28 16 40 20l-6 16c-14-2-26-6-38-12z" />
      <path className={styles.cover} d="M66 158h38l8 9h62v48H66z" />
      <path className={styles.page} d="M76 162h88v34H76z" />
      <path className={styles.thin} d="M86 172h44M86 181h60" />
      <path className={styles.device} d="M58 180h124l-8 35H66z" />
      <path className={styles.badgeHeart} transform="translate(120 198) scale(1.300)" d={HEART} />
      <g className={styles.sway}>
        <path className={styles.handle} d="M193 158l13 26" />
        <circle className={styles.lens} cx="184" cy="136" r="22" />
        <path className={styles.lensShine} d="M172 128c3-6 7-8 12-8" />
        <path className={styles.fur} d="M184 187c0-9 7-13 15-13s15 4 15 13c0 7-7 9-15 9s-15-2-15-9z" />
      </g>
    </g>
  ),
  rocket: () => (
    <motion.g animate={{ y: [0, -5, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}>
      <path className={styles.flame} d="M178 196c0 12 6 18 12 26 6-8 12-14 12-26z" />
      <path className={styles.flameIn} d="M184 196c0 7 3 10 6 14 3-4 6-7 6-14z" />
      <path className={styles.fin} d="M170 160c-13 7-17 19-15 34l18-10zM210 160c13 7 17 19 15 34l-18-10z" />
      <path className={styles.page} d="M190 104c17 14 23 32 22 52-1 15-5 28-9 40h-26c-4-12-8-25-9-40-1-20 5-38 22-52z" />
      <path className={styles.fin} d="M190 104c8 7 14 15 17 24h-34c3-9 9-17 17-24z" />
      <circle className={styles.window} cx="190" cy="150" r="11" />
      <path className={styles.lensShine} d="M184 148c1-3 3-4 5-5" />
      <path className={styles.fur} d="M150 180c0-9 7-13 15-13s15 4 15 13c0 7-7 9-15 9s-15-2-15-9z" />
      <path className={styles.line} d="M160 181v5M170 181v5" />
    </motion.g>
  ),
}
