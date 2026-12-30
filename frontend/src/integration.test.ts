import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  activeShift, addActivity, addIndicator, answerQuestion, createCase, decide, editSection, endShift, finalizeReport, importEvidence, justify, reportOptions, reviewEntities, startShift, writeShift,
} from './data/actions'
import { ApiError, type Transport } from './data/api'
import { demoWorkspace } from './data/demo'
import { HttpRepository } from './data/repository'
import { getWorkspace, loadWorkspace, saveNow } from './data/store'
import { interpret } from './domain/importer/interpret'
import { evaluate } from './domain/investigation-engine/evaluate'
import { getPlaybook } from './domain/playbooks/registry'
import { buildDocument, toMarkdown, toText } from './domain/reports/document'
import { sectionState } from './domain/reports/state'

/** Interface e backend de verdade, com um banco temporário. Sem o ambiente Python, o teste é pulado. */
const BACKEND = resolve(process.cwd(), '../backend')
const python = [
  process.env.NEKOSOC_PYTHON,
  ...['../.venv', '../backend/.venv'].flatMap((folder) => [resolve(folder, 'bin/python'), resolve(folder, 'Scripts/python.exe')]),
].find((path) => path && existsSync(path))

const folder = mkdtempSync(join(tmpdir(), 'nekosoc-'))
let server: ChildProcess | undefined
let base = ''

const freePort = () =>
  new Promise<number>((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => done(port))
    })
  })

async function start() {
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  server = spawn(python!, ['-m', 'uvicorn', '--factory', 'app.main:create_app', '--host', '127.0.0.1', '--port', String(port), '--log-level', 'warning'], {
    cwd: BACKEND,
    env: { ...process.env, NEKOSOC_DATA: folder },
    stdio: 'inherit',
  })
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await fetch(`${base}/api/health`).then(({ ok }) => ok, () => false)) return
    await new Promise((done) => setTimeout(done, 100))
  }
  throw new Error('O backend não abriu.')
}

async function stop() {
  if (!server || server.exitCode !== null) return
  const ended = new Promise((done) => server!.once('exit', done))
  server.kill()
  await ended
}

const send = (async (method: string, path: string, body?: unknown) => {
  const text = body === undefined ? undefined : JSON.stringify(body)
  const response = await fetch(`${base}/api${path}`, { method, body: text, headers: text ? { 'Content-Type': 'application/json' } : {} })
  if (!response.ok) throw new ApiError(response.status, JSON.stringify(await response.json()))
  return response.status === 204 ? undefined : await response.json()
}) as Transport

const LOG = [
  'Time,SourceIP,DestinationIP,DestinationPort,URL,Action',
  '2026-12-28T14:07:31Z,10.20.2.17,203.0.113.11,80,http://rastreio-entrega.example/confirmar,Blocked',
  '2026-12-28T14:09:02Z,10.20.2.17,203.0.113.11,80,http://rastreio-entrega.example/confirmar,Blocked',
].join('\n')

