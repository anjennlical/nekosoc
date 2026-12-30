import { Check, CircleDashed, ShieldPlus, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { editEntity, reviewEntities } from '../../data/actions'
import { usePreferences } from '../../data/store'
import type { EntityAnalysis } from '../../domain/entities/analyze'
import { caseEntities, type CaseEntity } from '../../domain/entities/catalog'
import { INDICATOR_TYPE, VERIFICATION } from '../../domain/labels'
import { evidenceCode } from '../../domain/report'
import { matches, refang, visible } from '../../domain/text'
import type { IndicatorType, Investigation, RelatedEntity, Verification } from '../../domain/types'
import { Button, Chevron, Collapse, Empty, Field, Options, SearchField, Segmented, Tag, ui } from '../../ui'
import { ReputationTag } from '../../ui/tags'
import styles from './insight.module.css'

const PAGE = 60
type Filter = 'suggested' | 'accepted' | 'dismissed' | 'all'
const FILTER: Record<Filter, string> = { suggested: 'A revisar', accepted: 'No caso', dismissed: 'Descartadas', all: 'Todas' }

export function EntityList({ item, onReputation }: { item: Investigation; onReputation: (value: string) => void }) {
  const entities = caseEntities(item)
  const count = (status: Filter) => entities.filter(({ saved }) => status === 'all' || (saved?.status ?? 'accepted') === status).length
  const [filter, setFilter] = useState<Filter>(count('suggested') > 0 ? 'suggested' : 'all')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  if (entities.length === 0) {
    return (
      <Empty mood="searching" title="Nenhuma entidade reconhecida">
        IPs, domínios, contas e hashes das evidências aparecem aqui, com o que cada um permite concluir.
      </Empty>
    )
  }
  const found = entities.filter(
    ({ saved, value, label }) =>
      (filter === 'all' || (saved?.status ?? 'accepted') === filter) && matches(refang(query), value, label, saved?.notes ?? ''),
  )
  const waiting = found.flatMap(({ saved }) => (saved?.status === 'suggested' ? [saved.id] : []))
  return (
    <div className={styles.stack}>
      <p className="muted">
        Reconhecidas pelo formato. Fazer parte do caso não torna uma entidade maliciosa: a ameaça vem da reputação que
        você registra.
      </p>
      <div className={styles.toolbar}>
        <Segmented
          label="Situação da revisão"
          value={filter}
          onChange={setFilter}
          options={(Object.keys(FILTER) as Filter[]).map((value) => ({ value, label: `${FILTER[value]} (${count(value)})` }))}
        />
        <SearchField label="Pesquisar entidades" value={query} onChange={(event) => setQuery(event.target.value)} />
        {waiting.length > 1 && (
          <span className={styles.bulk}>
            <Button variant="quiet" onClick={() => reviewEntities(item.id, waiting, 'accepted')}>Incluir as {waiting.length}</Button>
            <Button variant="quiet" onClick={() => reviewEntities(item.id, waiting, 'dismissed')}>Descartar as {waiting.length}</Button>
          </span>
        )}
      </div>
      {found.length === 0 && <p className="muted">{filter === 'suggested' && !query ? 'Tudo revisado.' : 'Nada com esse filtro.'}</p>}
      <ul className={styles.entities}>
        {found.slice(0, shown).map((entity) => (
          <EntityItem key={entity.key} item={item} entity={entity} onReputation={onReputation} />
        ))}
      </ul>
      {found.length > shown && <Button variant="quiet" onClick={() => setShown(shown + PAGE)}>Mostrar mais entidades</Button>}
    </div>
  )
}

const STATUS: Record<RelatedEntity['status'], [string, typeof Check]> = {
  suggested: ['A revisar', CircleDashed],
  accepted: ['No caso', Check],
  dismissed: ['Descartada', X],
}

function EntityItem({ item, entity, onReputation }: { item: Investigation; entity: CaseEntity; onReputation: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const { saved } = entity
  const [label, Icon] = STATUS[saved?.status ?? 'accepted']
  const codes = new Map(item.evidence.map(({ id, number }) => [id, evidenceCode(number)]))
  const set = (status: RelatedEntity['status']) => saved && reviewEntities(item.id, [saved.id], saved.status === status ? 'suggested' : status)
  return (
    <li data-status={saved?.status}>
      <div className={styles.entityRow}>
        <button type="button" className={styles.entityHead} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="mono">{visible(entity.value)}</span>
          <Tag>{entity.label}</Tag>
          {entity.threat && <Tag tone="rose"><TriangleAlert aria-hidden="true" /> Indicador de ameaça</Tag>}
          {entity.indicator && <ReputationTag value={entity.indicator.reputation} />}
          <Chevron open={open} />
        </button>
        {saved ? (
          <span className={styles.entityActions} role="group" aria-label={`Revisar ${entity.value}`}>
            <Button variant="quiet" aria-pressed={saved.status === 'accepted'} onClick={() => set('accepted')}>
              <Check aria-hidden="true" /> {saved.status === 'accepted' ? 'No caso' : 'Incluir'}
            </Button>
            <Button variant="quiet" aria-pressed={saved.status === 'dismissed'} onClick={() => set('dismissed')}>
              <X aria-hidden="true" /> {saved.status === 'dismissed' ? 'Descartada' : 'Descartar'}
            </Button>
          </span>
        ) : (
          <Tag><Icon aria-hidden="true" /> {label}</Tag>
        )}
      </div>
      <Collapse open={open}>
        <div className={styles.entityBody}>
          <EntityNotes item={item} analysis={entity} />
          {saved && saved.appearances.length > 0 && (
            <div className={ui.tableScroll}>
              <table className={ui.table}>
                <thead>
                  <tr><th>Evidência</th><th>Campo</th><th>Como aparece</th></tr>
                </thead>
                <tbody>
                  {saved.appearances.slice(0, 12).map((entry, index) => (
                    <tr key={index}>
                      <td className="mono">{codes.get(entry.evidenceId)}</td>
                      <td>{entry.field}</td>
                      <td className="mono" style={{ overflowWrap: 'anywhere' }}>{visible(entry.original)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {saved && saved.appearances.length > 12 && <p className="muted">Aparece {saved.appearances.length} vezes. Mostrando 12.</p>}
          <dl className={styles.numbers}>
            {entity.indicator && (
              <div>
                <dt>Origem da reputação</dt>
                <dd>{entity.indicator.source || 'Não informada'}</dd>
              </div>
            )}
            {entity.related.length > 0 && (
              <div>
                <dt>No mesmo registro</dt>
                <dd className="mono">{entity.related.slice(0, 6).map(visible).join(', ')}</dd>
              </div>
            )}
          </dl>
          {saved && (
            <div className={styles.entityForm}>
              <Field label="Verificação">
                {(control) => (
                  <select {...control} value={saved.verification} onChange={(event) => editEntity(item.id, saved.id, { verification: event.target.value as Verification })}>
                    <Options labels={VERIFICATION} />
                  </select>
                )}
              </Field>
              <Field label="Observações">
                {(control) => <input {...control} value={saved.notes} onChange={(event) => editEntity(item.id, saved.id, { notes: event.target.value })} />}
              </Field>
            </div>
          )}
          {!entity.indicator && (entity.type as IndicatorType) in INDICATOR_TYPE && (
            <Button onClick={() => onReputation(entity.value)}>
              <ShieldPlus aria-hidden="true" /> Registrar reputação
            </Button>
          )}
        </div>
      </Collapse>
    </li>
  )
}

/** Contexto, limites e como investigar. Os limites ficam visíveis no modo aprendizado. */
export function EntityNotes({ item, analysis }: { item: Investigation; analysis: EntityAnalysis }) {
  const { learning } = usePreferences()
  const navigate = useNavigate()
  return (
    <div className={styles.small}>
      <p>{analysis.context}</p>
      {learning && analysis.limits.map((limit) => <p key={limit}>{limit}</p>)}
      <ul className={styles.list}>
        {analysis.methods.map((method) => (
          <li key={method.text}>
            {method.template ? (
              <button
                type="button"
                className={styles.linkButton}
                onClick={() =>
                  navigate(`/investigacoes/${item.id}/consultas`, {
                    state: { template: method.template, value: analysis.value },
                  })
                }
              >
                {method.text}
              </button>
            ) : (
              method.text
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
