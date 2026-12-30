import { describe, expect, it } from 'vitest'
import { parseStamp, toUtc } from '../timestamps'
import { checkInput, interpret } from './interpret'
import { detectFormat, LIMITS } from './parsers'

const cells = (text: string, options = {}) => interpret(text, options).dataset.rows.map(({ cells }) => cells)

describe('formatos', () => {
  it.each([
    ['[{"src_ip":"10.0.0.5"}]', 'json'],
    ['{"a":1}\n{"a":2}', 'json'],
    ['time,src_ip\n2026-12-28T10:00:00Z,10.0.0.5', 'csv'],
    ['time\tsrc_ip\n2026-12-28T10:00:00Z\t10.0.0.5', 'tsv'],
    ['src=10.0.0.5 dst=203.0.113.9 action=deny', 'kv'],
    ['Só uma observação sobre o alerta.', 'text'],
  ])('%j é reconhecido', (text, kind) => expect(detectFormat(text)).toContain(kind))

  it('leva CSV, JSON e chave=valor para as mesmas colunas', () => {
    const wanted = { sourceIp: '10.0.0.5', destinationIp: '203.0.113.9', action: 'blocked' }
    for (const text of [
      'SourceIP,DestinationIP,Action\n10.0.0.5,203.0.113.9,blocked',
      '[{"SourceIP":"10.0.0.5","DestinationIP":"203.0.113.9","Action":"blocked"}]',
      'SourceIP=10.0.0.5 DestinationIP=203.0.113.9 Action=blocked',
    ])
      expect(cells(text)[0]).toMatchObject(wanted)
  })
  it('respeita aspas, vírgulas e quebras de linha dentro do CSV', () => {
    const [row] = cells('SourceIP,URL,Action\n10.0.0.5,"http://a.example/x,y\n""z""",blocked')
    expect(Object.values(row)).toContain('http://a.example/x,y\n"z"')
  })
  it('guarda o que não reconhece em uma coluna própria e o original inteiro', () => {
    const text = 'SourceIP,CampoEstranho\n10.0.0.5,abc'
    const { dataset } = interpret(text)
    expect(dataset.columns.some(({ label }) => label === 'CampoEstranho')).toBe(true)
    expect(Object.values(dataset.rows[0].cells)).toContain('abc')
    expect(JSON.stringify(dataset)).toContain('10.0.0.5,abc')
  })
  it('não inventa: campo ausente fica vazio', () => {
    const [first, second] = cells('SourceIP,DestinationIP,Action\n10.0.0.5,,blocked\n10.0.0.6,203.0.113.9,')
    expect(first.destinationIp ?? '').toBe('')
    expect(second.action ?? '').toBe('')
  })
  it('é previsível', () => {
    const text = 'src=10.0.0.5 dst=203.0.113.9 action=deny\nsrc=10.0.0.6 dst=203.0.113.9 action=allow'
    expect(interpret(text)).toEqual(interpret(text))
  })
})

describe('entradas malformadas', () => {
  it.each(['{"a": ', '[{]', '"aberta,1\n2', '{"__proto__":{"x":1}}', ',,,\n,,', 'a'.repeat(100_000), '\ud800', '=,=,='])(
    'não quebra com %#', (text) => {
      expect(() => interpret(text)).not.toThrow()
      expect(({} as Record<string, unknown>).x).toBeUndefined()
    },
  )
  it('recusa vazio, binário e grande demais', () => {
    expect(checkInput('  ')).not.toBeNull()
    expect(checkInput('PK\u0000')).not.toBeNull()
    expect(checkInput('a'.repeat(LIMITS.characters + 1))).not.toBeNull()
    expect(checkInput('ok')).toBeNull()
  })
  it('limita as linhas e avisa', () => {
    const { dataset, warnings } = interpret(`SourceIP,Action\n${'10.0.0.5,blocked\n'.repeat(LIMITS.rows + 5)}`)
    expect(dataset.rows).toHaveLength(LIMITS.rows)
    expect(warnings.join()).toContain(String(LIMITS.rows))
  })
  it('trata HTML e fórmulas como texto', () => {
    expect(JSON.stringify(cells('SourceIP,URL\n10.0.0.5,<img src=x onerror=alert(1)>'))).toContain('<img src=x onerror=alert(1)>')
  })
})

describe('horários', () => {
  it.each([
    ['2026-12-28T14:07:31Z', '2026-12-28T14:07:31', 'Z'],
    ['2026-12-28 14:07:31.123 -0300', '2026-12-28T14:07:31', '-03:00'],
    ['28/12/2026 14:07:31', '2026-12-28T14:07:31', ''],
    ['12/28/2026 14:07:31', '2026-12-28T14:07:31', ''],
    ['[28/Dec/2026:14:07:31 +0000]', '2026-12-28T14:07:31', '+00:00'],
  ])('%s', (text, local, offset) => expect(parseStamp(text)).toEqual({ local, offset }))
  it.each(['03/04/2026 10:00:00', '31/02/2026 10:00:00', 'Dec 28 14:07:31', '14:07', ''])('%j fica para revisão', (text) =>
    expect(parseStamp(text)).toBeNull(),
  )
  it('só normaliza quando o fuso é conhecido', () => {
    expect(toUtc('2026-12-28T14:07:31', '')).toBeNull()
    expect(toUtc('2026-12-28T14:07:31', '-03:00')).toBe('2026-12-28T17:07:31Z')
  })
})
