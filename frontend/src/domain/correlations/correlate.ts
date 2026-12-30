import { extract, isObservation, type Extraction } from '../entities/extract'
import { evidenceCode } from '../report'
import { parseStamp, toUtc } from '../timestamps'
import type { Evidence, Investigation, RelationReview } from '../types'

/**
 * direct: o mesmo valor aparece nas duas fontes. contextual: algo mais fraco em comum.
 * hypothesis: a sequência é compatível com causa, sem prová-la. insufficient: só horários próximos.
 */
export type RelationLevel = 'direct' | 'contextual' | 'hypothesis' | 'insufficient'

export interface Relation {
  id: string
  a: Evidence
  b: Evidence
  level: RelationLevel
  shared: { label: string; value: string }[]
  /** Minutos entre os eventos. null quando falta horário. */
  minutes: number | null
  explanation: string
  signature: string
  review: RelationReview | null
}

const STRONG: Record<string, string> = { url: 'URL', hash: 'Hash', event: 'ID do evento', email: 'E-mail', ip: 'IP' }
const WEAK: Record<string, string> = { domain: 'Domínio', user: 'Usuário', host: 'Host' }
const NEAR = 15

/** Horário na fonte e, quando ela informa o fuso, o instante em UTC. */
export function timeOf(evidence: Evidence): { local: number; utc: number | null } | null {
  const stamp =
    parseStamp(evidence.observedAt) ??
    extract(evidence).records.map((record) => parseStamp(record.time ?? '')).find((entry) => entry !== null)
  if (!stamp) return null
  const utc = toUtc(stamp.local, stamp.offset)
  return { local: Date.parse(`${stamp.local}Z`), utc: utc ? Date.parse(utc) : null }
}

/** Diferença entre dois registros. Sem os dois fusos, compara os horários como estão escritos. */
function gapBetween(a: Evidence, b: Evidence): number | null {
  const [left, right] = [timeOf(a), timeOf(b)]
  if (!left || !right) return null
  return left.utc !== null && right.utc !== null ? right.utc - left.utc : right.local - left.local
}

const isMail = (evidence: Evidence, { records }: Extraction) =>
  evidence.sourceType === 'email' || records.some((record) => record.sender && record.recipient)
const isConnection = ({ records }: Extraction) =>
  records.some((record) => record.sourceIp && (record.destinationIp || record.url))

function describe(level: RelationLevel, minutes: number | null, shared: Relation['shared']) {
  const names = [...new Set(shared.map((entry) => entry.label))].join(', ')
  const gap =
    minutes === null
      ? 'Falta o horário de um dos registros, então a ordem não pode ser avaliada.'
      : minutes === 0
        ? 'Os dois têm praticamente o mesmo horário.'
        : `${minutes} min separam os registros, se os relógios das fontes estiverem alinhados.`
  switch (level) {
    case 'hypothesis':
      return `O e-mail traz a mesma URL da conexão, registrada depois dele. ${gap} Isso é compatível com um clique, mas não prova que alguém clicou nem que o e-mail causou o acesso.`
    case 'direct':
      return `O mesmo valor aparece nas duas evidências (${names}). ${gap} A coincidência liga os registros, mas não explica o motivo.`
    case 'contextual':
      return `Há um elemento em comum (${names}), que também pode aparecer em atividade sem relação. ${gap}`
    default:
      return `Só os horários são próximos. ${gap} Sem um valor em comum, não há base para ligar os eventos.`
  }
}

export function correlate(item: Investigation): Relation[] {
  const observed = item.evidence.filter(isObservation)
  const relations: Relation[] = []
  observed.forEach((first, index) => {
    for (const second of observed.slice(index + 1)) {
      const gap = gapBetween(first, second)
      const swap = gap !== null && gap < 0
      const [a, b] = swap ? [second, first] : [first, second]
      const [left, right] = [extract(a), extract(b)]
      const common = left.entities.filter((entity) =>
        right.entities.some((other) => other.type === entity.type && other.value === entity.value),
      )
      const strong = common.filter((entity) => STRONG[entity.type] && !entity.derived)
      const weak = common.filter((entity) => WEAK[entity.type] || (entity.derived && STRONG[entity.type]))
      const minutes = gap === null ? null : Math.round(Math.abs(gap) / 60_000)
      const sameUrl = strong.some((entity) => entity.type === 'url')
      const level: RelationLevel | null =
        sameUrl && isMail(a, left) && isConnection(right) && !isMail(b, right) && minutes !== null
          ? 'hypothesis'
          : strong.length > 0
            ? 'direct'
            : weak.length > 0
              ? 'contextual'
              : minutes !== null && minutes <= NEAR
                ? 'insufficient'
                : null
      if (!level) continue
      const shared = [...strong, ...weak].map(({ type, value }) => ({ label: STRONG[type] ?? WEAK[type], value }))
      const id = [first.id, second.id].sort().join('|')
      const signature = `${level};${minutes};${shared.map((entry) => entry.value).sort().join(',')}`
      const saved = item.relations.find((entry) => entry.id === id)
      relations.push({
        id,
        a,
        b,
        level,
        shared,
        minutes,
        explanation: describe(level, minutes, shared),
        signature,
        review: saved?.signature === signature ? saved : null,
      })
    }
  })
  const order: RelationLevel[] = ['hypothesis', 'direct', 'contextual', 'insufficient']
  return relations.sort(
    (x, y) => order.indexOf(x.level) - order.indexOf(y.level) || x.a.number - y.a.number || x.b.number - y.b.number,
  )
}

export const relationTitle = (relation: Relation) =>
  `${evidenceCode(relation.a.number)} e ${evidenceCode(relation.b.number)}`
