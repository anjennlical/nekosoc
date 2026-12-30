import { correlate, relationTitle } from './correlations/correlate'
import { extract, isObservation, type Fields } from './entities/extract'
import { evidenceCode } from './report'
import { visible } from './text'
import { parseStamp, toUtc, wallClock } from './timestamps'
import type { Evidence, Investigation, TimelineEvent, TimelineIcon } from './types'

/** Evento pronto para exibir. Os automáticos são recalculados e nunca ficam desatualizados. */
export interface TimelineEntry extends TimelineEvent {
  automatic: boolean
  /** Horário como escrito na fonte. */
  original: string
  /** Só existe quando o fuso é conhecido. */
  utc: string | null
  /** Posição no relógio de exibição. Vazio quando não há horário. */
  clock: string
  /** Relações possíveis com outros eventos. Nunca dizem que um causou o outro. */
  connections: string[]
}

/** Acima disso, a evidência vira um resumo com o primeiro e o último registro. */
const MAX_ROWS = 25

const ICON: Record<Evidence['sourceType'], TimelineIcon> = {
  siem: 'search',
  firewall: 'shield',
  email: 'mail',
  threat_intel: 'search',
  inventory: 'host',
  manual: 'note',
}

export function describeRecord(record: Fields): { title: string; description: string; icon: TimelineIcon } | null {
  const action = record.action ? `: ${record.action}` : ''
  if (record.sender || (record.recipient && record.subject)) {
    return {
      title: `E-mail de ${record.sender ?? 'remetente não informado'}`,
      description: [record.recipient && `Para ${record.recipient}`, record.subject && `Assunto: ${record.subject}`, record.action && `Situação: ${record.action}`].filter(Boolean).join('. '),
      icon: 'mail',
    }
  }
  if (record.user && !record.url && !record.destinationPort) {
    return {
      title: `Autenticação de ${record.user}${action}`,
      description: [record.sourceIp && `Origem ${record.sourceIp}`, record.service && `Serviço ${record.service}`].filter(Boolean).join('. '),
      icon: 'user',
    }
  }
  if (record.sourceIp && (record.destinationIp || record.url)) {
    return {
      title: `Conexão${action}`,
      description: `De ${record.sourceIp} para ${record.destinationIp ?? record.url}${record.destinationPort ? `, porta ${record.destinationPort}` : ''}${record.destinationIp && record.url ? `. URL ${record.url}` : ''}`,
      icon: 'shield',
    }
  }
  return null
}

interface Options {
  /** Minutos a leste de Greenwich usados para exibir horários com fuso conhecido. */
  zone: number
}

export const localZone = () => -new Date().getTimezoneOffset()

