import { describe, expect, it } from 'vitest'
import { LAB_MAPPING } from './fields'
import { buildQuery, escapeSpl, TEMPLATES, type QueryValues } from './spl'

const spl = (id: (typeof TEMPLATES)[number]['id'], values: QueryValues, mapping = LAB_MAPPING) => {
  const result = buildQuery(id, values, mapping)
  return result.ok ? result.spl : result.errors
}
const FULL: QueryValues = {
  sourceIp: '10.20.2.17', destinationIp: '203.0.113.11', url: 'example.com', sender: 'sender@example.com',
  recipient: 'recipient@example.com', user: 'ana', datasource: 'email', term: 'example.com', action: 'Allowed',
  at: '2026-12-28T14:07:31', minutes: '30',
}

describe('consultas SPL', () => {
  it('gera os exemplos da especificação', () => {
    expect(spl('source', FULL)).toBe('SourceIP="10.20.2.17"')
    expect(spl('destination', FULL)).toBe('DestinationIP="203.0.113.11"')
    expect(spl('scope-destination', FULL)).toBe('DestinationIP="203.0.113.11" | stats count by SourceIP, Action')
    expect(spl('history-source', FULL)).toBe('SourceIP="10.20.2.17" | table _time SourceIP DestinationIP URL Action')
    expect(spl('url', FULL)).toBe('URL="example.com"')
    expect(spl('sender', FULL)).toBe('sender="sender@example.com"')
    expect(spl('recipient', FULL)).toBe('recipient="recipient@example.com"')
    expect(spl('datasource', FULL)).toBe('datasource="email"')
  })
  it('calcula a janela de tempo, inclusive na virada do dia', () => {
    expect(spl('temporal', { ...FULL, at: '2026-12-31T23:50:00' })).toContain('latest="01/01/2027:00:20:00"')
  })
  it('todos os modelos explicam cada parte', () => {
    for (const template of TEMPLATES) {
      const result = buildQuery(template.id, FULL, LAB_MAPPING)
      expect(result.ok && result.parts.every((part) => part.explain)).toBe(true)
      for (const text of [template.objective, template.expected, template.observe, template.next]) expect(text).not.toBe('')
    }
  })
  it('escapa aspas e barras: o valor não sai das aspas', () => {
    expect(escapeSpl('a"b\\')).toBe('"a\\"b\\\\"')
    expect(spl('auth-user', { user: 'x" | delete | search "' })).toBe(
      'user="x\\" | delete | search \\"" | table _time user SourceIP host service Action',
    )
    expect(spl('raw-search', { term: '\\' })).toBe('"\\\\"')
  })
  it('recusa valores inválidos em vez de montar a consulta', () => {
    expect(spl('source', { sourceIp: '10.0.0.1" OR 1=1' })).toHaveProperty('sourceIp')
    expect(spl('source', {})).toHaveProperty('sourceIp')
    expect(spl('auth-user', { user: 'a\n| delete' })).toHaveProperty('user')
    expect(spl('auth-user', { user: 'a\u202Eb' })).toHaveProperty('user')
    expect(spl('temporal', { ...FULL, minutes: '0' })).toHaveProperty('minutes')
  })
  it('respeita o mapeamento e recusa nome de campo perigoso', () => {
    expect(spl('source', FULL, { ...LAB_MAPPING, sourceIp: 'src_ip' })).toBe('src_ip="10.20.2.17"')
    expect(spl('source', FULL, { ...LAB_MAPPING, sourceIp: 'a | delete' })).toHaveProperty('mapping')
  })
  it('avisa quando há curinga e aceita indicador desarmado', () => {
    const result = buildQuery('auth-user', { user: 'adm*' }, LAB_MAPPING)
    expect(result.ok && result.warnings).toHaveLength(1)
    expect(spl('destination', { destinationIp: '203[.]0[.]113[.]11' })).toBe('DestinationIP="203.0.113.11"')
  })
})
