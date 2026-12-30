import { beforeEach, describe, expect, it } from 'vitest'
import { evaluate } from '../domain/investigation-engine/evaluate'
import { docToText } from '../domain/text'
import {
  addIndicator,
  addQuery,
  answerQuiz,
  changePlaybook,
  createCase,
  decide,
  finalizeReport,
  recordResult,
  reopenCase,
} from './actions'
import { demoWorkspace } from './demo'
import v1 from './fixtures/workspace-v1.json'
import { migrate } from './migrate'
import { memoryRepository } from '../test-support'
import { BROWSER_KEYS, browserCopy } from './repository'
import { getWorkspace, loadWorkspace, mutate, saveNow } from './store'

const lab = () => getWorkspace().cases.find((item) => item.alertId === 'LAB-8816')!

let repository = memoryRepository()

beforeEach(async () => {
  localStorage.clear()
  repository = memoryRepository()
  await loadWorkspace(repository)
})

describe('dados locais', () => {
  it('abre com a demonstração identificada e usa só endereços de documentação', () => {
    expect(lab().isDemo).toBe(true)
    expect(lab().report.classification).toBe('')
    const urls = JSON.stringify(demoWorkspace()).match(/https?:\/\/[^/"\s]+/g) ?? []
    expect(urls.every((url) => url.endsWith('.example'))).toBe(true)
  })

  it('grava e recupera o que foi criado', async () => {
    const id = createCase({
      alertId: '',
      title: 'Teste',
      category: '',
      severity: 'low',
      eventTime: '',
      summary: '',
      mode: 'free',
    })
    await saveNow()
    await loadWorkspace(repository)
    const saved = getWorkspace().cases.find((item) => item.id === id)
    expect(saved).toMatchObject({ title: 'Teste', mode: 'free', isDemo: false })
    expect(saved?.alertId).not.toBe('')
  })

  it('mostra o problema sem perder o que está na tela quando o banco não abre', async () => {
    const before = getWorkspace()
    await loadWorkspace({ ...repository, load: () => Promise.reject(new Error('x')) })
    expect(getWorkspace()).toBe(before)
  })

  it('não muda o estado quando a edição não altera nada', () => {
    const before = getWorkspace()
    mutate((data) => void (data.lastCaseId = before.lastCaseId))
    expect(getWorkspace()).toBe(before)
  })
})

describe('dados da versão 0.2', () => {
  it('converte sem perder casos, evidências, textos ou respostas', () => {
    const data = migrate(structuredClone(v1))
    expect(data.version).toBe(3)
    expect(data.cases.map(({ id }) => id)).toEqual(v1.cases.map(({ id }) => id))
    expect(data.notebook).toMatchObject(v1.notebook)
    expect(data.shifts.map(({ id, title, startedAt }) => ({ id, title, startedAt }))).toEqual(v1.shifts.map(({ id, title, startedAt }) => ({ id, title, startedAt })))
    const [old, now] = [v1.cases[0], data.cases[0]]
    expect(now.evidence.map(({ body, title, number }) => ({ body, title, number }))).toEqual(
      old.evidence.map(({ body, title, number }) => ({ body, title, number })),
    )
    expect(now).toMatchObject({ indicators: old.indicators, timeline: old.timeline, summary: old.summary })
    expect(now.report.sections.pt.entities).toBe(old.report.sections.pt.entities)
    expect(now.run.stage).toBe('scope')
    expect(now.run.answers['triage.action'].value).toBe('blocked')
    // A tabela antiga não tem pergunta equivalente: vai para as anotações.
    expect(docToText(now.notes)).toContain('10.77.4.23, Dispositivo, Originou a conexão')
    expect(() => data.cases.map((item) => evaluate(item))).not.toThrow()
  })

  it('espera a sua escolha antes de migrar e nunca altera o original', async () => {
    const raw = JSON.stringify(v1)
    localStorage.setItem(BROWSER_KEYS[1], raw)
    const empty = memoryRepository()
    await loadWorkspace(empty)
    // Nada foi gravado: a tela de migração pergunta primeiro.
    expect(await empty.load()).toBeNull()
    expect(browserCopy()).toBe(raw)
    migrate(JSON.parse(raw))
    expect(localStorage.getItem(BROWSER_KEYS[1])).toBe(raw)
  })

  it('converter de novo dá o mesmo resultado', () => {
    const once = migrate(structuredClone(v1))
    expect(migrate(structuredClone(once))).toEqual(once)
  })

  it('recusa um formato desconhecido', () => {
    expect(() => migrate({ version: 9 })).toThrow()
  })
})

describe('caso', () => {
  it('guarda a decisão da analista separada da sugestão e registra no histórico', () => {
    decide(lab().id, { classification: 'false_positive' })
    expect(lab().report.classification).toBe('false_positive')
    expect(evaluate(lab()).classification.suggestion).toBe('true_positive')
    decide(lab().id, { classification: 'inconclusive' })
    const entries = lab().history.filter(({ key }) => key === 'classification')
    expect(entries.map(({ text }) => text)).toEqual(['Sua classificação: Inconclusivo'])
  })

  it('resposta de aprendizado não vira fato, evidência nem resposta do caso', () => {
    const before = lab()
    const result = evaluate(before)
    answerQuiz(before.id, 'scope-pivot', 'source')
    answerQuiz(before.id, 'scope-pivot', 'destination')
    expect(getWorkspace().learning['scope-pivot']).toMatchObject({ right: 0, wrong: 1 })
    expect(lab().run).toEqual(before.run)
    expect(lab().evidence).toEqual(before.evidence)
    expect(evaluate(lab())).toEqual(result)
  })

  it('consulta só fica como executada quando a analista registra o resultado', () => {
    const id = addQuery(lab().id, { templateId: 'scope-destination', title: 'Escopo', spl: 'x' })
    expect(lab().queries[0]).toMatchObject({ status: 'planned', executedAt: null, evidenceId: null })
    recordResult(lab().id, id, { spl: 'x', resultCount: '1', result: 'SourceIP=10.20.2.17', asEvidence: true })
    recordResult(lab().id, id, { spl: 'x', resultCount: '2', result: 'SourceIP=10.20.2.17', asEvidence: true })
    const linked = lab().evidence.filter((entry) => entry.id === lab().queries[0].evidenceId)
    expect(lab().queries[0].status).toBe('executed')
    expect(linked).toHaveLength(1)
    expect(linked[0].kind).toBe('reported')
  })

  it('trocar de playbook mantém as respostas em comum', () => {
    changePlaybook(lab().id, 'phishing')
    expect(lab().run.playbookId).toBe('phishing')
    expect(lab().run.answers['triage.match'].value).toBe('yes')
  })

  it('finaliza e reabre sem perder o relatório', () => {
    addIndicator(lab().id, { type: 'ip', value: '198.51.100.7', reputation: 'unknown', source: '', notes: '' })
    finalizeReport(lab().id)
    // Sem as duas decisões, nada é finalizado.
    expect(lab().status).toBe('investigating')
    decide(lab().id, { classification: 'true_positive', escalation: 'no' })
    finalizeReport(lab().id)
    expect(lab().status).toBe('closed')
    expect(lab().closedAt).not.toBeNull()
    expect(lab().report.snapshot?.rules).toContain('MAL-01')
    reopenCase(lab().id)
    expect(lab()).toMatchObject({ status: 'investigating', closedAt: null })
    // O texto do fechamento fica, nos dois idiomas.
    expect(lab().report.sections.pt.time).toContain('14:07:31')
    expect(lab().report.sections.en.time).toContain('14:07:31')
  })
})
