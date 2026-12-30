import type { LogicalField } from '../query-builder/fields'
import { evidenceText, refang } from '../text'
import type { Evidence } from '../types'
import { analyzeEntity, hostOf, isDomain, isPort, type EntityType } from './analyze'
import { parseIp } from './ip'

export type Fields = Partial<Record<LogicalField, string>>

export interface FoundEntity {
  type: EntityType
  value: string
  /** Papel no registro, quando a fonte informa. */
  role?: LogicalField
  /** Obtida de outra entidade, como o domínio de uma URL. */
  derived?: boolean
  /** Texto como estava na fonte, antes da normalização. */
  original?: string
  /** Coluna ou trecho de onde saiu. */
  field?: string
}

export interface Extraction {
  records: Fields[]
  entities: FoundEntity[]
}

const ALIASES: Record<LogicalField, string> = {
  time: 'time timestamp date datetime data horario',
  sourceIp: 'sourceip srcip src source sourceaddress clientip ipdeorigem',
  sourcePort: 'sourceport srcport sport',
  destinationIp: 'destinationip destip dstip dst dest destination destinationaddress ipdedestino',
  destinationPort: 'destinationport destport dstport dport port porta',
  protocol: 'protocol proto protocolo transport',
  url: 'url urls uri link requesturl',
  action:
    'action acao status result outcome resultado deliverystatus authenticationresult authresult disposition',
  datasource: 'datasource sourcetype index',
  sender: 'sender from mailfrom remetente',
  recipient: 'recipient to rcptto para destinatario',
  subject: 'subject assunto',
  attachment: 'attachment attachments filename anexo',
  user: 'user username account accountname targetusername usuario conta srcuser dstuser',
  host: 'host hostname computer computername dispositivo',
  service: 'service app application servico',
  eventId: 'eventid eventcode alertid',
  hash: 'hash md5 sha1 sha256 filehash',
}
const BY_ALIAS = new Map(
  Object.entries(ALIASES).flatMap(([field, names]) =>
    names.split(' ').map((name) => [name, field as LogicalField]),
  ),
)

/** Campo lógico de um nome da fonte: `src_ip` e `SourceIP` são o mesmo. */
export const logicalField = (name: string) =>
  BY_ALIAS.get(
    name
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ''),
  )

/** `"Nome" <conta@dominio>` vira só o endereço. */
const mailbox = (text: string) => (/<([^<>\s]+@[^<>\s]+)>/.exec(text)?.[1] ?? text).toLowerCase()

function assign(fields: Fields, name: string, raw: string) {
  const field = logicalField(name)
  const value = raw.trim()
  if (!field || !value || value === '-' || fields[field]) return
  fields[field] = field === 'sender' || field === 'recipient' ? mailbox(value) : value
}

function fromJson(text: string): Fields | null {
  if (!text.startsWith('{')) return null
  try {
    const data = JSON.parse(text) as Record<string, unknown>
    const fields: Fields = {}
    for (const [name, value] of Object.entries(data)) {
      if (typeof value === 'string' || typeof value === 'number') assign(fields, name, String(value))
    }
    return fields
  } catch {
    return null
  }
}

/** Reconhece JSON, pares chave=valor e cabeçalhos "Chave: valor". O resto continua texto. */
function fromLog(text: string): Fields[] {
  const whole = fromJson(text.trim())
  if (whole) return [whole]
  const records: Fields[] = []
  const headers: Fields = {}
  for (const line of text.split(/\r\n?|\n/)) {
    const json = fromJson(line.trim())
    if (json) {
      records.push(json)
      continue
    }
    const pairs = [...line.matchAll(/([A-Za-z_][\w.-]*)=(?:"([^"]*)"|([^\s,;"]+))/g)].filter(
      // Parâmetros de uma URL não são campos do log.
      (match) => !/[?&]$/.test(line.slice(0, match.index)),
    )
    const fields: Fields = {}
    for (const [, name, quoted, plain] of pairs) assign(fields, name, quoted ?? plain)
    if (Object.keys(fields).length > 0) {
      records.push(fields)
      continue
    }
    const header = /^\s*([\p{L}][\p{L} _-]{0,24}):\s+(.+)$/u.exec(line)
    if (header) assign(headers, header[1], header[2])
  }
  return Object.keys(headers).length > 0 ? [headers, ...records] : records
}

