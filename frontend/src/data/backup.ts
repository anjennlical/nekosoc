import { migrate } from './migrate'
import { convertLegacy, type LegacyTables } from './legacy'
import { request } from './api'
import { fileName, saveFile } from './files'
import { browserCopy } from './repository'
import { getWorkspace, reload, saveNow } from './store'
import { notify } from '../ui/toasts'

export type BackupKind = 'case' | 'shift' | 'full'
export type OnConflict = 'skip' | 'copy' | 'replace'
export interface Counts {
  added: number
  copied: number
  replaced: number
  skipped: number
  backup: string | null
}
interface GroupInfo {
  total: number
  conflicts: string[]
}
export interface BackupInfo {
  kind: BackupKind
  exportedAt: string
  appVersion: string
  cases: GroupInfo
  shifts: GroupInfo
  notebook: GroupInfo
}

export const MAX_BACKUP = 60_000_000
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const problem = (error: unknown) => (error instanceof Error ? error.message : 'Não foi possível concluir.')

export async function downloadBackup(kind: BackupKind, id = '', name = '') {
  try {
    await saveNow()
    const content = await request('GET', `/backup?kind=${kind}${id && `&id=${encodeURIComponent(id)}`}`)
    saveFile(`${fileName('nekosoc', name || 'backup', today())}.json`, JSON.stringify(content), 'application/json')
    notify('Backup gerado.')
  } catch (error) {
    notify(problem(error), { tone: 'error' })
  }
}

/** O arquivo é lido como dado. Nada nele é executado, e o servidor confere antes de gravar. */
export function parseBackup(text: string): Record<string, unknown> {
  let content: unknown
  try {
    content = JSON.parse(text)
  } catch {
    throw new Error('O arquivo não é um JSON válido.')
  }
  if (!content || typeof content !== 'object' || (content as { format?: unknown }).format !== 'nekosoc-backup') {
    throw new Error('Este arquivo não é um backup do NekoSOC.')
  }
  return content as Record<string, unknown>
}

export const inspectBackup = (backup: Record<string, unknown>) => request<BackupInfo>('POST', '/backup/inspect', backup)

export async function importBackup(backup: Record<string, unknown>, onConflict: OnConflict) {
  await saveNow()
  const counts = await request<Counts>('POST', '/backup/import', { backup, onConflict })
  await reload()
  return counts
}

// --- Versões anteriores ----------------------------------------------------------------------------

/** Cópia do que esta versão encontrou no navegador, sem nenhuma alteração. */
export function downloadBrowserCopy() {
  const original = browserCopy()
  if (original) saveFile(`nekosoc-antes-da-migracao-${today()}.json`, original, 'application/json')
}

async function bring(original: string, workspace: unknown) {
  const counts = await request<Counts>('POST', '/migration', { original, workspace })
  await reload()
  return counts
}

/** Converte os casos do navegador. O original vai para a pasta de backups antes da gravação. */
export async function migrateBrowser() {
  const original = browserCopy()
  if (!original) throw new Error('Não há dados de uma versão anterior neste navegador.')
  let workspace
  try {
    workspace = migrate(JSON.parse(original))
  } catch {
    throw new Error('Os dados deste navegador estão ilegíveis. Eles continuam onde estavam, sem alteração.')
  }
  return bring(original, workspace)
}

export async function readLegacy() {
  const { tables } = await request<{ tables: LegacyTables | null }>('GET', '/legacy')
  if (!tables) return null
  const workspace = convertLegacy(tables)
  const known = new Set(getWorkspace().cases.map(({ id }) => id))
  return { tables, workspace, waiting: workspace.cases.filter(({ id }) => !known.has(id)).length }
}

export async function importLegacy() {
  await saveNow()
  const found = await readLegacy()
  if (!found) throw new Error('O banco da versão 0.1 não foi encontrado.')
  return bring(JSON.stringify(found.tables), found.workspace)
}

export function describeCounts({ added, copied, replaced, skipped }: Counts) {
  const parts = [
    added && `${added} ${added === 1 ? 'item novo' : 'itens novos'}`,
    copied && `${copied} em cópia`,
    replaced && `${replaced} ${replaced === 1 ? 'substituído' : 'substituídos'}`,
    skipped && `${skipped} já ${skipped === 1 ? 'existia' : 'existiam'}`,
  ].filter(Boolean)
  return parts.length ? `${parts.join(', ')}.` : 'Nada para importar.'
}
