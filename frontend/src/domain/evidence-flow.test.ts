import { beforeEach, describe, expect, it } from 'vitest'
import { addColumn, createCase, editCell, importEvidence, linkRows, removeEvidence, reviewEntities, saveEvidence } from '../data/actions'
import { convertLegacy } from '../data/legacy'
import { getWorkspace, loadWorkspace } from '../data/store'
import { memoryRepository } from '../test-support'
import { acrossCases, valueRelations } from './correlations/links'
import { interpret } from './importer/interpret'
import { searchShifts, workedMinutes } from './shift'
import { buildTables, csvCell, filterRows, sortRows, tableToCsv } from './tables'
import { buildTimeline } from './timeline'
import type { Shift, WorkspaceData } from './types'

const LOG = [
  'SourceIP,DestinationIP,DestinationPort,URL,Action,Time,Regra',
  '10.0.0.5,203.0.113.9,80,http://ruim.example/a,Blocked,2026-12-28T10:05:00Z,R-9',
  '10.0.0.6,203.0.113.9,80,http://ruim.example/a,Allowed,2026-12-28T10:01:00Z,R-9',
  '10.0.0.5,203.0.113.9,80,http://ruim.example/a,Blocked,2026-12-28T10:05:00Z,R-9',
].join('\n')
let id = ''
const item = () => getWorkspace().cases.find((entry) => entry.id === id)!
const bring = (text = LOG, title = 'Firewall') =>
  importEvidence(id, { title, source: 'Lab', sourceType: 'firewall', kind: 'evidence', observation: '', dataset: interpret(text).dataset, entities: new Map() })
const novo = (alertId: string) => createCase({ alertId, title: 'Caso', category: 'Rede', severity: 'low', eventTime: '', summary: '', mode: 'free' })

beforeEach(async () => {
  localStorage.clear()
  await loadWorkspace(memoryRepository())
  id = novo('T-1')
})

describe('entidades', () => {
  it('saem das evidências como sugestão, sem reputação, com quantas vezes apareceram', () => {
    bring()
    const url = item().entities.find(({ type }) => type === 'url')!
    expect(url).toMatchObject({ value: 'http://ruim.example/a', status: 'suggested' })
    expect(item().entities.filter(({ type }) => type === 'url')).toHaveLength(1)
    expect(item().entities.every(({ status }) => status === 'suggested')).toBe(true)
    expect(item().indicators).toEqual([])
    expect(item().entities.filter(({ value }) => value === '10.0.0.5')).toHaveLength(1)
  })
  it('a decisão tomada sobrevive a uma nova importação', () => {
    bring()
    const target = item().entities.find(({ value }) => value === '10.0.0.6')!
    reviewEntities(id, [target.id], 'dismissed')
    bring('SourceIP,Action\n10.0.0.6,Blocked', 'Outra')
    expect(item().entities.find(({ value }) => value === '10.0.0.6')?.status).toBe('dismissed')
  })
  it('somem junto com a única evidência que as citava', () => {
    const evidence = bring()
    removeEvidence(id, evidence)
    expect(item().entities).toEqual([])
  })
})

