import { extract, isObservation, sameValue } from '../entities/extract'
import { parseIp } from '../entities/ip'
import type { Evidence, Investigation, StageId } from '../types'
import type { FactId, Facts } from './facts'

export interface Contradiction {
  id: string
  text: string
  stage: StageId
  questionId: string
  facts: FactId[]
  evidenceIds: string[]
}

/** Só reconhece palavras conhecidas. Uma ação estranha fica sem interpretação. */
export function readAction(text = ''): 'allowed' | 'blocked' | null {
  const word = text.trim().toLowerCase()
  if (/^(allow(ed)?|permit(ted)?|permitid[oa]|accept(ed)?|pass(ed)?)$/.test(word)) return 'allowed'
  if (/^(block(ed)?|bloquead[oa]|den(y|ied)|negad[oa]|drop(ped)?|reject(ed)?)$/.test(word)) return 'blocked'
  return null
}

export interface Connection {
  evidenceId: string
  source: string
  destination: string
  url: string
  action: 'allowed' | 'blocked' | null
}

export const connections = (evidence: Evidence[]): Connection[] =>
  evidence.filter(isObservation).flatMap((entry) =>
    extract(entry)
      .records.filter((record) => record.sourceIp && (record.destinationIp || record.url))
      .map((record) => ({
        evidenceId: entry.id,
        source: record.sourceIp!,
        destination: record.destinationIp ?? '',
        url: record.url ?? '',
        action: readAction(record.action),
      })),
  )

const answerText = (item: Investigation, id: string) => {
  const value = item.run.answers[id]?.value
  return typeof value === 'string' ? value : ''
}

/** Conexões do mesmo destino ou URL do caso. Sem destino informado, considera todas. */
export function relatedConnections(item: Investigation): Connection[] {
  const destination = answerText(item, 'entities.destination')
  const url = answerText(item, 'indicators.url')
  const list = connections(item.evidence)
  if (!destination && !url) return list
  return list.filter(
    (entry) => sameValue(entry.destination, destination) || sameValue(entry.url, url),
  )
}

const unique = (list: string[]) => [...new Set(list)]
const known = (facts: Facts, id: FactId, ...values: string[]) =>
  facts[id]?.state === 'known' && values.includes(facts[id].value)

/** Compara o que foi respondido com o que as evidências registradas mostram. */
export function findContradictions(item: Investigation, facts: Facts): Contradiction[] {
  const found: Contradiction[] = []
  const add = (id: string, fact: FactId, stage: StageId, text: string, evidenceIds: string[] = []) =>
    found.push({
      id,
      text,
      stage,
      questionId: facts[fact]!.questionId,
      facts: [fact],
      evidenceIds: unique(evidenceIds),
    })
  const related = relatedConnections(item)
  const allowed = related.filter((entry) => entry.action === 'allowed')
  const blocked = related.filter((entry) => entry.action === 'blocked')

  if (known(facts, 'action', 'blocked') && allowed.length > 0) {
    add('action-allowed', 'action', 'triage', 'A resposta diz que o firewall bloqueou, mas há uma conexão permitida nas evidências.', allowed.map((entry) => entry.evidenceId))
  }
  if (known(facts, 'action', 'allowed') && blocked.length > 0 && allowed.length === 0) {
    add('action-blocked', 'action', 'triage', 'A resposta diz que o firewall permitiu, mas as evidências só mostram bloqueio.', blocked.map((entry) => entry.evidenceId))
  }
  if (known(facts, 'allowedOther', 'no') && allowed.length > 0) {
    add('other-allowed', 'allowedOther', 'impact', 'A resposta diz que nenhuma conexão passou, mas há uma conexão permitida nas evidências.', allowed.map((entry) => entry.evidenceId))
  }
  const sources = unique(related.map((entry) => parseIp(entry.source)?.value ?? entry.source))
  if (known(facts, 'otherHosts', 'no') && sources.length > 1) {
    add('other-hosts', 'otherHosts', 'scope', `A resposta diz que não há outros dispositivos, mas as evidências mostram ${sources.length} origens para o mesmo destino.`, related.map((entry) => entry.evidenceId))
  }
  const source = parseIp(answerText(item, 'entities.source'))
  if (source && known(facts, 'sourcePrivate', 'yes') && source.range === 'public') {
    add('source-range', 'sourcePrivate', 'entities', `A resposta diz que a origem é privada, mas ${source.value} é um endereço público.`)
  }
  if (source && known(facts, 'sourcePrivate', 'no') && source.range === 'private') {
    add('source-range', 'sourcePrivate', 'entities', `A resposta diz que a origem não é privada, mas ${source.value} pertence a uma faixa privada.`)
  }
  if (
    known(facts, 'reputation', 'none') &&
    item.indicators.some((indicator) => indicator.reputation === 'malicious')
  ) {
    add('reputation', 'reputation', 'indicators', 'A resposta diz que não há detecção, mas um indicador do caso está marcado como malicioso.')
  }
  return found
}
