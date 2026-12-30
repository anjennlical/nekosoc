import { describe, expect, it } from 'vitest'
import type { Evidence } from '../types'
import { analyzeEntity } from './analyze'
import { extract } from './extract'
import { parseIp } from './ip'

const log = (text: string): Evidence => ({
  id: 'e', caseId: 'c', number: 1, kind: 'evidence', title: '', sourceType: 'siem', source: '',
  verification: 'unverified', observedAt: '', body: { format: 'log', text }, observation: '', createdAt: '',
})

describe('endereços IP', () => {
  it.each([
    ['10.0.0.1', 'private'], ['172.16.0.1', 'private'], ['172.31.255.255', 'private'], ['172.32.0.1', 'public'],
    ['172.15.255.255', 'public'], ['192.168.1.1', 'private'], ['192.169.0.1', 'public'], ['11.0.0.0', 'public'],
    ['127.0.0.1', 'loopback'], ['169.254.3.4', 'link_local'], ['192.0.2.9', 'documentation'],
    ['198.51.100.1', 'documentation'], ['203.0.113.11', 'documentation'], ['100.64.0.1', 'shared'],
    ['8.8.8.8', 'public'], ['224.0.0.1', 'multicast'], ['0.0.0.0', 'unspecified'], ['255.255.255.255', 'reserved'],
    ['::1', 'loopback'], ['fe80::1', 'link_local'], ['fd00::1', 'private'], ['2001:db8::5', 'documentation'],
    ['2606:4700::1111', 'public'], ['::ffff:10.0.0.1', 'private'],
  ])('%s é %s', (value, range) => expect(parseIp(value)?.range).toBe(range))

  it.each(['256.1.1.1', '1.2.3', '010.0.0.1', '1.2.3.4.5', '10.0.0.1/8', ':::', '1:2:3', 'fe80::1::2', '', 'g::1'])(
    'recusa %s', (value) => expect(parseIp(value)).toBeNull(),
  )
  it('normaliza IPv6 escrito de formas diferentes', () => {
    expect(parseIp('2001:0DB8:0:0:0:0:0:1')?.value).toBe('2001:db8::1')
  })
})

describe('analisador', () => {
  it.each([
    ['hxxp://site[.]example/a', 'url'], ['site.example', 'domain'], ['Ana@Loja.Example', 'email'],
    ['tcp/443', 'port'], ['53/udp', 'port'], ['d41d8cd98f00b204e9800998ecf8427e', 'hash'],
    ['a'.repeat(40), 'hash'], ['b'.repeat(64), 'hash'],
  ])('%s é %s', (value, type) => expect(analyzeEntity(value)?.type).toBe(type))
  it.each(['tcp/0', 'tcp/70000', 'texto solto', 'javascript:alert(1)', '<b>x</b>', 'c'.repeat(41)])(
    'não reconhece %s', (value) => expect(analyzeEntity(value)).toBeNull(),
  )
  it('descreve o formato e nunca afirma reputação', () => {
    expect(analyzeEntity('8.8.8.8')!.limits.join()).toContain('não torna o endereço malicioso')
    expect(analyzeEntity('10.1.1.1')!.limits.join()).toContain('não prova')
  })
})

describe('extração de campos', () => {
  it('lê chave=valor, JSON e cabeçalhos', () => {
    expect(extract(log('SourceIP="10.0.0.5" dest_ip=203.0.113.9 Action=Allowed')).records[0]).toMatchObject({
      sourceIp: '10.0.0.5', destinationIp: '203.0.113.9', action: 'Allowed',
    })
    expect(extract(log('{"src_ip":"10.0.0.5","dst_port":443}')).records[0]).toEqual({ sourceIp: '10.0.0.5', destinationPort: '443' })
    expect(extract(log('From: "Loja" <a@loja.example>\nTo: b@c.example\nSubject: Oi')).records[0]).toEqual({
      sender: 'a@loja.example', recipient: 'b@c.example', subject: 'Oi',
    })
  })
  it('não confunde parâmetros de URL com campos nem horário com IPv6', () => {
    const { records, entities } = extract(log('14:07:31 http://a.example/x?src=1.1.1.1&user=bob'))
    expect(records).toEqual([])
    expect(entities.map(({ type }) => type)).toEqual(['url', 'ip', 'domain'])
  })
  it('trata HTML e JSON quebrado como texto', () => {
    expect(extract(log('<script src=x>alert(1)</script>')).entities).toEqual([])
    expect(() => extract(log('{"a": '))).not.toThrow()
    expect(extract(log('{"__proto__":{"x":1},"user":"ana"}')).records[0]).toEqual({ user: 'ana' })
  })
})
