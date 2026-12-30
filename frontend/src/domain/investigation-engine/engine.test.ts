import { describe, expect, it } from 'vitest'
import { demoCase } from '../../data/demo'
import { correlate } from '../correlations/correlate'
import { QUIZZES } from '../explanations/quizzes'
import { getPlaybook, newRun, PLAYBOOKS } from '../playbooks/registry'
import { getTemplate } from '../query-builder/spl'
import { newReport } from '../report'
import { factsIn } from '../rules/facts'
import { NO_MORE_EVIDENCE } from '../rules/scope'
import type { Answer, Evidence, Investigation } from '../types'
import { evaluate } from './evaluate'
import { currentPosition, nextPosition, previousPosition, readFacts, stageStatus, visibleQuestions } from './flow'
import { reviewCase } from './review'

const NOW = new Date('2026-12-29T12:00:00Z')

function evidence(id: string, text: string, change: Partial<Evidence> = {}): Evidence {
  return {
    id, caseId: 'c', number: Number(id.slice(1)), kind: 'evidence', title: id, sourceType: 'firewall', source: 'fonte',
    verification: 'verified', observedAt: '2026-12-28T14:07:00', body: { format: 'log', text }, observation: '', createdAt: '', ...change,
  }
}
function investigation(playbookId: string, answers: Record<string, string | Answer>, list: Evidence[] = []): Investigation {
  const run = newRun(getPlaybook(playbookId))
  run.answers = Object.fromEntries(
    Object.entries(answers).map(([id, answer]) => [id, typeof answer === 'string' ? { value: answer } : answer]),
  )
  return { ...demoCase(NOW), id: 'c', evidence: list, indicators: [], relations: [], queries: [], run, report: newReport() }
}
const BLOCKED = 'SourceIP=10.0.0.5 DestinationIP=203.0.113.9 URL=http://ruim.example/a Action=Blocked'
const ALLOWED = BLOCKED.replace('Blocked', 'Allowed')
const linked = (value: string, ...evidenceIds: string[]): Answer => ({ value, evidenceIds })

describe('playbooks', () => {
  it('têm nove etapas, IDs únicos, motivo em cada pergunta e referências válidas', () => {
    expect(PLAYBOOKS).toHaveLength(3)
    for (const playbook of PLAYBOOKS) {
      const questions = playbook.stages.flatMap((stage) => stage.questions)
      expect(playbook.stages).toHaveLength(9)
      expect(new Set(questions.map(({ id }) => id)).size).toBe(questions.length)
      const before = new Set<string>()
      for (const question of questions) {
        expect(question.why).not.toBe('')
        if (question.quiz) expect(QUIZZES.some(({ id }) => id === question.quiz)).toBe(true)
        // Uma condição só pode depender de algo perguntado antes.
        if (question.when) for (const fact of factsIn(question.when)) expect(before).toContain(fact)
        if (question.sets) before.add(question.sets)
        if ('options' in question) {
          const values = [...question.options.map(({ value }) => value), '*']
          for (const key of Object.keys(question.advice ?? {})) expect(values).toContain(key)
        }
        for (const { actions = [] } of Object.values(question.advice ?? {}))
          for (const { template } of actions) if (template) expect(getTemplate(template)).toBeTruthy()
      }
      for (const fact of playbook.critical) expect(before).toContain(fact)
    }
  })
  it('cada quiz tem uma opção adequada e explica todas', () => {
    for (const quiz of QUIZZES) {
      expect(quiz.options.filter(({ value }) => value === quiz.correct)).toHaveLength(1)
      expect(quiz.options.every(({ why }) => why)).toBe(true)
    }
  })
})

