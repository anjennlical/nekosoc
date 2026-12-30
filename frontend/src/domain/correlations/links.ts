import { extract, isObservation } from '../entities/extract'
import type { Investigation, ManualRelation, RelationKind, RelationReview } from '../types'

/** Relação entre dois valores: sugerida por um registro ou anotada por você. */
export interface ValueRelation {
  id: string
  kind: RelationKind
  from: string
  to: string
  evidenceIds: string[]
  origin: 'record' | 'manual'
  /** Como o app chegou a ela. */
  basis: string
  status: 'suggested' | 'confirmed' | 'rejected'
  note: string
  signature: string
}

/** Id estável para um texto qualquer. Não é criptográfico: só evita guardar a URL no id. */
export function stableId(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  return `rel-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

const BASIS: Partial<Record<RelationKind, string>> = {
  'email-url': 'A mensagem contém a URL.',
  'url-connection': 'O registro de conexão cita a URL.',
  'ip-asset': 'O mesmo registro traz o IP e o host.',
  'user-device': 'O mesmo registro traz a conta e o dispositivo.',
  'hash-file': 'O mesmo registro traz o hash e o arquivo.',
}
const LIMIT = 300

/** Relações que os próprios registros mostram, mais as que você anotou. */
export function valueRelations(item: Investigation): ValueRelation[] {
  const reviews = new Map<string, RelationReview>(item.relations.map((entry) => [entry.id, entry]))
  const found = new Map<string, ValueRelation>()
  const add = (kind: RelationKind, from: string | undefined, to: string | undefined, evidenceId: string) => {
    if (!from || !to || from === to) return
    const signature = `${kind};${from};${to}`
    const id = stableId(signature)
    const known = found.get(id)
    if (known) {
      if (!known.evidenceIds.includes(evidenceId)) known.evidenceIds.push(evidenceId)
      return
    }
    if (found.size >= LIMIT) return
    const review = reviews.get(id)
    found.set(id, {
      id, kind, from, to, evidenceIds: [evidenceId], origin: 'record', basis: BASIS[kind] ?? '',
      status: review?.verdict || 'suggested', note: review?.note ?? '', signature,
    })
  }
  for (const evidence of item.evidence.filter(isObservation)) {
    const { records, entities } = extract(evidence)
    const mail = records.find((record) => record.sender)
    if (mail) {
      for (const entity of entities) if (entity.type === 'url') add('email-url', mail.sender, entity.value, evidence.id)
    }
    for (const record of records) {
      if (!record.sender) add('url-connection', record.url, record.sourceIp && `${record.sourceIp} → ${record.destinationIp ?? '?'}${record.action ? ` (${record.action})` : ''}`, evidence.id)
      add('ip-asset', record.sourceIp, record.host, evidence.id)
      add('user-device', record.user, record.host ?? record.sourceIp, evidence.id)
      add('hash-file', record.hash, record.attachment, evidence.id)
    }
  }
  const manual = item.links.map((link: ManualRelation): ValueRelation => ({
    ...link, origin: 'manual', basis: 'Registrada por você.', signature: '',
  }))
  return [...manual, ...found.values()]
}

export interface SharedIndicator {
  value: string
  cases: { id: string; alertId: string; title: string }[]
}

/** Valores deste caso que também aparecem em outras investigações. Endereços internos ficam de fora. */
export function acrossCases(item: Investigation, all: Investigation[]): SharedIndicator[] {
  const valuesOf = (entry: Investigation) =>
    new Set([
      ...entry.indicators.map(({ value }) => value),
      ...entry.entities.filter(({ status }) => status === 'accepted').map(({ value }) => value),
    ])
  const others = all.filter((entry) => entry.id !== item.id).map((entry) => ({ entry, values: valuesOf(entry) }))
  return [...valuesOf(item)].flatMap((value) => {
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(value)) return []
    const cases = others
      .filter(({ values }) => values.has(value))
      .map(({ entry }) => ({ id: entry.id, alertId: entry.alertId, title: entry.title }))
    return cases.length > 0 ? [{ value, cases }] : []
  })
}
