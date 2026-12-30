import { describe, expect, it } from 'vitest'
import { defang, matches, parseTable, refang, visible } from './text'

describe('texto não confiável', () => {
  it('desarma e rearma indicadores', () => {
    expect(defang('http://a.example/x.php?q=1.2', 'url')).toBe('hxxp://a[.]example/x.php?q=1.2')
    expect(defang('203.0.113.11', 'ip')).toBe('203[.]0[.]113[.]11')
    for (const [value, type] of [
      ['http://a.example/x', 'url'],
      ['a@b.example', 'email'],
      ['203.0.113.11', 'ip'],
    ] as const)
      expect(refang(defang(value, type))).toBe(value)
  })
  it('revela caracteres que escondem ou invertem texto', () => {
    expect(visible('fatura\u202Efdp.exe')).toBe('fatura⟨U+202E⟩fdp.exe')
  })
  it('pesquisa sem depender de acento e lê tabelas coladas', () => {
    expect(matches('investigacao rede', 'Investigação', 'Rede')).toBe(true)
    expect(parseTable('a,b\n1')).toEqual({ columns: ['a', 'b'], rows: [['1', '']] })
    expect(parseTable('só um texto')).toBeNull()
  })
})
