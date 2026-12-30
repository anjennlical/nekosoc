import { PLAYBOOKS } from '../domain/playbooks/registry'
import type { Investigation, NotebookNote, Onboarding, Preferences, Shift, WorkspaceData } from '../domain/types'
import { ApiError, request, type Transport } from './api'

/** Fronteira de persistência. As telas só conhecem o store, e o store só conhece esta interface. */
export interface WorkspaceRepository {
  /** null quando o banco ainda não tem nada. */
  load(): Promise<Loaded | null>
  save(data: WorkspaceData, preferences: Preferences): Promise<SaveResult>
  /** O que ainda não foi gravado, para guardar no navegador se a página fechar. */
  pending(data: WorkspaceData): Pending | null
}

export interface Loaded {
  data: WorkspaceData
  preferences: Preferences | null
}

export interface SaveResult {
  /** Outra aba gravou antes: é preciso reler o banco. */
  reload: boolean
  messages: string[]
}

type Part = Investigation | Shift | NotebookNote
interface PendingPart {
  /** Revisão que serviu de base. null para o que ainda não existe no banco. */
  revision: number | null
  data: Part
}
export interface Pending {
  cases: PendingPart[]
  shifts: PendingPart[]
  notebook: PendingPart[]
}

type Group = keyof Pending
interface Revisions {
  settings: number
  cases: Record<string, number>
  shifts: Record<string, number>
  notebook: Record<string, number>
}

const ROUTE: Record<Group, string> = { cases: 'cases', shifts: 'shifts', notebook: 'notes' }
// Casos primeiro, porque turnos e notas apontam para eles.
const GROUPS: Group[] = ['cases', 'shifts', 'notebook']
const EMPTY: Pending = { cases: [], shifts: [], notebook: [] }

/** Mesmo conteúdo, sem depender da ordem das chaves nem de campos `undefined`. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => sameContent(left[key], right[key]))
}

const settingsOf = (data: WorkspaceData, preferences: Preferences) => ({
  lastCaseId: data.lastCaseId,
  fieldMapping: data.fieldMapping,
  learning: data.learning,
  profiles: data.profiles,
  defaultProfileId: data.defaultProfileId,
  tutorial: data.tutorial ?? null,
  preferences,
})

/** Junta duas versões de um turno sem descartar o que foi escrito em nenhuma. */
export function mergeShift(mine: Shift, saved: Shift): Shift {
  const text = (a: string, b: string) => (a === b || b.includes(a) ? b : a.includes(b) ? a : `${b}\n${a}`)
  const activities = new Map([...saved.activities, ...mine.activities].map((entry) => [entry.id, entry]))
  return {
    ...mine,
    endedAt: mine.endedAt ?? saved.endedAt,
    closing: mine.closing ?? saved.closing,
    pauses: mine.pauses.length >= saved.pauses.length ? mine.pauses : saved.pauses,
    caseIds: [...new Set([...saved.caseIds, ...mine.caseIds])],
    activities: [...activities.values()].sort((a, b) => (a.at < b.at ? -1 : 1)),
    notes: text(mine.notes, saved.notes),
    handoff: text(mine.handoff, saved.handoff),
  }
}

export function asCopy(part: Part, group: Group): Part {
  const id = crypto.randomUUID()
  if (group === 'cases') {
    const item = part as Investigation
    return { ...item, id, alertId: `${item.alertId} (cópia)`, evidence: item.evidence.map((entry) => ({ ...entry, caseId: id })) }
  }
  return { ...(part as NotebookNote), id, title: `${(part as NotebookNote).title} (cópia)` }
}

export class HttpRepository implements WorkspaceRepository {
  private saved: WorkspaceData | null = null
  private savedSettings: ReturnType<typeof settingsOf> | null = null
  private revisions: Revisions = { settings: 0, cases: {}, shifts: {}, notebook: {} }
  private registered = false

  constructor(private send: Transport = request) {}