function recordsOf(evidence: Evidence): Fields[] {
  const { body } = evidence
  switch (body.format) {
    case 'network':
      return body.records.map(({ timestamp, extra: _extra, links: _links, ...record }) =>
        Object.fromEntries(
          Object.entries({ time: timestamp, ...record }).filter(([, value]) => value.trim()),
        ),
      )
    case 'table':
      return body.table.rows.map((row) => {
        const fields: Fields = {}
        body.table.columns.forEach((column, index) => assign(fields, column, row[index] ?? ''))
        return fields
      })
    case 'records':
      return body.dataset.rows.map(({ cells }) =>
        Object.fromEntries(
          Object.entries(cells)
            .filter(([id, value]) => id in ALIASES && value.trim() && value.trim() !== '-')
            .map(([id, value]) => [id, id === 'sender' || id === 'recipient' ? mailbox(value) : value.trim()]),
        ),
      )
    default:
      return fromLog(body.text)
  }
}

const ROLE_TYPE: Partial<Record<LogicalField, EntityType>> = {
  user: 'user',
  host: 'host',
  eventId: 'event',
}

function scan(text: string): FoundEntity[] {
  const safe = text.replace(/hxxp/gi, 'http').replace(/[[({](?:\.|dot)[\])}]/gi, '.').replace(/\[@\]/g, '@')
  const tokens = [
    ...(safe.match(/\b(?:https?|ftp):\/\/[^\s<>"'`]+/gi) ?? []).map((url) => url.replace(/[.,;:!?)\]}]+$/, '')),
    ...(safe.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []),
    ...(safe.match(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.]*\d)/g) ?? []),
    ...(safe.match(/(?<![\w:])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![\w:])/gi) ?? []).filter(
      // 14:07:31 tem cara de IPv6 curto, mas é um horário.
      (part) => part.includes('::') || part.split(':').length === 8,
    ),
    ...(safe.match(/\b(?:[0-9a-f]{64}|[0-9a-f]{40}|[0-9a-f]{32})\b/gi) ?? []),
  ]
  return tokens.flatMap((token) => {
    const found = analyzeEntity(token)
    return found ? [{ type: found.type, value: found.value, original: token, field: 'texto' }] : []
  })
}

function entitiesOf(records: Fields[], text: string): FoundEntity[] {
  const found: FoundEntity[] = []
  for (const record of records) {
    for (const [role, value] of Object.entries(record) as [LogicalField, string][]) {
      const special = ROLE_TYPE[role]
      if (special) found.push({ type: special, value, role, original: value, field: role })
      else if (role === 'sourcePort' || role === 'destinationPort') {
        if (isPort(value)) {
          const protocol = record.protocol?.toUpperCase()
          found.push({
            type: 'port',
            value: protocol === 'TCP' || protocol === 'UDP' ? `${protocol}/${value}` : value,
            role,
            original: value,
            field: role,
          })
        }
      } else if (['sourceIp', 'destinationIp', 'url', 'sender', 'recipient', 'hash'].includes(role)) {
        const entity = analyzeEntity(value)
        if (entity) found.push({ type: entity.type, value: entity.value, role, original: value, field: role })
      }
    }
  }
  found.push(...scan(text))
  for (const { type, value } of [...found]) {
    const host = type === 'url' ? hostOf(value) : type === 'email' ? value.split('@')[1] : null
    if (host && isDomain(host)) found.push({ type: 'domain', value: host, derived: true, original: value, field: type })
    else if (host && parseIp(host)) found.push({ type: 'ip', value: host, derived: true, original: value, field: type })
  }
  const seen = new Set<string>()
  return found.filter(({ type, value }) => {
    const key = `${type}:${value}`
    return !seen.has(key) && seen.add(key)
  })
}

/** Uma célula por linha: no CSV original, a vírgula grudaria o campo seguinte na URL. */
function textToScan(evidence: Evidence): string {
  const { body } = evidence
  if (body.format !== 'records' || body.dataset.rows.length === 0) return evidenceText(evidence)
  return body.dataset.rows.flatMap(({ cells }) => Object.values(cells)).join('\n')
}

const cache = new WeakMap<Evidence['body'], Extraction>()

/** Campos e entidades de uma evidência. Calculado do conteúdo, por isso nunca diverge dele. */
export function extract(evidence: Evidence): Extraction {
  const known = cache.get(evidence.body)
  if (known) return known
  const records = recordsOf(evidence).filter((fields) => Object.keys(fields).length > 0)
  const result = { records, entities: entitiesOf(records, textToScan(evidence)) }
  if (Object.isFrozen(evidence.body)) cache.set(evidence.body, result)
  return result
}

/** Só o que veio de uma fonte ou foi informado conta como observação. */
export const isObservation = (evidence: Evidence) =>
  (evidence.kind === 'evidence' || evidence.kind === 'reported') && evidence.verification !== 'disputed'

export const sameValue = (a = '', b = '') => {
  const normal = (text: string) => analyzeEntity(text)?.value ?? refang(text).toLowerCase()
  return a !== '' && b !== '' && normal(a) === normal(b)
}
