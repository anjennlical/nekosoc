import { Database, FileSearch, Fingerprint, Network, NotebookPen, NotebookTabs, Search } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/store'
import { defang, docToText, evidenceText, matches, refang, visible } from '../domain/text'
import { moment } from '../domain/dates'
import { evidenceCode } from '../domain/report'
import { ui } from '../ui'
import styles from './shell.module.css'

/** Pesquisa em casos, indicadores, entidades, evidências, turnos e caderno. Abre com Ctrl+K. */
export function QuickSearch() {
  const data = useWorkspace()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        input.current?.focus()
      }
    }
    const onPointer = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [])

  const text = refang(query)
  const results = !text
    ? []
    : [
        ...data.cases
          .filter((item) => matches(text, item.alertId, item.title, item.category, item.summary))
          .map((item) => ({
            key: item.id,
            Icon: FileSearch,
            title: `${item.alertId} · ${item.title}`,
            detail: item.category,
            to: `/investigacoes/${item.id}`,
          })),
        ...data.cases.flatMap((item) =>
          item.indicators
            .filter((indicator) => matches(text, indicator.value, indicator.notes))
            .map((indicator) => ({
              key: `${item.id}-${indicator.id}`,
              Icon: Fingerprint,
              title: defang(indicator.value, indicator.type),
              detail: `Indicador em ${item.alertId}`,
              to: `/investigacoes/${item.id}/indicadores`,
            })),
        ),
        ...data.cases.flatMap((item) =>
          item.evidence
            .filter((entry) => matches(text, evidenceText(entry)))
            .map((entry) => ({
              key: entry.id,
              Icon: Database,
              title: `${evidenceCode(entry.number)} ${entry.title}`,
              detail: `Evidência em ${item.alertId}`,
              to: `/investigacoes/${item.id}/evidencias`,
            })),
        ),
        ...data.cases.flatMap((item) =>
          item.entities
            .filter((entity) => entity.status !== 'dismissed' && matches(text, entity.value))
            .map((entity) => ({
              key: entity.id,
              Icon: Network,
              title: visible(entity.value),
              detail: `Entidade em ${item.alertId}`,
              to: `/investigacoes/${item.id}/indicadores`,
            })),
        ),
        ...data.shifts
          .filter((shift) => matches(text, shift.title, shift.notes, shift.handoff, ...shift.activities.map((entry) => entry.text)))
          .map((shift) => ({
            key: shift.id,
            Icon: NotebookPen,
            title: shift.title,
            detail: `Turno, ${moment(shift.startedAt).toLowerCase()}`,
            to: `/diario/${shift.id}`,
          })),
        ...data.notebook
          .filter((note) => matches(text, note.title, note.category, note.tags.join(' '), docToText(note.body)))
          .map((note) => ({
            key: note.id,
            Icon: NotebookTabs,
            title: note.title || 'Sem título',
            detail: `Caderno, ${note.category}`,
            to: `/caderno/${note.id}`,
          })),
      ].slice(0, 8)

  function go(to: string) {
    setOpen(false)
    setQuery('')
    input.current?.blur()
    navigate(to)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      setOpen(false)
      input.current?.blur()
    }
    if (event.key === 'Enter' && results[selected]) go(results[selected].to)
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && results.length) {
      event.preventDefault()
      setSelected((selected + step + results.length) % results.length)
    }
  }

  const showing = open && query.trim() !== ''
  return (
    <div className={styles.quick} ref={wrap}>
      <Search aria-hidden="true" />
      <input
        ref={input}
        role="combobox"
        aria-label="Pesquisar em tudo"
        aria-expanded={showing}
        aria-controls="quick-results"
        aria-activedescendant={showing && results[selected] ? `quick-${selected}` : undefined}
        placeholder="Pesquisar em tudo"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value)
          setSelected(0)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
      />
      <kbd>Ctrl K</kbd>
      <AnimatePresence>
        {showing && (
          <motion.div
            className={`${ui.menu} ${styles.quickResults}`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <ul id="quick-results" role="listbox" aria-label="Resultados">
              {results.map((result, index) => (
                <li
                  key={result.key}
                  id={`quick-${index}`}
                  role="option"
                  aria-selected={index === selected}
                  onPointerEnter={() => setSelected(index)}
                  onClick={() => go(result.to)}
                >
                  <result.Icon aria-hidden="true" />
                  <span>
                    {result.title}
                    <small>{result.detail}</small>
                  </span>
                </li>
              ))}
            </ul>
            {results.length === 0 && <p>Nada encontrado para “{query}”.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