  async load() {
    const result = await this.send<
      { workspace: null } | { workspace: WorkspaceData; revisions: Revisions; preferences: Preferences | null }
    >('GET', '/workspace')
    this.register()
    if (!result.workspace) {
      this.saved = null
      this.savedSettings = null
      this.revisions = { settings: 0, cases: {}, shifts: {}, notebook: {} }
      return null
    }
    this.saved = result.workspace
    this.revisions = result.revisions
    this.savedSettings = result.preferences ? settingsOf(result.workspace, result.preferences) : null
    return { data: result.workspace, preferences: result.preferences }
  }

  /** Guarda a definição de cada playbook, para um caso antigo continuar legível depois. */
  private register() {
    if (this.registered) return
    this.registered = true
    const content = PLAYBOOKS.map(({ id, version, title, ...definition }) => ({ id, version, title, definition }))
    this.send('POST', '/playbooks', content).catch(() => void (this.registered = false))
  }

  private changed(data: WorkspaceData, group: Group): Part[] {
    const before = new Map<string, Part>((this.saved?.[group] ?? []).map((part) => [part.id, part]))
    return (data[group] as Part[]).filter((part) => before.get(part.id) !== part)
  }

  /** Marca uma parte como gravada, para uma nova tentativa continuar de onde parou. */
  private mark(group: Group, id: string, part: Part | null) {
    const saved = this.saved!
    const rest = (saved[group] as Part[]).filter((entry) => entry.id !== id)
    this.saved = { ...saved, [group]: part ? [...rest, part] : rest }
  }

  pending(data: WorkspaceData): Pending | null {
    const result = structuredClone(EMPTY)
    for (const group of GROUPS) {
      result[group] = this.changed(data, group).map((part) => ({ revision: this.revisions[group][part.id] ?? null, data: part }))
    }
    return GROUPS.some((group) => result[group].length > 0) ? result : null
  }

  async save(data: WorkspaceData, preferences: Preferences): Promise<SaveResult> {
    this.saved ??= { ...data, cases: [], shifts: [], notebook: [] }
    const result: SaveResult = { reload: false, messages: [] }
    for (const group of GROUPS) {
      const parts = this.changed(data, group)
      // Um turno encerrado antes do que começa: só um pode ficar aberto.
      if (group === 'shifts') (parts as Shift[]).sort((a, b) => Number(a.endedAt === null) - Number(b.endedAt === null))
      for (const part of parts) await this.put(group, part, result)
    }
    for (const group of [...GROUPS].reverse()) {
      const present = new Set((data[group] as Part[]).map(({ id }) => id))
      for (const { id } of this.saved[group] as Part[]) {
        if (present.has(id)) continue
        await this.send('DELETE', `/${ROUTE[group]}/${encodeURIComponent(id)}`).catch(ignoreMissing)
        delete this.revisions[group][id]
        this.mark(group, id, null)
      }
    }
    const settings = settingsOf(data, preferences)
    const before = this.savedSettings
    if (!before || (Object.keys(settings) as (keyof typeof settings)[]).some((key) => before[key] !== settings[key])) {
      await this.putSettings(settings)
    }
    return result
  }

  private async put(group: Group, part: Part, result: SaveResult) {
    const path = `/${ROUTE[group]}/${encodeURIComponent(part.id)}`
    const revision = this.revisions[group][part.id] ?? null
    try {
      const saved = await this.send<{ revision: number }>('PUT', path, { revision, data: part })
      this.revisions[group][part.id] = saved.revision
      this.mark(group, part.id, part)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error
      await this.resolve(group, part, result)
    }
  }

  /** Conflito com outra aba. O que está no banco fica, e a sua versão nunca é descartada. */
  private async resolve(group: Group, part: Part, result: SaveResult) {
    const route = `/${ROUTE[group]}`
    const current = await this.send<{ revision: number; data: Part }>('GET', `${route}/${encodeURIComponent(part.id)}`).catch(
      (error: unknown) => (ignoreMissing(error), null),
    )
    result.reload = true
    if (current && sameContent(current.data, part)) {
      // A gravação anterior chegou ao banco, só a resposta se perdeu.
    } else if (current && group === 'shifts') {
      const merged = mergeShift(part as Shift, current.data as Shift)
      await this.send('PUT', `${route}/${encodeURIComponent(part.id)}`, { revision: current.revision, data: merged })
    } else {
      const copy = asCopy(part, group)
      await this.send('PUT', `${route}/${copy.id}`, { revision: null, data: copy })
      result.messages.push(
        group === 'cases'
          ? `${(part as Investigation).alertId} mudou em outra aba. A sua versão ficou salva como cópia.`
          : 'A nota mudou em outra aba. A sua versão ficou salva como cópia.',
      )
    }
    this.mark(group, part.id, part)
  }