describe('tabelas', () => {
  const table = () => buildTables(item())[0]
  it('ordena por horário, filtra e aponta duplicadas sem apagar nenhuma', () => {
    bring()
    expect(table().rows).toHaveLength(3)
    expect(table().rows.filter(({ duplicates }) => duplicates.length > 0).length).toBeGreaterThan(0)
    const sorted = sortRows(table().rows, 'time', false)
    expect(sorted[0].cells.sourceIp).toBe('10.0.0.6')
    expect(filterRows(table().rows, 'allowed', {})).toHaveLength(1)
  })
  it('a correção guarda o valor importado', () => {
    const evidenceId = bring()
    const row = table().rows[0]
    editCell(id, { evidenceId, rowId: row.rowId }, 'action', 'Allowed')
    const body = item().evidence[0].body
    if (body.format !== 'records') throw new Error('formato')
    expect(body.dataset.rows[0]).toMatchObject({ cells: { action: 'Allowed' }, edited: { action: 'Blocked' } })
    expect(JSON.stringify(body.dataset)).toContain('Blocked,2026-12-28T10:05:00Z')
  })
  it('aceita coluna nova e ligação com outra evidência', () => {
    const evidenceId = bring()
    const other = saveEvidence(id, { kind: 'evidence', title: 'E-mail', sourceType: 'email', source: '', verification: 'unverified', observedAt: '', body: { format: 'log', text: 'x' }, observation: '' })
    addColumn(id, [evidenceId], 'Dono')
    linkRows(id, [{ evidenceId, rowId: table().rows[0].rowId }], other, true)
    expect(table().columns.some(({ label }) => label === 'Dono')).toBe(true)
    expect(JSON.stringify(item().evidence[0].body)).toContain(other)
    removeEvidence(id, other)
    expect(JSON.stringify(item().evidence)).not.toContain(other)
  })
  it('o CSV não executa fórmulas em planilhas', () => {
    for (const text of ['=1+1', '+cmd', '-2+3', '@SUM(A1)']) expect(csvCell(text).replace(/^"/, '')).toMatch(/^'/)
    bring()
    expect(tableToCsv(table(), table().rows)).toContain('203.0.113.9')
  })
})

describe('linha do tempo e correlação', () => {
  it('ordena pelo instante, guarda o original e separa ações suas', () => {
    bring()
    const entries = buildTimeline(item(), { zone: -180 })
    const observed = entries.filter(({ kind }) => kind === 'observed')
    expect(observed.map(({ clock }) => clock)).toEqual(observed.map(({ clock }) => clock).toSorted())
    expect(observed[0]).toMatchObject({ utc: '2026-12-28T10:01:00Z', clock: '2026-12-28T07:01:00' })
    expect(entries.some(({ kind }) => kind === 'action')).toBe(true)
  })
  it('sem fuso, não normaliza', () => {
    bring('SourceIP,DestinationIP,Time\n10.0.0.5,203.0.113.9,2026-12-28 10:05:00')
    const [entry] = buildTimeline(item(), { zone: -180 }).filter(({ kind }) => kind === 'observed')
    expect(entry).toMatchObject({ utc: null, clock: '2026-12-28T10:05:00' })
  })
  it('liga URL e conexão como sugestão, com a evidência de origem', () => {
    const evidenceId = bring()
    const relation = valueRelations(item()).find(({ kind }) => kind === 'url-connection')!
    expect(relation).toMatchObject({ status: 'suggested', origin: 'record', evidenceIds: [evidenceId] })
  })
  it('acha o mesmo indicador em outra investigação, sem contar IP interno', () => {
    bring()
    reviewEntities(id, item().entities.map((entity) => entity.id), 'accepted')
    const first = item()
    id = novo('T-2')
    bring()
    reviewEntities(id, item().entities.map((entity) => entity.id), 'accepted')
    const shared = acrossCases(first, getWorkspace().cases).map(({ value }) => value)
    expect(shared).toContain('203.0.113.9')
    expect(shared).not.toContain('10.0.0.5')
  })
})

describe('diário', () => {
  it('desconta pausas e pesquisa por indicador, categoria e data', () => {
    bring()
    reviewEntities(id, item().entities.map((entity) => entity.id), 'accepted')
    const shift: Shift = {
      id: 's', title: 'Noite', startedAt: '2026-12-28T12:00:00.000Z', endedAt: '2026-12-28T14:00:00.000Z', notes: '', handoff: '', closing: null, isDemo: false,
      pauses: [{ from: '2026-12-28T12:30:00.000Z', to: '2026-12-28T13:00:00.000Z' }], caseIds: [id], activities: [{ id: 'a', at: '2026-12-28T12:10:00.000Z', text: 'Reunião' }],
    }
    expect(workedMinutes(shift)).toBe(90)
    const data: WorkspaceData = { ...getWorkspace(), shifts: [shift] }
    const none = { query: '', from: '', to: '', category: '' }
    const hits = (change: Partial<typeof none>) => searchShifts(data, { ...none, ...change }).length
    expect([hits({ query: '203[.]0[.]113[.]9' }), hits({ query: 'reuniao' }), hits({ query: 'T-1' }), hits({ category: 'Rede' }), hits({ from: '2026-12-28', to: '2026-12-28' })]).toEqual([1, 1, 1, 1, 1])
    expect([hits({ query: 'nada' }), hits({ category: 'Outra' }), hits({ from: '2026-12-30' })]).toEqual([0, 0, 0])
  })
})

describe('banco da versão 0.1', () => {
  it('converte os casos próprios e deixa os exemplos de fora', () => {
    const stamp = '2026-12-01 13:00:00.000000'
    const row = { external_id: 'A-1', title: 'Antigo', category: 'Phishing', severity: 'high', status: 'closed', classification: 'benign_true_positive', escalation: 'escalated', escalation_reason: 'Outra equipe', description: 'd', event_time: stamp, evidence_seq: 1, conclusion: 'Fim', alert_source: 'Lab', created_at: stamp, updated_at: stamp }
    const data = convertLegacy({
      investigations: [{ ...row, id: 1, is_demo: 0 }, { ...row, id: 2, is_demo: 1 }],
      evidence: [{ id: 9, investigation_id: 1, number: 1, kind: 'log', title: 'Log', content: '<b>x</b>', analysis: '', source: '', created_at: stamp }],
    })
    expect(data.cases).toHaveLength(1)
    expect(data.cases[0]).toMatchObject({ id: 'v01-1', alertId: 'A-1', status: 'waiting', createdAt: '2026-12-01T13:00:00.000Z', report: { classification: '', escalation: 'yes' } })
    // Volta para a fila: a classificação antiga não existe mais e vai para as anotações.
    expect(JSON.stringify(data.cases[0].notes)).toContain('Benign True Positive')
    expect(data.cases[0].evidence[0].body).toEqual({ format: 'log', text: '<b>x</b>' })
  })
})