export function buildTimeline(item: Investigation, { zone }: Options): TimelineEntry[] {
  const entries: TimelineEntry[] = []
  const add = (event: TimelineEvent, automatic: boolean, original = event.at) => {
    const offset = event.timezone || (event.kind === 'observed' ? item.timezone : '')
    const utc = toUtc(event.at, offset)
    entries.push({ ...event, automatic, original, utc, clock: utc ? wallClock(utc, zone) : event.at, connections: [] })
  }
  const base = { tags: [], evidenceIds: [], verification: 'unverified' as const, timezone: '', description: '', source: '' }
  const action = (id: string, at: string, title: string, extra: Partial<TimelineEvent> = {}) =>
    add({ ...base, id, at: at.slice(0, 19), timezone: 'Z', icon: 'search', title, kind: 'action', source: 'NekoSOC', ...extra }, true)

  for (const event of item.timeline) add(event, false)
  if (item.detectedAt) {
    add({ ...base, id: 'auto-detected', at: item.detectedAt, icon: 'shield', title: 'Alerta gerado', kind: 'observed', source: item.alertSource }, true)
  }
  for (const evidence of item.evidence.filter(isObservation)) fromEvidence(evidence, item, add)
  action('auto-opened', item.createdAt, 'Investigação aberta', { icon: 'note' })
  for (const query of item.queries) {
    if (query.executedAt) {
      action(`auto-query-${query.id}`, query.executedAt, `Consulta executada: ${query.title}`, {
        description: query.resultCount && `Resultados informados: ${query.resultCount}`,
        evidenceIds: query.evidenceId ? [query.evidenceId] : [],
      })
    }
  }
  for (const indicator of item.indicators) {
    if (indicator.reputation !== 'unknown') {
      action(`auto-indicator-${indicator.id}`, indicator.createdAt, `Reputação registrada: ${visible(indicator.value)}`, {
        description: indicator.source && `Fonte: ${indicator.source}`,
      })
    }
  }
  for (const decision of item.decisions) {
    action(`auto-decision-${decision.id}`, decision.at, decision.kind === 'classification' ? 'Classificação confirmada' : 'Decisão de escalonamento confirmada', { icon: 'note' })
  }

  for (const relation of correlate(item)) {
    if (relation.level === 'insufficient' || relation.review?.verdict === 'rejected') continue
    const label = relation.review?.verdict === 'confirmed' ? 'Relação confirmada por você' : 'Possível relação'
    for (const entry of entries) {
      if (entry.kind !== 'observed') continue
      const other = entry.evidenceIds.includes(relation.a.id) ? relation.b : entry.evidenceIds.includes(relation.b.id) ? relation.a : null
      if (other) entry.connections.push(`${label} com ${evidenceCode(other.number)} (${relationTitle(relation)})`)
    }
  }
  // Sem horário, o evento vai para o fim. Empates mantêm a ordem de registro.
  return entries.toSorted((a, b) => (a.clock && b.clock ? (a.clock < b.clock ? -1 : a.clock > b.clock ? 1 : 0) : a.clock ? -1 : b.clock ? 1 : 0))
}

function fromEvidence(
  evidence: Evidence,
  item: Investigation,
  add: (event: TimelineEvent, automatic: boolean, original?: string) => void,
) {
  const { records } = extract(evidence)
  const code = evidenceCode(evidence.number)
  const reported = evidence.kind === 'reported'
  const common = {
    tags: [code],
    source: evidence.source,
    evidenceIds: [evidence.id],
    verification: evidence.verification,
  }
  // Um evento escrito por você para a mesma evidência e horário substitui o automático.
  const covered = (at: string) => item.timeline.some((event) => event.evidenceIds.includes(evidence.id) && event.at === at)
  const timed = reported ? [] : records.flatMap((record, index) => {
    const stamp = record.time ? parseStamp(record.time) : null
    const text = describeRecord(record)
    return stamp && text ? [{ record, stamp, text, index }] : []
  })
  if (timed.length === 0) {
    if (covered(evidence.observedAt)) return
    add({
      ...common, id: `auto-${evidence.id}`, at: evidence.observedAt, timezone: item.timezone, icon: ICON[evidence.sourceType],
      title: evidence.title, description: evidence.observation, kind: reported ? 'action' : 'observed',
    }, true, evidence.observedAt || records.find((record) => record.time)?.time || '')
    return
  }
  const ordered = timed.toSorted((a, b) => (a.stamp.local < b.stamp.local ? -1 : 1))
  const shown = ordered.length > MAX_ROWS ? [ordered[0], ordered.at(-1)!] : ordered
  for (const { record, stamp, text, index } of shown) {
    if (covered(stamp.local)) continue
    const summary = shown === ordered ? '' : ` ${index === ordered[0].index ? 'Primeiro' : 'Último'} de ${ordered.length} registros.`
    add({
      ...common, id: `auto-${evidence.id}-${index}`, at: stamp.local, timezone: stamp.offset,
      icon: text.icon, title: text.title, description: `${text.description}${summary && `.${summary}`}`, kind: 'observed',
    }, true, record.time)
  }
}
