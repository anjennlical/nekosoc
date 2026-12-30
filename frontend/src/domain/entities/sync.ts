import { FIELD_LABEL, type LogicalField } from '../query-builder/fields'
import type { Appearance, Evidence, Investigation, RelatedEntity } from '../types'
import { analyzeAs } from './analyze'
import { extract, isObservation } from './extract'

export const entityKey = (entity: { type: string; value: string }) => `${entity.type}:${entity.value}`

const FIELD_NAME: Record<string, string> = { texto: 'Texto do registro', url: 'URL', email: 'E-mail' }
export const fieldName = (field: string) => FIELD_LABEL[field as LogicalField] ?? FIELD_NAME[field] ?? field

/** Entidades de uma evidência, cada uma com o campo e o texto de origem. */
export function entitiesIn(evidence: Evidence): (Omit<RelatedEntity, 'id' | 'status' | 'verification' | 'notes'>)[] {
  return extract(evidence).entities.map((found) => {
    const analysis = analyzeAs(found.type, found.value)
    const appearance: Appearance = {
      evidenceId: evidence.id,
      field: fieldName(found.field ?? ''),
      original: found.original ?? found.value,
    }
    return {
      type: analysis.type,
      original: appearance.original,
      value: analysis.value,
      context: analysis.label,
      appearances: [appearance],
    }
  })
}

/**
 * Atualiza a lista de entidades depois de uma mudança nas evidências. O que você decidiu ou anotou é
 * mantido. Uma sugestão sem uso some quando a evidência que a originou é excluída.
 */
export function syncEntities(item: Investigation, newId: () => string): RelatedEntity[] {
  const found = new Map<string, RelatedEntity>()
  for (const evidence of item.evidence.filter(isObservation)) {
    for (const entity of entitiesIn(evidence)) {
      const key = entityKey(entity)
      const known = found.get(key)
      if (known) known.appearances.push(...entity.appearances)
      else found.set(key, { ...entity, id: '', status: 'suggested', verification: 'unverified', notes: '' })
    }
  }
  const kept = item.entities.flatMap((entity) => {
    const key = entityKey(entity)
    const fresh = found.get(key)
    found.delete(key)
    if (!fresh && entity.status === 'suggested' && !entity.notes) return []
    return [{ ...entity, appearances: fresh?.appearances ?? [] }]
  })
  return [...kept, ...[...found.values()].map((entity) => ({ ...entity, id: newId() }))]
}

/** Visita cada lista que cita evidências, para manter as referências íntegras. */
export function eachReference(
  item: Investigation,
  visit: (key: string, ids: string[], set: (ids: string[]) => void) => void,
) {
  for (const [id, answer] of Object.entries(item.run.answers)) {
    if (answer.evidenceIds) visit(`answer:${id}`, answer.evidenceIds, (ids) => void (answer.evidenceIds = ids))
  }
  for (const event of item.timeline) visit(`event:${event.id}`, event.evidenceIds, (ids) => void (event.evidenceIds = ids))
  for (const link of item.links) visit(`link:${link.id}`, link.evidenceIds, (ids) => void (link.evidenceIds = ids))
  for (const query of item.queries) {
    visit(`query:${query.id}`, query.evidenceId ? [query.evidenceId] : [], (ids) => void (query.evidenceId = ids[0] ?? null))
  }
  visit('report', item.report.evidenceIds, (ids) => void (item.report.evidenceIds = ids))
  for (const { id, body } of item.evidence) {
    if (body.format === 'records') {
      for (const row of body.dataset.rows) visit(`row:${id}:${row.id}`, row.links, (ids) => void (row.links = ids))
    } else if (body.format === 'network') {
      body.records.forEach((record, index) => {
        if (record.links) visit(`row:${id}:${index}`, record.links, (ids) => void (record.links = ids))
      })
    }
  }
}

/** Tira citações a evidências que não existem mais. */
export function pruneReferences(item: Investigation) {
  const known = new Set(item.evidence.map(({ id }) => id))
  eachReference(item, (_key, ids, set) => {
    if (ids.some((id) => !known.has(id))) set(ids.filter((id) => known.has(id)))
  })
}

/** Devolve as citações de uma evidência restaurada, sem desfazer o que mudou nesse meio-tempo. */
export function restoreReferences(before: Investigation, item: Investigation, evidenceId: string) {
  const cited = new Set<string>()
  eachReference(before, (key, ids) => void (ids.includes(evidenceId) && cited.add(key)))
  eachReference(item, (key, ids, set) => {
    if (cited.has(key) && !ids.includes(evidenceId)) set([...ids, evidenceId])
  })
}
