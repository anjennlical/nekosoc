/** Leitura estrita de endereços IP e identificação das faixas de uso especial. */

export type IpRange =
  | 'private'
  | 'loopback'
  | 'link_local'
  | 'documentation'
  | 'shared'
  | 'multicast'
  | 'unspecified'
  | 'reserved'
  | 'public'

export interface ParsedIp {
  version: 4 | 6
  value: string
  range: IpRange
}

/** Recusa zeros à esquerda: há programas que leem 010 como octal, e o valor fica ambíguo. */
function parseV4(text: string): number | null {
  const parts = text.split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) return null
    value = value * 256 + Number(part)
  }
  return value
}

const inV4 = (value: number, network: string, bits: number) => {
  const size = 2 ** (32 - bits)
  return Math.floor(value / size) === Math.floor(parseV4(network)! / size)
}

const V4_RANGES: [string, number, IpRange][] = [
  ['10.0.0.0', 8, 'private'],
  ['172.16.0.0', 12, 'private'],
  ['192.168.0.0', 16, 'private'],
  ['127.0.0.0', 8, 'loopback'],
  ['169.254.0.0', 16, 'link_local'],
  ['192.0.2.0', 24, 'documentation'],
  ['198.51.100.0', 24, 'documentation'],
  ['203.0.113.0', 24, 'documentation'],
  ['100.64.0.0', 10, 'shared'],
  ['224.0.0.0', 4, 'multicast'],
  ['0.0.0.0', 32, 'unspecified'],
  ['0.0.0.0', 8, 'reserved'],
  ['192.0.0.0', 24, 'reserved'],
  ['198.18.0.0', 15, 'reserved'],
  ['240.0.0.0', 4, 'reserved'],
]

const rangeV4 = (value: number): IpRange =>
  V4_RANGES.find(([network, bits]) => inV4(value, network, bits))?.[2] ?? 'public'

function parseV6(text: string): bigint | null {
  if (!/^[0-9a-f:.]+$/i.test(text) || !text.includes(':')) return null
  let source = text
  // Final em IPv4, como ::ffff:192.0.2.1.
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(source)
  if (tail) {
    const v4 = parseV4(tail[2])
    if (v4 === null) return null
    source = `${tail[1]}${Math.floor(v4 / 65536).toString(16)}:${(v4 % 65536).toString(16)}`
  }
  const halves = source.split('::')
  if (halves.length > 2) return null
  const groups = halves.map((half) => (half === '' ? [] : half.split(':')))
  const count = groups.flat().length
  if (halves.length === 1 ? count !== 8 : count > 7) return null
  if (!groups.flat().every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null
  const all =
    halves.length === 1 ? groups[0] : [...groups[0], ...Array<string>(8 - count).fill('0'), ...groups[1]]
  return all.reduce((value, group) => (value << 16n) | BigInt(parseInt(group, 16)), 0n)
}

const inV6 = (value: bigint, network: string, bits: number) =>
  value >> BigInt(128 - bits) === parseV6(network)! >> BigInt(128 - bits)

const V6_RANGES: [string, number, IpRange][] = [
  ['::1', 128, 'loopback'],
  ['::', 128, 'unspecified'],
  ['fe80::', 10, 'link_local'],
  ['fc00::', 7, 'private'],
  ['2001:db8::', 32, 'documentation'],
  ['3fff::', 20, 'documentation'],
  ['ff00::', 8, 'multicast'],
]

/** Forma canônica, para comparar endereços escritos de jeitos diferentes. */
function formatV6(value: bigint): string {
  const groups = Array.from({ length: 8 }, (_, index) =>
    Number((value >> BigInt(112 - index * 16)) & 0xffffn).toString(16),
  )
  let best = { start: -1, length: 1 }
  for (let start = 0; start < 8; start++) {
    let length = 0
    while (groups[start + length] === '0') length++
    if (length > best.length) best = { start, length }
  }
  if (best.start < 0) return groups.join(':')
  return `${groups.slice(0, best.start).join(':')}::${groups.slice(best.start + best.length).join(':')}`
}

export function parseIp(text: string): ParsedIp | null {
  const input = text.trim()
  const v4 = parseV4(input)
  if (v4 !== null) return { version: 4, value: input, range: rangeV4(v4) }
  const v6 = parseV6(input)
  if (v6 === null) return null
  // IPv4 mapeado: a faixa que importa é a do IPv4.
  if (v6 >> 32n === 0xffffn) {
    return { version: 6, value: formatV6(v6), range: rangeV4(Number(v6 & 0xffffffffn)) }
  }
  const range = V6_RANGES.find(([network, bits]) => inV6(v6, network, bits))?.[2] ?? 'public'
  return { version: 6, value: formatV6(v6), range }
}
