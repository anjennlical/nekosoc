import { extract, isObservation } from '../entities/extract'
import { parseIp } from '../entities/ip'
import type { Investigation } from '../types'
import { relatedConnections } from './contradictions'
import { gapsOf, type Gap } from './classification'
import type { Facts } from './facts'

export interface ScopeAssessment {
  hosts: string[]
  users: string[]
  sharedIndicators: string[]
  window: { from: string; to: string } | null
  statement: string
  limits: string[]
  gaps: Gap[]
}

export const NO_MORE_EVIDENCE =
  'Nenhuma evidência adicional de comprometimento foi identificada nos registros consultados.'

const unique = (list: string[]) => [...new Set(list)]

/** Conta só o que está nas evidências. Não estima quantos dispositivos existem. */
export function assessScope(item: Investigation, facts: Facts): ScopeAssessment {
  const observed = item.evidence.filter(isObservation).map((entry) => ({ entry, ...extract(entry) }))
  const internal = (value = '') => {
    const ip = parseIp(value)
    return ip && ip.range === 'private' ? [ip.value] : []
  }
  const related = relatedConnections(item)
  const hosts = unique([
    ...related.flatMap((entry) => internal(entry.source)),
    ...observed.flatMap(({ records }) => records.flatMap((record) => (record.host ? [record.host] : []))),
  ])
  const users = unique(
    observed.flatMap(({ records }) =>
      records.flatMap((record) => [record.user, record.recipient].filter((value) => value !== undefined)),
    ),
  )
  const count = new Map<string, number>()
  for (const { entities } of observed) {
    for (const { type, value } of entities) {
      if (type !== 'port' && type !== 'event') count.set(value, (count.get(value) ?? 0) + 1)
    }
  }
  const sharedIndicators = [...count].filter(([, times]) => times > 1).map(([value]) => value)

  const applicable = (['otherHosts', 'otherRecipients', 'coverage'] as const).filter((id) => facts[id])
  const gaps = gapsOf(applicable, facts)
  const coverage = facts.coverage?.state === 'known' ? facts.coverage.value : null
  const window = item.window.from && item.window.to ? item.window : null
  const limits = [
    ...(window ? [] : ['A janela de tempo consultada não foi informada.']),
    ...(coverage === 'partial' ? ['Os registros consultados cobrem só parte do ambiente ou do período.'] : []),
    ...(coverage === 'none' ? ['Não foi possível consultar registros além do alerta.'] : []),
    ...(coverage === null ? ['A cobertura dos registros não foi avaliada.'] : []),
    'Dispositivos sem coleta de logs não aparecem nesta contagem.',
  ]
  const others = facts.otherHosts?.state === 'known' ? facts.otherHosts.value : null
  const statement =
    others === 'yes'
      ? 'Outros dispositivos se comunicaram com o mesmo destino. O alcance passa do dispositivo do alerta.'
      : others === 'no' && coverage !== null && coverage !== 'none'
        ? 'Nenhum outro dispositivo foi identificado nos registros consultados.'
        : 'O alcance ainda não pode ser afirmado.'
  return { hosts, users, sharedIndicators, window, statement, limits, gaps }
}