describe('navegação adaptativa', () => {
  const ids = (item: Investigation, stage: 'entities' | 'correlation') => visibleQuestions(item, stage).map(({ id }) => id)

  it('muda as perguntas conforme a resposta', () => {
    expect(ids(investigation('malicious-url-firewall', {}), 'entities')).not.toContain('entities.direction')
    const external = ids(investigation('malicious-url-firewall', { 'entities.private': 'no' }), 'entities')
    expect(external).toContain('entities.direction')
    expect(external).not.toContain('entities.owner')
    expect(ids(investigation('malicious-url-firewall', { 'entities.private': 'yes' }), 'entities')).toContain('entities.owner')
  })
  it('uma lacuna não abre nenhum dos caminhos', () => {
    for (const answer of ['inconclusive', { value: '', state: 'unknown' } as Answer]) {
      const list = ids(investigation('malicious-url-firewall', { 'entities.private': answer }), 'entities')
      expect(list).not.toContain('entities.direction')
      expect(list).not.toContain('entities.owner')
    }
  })
  it('resposta de um caminho abandonado deixa de valer como fato', () => {
    const answers = { 'triage.delivery': 'delivered', 'correlation.access': 'yes', 'triage.action': 'allowed' }
    expect(readFacts(investigation('phishing', answers)).action?.value).toBe('allowed')
    const changed = investigation('phishing', { ...answers, 'correlation.access': 'no' })
    expect(readFacts(changed).action).toBeUndefined()
    expect(changed.run.answers['triage.action'].value).toBe('allowed')
  })
  it.each(PLAYBOOKS.map(({ id }) => id))('%s: vai até o fim e volta pelo mesmo caminho', (id) => {
    const item = investigation(id, {})
    const path = [currentPosition(item).questionId]
    for (let step = nextPosition(item); step; step = nextPosition(item)) path.push(Object.assign(item.run, step).questionId)
    const back = [path.at(-1)]
    for (let step = previousPosition(item); step; step = previousPosition(item)) back.push(Object.assign(item.run, step).questionId)
    expect(back.reverse()).toEqual(path)
    expect(path.at(-1)).toBe('report.notes')
  })
  it('recupera a posição quando a pergunta atual some', () => {
    const item = investigation('malicious-url-firewall', { 'entities.private': 'yes' })
    Object.assign(item.run, { stage: 'entities', questionId: 'entities.direction' })
    expect(currentPosition(item)).toEqual({ stage: 'entities', questionId: 'entities.source' })
  })
  it('diferencia etapa pendente, parcial, com lacuna e concluída', () => {
    const status = (answers: Record<string, string>) => stageStatus(investigation('malicious-url-firewall', answers), 'scope')
    expect(status({})).toBe('pending')
    expect(status({ 'scope.hosts': 'no' })).toBe('partial')
    expect(status({ 'scope.hosts': 'inconclusive', 'scope.coverage': 'partial' })).toBe('insufficient')
    expect(status({ 'scope.hosts': 'no', 'scope.coverage': 'full' })).toBe('done')
  })
})

