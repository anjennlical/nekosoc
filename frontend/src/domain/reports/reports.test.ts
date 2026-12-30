import { describe, expect, it } from 'vitest'
import { demoCase } from '../../data/demo'
import { reviewCase } from '../investigation-engine/review'
import { evaluate } from '../investigation-engine/evaluate'
import { anonymize } from '../privacy'
import type { Classification, Escalation, Investigation, Language } from '../types'
import { buildDocument, escapeMarkdown, toMarkdown, toStructured, toText } from './document'
import { BUILTIN_PROFILES, PROFESSIONAL_PROFILE, SECTION_IDS, TRYHACKME_PROFILE } from './profiles'
import { caseActions } from './remediation'
import { compareTexts, reportSections, sectionState } from './state'

const NOW = new Date('2026-12-29T12:00:00Z')
const lab = () => demoCase(NOW)
const context = { zone: -180, now: NOW.toISOString() }
const pro = { ...context, profile: PROFESSIONAL_PROFILE }
const all = (item: Investigation, language: Language) => toText(buildDocument(item, language, pro))
function decided(classification: Classification = 'true_positive', escalation: Escalation = 'no') {
  const item = lab()
  const at = NOW.toISOString()
  Object.assign(item.report, { classification, escalation })
  item.decisions = [
    { id: 'd1', kind: 'classification', value: classification, at, justification: 'Conferi no painel do laboratório.', suggestion: 'true_positive', rules: [], engineVersion: '' },
    { id: 'd2', kind: 'escalation', value: escalation, at, justification: '', suggestion: 'not_indicated', rules: [], engineVersion: '' },
  ] as unknown as Investigation['decisions']
  return item
}

