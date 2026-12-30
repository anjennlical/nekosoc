import { beforeEach, describe, expect, it } from 'vitest'
import { fakeServer } from '../test-support'
import type { Shift } from '../domain/types'
import { endShift, editCase, pauseShift, resumeShift, startShift } from './actions'
import { demoWorkspace } from './demo'
import { DEFAULT_PREFERENCES, mergeShift, sameContent, stash, stashed } from './repository'
import { getWorkspace, loadWorkspace, mutate, saveNow } from './store'

const LAB = 'lab-8816'
const lab = () => getWorkspace().cases.find(({ id }) => id === LAB)!

describe('gravação no servidor local', () => {
  beforeEach(() => localStorage.clear())

  it('grava só o que mudou', async () => {
    const server = fakeServer()
    await loadWorkspace(server.repository())
    await saveNow()
    server.state.calls = []
    editCase(LAB, (item) => void (item.title = 'Outro título'))
    await saveNow()
    expect(server.state.calls.filter((call) => call.startsWith('PUT'))).toEqual([`PUT /cases/${LAB}`])
    expect(server.tables.cases.get(LAB)!.data).toMatchObject({ title: 'Outro título' })
  })

  it('duas abas: a primeira gravação fica e a segunda vira cópia', async () => {
    const server = fakeServer()
    const data = demoWorkspace()
    const [a, b] = [server.repository(), server.repository()]
    await a.save(data, DEFAULT_PREFERENCES)
    const loaded = (await b.load())!.data
    const change = (title: string, from = data) => ({ ...from, cases: from.cases.map((item) => (item.id === LAB ? { ...item, title } : item)) })
    await a.save(change('Da aba A'), DEFAULT_PREFERENCES)
    const result = await b.save(change('Da aba B', loaded), DEFAULT_PREFERENCES)
    expect(result.reload).toBe(true)
    expect(result.messages).toHaveLength(1)
    const titles = [...server.tables.cases.values()].map(({ data }) => (data as unknown as { title: string }).title)
    expect(titles).toEqual(expect.arrayContaining(['Da aba A', 'Da aba B']))
  })

  it('sem servidor, guarda no navegador e recupera na próxima abertura', async () => {
    const server = fakeServer()
    await loadWorkspace(server.repository())
    await saveNow()
    server.state.offline = true
    editCase(LAB, (item) => void (item.title = 'Escrito sem servidor'))
    await saveNow()
    expect(stashed()).toHaveLength(1)
    server.state.offline = false
    await loadWorkspace(server.repository())
    expect(lab().title).toBe('Escrito sem servidor')
    expect(server.tables.cases.get(LAB)!.data).toMatchObject({ title: 'Escrito sem servidor' })
    expect(stashed()).toHaveLength(0)
  })

  it('exclui no servidor o que saiu da tela', async () => {
    const server = fakeServer()
    await loadWorkspace(server.repository())
    await saveNow()
    mutate((data) => void (data.cases = data.cases.filter(({ id }) => id !== LAB)))
    await saveNow()
    expect(server.tables.cases.has(LAB)).toBe(false)
  })

  it('ignora um rascunho ilegível no navegador', () => {
    localStorage.setItem('nekosoc.pending.v3.x', '{quebrado')
    expect(stashed()).toEqual([])
    expect(stash(null)).toBe(true)
  })
})

describe('turnos', () => {
  beforeEach(async () => {
    localStorage.clear()
    await loadWorkspace(fakeServer().repository())
    mutate((data) => void (data.shifts = []))
  })
  it('pausa, retoma, associa os casos trabalhados e guarda o encerramento', () => {
    startShift('Noite')
    startShift('Outro')
    expect(getWorkspace().shifts).toHaveLength(1)
    const id = getWorkspace().shifts[0].id
    pauseShift(id)
    pauseShift(id)
    expect(getWorkspace().shifts[0].pauses).toHaveLength(1)
    resumeShift(id)
    editCase(LAB, (item) => void (item.summary += ' Revisto.'))
    endShift(id)
    expect(getWorkspace().shifts[0]).toMatchObject({ caseIds: [LAB], closing: { done: [], pending: [LAB] } })
    expect(getWorkspace().shifts[0].pauses[0].to).not.toBeNull()
  })
  it('junta edições de duas abas sem perder texto', () => {
    const base = { ...demoWorkspace().shifts[0], notes: 'a', activities: [] } as Shift
    const merged = mergeShift({ ...base, notes: 'a\nminha' }, { ...base, notes: 'a\noutra', activities: [{ id: '1', at: base.startedAt, text: 'x' }] })
    expect(merged.notes).toContain('minha')
    expect(merged.notes).toContain('outra')
    expect(merged.activities).toHaveLength(1)
  })
  it('compara conteúdo sem depender da ordem das chaves', () => {
    expect(sameContent({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(sameContent({ a: [1] }, { a: { 0: 1 } })).toBe(false)
  })
})
