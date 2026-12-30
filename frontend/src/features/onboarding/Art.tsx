import styles from './art.module.css'

const HEART = 'M0 6.500C-9-0.500-5.500-7 0-3c5.500-4 9 2.500 0 9.500z'
const SPARK = 'M12 2l2.600 7.400L22 12l-7.400 2.600L12 22l-2.600-7.400L2 12l7.400-2.600z'

const Paw = ({ transform }: { transform: string }) => (
  <g className={styles.light} transform={transform}>
    <path d="M0 0c5 0 9 4.500 9 8 0 4.500-4.500 4.500-9 3.800C-4.500 12.500-9 12.500-9 8c0-3.500 4-8 9-8z" />
    <ellipse cx="-9.500" cy="-2" rx="2.600" ry="3.400" />
    <ellipse cx="-3.500" cy="-6" rx="2.700" ry="3.500" />
    <ellipse cx="3.500" cy="-6" rx="2.700" ry="3.500" />
    <ellipse cx="9.500" cy="-2" rx="2.600" ry="3.400" />
  </g>
)

const art = (width: number, height: number, className = '') => ({
  viewBox: `0 0 ${width} ${height}`,
  className: `${styles.art} ${className}`,
  'aria-hidden': true,
  focusable: false,
})

/** Livros com uma mudinha: quem está começando. */
export const LearningArt = () => (
  <svg {...art(120, 96)}>
    <g className={styles.sprout}>
      <path className={styles.stem} d="M66 40c0-8 0-14 1-20" />
      <path className={styles.leaf} d="M67 24c-2-10-10-14-20-12 1 10 9 15 20 12z" />
      <path className={styles.leaf} d="M67 20c1-9 8-14 18-13 0 10-7 15-18 13z" />
    </g>
    <path className={styles.violet} d="M34 40h56c4 0 6 3 6 6s-2 6-6 6H34z" />
    <path className={styles.paper} d="M40 40h50c3 2 3 10 0 12H40z" />
    <path className={styles.accent} d="M26 52h66c-4 5-4 13 0 18H26c-6 0-9-4-9-9s3-9 9-9z" />
    <path className={styles.paper} d="M36 56h56c-2 3-2 7 0 10H36z" />
    <path className={styles.pink} d="M34 70h64c5 0 8 4 8 9s-3 9-8 9H34c4-5 4-13 0-18z" />
    <path className={styles.light} transform="translate(72 79) scale(.9)" d={HEART} />
  </svg>
)

/** Notebook com um frasco: o laboratório. */
export const LabArt = () => (
  <svg {...art(120, 96)}>
    <path className={styles.violet} d="M26 24c0-5 3-8 8-8h52c5 0 8 3 8 8v46H26z" />
    <path className={styles.paper} d="M34 26c0-2 1-3 3-3h46c2 0 3 1 3 3v37H34z" />
    <path className={styles.pinkLine} d="M54 31h12M57 31v11L48 56c-1 2 0 4 3 4h18c3 0 4-2 3-4l-9-14V31" />
    <path className={styles.liquid} d="M52 52h16l3 5c0 2-1 2-2 2H51c-1 0-2 0-2-2z" />
    <g className={styles.bubbles}>
      <circle cx="58" cy="48" r="2" />
      <circle cx="63" cy="44" r="1.600" />
    </g>
    <path className={styles.pink} d="M14 70h92c0 8-4 12-10 12H24c-6 0-10-4-10-12z" />
    <path className={styles.spark} transform="translate(92 4) scale(.8)" d={SPARK} />
  </svg>
)

/** Maleta com escudo: o trabalho de todo dia. */
export const WorkArt = () => (
  <svg {...art(120, 96)}>
    <path className={styles.handle} d="M46 28v-6c0-5 3-8 8-8h12c5 0 8 3 8 8v6" />
    <path className={styles.accent} d="M18 36c0-5 3-8 8-8h68c5 0 8 3 8 8v42c0 5-3 8-8 8H26c-5 0-8-3-8-8z" />
    <path className={styles.pink} d="M18 36c0-5 3-8 8-8h68c5 0 8 3 8 8v14c-24 12-60 12-84 0z" />
    <g className={styles.shieldPop}>
      <path className={styles.paper} d="M60 40c6 5 12 6 18 6 1 18-4 29-18 36-14-7-19-18-18-36 6 0 12-1 18-6z" />
      <path className={styles.check} d="M52 61l6 6 11-13" />
    </g>
  </svg>
)

export const USAGE_ART = { learning: LearningArt, labs: LabArt, work: WorkArt }

/** Mesa da abertura: caneca de morango e livros. */
export const Mug = ({ className }: { className?: string }) => (
  <svg {...art(96, 112, className)}>
    <g className={styles.steam}>
      <path d="M32 28c-6-7 6-10 0-18" />
      <path d="M50 24c-6-7 6-10 0-18" />
    </g>
    <path className={styles.handle} d="M70 54c18-4 22 8 18 20-3 8-10 12-20 12" />
    <path className={styles.paper} d="M12 40h60v48c0 10-6 15-16 15H28c-10 0-16-5-16-15z" />
    <path className={styles.accent} d="M42 58c12-4 20 2 16 13-3 9-9 15-16 19-7-4-13-10-16-19-4-11 4-17 16-13z" />
    <path className={styles.leaf} d="M42 60c-6 1-10-2-11-6 5-2 8-1 11 2 3-3 6-4 11-2-1 4-5 7-11 6z" />
    <path className={styles.seeds} d="M35 68v.1M48 68v.1M42 75v.1M37 80v.1M47 80v.1" />
  </svg>
)

export const Pile = ({ className }: { className?: string }) => (
  <svg {...art(124, 62, className)}>
    <path className={styles.pink} d="M20 6h84c-4 6-4 16 0 22H20C13 28 9 23 9 17S13 6 20 6z" />
    <path className={styles.paper} d="M30 11h74c-2 4-2 8 0 12H30z" />
    <path className={styles.violet} d="M22 28h88c6 0 9 5 9 14s-3 14-9 14H22c4-7 4-21 0-28z" />
    <Paw transform="translate(78 41) scale(.75)" />
  </svg>
)

export const Star = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d={SPARK} />
  </svg>
)
export const Heart = ({ className }: { className?: string }) => (
  <svg viewBox="-9 -9 18 18" className={className} aria-hidden="true">
    <path d={HEART} />
  </svg>
)
export const PawPrint = ({ className }: { className?: string }) => (
  <svg viewBox="-13 -11 26 25" className={className} aria-hidden="true">
    <Paw transform="" />
  </svg>
)