describe.skipIf(!python)('fluxo completo com o backend', () => {
  beforeAll(async () => {
    localStorage.clear()
    // Um arquivo qualquer na pasta de dados não pode ser tocado.
    writeFileSync(join(folder, 'anotacao.txt'), 'x')
    await start()
  }, 30_000)
  afterAll(async () => {
    await stop()
    rmSync(folder, { recursive: true, force: true })
  })

  it('do início do turno à recuperação depois de reiniciar', async () => {
    await loadWorkspace(new HttpRepository(send))
    await saveNow()

    // Turno e investigação
    startShift('Turno de teste')
    const id = createCase({ alertId: 'INT-1', title: 'URL maliciosa bloqueada', category: 'Rede', severity: 'medium', eventTime: '2026-12-28T14:07:31', summary: 'Bloqueio no firewall', mode: 'guided', playbookId: 'malicious-url-firewall' })
    const item = () => getWorkspace().cases.find((entry) => entry.id === id)!

    // Logs, entidades e reputação
    const evidenceId = importEvidence(id, { title: 'Firewall', source: 'Lab', sourceType: 'firewall', kind: 'evidence', observation: '', dataset: interpret(LOG).dataset, entities: new Map() })
    expect(item().entities.length).toBeGreaterThan(2)
    reviewEntities(id, item().entities.map((entity) => entity.id), 'accepted')
    addIndicator(id, { type: 'url', value: 'http://rastreio-entrega.example/confirmar', reputation: 'malicious', source: 'Painel do laboratório', notes: '' })
    await saveNow()

    // Playbook, escopo e impacto
    const questions = new Map(getPlaybook(item().run.playbookId).stages.flatMap((stage) => stage.questions).map((question) => [question.id, question]))
    const answers: Record<string, string> = {
      'triage.action': 'blocked', 'triage.match': 'yes', 'entities.source': '10.20.2.17', 'indicators.reputation': 'malicious',
      'scope.hosts': 'no', 'scope.coverage': 'full', 'impact.allowed': 'no', 'impact.credentials': 'no', 'impact.activity': 'none', 'impact.containment': 'done', 'classification.legit': 'no',
    }
    for (const [question, value] of Object.entries(answers)) answerQuestion(id, questions.get(question)!, { value, evidenceIds: [evidenceId] })
    const result = evaluate(item())
    expect(result.classification.suggestion).toBe('true_positive')
    expect(item().report.classification).toBe('')

    // Decisões, relatório e edição
    decide(id, { classification: 'true_positive' })
    decide(id, { escalation: 'no' })
    justify(id, 'classification', 'Confirmado no painel do laboratório.')
    const automatic = sectionState(item(), 'time', 'pt', reportOptions(item())).automatic
    expect(automatic.text).toContain('14:07:31')
    editSection(id, 'pt', 'time', `${automatic.text}\nRevisado por mim.`, automatic)
    finalizeReport(id)
    expect(item().status).toBe('closed')
    addActivity(activeShift(getWorkspace())!.id, 'Revisei as regras')
    writeShift(activeShift(getWorkspace())!.id, { handoff: 'Conferir amanhã' })
    endShift(activeShift(getWorkspace())!.id)
    await saveNow()

    // Exportação
    const document = buildDocument(item(), 'pt', reportOptions(item()))
    const [markdown, plain] = [toMarkdown(document), toText(document)]
    expect(plain).toContain('Revisado por mim.')
    expect(plain).toContain('Confirmado no painel do laboratório.')
    const pdf = await fetch(`${base}/api/export/pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(document) })
    expect(pdf.status).toBe(200)
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    const backup = await send<Record<string, unknown>>('GET', '/backup?kind=full')
    const before = structuredClone(getWorkspace())

    // Reinício
    await stop()
    await start()
    await loadWorkspace(new HttpRepository(send))
    const after = getWorkspace()
    const sorted = <T extends { id: string }>(list: T[]) => list.toSorted((a, b) => a.id.localeCompare(b.id))
    expect(sorted(after.cases)).toEqual(sorted(before.cases))
    expect(sorted(after.shifts)).toEqual(sorted(before.shifts))
    expect(sorted(after.notebook)).toEqual(sorted(before.notebook))
    expect(toMarkdown(buildDocument(item(), 'pt', reportOptions(item())))).toBe(markdown)

    // O relatório finalizado não muda sem reabrir, nem por fora da interface.
    const { revision, data } = await send<{ revision: number; data: { title: string } }>('GET', `/cases/${id}`)
    const forged = structuredClone(data) as typeof data & { report: { sections: { pt: { time: string } } } }
    forged.report.sections.pt.time = 'Outro'
    await expect(send('PUT', `/cases/${id}`, { revision, data: forged })).rejects.toMatchObject({ status: 422 })

    // Restaurar o backup não duplica nada, e um arquivo adulterado é recusado.
    expect(await send('POST', '/backup/import', { backup, onConflict: 'skip' })).toMatchObject({ added: 0, copied: 0, replaced: 0 })
    await expect(send('POST', '/backup/import', { backup: { ...backup, data: demoWorkspace() }, onConflict: 'skip' })).rejects.toMatchObject({ status: 422 })
    expect(readdirSync(folder)).toContain('anotacao.txt')
  }, 60_000)
})
