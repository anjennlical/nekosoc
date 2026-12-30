import type { ComponentType } from 'react'
import type { Mood } from './mood'
import styles from './Neko.module.css'

const Blush = () => (
  <g className={styles.blush}>
    <ellipse cx="82" cy="116" rx="10" ry="6.500" />
    <ellipse cx="158" cy="116" rx="10" ry="6.500" />
  </g>
)

const Nose = () => <path className={styles.nose} d="M116.500 107.500h7l-3.500 3.800z" />

function Eye({ x, look = [0, 0], size = 1 }: { x: number; look?: [number, number]; size?: number }) {
  const [dx, dy] = look
  return (
    <g>
      <ellipse className={styles.eye} cx={x + dx} cy={97 + dy} rx={7 * size} ry={9 * size} />
      <circle className={styles.glint} cx={x + dx + 2.5} cy={93.5 + dy} r={2.6 * size} />
      <circle className={styles.glint} cx={x + dx - 2.2} cy={100.5 + dy} r={1.3 * size} />
    </g>
  )
}

const smile = 'M109 112c2 5 8 5 11 0 3 5 9 5 11 0'

const Mouth = ({ d }: { d: string }) => <path className={styles.line} d={d} />

const OpenMouth = () => (
  <g>
    <path className={styles.mouth} d="M112 115h16c0 9-3 14-8 14s-8-5-8-14z" />
    <path className={styles.tongue} d="M115 124c3-3 7-3 10 0-1 3-3 4.500-5 4.500s-4-1.500-5-4.500z" />
    <Mouth d={smile} />
  </g>
)

const HappyEyes = () => <path className={styles.line} d="M86 99c3-9 13-9 16 0M138 99c3-9 13-9 16 0" />

export const FACES: Record<Mood, ComponentType> = {
  idle: () => (
    <g>
      <Blush />
      <g className={styles.blink}>
        <Eye x={94} />
        <Eye x={146} />
      </g>
      <Nose />
      <Mouth d={smile} />
    </g>
  ),
  thinking: () => (
    <g>
      <Blush />
      <Eye x={94} look={[3, -3]} />
      <Eye x={146} look={[3, -3]} />
      <path className={styles.brow} d="M85 82c4-3 9-4 14-2M139 78c5-2 10-1 14 2" />
      <Nose />
      <Mouth d="M112 114c3 3 6 3 8 0 2-2 5-2 8 1" />
    </g>
  ),
  searching: () => (
    <g>
      <Blush />
      <path className={styles.line} d="M86 97c4 4 12 4 16 0" />
      <Eye x={146} size={1.25} />
      <Nose />
      <Mouth d={smile} />
    </g>
  ),
  alert: () => (
    <g>
      <Blush />
      <Eye x={94} size={1.2} />
      <Eye x={146} size={1.2} />
      <path className={styles.brow} d="M84 82l14-4M156 82l-14-4" />
      <Nose />
      <ellipse className={styles.mouth} cx="120" cy="119" rx="4.500" ry="5.500" />
    </g>
  ),
  success: () => (
    <g>
      <Blush />
      <HappyEyes />
      <Nose />
      <OpenMouth />
    </g>
  ),
  celebration: () => (
    <g>
      <Blush />
      <path className={styles.line} d="M86 91l14 7-14 7M154 91l-14 7 14 7" />
      <Nose />
      <OpenMouth />
    </g>
  ),
  sleeping: () => (
    <g>
      <Blush />
      <path className={styles.line} d="M86 97c3 6 13 6 16 0M138 97c3 6 13 6 16 0" />
      <Nose />
      <Mouth d="M115 116c3 2 7 2 10 0" />
    </g>
  ),
}
