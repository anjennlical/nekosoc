import { produce } from 'immer'
import { pruneReferences, syncEntities } from '../domain/entities/sync'
import { LAB_MAPPING } from '../domain/query-builder/fields'
import type { Preferences, WorkspaceData } from '../domain/types'
import { notify } from '../ui/toasts'
import { ApiError } from './api'
import { demoWorkspace } from './demo'
import {
  browserCopy,
  HttpRepository,
  loadPreferences,
  savePreferences,
  stash,
  stashed,
  withDefaults,
  type WorkspaceRepository,
} from './repository'
import { createSignal } from './signal'

/** migrate: o banco está vazio e há dados de uma versão anterior neste navegador. */
export type LoadState = 'loading' | 'ready' | 'migrate' | 'error'
export type SaveState = { status: 'idle' | 'saving' } | { status: 'error'; message: string } | { status: 'saved'; at: string }

const loadState = createSignal<LoadState>('loading')
const saveState = createSignal<SaveState>({ status: 'idle' })
const workspace = createSignal<WorkspaceData>({
  version: 3,
  lastCaseId: null,
  shifts: [],
  cases: [],
  notebook: [],
  fieldMapping: LAB_MAPPING,
  learning: {},
  profiles: [],
  defaultProfileId: 'tryhackme',
})
const preferences = createSignal<Preferences>(loadPreferences())

let repository: WorkspaceRepository = new HttpRepository()
let timer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<void> = Promise.resolve()
let dirty = false
const RETRY = 5_000

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('nekosoc')
/** No Node, um canal aberto impede os testes de terminar. */
;(channel as unknown as { unref?: () => void } | null)?.unref?.()

export async function loadWorkspace(source: WorkspaceRepository = repository) {
  repository = source
  loadState.set('loading')
  try {
    const loaded = await repository.load()
    if (!loaded) {
      if (browserCopy()) return loadState.set('migrate')
      return startFresh()
    }
    let { data } = loaded
    if (loaded.preferences) {
      preferences.set(withDefaults({ ...preferences.get(), ...loaded.preferences }))
      savePreferences(preferences.get())
    }
    const left = repository instanceof HttpRepository ? stashed() : []
    for (const { pending } of left) data = (repository as HttpRepository).restore(data, pending)
    dirty = data !== loaded.data
    workspace.set(data)
    loadState.set('ready')
    if (dirty) {
      await saveNow()
      if (saveState.get().status === 'saved') left.forEach(({ key }) => localStorage.removeItem(key))
    }
  } catch {
    loadState.set('error')
  }
}

/** Começa com o caso fictício. Os dados de versões anteriores continuam no navegador. */
export function startFresh() {
  workspace.set(demoWorkspace())
  dirty = true
  loadState.set('ready')
  return saveNow()
}

/** Relê o banco sem mostrar a tela de carregamento. */
export async function refresh() {
  await queue
  if (dirty || loadState.get() !== 'ready') return
  const loaded = await repository.load().catch(() => null)
  if (loaded && !dirty) workspace.set(loaded.data)
}

/** Depois de uma importação: troca os dados na tela em que a pessoa está. */
export const reload = () => (loadState.get() === 'ready' ? refresh() : loadWorkspace())

async function write() {
  if (!dirty) return
  const data = workspace.get()
  dirty = false
  try {
    const { reload, messages } = await repository.save(data, preferences.get())
    if (!dirty) {
      saveState.set({ status: 'saved', at: new Date().toISOString() })
      stash(null)
    }
    channel?.postMessage('saved')
    messages.forEach((message) => notify(message))
    if (reload) {
      const loaded = await repository.load()
      // Uma edição feita agora ainda vai ser gravada: ela tem prioridade.
      if (loaded && !dirty) workspace.set(loaded.data)
    }
  } catch (error) {
    dirty = true
    const message = error instanceof ApiError ? error.message : 'Não foi possível salvar.'
    saveState.set({ status: 'error', message })
    stash(repository.pending(workspace.get()))
    // Sem resposta do servidor, tenta de novo. Um conteúdo recusado só muda com outra edição.
    if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) schedule(RETRY)
  }
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void saveNow(), delay)
}

/** Grava já. As gravações entram em fila, para uma nunca passar na frente da outra. */
export function saveNow(): Promise<void> {
  clearTimeout(timer)
  timer = undefined
  queue = queue.then(write)
  return queue
}

/** Os casos reais e, à parte, o do tutorial. Só para editar um caso pelo id: listas usam `cases`. */
const allCases = (data: WorkspaceData) => (data.tutorial ? [...data.cases, data.tutorial] : data.cases)
export const findCase = (data: WorkspaceData, id: string) => allCases(data).find((item) => item.id === id)

/** Única porta de escrita. Atualiza a tela na hora e grava logo depois. */
export function mutate(recipe: (draft: WorkspaceData) => void) {
  const before = workspace.get()
  let next = produce(before, recipe)
  if (next === before) return
  const evidenceOf = new Map(allCases(before).map((item) => [item.id, item.evidence]))
  const stale = allCases(next).filter((item) => evidenceOf.get(item.id) !== item.evidence).map(({ id }) => id)
  if (stale.length > 0) {
    // Entidades e citações acompanham as evidências em qualquer caminho de edição.
    next = produce(next, (draft) => {
      for (const item of allCases(draft)) {
        if (!stale.includes(item.id)) continue
        pruneReferences(item)
        item.entities = syncEntities(findCase(next, item.id)!, () => crypto.randomUUID())
      }
    })
  }
  workspace.set(next)
  touch()
}

function touch() {
  dirty = true
  if (saveState.get().status !== 'saving') saveState.set({ status: 'saving' })
  schedule(450)
}

export function restoreDemo() {
  mutate((data) => {
    const demo = demoWorkspace()
    // Só o exemplo original é refeito. Uma cópia guardada do tutorial também é demonstração, e fica.
    const original = new Set([...demo.cases, ...demo.notebook].map(({ id }) => id))
    data.cases = [...demo.cases, ...data.cases.filter(({ id }) => !original.has(id))]
    data.notebook = [...demo.notebook, ...data.notebook.filter(({ id }) => !original.has(id))]
    data.lastCaseId = demo.lastCaseId
  })
}

export function setPreferences(change: Partial<Preferences>) {
  preferences.set({ ...preferences.get(), ...change })
  savePreferences(preferences.get())
  if (loadState.get() === 'ready') touch()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (!dirty && !timer) return
    stash(repository.pending(workspace.get()))
    void saveNow()
  })
  window.addEventListener('beforeunload', (event) => {
    if (saveState.get().status === 'error' && !stash(repository.pending(workspace.get()))) event.preventDefault()
  })
  channel?.addEventListener('message', () => void refresh())
}

export const getWorkspace = workspace.get
export const useWorkspace = workspace.use
export const useLoadState = loadState.use
export const useSaveState = saveState.use
export const usePreferences = preferences.use
export const getPreferences = preferences.get