  private async putSettings(settings: ReturnType<typeof settingsOf>) {
    const put = (revision: number | null) => this.send<{ revision: number }>('PUT', '/settings', { revision, data: settings })
    let saved
    try {
      saved = await put(this.revisions.settings || null)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error
      // Preferências: vale a última escolha.
      const current = await this.send<{ revisions?: Revisions }>('GET', '/workspace')
      saved = await put(current.revisions?.settings ?? null)
    }
    this.revisions.settings = saved.revision
    this.savedSettings = settings
  }

  /** Reaplica o que ficou no navegador quando a página fechou antes de gravar. */
  restore(data: WorkspaceData, pending: Pending): WorkspaceData {
    const next = { ...data }
    for (const group of GROUPS) {
      let list = [...(next[group] as Part[])]
      for (const { revision, data: part } of pending[group]) {
        const index = list.findIndex(({ id }) => id === part.id)
        if (index >= 0 && sameContent(list[index], part)) continue
        const base = this.revisions[group][part.id] ?? null
        if (base === revision) {
          if (index >= 0) list[index] = part
          else list = [part, ...list]
        } else if (group === 'shifts' && index >= 0) list[index] = mergeShift(part as Shift, list[index] as Shift)
        // Foi excluído em outra aba, ou mudou depois: a versão pendente volta como cópia.
        else list = [group === 'shifts' ? part : asCopy(part, group), ...list]
      }
      Object.assign(next, { [group]: list })
    }
    return next
  }
}

function ignoreMissing(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 404) throw error
}

// --- Navegador ----------------------------------------------------------------------------------------

/** Dados da 0.3 e da 0.2. São lidos na migração e nunca alterados. */
export const BROWSER_KEYS = ['nekosoc.workspace.v2', 'nekosoc.demo.v1']
const PENDING_PREFIX = 'nekosoc.pending.v3.'
const PREFS_KEY = 'nekosoc.preferences.v1'
const tab = crypto.randomUUID()

/** Conteúdo de uma versão anterior neste navegador, exatamente como foi salvo. */
export function browserCopy(): string | null {
  for (const key of BROWSER_KEYS) {
    const saved = localStorage.getItem(key)
    if (saved) return saved
  }
  return null
}

export function stash(pending: Pending | null): boolean {
  const key = PENDING_PREFIX + tab
  try {
    if (pending) localStorage.setItem(key, JSON.stringify(pending))
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function stashed(): { key: string; pending: Pending }[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(PENDING_PREFIX))
    .flatMap((key) => {
      try {
        return [{ key, pending: { ...EMPTY, ...(JSON.parse(localStorage.getItem(key)!) as Pending) } }]
      } catch {
        return []
      }
    })
}

export const NEW_ONBOARDING: Onboarding = {
  screen: 'opening',
  tutorialStep: 0,
  tutorialDone: [],
  tourStep: 0,
  tourActive: false,
  tourDone: false,
  tips: [],
}

export const DEFAULT_PREFERENCES: Preferences = {
  analystName: '',
  theme: 'strawberry',
  motion: 'system',
  mascot: true,
  decorations: true,
  focusMode: false,
  learning: true,
  sidebarCollapsed: false,
  panelCollapsed: false,
  usage: null,
  mentoring: true,
  onboarding: NEW_ONBOARDING,
}

/** Preferências gravadas por uma versão anterior não têm os campos novos. */
export const withDefaults = (saved: Partial<Preferences>): Preferences => ({
  ...DEFAULT_PREFERENCES,
  ...saved,
  onboarding: { ...NEW_ONBOARDING, ...saved.onboarding },
})

/** Cópia no navegador, para o tema certo aparecer antes de o banco responder. */
export function loadPreferences(): Preferences {
  try {
    return withDefaults(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Preferences>)
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(preferences))
  } catch {
    // Sem espaço, o banco continua com a preferência.
  }
}
