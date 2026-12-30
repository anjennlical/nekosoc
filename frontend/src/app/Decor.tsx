import { usePreferences } from '../data/store'
import styles from './shell.module.css'

const SPARK = 'M12 2l2.600 7.400L22 12l-7.400 2.600L12 22l-2.600-7.400L2 12l7.400-2.600z'

export function useDecorations() {
  const { decorations, focusMode } = usePreferences()
  return decorations && !focusMode
}

export function Clouds({ className = '' }: { className?: string }) {
  if (!useDecorations()) return null
  return (
    <svg className={`${styles.clouds} ${className}`} viewBox="0 0 260 110" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path
        fill="var(--cloud)"
        opacity=".55"
        d="M0 46c14-14 36-14 46 2 14-12 36-8 42 10 12-6 26-2 32 8v44H0z"
      />
      <path
        fill="var(--cloud)"
        d="M0 84c12-10 28-8 36 2 10-12 32-14 44 0 12-10 28-8 36 2 8-26 44-34 62-12 14-18 48-20 58 2 8-6 16-6 24-2v34H0z"
      />
    </svg>
  )
}

export function Sparkles({ className = '' }: { className?: string }) {
  if (!useDecorations()) return null
  return (
    <svg className={className} viewBox="0 0 60 48" width="60" height="48" aria-hidden="true">
      <path d={SPARK} transform="translate(2 18)" fill="none" stroke="var(--spark)" strokeWidth="2" strokeLinejoin="round" />
      <path d={SPARK} transform="translate(32 2) scale(.8)" fill="none" stroke="var(--neko-accent)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}

/** Corações em pixel ao lado da Neko, como na direção de arte. */
export function PixelHearts({ className = '' }: { className?: string }) {
  if (!useDecorations()) return null
  const heart = 'M1 0h2v1h1V0h2v1h1v2H6v1H5v1H4v1H3V5H2V4H1V3H0V1h1z'
  return (
    <svg className={className} viewBox="0 0 40 30" width="52" height="39" aria-hidden="true" shapeRendering="crispEdges">
      <path d={heart} transform="translate(2 1) scale(2)" fill="var(--neko-headset)" />
      <path d={heart} transform="translate(24 7) scale(1.7)" fill="var(--neko-accent)" />
      <path d={heart} transform="translate(9 19) scale(1.3)" fill="var(--neko-patch)" />
    </svg>
  )
}
