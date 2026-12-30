import { ApiError, type Transport } from './data/api'
import { HttpRepository, type WorkspaceRepository } from './data/repository'
import type { Preferences, WorkspaceData } from './domain/types'

/** Repositório de teste: guarda uma cópia, como o banco faria. */
export function memoryRepository(): WorkspaceRepository {
  let saved: string | null = null
  return {
    load: async () => (saved ? (JSON.parse(saved) as { data: WorkspaceData; preferences: Preferences }) : null),
    save: async (data, preferences) => {
      saved = JSON.stringify({ data, preferences })
      return { reload: false, messages: [] }
    },
    pending: () => null,
  }
}

interface Row {
  revision: number
  data: { id: string }
}

/** Servidor mínimo, com revisões, para testar o repositório sem rede. */
export function fakeServer() {
  const tables: Record<string, Map<string, Row>> = { cases: new Map(), shifts: new Map(), notes: new Map() }
  let settings: { revision: number; data: { preferences: Preferences } } | null = null
  const state = { offline: false, calls: [] as string[] }
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
  const send = (async (method: string, path: string, body?: { revision: number | null; data: { id: string } }) => {
    if (state.offline) throw new ApiError(0, 'fora do ar')
    state.calls.push(`${method} ${path}`)
    if (path === '/playbooks') return {}
    if (path === '/workspace') {
      if (!settings) return { workspace: null }
      const list = (name: string) => [...tables[name].values()].map(({ data }) => data)
      const revisions = (name: string) => Object.fromEntries([...tables[name]].map(([id, row]) => [id, row.revision]))
      const { preferences, ...rest } = settings.data
      return copy({
        workspace: { version: 3, ...rest, cases: list('cases'), shifts: list('shifts'), notebook: list('notes') },
        preferences,
        revisions: { settings: settings.revision, cases: revisions('cases'), shifts: revisions('shifts'), notebook: revisions('notes') },
      })
    }
    if (path === '/settings') {
      if ((settings?.revision ?? null) !== body!.revision) throw new ApiError(409, '')
      settings = { revision: (settings?.revision ?? 0) + 1, data: copy(body!.data) as never }
      return { revision: settings.revision }
    }
    const [, name, id] = path.split('/').map(decodeURIComponent)
    const row = tables[name].get(id)
    if (method === 'DELETE') return void tables[name].delete(id)
    if (method === 'GET') {
      if (!row) throw new ApiError(404, '')
      return copy(row)
    }
    if ((row?.revision ?? null) !== body!.revision) throw new ApiError(409, '')
    const revision = (row?.revision ?? 0) + 1
    tables[name].set(id, copy({ revision, data: body!.data }))
    return { revision }
  }) as Transport
  return { state, tables, repository: () => new HttpRepository(send) }
}