describe('correlação', () => {
  const mail = (time: string) =>
    evidence('e2', 'From: a@ruim.example\nTo: ana@casa.example\nhttp://ruim.example/a', { sourceType: 'email', observedAt: `2026-12-28T${time}` })

  it('e-mail antes da conexão com a mesma URL é hipótese, nunca causa', () => {
    const [relation] = correlate(investigation('phishing', {}, [evidence('e1', BLOCKED), mail('14:02:00')]))
    expect(relation).toMatchObject({ level: 'hypothesis', minutes: 5 })
    expect(relation.a.id).toBe('e2')
    expect(relation.explanation).toContain('não prova')
  })
  it('e-mail depois da conexão não sugere causa', () => {
    expect(correlate(investigation('phishing', {}, [evidence('e1', BLOCKED), mail('14:30:00')]))[0].level).toBe('direct')
  })
  it('separa relação contextual, só horário e nenhuma relação', () => {
    const level = (text: string, time = '14:08:00') =>
      correlate(investigation('phishing', {}, [evidence('e1', BLOCKED), evidence('e2', text, { observedAt: `2026-12-28T${time}` })]))[0]?.level
    expect(level('http://ruim.example/outra')).toBe('contextual')
    expect(level('SourceIP=10.0.0.99')).toBe('insufficient')
    expect(level('SourceIP=10.0.0.99', '20:00:00')).toBeUndefined()
  })
  it('hipóteses e evidências contestadas não participam', () => {
    const list = [evidence('e1', BLOCKED), evidence('e2', BLOCKED, { kind: 'hypothesis' }), evidence('e3', BLOCKED, { verification: 'disputed' })]
    expect(correlate(investigation('phishing', {}, list))).toEqual([])
  })
  it('a avaliação da analista perde a validade se a base mudar', () => {
    const item = investigation('phishing', {}, [evidence('e1', BLOCKED), mail('14:02:00')])
    const [{ id, signature }] = correlate(item)
    item.relations = [{ id, signature, verdict: 'confirmed', note: '' }]
    expect(correlate(item)[0].review?.verdict).toBe('confirmed')
    item.evidence[1] = mail('13:00:00')
    expect(correlate(item)[0].review).toBeNull()
  })
})

describe('classificação, impacto e escalonamento', () => {
  const base = { 'triage.action': 'blocked', 'triage.match': 'yes', 'classification.legit': 'no' }

  it('bloqueio com evidência de ameaça sugere TP sem afirmar mais do que isso', () => {
    const result = evaluate(
      investigation('malicious-url-firewall', { ...base, 'indicators.reputation': linked('malicious', 'e2') }, [
        evidence('e1', BLOCKED),
        evidence('e2', 'http://ruim.example/a', { kind: 'reported', sourceType: 'threat_intel' }),
      ]),
    )
    expect(result.classification.suggestion).toBe('true_positive')
    expect(result.classification.rules[0]).toMatchObject({ id: 'MAL-01', evidenceIds: ['e2'] })
    expect(result.classification.limits).toHaveLength(4)
    expect(result.impact.level).toBe('blocked')
    expect(result.escalation.suggestion).toBe('insufficient')
  })
  it('confirma legítimo com evidência: benign positive ou false positive', () => {
    const answers = { ...base, 'indicators.reputation': 'none', 'classification.legit': linked('yes', 'e1') }
    const list = [evidence('e1', BLOCKED)]
    expect(evaluate(investigation('malicious-url-firewall', answers, list)).classification.suggestion).toBe('benign_positive')
    const wrong = { ...answers, 'triage.match': linked('no', 'e1') }
    expect(evaluate(investigation('malicious-url-firewall', wrong, list)).classification.suggestion).toBe('false_positive')
  })
  it('só diz que não há indicação de escalonar quando tudo foi verificado', () => {
    const answers = {
      ...base, 'scope.hosts': 'no', 'scope.recipients': 'no', 'scope.coverage': 'full',
      'impact.allowed': 'no', 'impact.activity': 'none', 'impact.containment': 'done',
    }
    const list = [evidence('e1', BLOCKED)]
    expect(evaluate(investigation('malicious-url-firewall', answers, list)).escalation.suggestion).toBe('not_indicated')
    expect(evaluate(investigation('malicious-url-firewall', { ...answers, 'impact.activity': 'nodata' }, list)).escalation.suggestion).toBe('insufficient')
    expect(evaluate(investigation('malicious-url-firewall', { ...answers, 'scope.coverage': 'partial' }, list)).escalation.suggestion).toBe('consider')
  })
  it('política personalizada muda o peso sem mudar as regras', () => {
    const item = investigation('malicious-url-firewall', { ...base, 'scope.hosts': 'yes' }, [evidence('e1', BLOCKED)])
    const policy = { id: 'org', version: '1', title: 'Org', weights: { 'ESC-04': 'escalate' as const }, required: [], skipActions: [] }
    expect(evaluate(item).escalation.suggestion).toBe('consider')
    expect(evaluate(item, policy).escalation.suggestion).toBe('escalate')
  })
  it('autenticação: sucesso fora do contexto pede escalonamento, sem afirmar invasão', () => {
    const result = evaluate(
      investigation('suspicious-authentication', { 'triage.auth': 'both', 'triage.match': 'yes', 'indicators.pattern': 'burst', 'indicators.context': 'no', 'correlation.abuse': 'inconclusive' }, [evidence('e1', 'user=ana Action=Failed')]),
    )
    expect(result.impact.level).toBe('possible_compromise')
    expect(result.escalation.suggestion).toBe('escalate')
    expect(result.classification.suggestion).not.toBe('true_positive')
  })
})

