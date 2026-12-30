import { Check, ChevronDown, CloudCheck, CloudOff, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { saveNow, usePreferences, useSaveState } from '../data/store'
import { time } from '../domain/dates'
import { NekoArt } from '../mascot/Neko'
import type { Mood } from '../mascot/mood'
import { dismiss, useToasts } from './toasts'
import styles from './ui.module.css'

export { styles as ui }

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

type ButtonProps = ComponentProps<'button'>

export const Button = ({ variant, className, ...props }: ButtonProps & { variant?: 'primary' | 'quiet' }) => (
  <button
    type="button"
    {...props}
    className={cx(
      variant === 'quiet' ? styles.quiet : styles.button,
      variant === 'primary' && styles.primary,
      className,
    )}
  />
)

/** Botão só com ícone. O rótulo é obrigatório e vira dica ao passar o ponteiro. */
export const IconButton = ({ label, className, ...props }: ButtonProps & { label: string }) => (
  <button type="button" title={label} aria-label={label} {...props} className={cx(styles.icon, className)} />
)

export function Field(props: {
  label: string
  hint?: string
  error?: string
  className?: string
  children: (control: { id: string; className: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode
}) {
  const id = useId()
  const note = props.error ?? props.hint
  return (
    <div className={cx(styles.field, props.className)}>
      <label htmlFor={id}>{props.label}</label>
      {props.children({
        id,
        className: styles.input,
        'aria-describedby': note ? `${id}-note` : undefined,
        'aria-invalid': props.error ? true : undefined,
      })}
      {note && (
        <p id={`${id}-note`} className={props.error ? styles.error : styles.hint}>
          {note}
        </p>
      )}
    </div>
  )
}

export const SearchField = ({ label, ...props }: ComponentProps<'input'> & { label: string }) => (
  <label className={styles.search}>
    <Search aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} {...props} className={styles.input} />
  </label>
)

export const Options = ({ labels }: { labels: Record<string, string> }) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))

export interface Choice<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

/** Escolha única entre poucas opções. Setas do teclado trocam a seleção. */
export function Segmented<T extends string>(props: {
  label: string
  value: T
  options: Choice<T>[]
  onChange: (value: T) => void
}) {
  const id = useId()
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const index = props.options.findIndex((option) => option.value === props.value)
    const next = (index + step + props.options.length) % props.options.length
    props.onChange(props.options[next].value)
    ;(event.currentTarget.children[next] as HTMLElement).focus()
  }
  return (
    <div role="radiogroup" aria-label={props.label} className={styles.segmented} onKeyDown={onKeyDown}>
      {props.options.map((option) => {
        const checked = option.value === props.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => props.onChange(option.value)}
          >
            {checked && <motion.i layoutId={id} className={styles.thumb} transition={{ duration: 0.2 }} />}
            <span>
              {option.icon}
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export type Tone = 'rose' | 'lavender' | 'green' | 'amber' | 'demo'

export const Tag = ({ tone, children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx(styles.tag, tone && styles[tone])}>{children}</span>
)

export interface MenuItem {
  label: string
  icon: ReactNode
  run: () => void
  disabled?: boolean
  separated?: boolean
}

export function Menu({ label, icon, items }: { label: string; icon: ReactNode; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    list.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    const close = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      setOpen(false)
      if (event.key === 'Escape') wrap.current?.querySelector('button')?.focus()
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const buttons = [...list.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const index = buttons.indexOf(document.activeElement as HTMLElement)
    buttons[(index + step + buttons.length) % buttons.length].focus()
  }

  return (
    <div className={styles.menuWrap} ref={wrap} onKeyDown={onKeyDown}>
      <IconButton label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon}
      </IconButton>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={list}
            role="menu"
            className={styles.menu}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.15 }}
          >
            {items.map((item) => (
              <div key={item.label} role="none">
                {item.separated && <hr />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false)
                    item.run()
                  }}
                >
                  {item.icon}
                  {item.label}
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Abre e fecha com altura animada. O conteúdo fechado sai da árvore. */
export const Collapse = ({ open, children }: { open: boolean; children: ReactNode }) => (
  <AnimatePresence initial={false}>
    {open && (
      <motion.div
        initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
        animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
        exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
        transition={{ duration: 0.24, ease: [0.25, 0.8, 0.35, 1] }}
      >
        {children}
      </motion.div>
    )}
  </AnimatePresence>
)

export const Chevron = ({ open }: { open: boolean }) => (
  <motion.span
    initial={false}
    animate={{ rotate: open ? 180 : 0 }}
    transition={{ duration: 0.2 }}
    style={{ display: 'grid' }}
  >
    <ChevronDown aria-hidden="true" size={18} />
  </motion.span>
)

export const Progress = ({ value, label }: { value: number; label: string }) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(value * 100)}
    className={styles.progress}
  >
    <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: value }} transition={{ duration: 0.35, ease: 'easeOut' }} />
  </div>
)

export const Skeleton = ({ width = '100%', height = 16 }: { width?: number | string; height?: number }) => (
  <div className={styles.skeleton} style={{ width, height }} />
)

export function Empty(props: { title: string; mood?: Mood; children: ReactNode; action?: ReactNode }) {
  const { mascot, focusMode } = usePreferences()
  return (
    <div className={styles.empty}>
      {props.mood && mascot && !focusMode && <NekoArt mood={props.mood} className={styles.emptyNeko} />}
      <h3>{props.title}</h3>
      <p>{props.children}</p>
      {props.action}
    </div>
  )
}

export function SaveIndicator() {
  const state = useSaveState()
  if (state.status === 'idle') return null
  return (
    <span className={cx(styles.save, state.status === 'error' && styles.saveError)} role="status">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state.status}
          className={styles.save}
          style={{ color: 'inherit' }}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
        >
          {state.status === 'saving' && <Dots />}
          {state.status === 'saved' && (
            <>
              <CloudCheck aria-hidden="true" /> Salvo às {time(state.at)}
            </>
          )}
          {state.status === 'error' && (
            <>
              <CloudOff aria-hidden="true" /> <span title={state.message}>Não foi possível salvar</span>
              <button type="button" onClick={() => void saveNow()}>
                Tentar de novo
              </button>
            </>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

const Dots = () => (
  <>
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      {[5, 12, 19].map((x, index) => (
        <motion.circle
          key={x}
          cx={x}
          cy="12"
          r="2.4"
          animate={{ cy: [12, 8, 12] }}
          transition={{ duration: 0.6, delay: index * 0.1, repeat: Infinity }}
        />
      ))}
    </svg>
    Salvando
  </>
)

export function Toasts() {
  return (
    <div className={styles.toasts} role="status">
      <AnimatePresence>
        {useToasts().map((toast) => (
          <motion.div
            key={toast.id}
            layout
            className={styles.toast}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {toast.tone === 'success' && !toast.action && <Check aria-hidden="true" />}
            {toast.text}
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.run()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" aria-label="Fechar aviso" onClick={() => dismiss(toast.id)}>
              <X aria-hidden="true" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
