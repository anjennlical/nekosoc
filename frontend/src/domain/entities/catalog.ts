import type { Indicator, Investigation, RelatedEntity } from '../types'
import { analyzeAs, type EntityAnalysis } from './analyze'
import { extract, isObservation } from './extract'
import { entityKey } from './sync'

export interface CaseEntity extends EntityAnalysis {
  key: string
  evidenceIds: string[]
  indicator: Indicator | null
  /** Registro salvo, com a sua revisão. null para o que só existe como indicador. */
  saved: RelatedEntity | null
  /** Só é ameaça quando a reputação registrada diz isso. Aparecer no caso não basta. */
  threat: boolean
  /** Valores que aparecem no mesmo registro. */
  related: string[]
}

/** Reúne as entidades das evidências e dos indicadores. A reputação fica no indicador, com a origem. */
export function caseEntities(item: Investigation): CaseEntity[] {
  const found = new Map<string, CaseEntity>()
  const saved = new Map(item.entities.map((entity) => [entityKey(entity), entity]))
  const add = (type: CaseEntity['type'], value: string) => {
    const analysis = analyzeAs(type, value)
    const key = entityKey(analysis)
    const known = found.get(key)
    if (known) return known
    const entity: CaseEntity = {
      ...analysis, key, evidenceIds: [], indicator: null, saved: saved.get(key) ?? null, threat: false, related: [],
    }
    found.set(key, entity)
    return entity
  }
  for (const evidence of item.evidence.filter(isObservation)) {
    const group = extract(evidence).entities.map(({ type, value }) => add(type, value))
    for (const entity of group) {
      if (!entity.evidenceIds.includes(evidence.id)) entity.evidenceIds.push(evidence.id)
      // Em um log grande, listar todos os vizinhos de cada valor não ajuda ninguém.
      for (const other of group.length > 60 ? [] : group) {
        if (other !== entity && !entity.related.includes(other.value)) entity.related.push(other.value)
      }
    }
  }
  for (const entity of item.entities) add(entity.type, entity.value)
  for (const indicator of item.indicators) {
    const entity = add(indicator.type, indicator.value)
    entity.indicator = indicator
    entity.threat = indicator.reputation === 'malicious' || indicator.reputation === 'suspicious'
  }
  return [...found.values()]
}