describe('composição determinística', () => {
  it('o mesmo caso gera o mesmo texto', () => {
    for (const language of ['pt', 'en'] as const) expect(all(lab(), language)).toBe(all(lab(), language))
  })
  it('todo trecho aponta para um template e para o que o sustenta', () => {
    const item = decided()
    for (const section of reportSections(item, 'pt', pro)) {
      if (!section.text) continue
      expect(section.automatic.trace.length).toBeGreaterThan(0)
      for (const { template, text } of section.automatic.trace) {
        expect(template).toMatch(/^[A-Z]+-\d+/)
        expect(section.automatic.text).toContain(text)
      }
    }
  })
  it('os dois idiomas usam os mesmos templates e referências', () => {
    const item = decided()
    const shape = (language: Language) =>
      reportSections(item, language, pro).map(({ id, automatic }) => [id, automatic.trace.map(({ template, refs }) => [template, refs])])
    expect(shape('en')).toEqual(shape('pt'))
  })
  it('valores técnicos não são traduzidos e URLs saem desarmadas', () => {
    for (const language of ['pt', 'en'] as const) {
      const text = all(decided(), language)
      expect(text).toContain('10.20.2.17')
      expect(text).toContain('hxxp://rastreio-entrega[.]example')
      expect(text).not.toMatch(/http:\/\//)
    }
  })
  it('o texto em inglês não sobra em português', () => {
    const item = decided()
    for (const { automatic } of reportSections(item, 'en', pro))
      for (const { template, text } of automatic.trace)
        // O que você escreveu não é traduzido: só os textos do app.
        if (!['ALR-06', 'FND-01', 'TIM-01', 'CLA-06', 'DEC-01'].includes(template) && !text.includes(item.evidence[0].title))
          expect(text, template).not.toMatch(/ (não|foi|foram|está|uma|dos|das) /)
  })
  it('sem decisão confirmada é rascunho e não afirma classificação', () => {
    const document = buildDocument(lab(), 'pt', pro)
    expect(document.draft).toBe(true)
    expect(all(lab(), 'pt')).not.toMatch(/classificado como (True|False) Positive/i)
  })
  it('não fala de outros hosts enquanto isso não foi investigado', () => {
    const item = decided()
    delete item.run.answers['scope.hosts']
    expect(sectionState(item, 'scope', 'pt', pro).text).not.toMatch(/nenhum outro (host|dispositivo)/i)
    item.run.answers['scope.hosts'] = { value: 'no' }
    // Só com a cobertura das fontes respondida a ausência pode ser afirmada.
    expect(sectionState(item, 'scope', 'pt', pro).text).not.toMatch(/nenhum outro (host|dispositivo)/i)
    item.run.answers['scope.coverage'] = { value: 'full' }
    expect(sectionState(item, 'scope', 'pt', pro).text).toMatch(/outros? (host|dispositivo)/i)
  })
  it('período consultado ausente vira limitação', () => {
    const item = lab()
    item.window = { from: '', to: '' }
    const without = sectionState(item, 'limitations', 'pt', pro).text
    expect(without).toMatch(/período/i)
    item.window = { from: '2026-12-28T13:00:00', to: '2026-12-28T16:00:00' }
    expect(sectionState(item, 'limitations', 'pt', pro).text).not.toBe(without)
  })
  it('caso vazio não inventa nada', () => {
    const item: Investigation = { ...lab(), evidence: [], entities: [], indicators: [], timeline: [], queries: [], relations: [], links: [], summary: '', eventTime: '', detectedAt: '' }
    item.run = { ...item.run, answers: {} }
    expect(sectionState(item, 'attackIndicators', 'pt', pro).text).not.toMatch(/\d+\.\d+\.\d+/)
    expect(sectionState(item, 'entities', 'pt', pro).text).toBe('')
    expect(() => all(item, 'en')).not.toThrow()
  })
  it('contradição aparece na revisão e, no perfil profissional, impede finalizar', () => {
    const item = decided()
    item.run.answers['triage.action'] = { value: 'allowed', evidenceIds: ['demo-e1'] }
    const result = evaluate(item)
    expect(result.contradictions.length).toBeGreaterThan(0)
    const points = reviewCase(item, result, { profile: PROFESSIONAL_PROFILE, sections: reportSections(item, 'pt', { ...pro, result }) })
    expect(points.some(({ blocking }) => blocking)).toBe(true)
  })
})

describe('perfis', () => {
  it('o do laboratório tem as seis partes, na ordem, com a decisão no título', () => {
    const titles = buildDocument(decided(), 'en', { ...context, profile: TRYHACKME_PROFILE }).sections.slice(0, 6).map(({ title }) => title)
    expect(titles).toEqual([
      'Time of Activity', 'List of Affected Entities', 'Reason for Classifying as True Positive',
      'Reason for Not Escalating the Alert', 'Recommended Remediation Actions', 'List of Attack Indicators',
    ])
  })
  it('o profissional tem treze seções, todas da biblioteca', () => {
    expect(PROFESSIONAL_PROFILE.sections).toHaveLength(13)
    for (const { sections } of BUILTIN_PROFILES) for (const { id } of sections) expect(SECTION_IDS).toContain(id)
  })
})

describe('edição manual', () => {
  it('o seu texto fica, mesmo quando os dados mudam, e a tela avisa', () => {
    const item = decided()
    const before = sectionState(item, 'entities', 'pt', pro).automatic
    item.report.sections.pt.entities = 'Meu texto'
    item.report.generated.pt.entities = before
    expect(sectionState(item, 'entities', 'pt', pro)).toMatchObject({ text: 'Meu texto', manual: true, outdated: false })
    item.evidence = item.evidence.filter(({ id }) => id !== 'demo-e1')
    item.entities = []
    expect(sectionState(item, 'entities', 'pt', pro)).toMatchObject({ text: 'Meu texto', manual: true, outdated: true })
    // Cada idioma é independente.
    expect(sectionState(item, 'entities', 'en', pro).manual).toBe(false)
  })
  it('compara palavra por palavra sem perder texto', () => {
    const parts = compareTexts('o host foi bloqueado hoje', 'o host foi liberado hoje')
    expect(parts.filter(({ kind }) => kind !== 'added').map(({ text }) => text).join('')).toBe('o host foi bloqueado hoje')
    expect(parts.filter(({ kind }) => kind !== 'removed').map(({ text }) => text).join('')).toBe('o host foi liberado hoje')
  })
})

describe('remediação', () => {
  it('só recomenda, até você confirmar que foi feito', () => {
    const item = decided()
    const actions = caseActions(item, evaluate(item))
    expect(actions.length).toBeGreaterThan(0)
    expect(actions.every(({ status }) => status === 'recommended')).toBe(true)
    expect(sectionState(item, 'remediation', 'pt', pro).text).not.toMatch(/foi executad|foi feit|concluíd/i)
  })
})

describe('exportação', () => {
  it('Markdown escapa o que veio do log', () => {
    expect(escapeMarkdown('<script>[x](http://a)|*b*')).not.toMatch(/(?<!\\)[<>*|[\]]/)
    const item = decided()
    item.title = '<img src=x> [clique](javascript:alert(1))'
    const text = toMarkdown(buildDocument(item, 'pt', pro))
    expect(text).not.toMatch(/(?<!\\)<img/)
    expect(text).not.toMatch(/(?<!\\)\]\(javascript/)
  })
  it('o JSON separa decisão, sugestão e texto', () => {
    const data = JSON.parse(JSON.stringify(toStructured(decided(), pro))) as Record<string, unknown>
    expect(JSON.stringify(data)).toContain('true_positive')
    expect(Object.keys(data).length).toBeGreaterThan(4)
  })
  it('a cópia anônima troca contas e hosts, e mantém os indicadores', () => {
    const item = decided()
    const copy = anonymize(item)
    const text = all(copy.item, 'pt')
    expect(copy.replaced).toBeGreaterThan(0)
    expect(text).not.toContain('10.20.2.17')
    expect(text).toContain('rastreio-entrega')
    expect(all(item, 'pt')).toContain('10.20.2.17')
  })
})
