import { ArrowLeft, Heart, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { createNote, editNote, removeItem } from '../../data/actions'
import { useWorkspace } from '../../data/store'
import { relativeDay } from '../../domain/dates'
import { NOTE_CATEGORIES } from '../../domain/labels'
import { docToText, matches } from '../../domain/text'
import type { NotebookNote } from '../../domain/types'
import { RichEditor } from '../../editor/RichEditor'
import { Button, Empty, IconButton, SearchField, ui } from '../../ui'
import { DemoTag } from '../../ui/tags'
import styles from './notebook.module.css'

export function NotebookPage() {
  const { notebook } = useWorkspace()
  const { noteId } = useParams()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [favorites, setFavorites] = useState(false)

  const found = notebook
    .filter(
      (note) =>
        (!category || note.category === category) &&
        (!favorites || note.favorite) &&
        matches(query, note.title, note.category, note.tags.join(' '), docToText(note.body)),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const wide = window.matchMedia('(min-width: 961px)').matches
  // Em telas largas, o caderno abre na nota mais recente.
  const current = notebook.find((note) => note.id === noteId) ?? (noteId || !wide ? undefined : found[0])

  function add() {
    navigate(`/caderno/${createNote(category ? { category } : {})}`)
    setQuery('')
    setFavorites(false)
  }

  return (
    <div className={styles.notebook} data-tour="notebook" data-open={Boolean(noteId)}>
      <section className={styles.index} aria-label="Notas">
        <header>
          <h1>Caderno</h1>
          <Button variant="primary" onClick={add}>
            <Plus aria-hidden="true" /> Nova nota
          </Button>
        </header>
        <SearchField
          label="Pesquisar no caderno"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={styles.filters}>
          <select
            className={ui.input}
            aria-label="Filtrar por categoria"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">Todas as categorias</option>
            {NOTE_CATEGORIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <IconButton
            label="Só favoritas"
            aria-pressed={favorites}
            onClick={() => setFavorites(!favorites)}
          >
            <Heart aria-hidden="true" fill={favorites ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
        <ul>
          {found.map((note) => (
            <li key={note.id}>
              <NavLink to={`/caderno/${note.id}`} data-active={note.id === current?.id}>
                <strong>{note.title || 'Sem título'}</strong>
                <span>
                  {note.category}, {relativeDay(note.updatedAt).toLowerCase()}
                </span>
                {note.favorite && <Heart aria-label="Favorita" fill="currentColor" />}
              </NavLink>
            </li>
          ))}
        </ul>
        {found.length === 0 && (
          <Empty title={notebook.length ? 'Nada com esse filtro' : 'Caderno em branco'}>
            {notebook.length
              ? 'Tente outra palavra, tag ou categoria.'
              : 'Anote o primeiro comando, conceito ou truque que quiser reencontrar.'}
          </Empty>
        )}
      </section>
      <section className={styles.sheetWrap} aria-label="Nota aberta">
        {current ? (
          <NoteSheet key={current.id} note={current} />
        ) : (
          <Empty mood="idle" title={noteId ? 'Esta nota não existe mais' : 'Escolha uma nota'}>
            Abra uma nota da lista ou comece uma nova.
          </Empty>
        )}
      </section>
    </div>
  )
}

function NoteSheet({ note }: { note: NotebookNote }) {
  const { cases } = useWorkspace()
  const navigate = useNavigate()
  const [tag, setTag] = useState('')
  const linked = cases.find((item) => item.id === note.caseId)

  function addTag() {
    const value = tag.trim().toLowerCase()
    if (value && !note.tags.includes(value)) editNote(note.id, { tags: [...note.tags, value] })
    setTag('')
  }

  return (
    <article className={styles.sheet}>
      <div className={styles.rings} aria-hidden="true" />
      <header>
        <Link to="/caderno" className={`${ui.quiet} ${styles.back}`}>
          <ArrowLeft aria-hidden="true" /> Notas
        </Link>
        <input
          className={styles.title}
          aria-label="Título da nota"
          placeholder="Título da nota"
          value={note.title}
          maxLength={120}
          autoFocus={!note.title}
          onChange={(event) => editNote(note.id, { title: event.target.value })}
        />
        {note.isDemo && <DemoTag />}
        <IconButton
          label={note.favorite ? 'Remover das favoritas' : 'Marcar como favorita'}
          aria-pressed={note.favorite}
          onClick={() => editNote(note.id, { favorite: !note.favorite })}
        >
          <Heart aria-hidden="true" fill={note.favorite ? 'currentColor' : 'none'} />
        </IconButton>
        <IconButton
          label="Excluir nota"
          onClick={() => {
            navigate('/caderno')
            removeItem((data) => data.notebook, note.id, 'Nota excluída.')
          }}
        >
          <Trash2 aria-hidden="true" />
        </IconButton>
      </header>
      <div className={styles.meta}>
        <label>
          Categoria
          <select
            value={note.category}
            onChange={(event) => editNote(note.id, { category: event.target.value })}
          >
            {NOTE_CATEGORIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Investigação
          <select
            value={linked?.id ?? ''}
            onChange={(event) => editNote(note.id, { caseId: event.target.value || null })}
          >
            <option value="">Nenhuma</option>
            {cases.map((item) => (
              <option key={item.id} value={item.id}>
                {item.alertId} {item.title}
              </option>
            ))}
          </select>
        </label>
        {linked && <Link to={`/investigacoes/${linked.id}`}>Abrir {linked.alertId}</Link>}
      </div>
      <div className={styles.tags}>
        {note.tags.map((name) => (
          <span key={name} className={`${ui.tag} ${ui.lavender}`}>
            #{name}
            <button
              type="button"
              aria-label={`Remover a tag ${name}`}
              onClick={() => editNote(note.id, { tags: note.tags.filter((other) => other !== name) })}
            >
              <X aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          aria-label="Adicionar tag"
          placeholder="Adicionar tag"
          value={tag}
          maxLength={30}
          onChange={(event) => setTag(event.target.value)}
          onBlur={addTag}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              addTag()
            }
          }}
        />
      </div>
      <RichEditor
        label="Texto da nota"
        placeholder="Escreva como se fosse explicar para você daqui a um mês…"
        value={note.body}
        minHeight={320}
        onChange={(body) => editNote(note.id, { body })}
      />
    </article>
  )
}
