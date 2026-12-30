import { caseEntities } from './entities/catalog'
import type { Investigation } from './types'

export interface AnonymousCopy {
  item: Investigation
  /** Quantos valores foram trocados. */
  replaced: number
}

const NAMES: Record<string, (index: number) => string> = {
  ip: (index) => `192.0.2.${index}`,
  email: (index) => `pessoa${index}@anonimo.example`,
  user: (index) => `usuario-${index}`,
  host: (index) => `host-${index}`,
  domain: (index) => `dominio${index}.example`,
}

/**
 * Troca contas, dispositivos, IPs internos e domínios por nomes neutros, sempre o mesmo para o mesmo
 * valor. Indicadores de ameaça ficam, porque são o que se compartilha. Não reconhece nomes de pessoas
 * nem dados soltos no texto: a revisão humana continua necessária.
 */
export function anonymize(item: Investigation): AnonymousCopy {
  const entities = caseEntities(item)
  const threats = entities.filter((entity) => entity.threat).map((entity) => entity.value.toLowerCase())
  const protectedValue = (value: string) => threats.some((threat) => threat === value || threat.includes(`//${value}`) || threat.endsWith(`@${value}`))
  const counters: Record<string, number> = {}
  const swaps = new Map<string, string>()
  for (const { type, value } of entities) {
    const name = NAMES[type]
    if (!name || value.length < 2 || protectedValue(value.toLowerCase()) || swaps.has(value.toLowerCase())) continue
    counters[type] = (counters[type] ?? 0) + 1
    if (type === 'ip' && counters.ip > 254) swaps.set(value.toLowerCase(), `ip-anonimo-${counters.ip}`)
    else swaps.set(value.toLowerCase(), name(counters[type]))
  }
  if (swaps.size === 0) return { item, replaced: 0 }
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Os mais longos primeiro: a conta inteira antes do domínio dela. Aceita também a forma desarmada.
  const pattern = new RegExp(
    `(?<![\\w-])(?:${[...swaps.keys()].sort((a, b) => b.length - a.length).map((value) => escape(value).replaceAll('\\.', '(?:\\.|\\[\\.\\])').replace('@', '(?:@|\\[@\\])')).join('|')})(?![\\w-])`,
    'gi',
  )
  const plain = (text: string) =>
    text.replace(pattern, (match) => swaps.get(match.toLowerCase().replaceAll('[.]', '.').replace('[@]', '@')) ?? match)
  // Ids e campos de controle não carregam dados, e mudá-los quebraria as ligações.
  const KEEP = new Set(['id', 'caseId', 'evidenceId', 'evidenceIds', 'links', 'type', 'format', 'template', 'templateId', 'parser', 'signature', 'questionId', 'playbookId', 'playbookVersion', 'profileId', 'policyId', 'createdAt', 'updatedAt', 'at', 'key'])
  const walk = (value: unknown, name = ''): unknown => {
    if (typeof value === 'string') return KEEP.has(name) ? value : plain(value)
    if (Array.isArray(value)) return KEEP.has(name) && value.every((entry) => typeof entry === 'string') ? value : value.map((entry) => walk(entry))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, walk(inner, key)]))
    return value
  }
  return { item: walk(item) as Investigation, replaced: swaps.size }
}