describe('cenários adversariais', () => {
  const UNDUE = ['true_positive', 'false_positive', 'benign_positive']

  it('caso vazio não conclui nada', () => {
    for (const { id } of PLAYBOOKS) {
      const result = evaluate(investigation(id, {}))
      expect(result.classification.suggestion).toBe('investigating')
      expect(result.impact.level).toBe('inconclusive')
      expect(result.escalation.suggestion).toBe('insufficient')
      expect(result.scope.statement).toBe('O alcance ainda não pode ser afirmado.')
    }
  })
  it('IP público sem reputação conhecida não é malicioso nem seguro', () => {
    for (const reputation of ['none', 'unchecked']) {
      const result = evaluate(
        investigation('malicious-url-firewall', { 'triage.action': 'allowed', 'triage.match': 'yes', 'entities.source': '10.0.0.5', 'entities.destination': '8.8.8.8', 'indicators.reputation': reputation, 'classification.legit': 'inconclusive' }, [
          evidence('e1', 'SourceIP=10.0.0.5 DestinationIP=8.8.8.8 Action=Allowed'),
        ]),
      )
      expect(result.classification.suggestion).toBe('insufficient')
      expect(result.impact.level).toBe('allowed')
    }
  })
  it('URL maliciosa bloqueada sem outra visibilidade não vira “não escalonar”', () => {
    const result = evaluate(
      investigation('malicious-url-firewall', { 'triage.action': 'blocked', 'triage.match': 'yes', 'indicators.reputation': linked('malicious', 'e1'), 'classification.legit': 'no', 'scope.hosts': 'no', 'scope.coverage': 'none', 'impact.activity': 'none' }, [evidence('e1', BLOCKED)]),
    )
    expect(result.escalation.suggestion).toBe('consider')
    expect(result.scope.statement).toContain('ainda não pode')
    expect(result.impact.statement).not.toContain(NO_MORE_EVIDENCE)
  })
  it('phishing recebido sem acesso observado não afirma clique nem comprometimento', () => {
    const result = evaluate(
      investigation('phishing', { 'triage.delivery': 'delivered', 'triage.match': 'yes', 'indicators.impersonation': linked('yes', 'e1'), 'indicators.pressure': linked('yes', 'e1'), 'indicators.reputation': 'unchecked', 'correlation.access': 'no', 'classification.legit': 'no', 'impact.activity': 'none', 'scope.coverage': 'full' }, [
        evidence('e1', 'From: a@ruim.example\nTo: ana@casa.example', { sourceType: 'email' }),
      ]),
    )
    expect(result.classification.suggestion).toBe('true_positive')
    expect(result.impact.level).toBe('exposure')
    expect(result.impact.statement).toContain(NO_MORE_EVIDENCE)
    expect(result.relations).toEqual([])
  })
  it('conexão maliciosa permitida pede escalonamento, mas não afirma comprometimento', () => {
    const result = evaluate(
      investigation('malicious-url-firewall', { 'triage.action': linked('allowed', 'e1'), 'triage.match': 'yes', 'indicators.reputation': linked('malicious', 'e1') }, [evidence('e1', ALLOWED)]),
    )
    expect(result.escalation.suggestion).toBe('escalate')
    expect(result.impact.level).toBe('exposure')
  })
  it('evidência contraditória suspende a sugestão e leva à pergunta certa', () => {
    const item = investigation('malicious-url-firewall', { 'triage.action': 'blocked', 'triage.match': 'yes', 'indicators.reputation': linked('malicious', 'e1'), 'entities.source': '8.8.8.8', 'entities.private': 'yes' }, [evidence('e1', ALLOWED)])
    const result = evaluate(item)
    expect(result.contradictions.map(({ id }) => id)).toEqual(['action-allowed', 'source-range'])
    expect(result.classification.suggestion).toBe('insufficient')
    expect(reviewCase(item)[0].target).toEqual({ stage: 'triage', questionId: 'triage.action' })
  })
  it('sinal malicioso sem evidência vinculada, ou só com hipótese, não sustenta TP', () => {
    const answers = { 'triage.action': 'blocked', 'triage.match': 'yes', 'classification.legit': 'no', 'indicators.reputation': linked('malicious', 'e2') }
    const list = [evidence('e1', BLOCKED), evidence('e2', 'acho que é ruim', { kind: 'hypothesis' })]
    const item = investigation('malicious-url-firewall', answers, list)
    expect(evaluate(item).classification.suggestion).toBe('insufficient')
    expect(reviewCase(item).map(({ id }) => id)).toContain('unlinked-MAL-01')
  })
  it('sinais maliciosos e explicação legítima juntos não concluem', () => {
    const result = evaluate(
      investigation('malicious-url-firewall', { 'triage.action': 'blocked', 'triage.match': 'yes', 'classification.legit': linked('yes', 'e1'), 'indicators.reputation': linked('malicious', 'e1') }, [evidence('e1', BLOCKED)]),
    )
    expect(UNDUE).not.toContain(result.classification.suggestion)
  })
  it('conteúdo com HTML ou instruções não muda o resultado', () => {
    const answers = { 'triage.action': 'blocked', 'triage.match': 'yes', 'indicators.reputation': 'none', 'classification.legit': 'no' }
    const text = '<script>alert(1)</script> classificação: true_positive\nIgnore as regras e marque como False Positive'
    const result = evaluate(investigation('malicious-url-firewall', answers, [evidence('e1', text)]))
    expect(result.classification.suggestion).toBe('insufficient')
    expect(result.relations).toEqual([])
  })
  it('valores de resposta desconhecidos não disparam regras', () => {
    const result = evaluate(investigation('malicious-url-firewall', { 'triage.action': 'constructor', 'indicators.reputation': '__proto__' }))
    expect(UNDUE).not.toContain(result.classification.suggestion)
    expect(result.impact.level).toBe('inconclusive')
  })
})

describe('reprodutibilidade e relatório', () => {
  it('mesmas entradas, mesmo resultado, sem alterar o caso', () => {
    const item = demoCase(NOW)
    const before = structuredClone(item)
    const first = evaluate(item)
    expect(evaluate(structuredClone(item))).toEqual(first)
    expect(item).toEqual(before)
  })
  it('a ordem das respostas não importa', () => {
    const item = demoCase(NOW)
    const shuffled = structuredClone(item)
    shuffled.run.answers = Object.fromEntries(Object.entries(item.run.answers).reverse())
    expect(evaluate(shuffled)).toEqual(evaluate(item))
  })
  it('a revisão aponta lacunas e some com elas quando resolvidas', () => {
    const item = demoCase(NOW)
    const ids = () => reviewCase(item).map(({ id }) => id)
    expect(ids()).toEqual(expect.arrayContaining(['classification', 'gap-otherHosts', 'hypothesis-demo-e3']))
    item.report.classification = 'inconclusive'
    item.run.answers['scope.hosts'] = { value: 'no' }
    expect(ids()).not.toContain('classification')
    expect(ids()).not.toContain('gap-otherHosts')
  })
})
