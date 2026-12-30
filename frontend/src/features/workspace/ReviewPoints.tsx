import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { Evaluation } from '../../domain/investigation-engine/evaluate'
import { reviewCase, type ReviewContext, type ReviewPoint } from '../../domain/investigation-engine/review'
import { IMPACT_LEVEL } from '../../domain/labels'
import type { Investigation } from '../../domain/types'
import { useOpenQuestion } from './Insight'
import { Tag } from '../../ui'
import styles from './insight.module.css'

/** Panorama do caso e o que ainda pede atenção. Cada item leva ao lugar certo. */
export function ReviewPoints(props: {
  item: Investigation
  result: Evaluation
  context?: ReviewContext
  onField?: (field: Extract<ReviewPoint['target'], { field: unknown }>['field']) => void
}) {
  const { item, result } = props
  const navigate = useNavigate()
  const openQuestion = useOpenQuestion(item)
  const points = reviewCase(item, result, props.context)

  function open({ target }: ReviewPoint) {
    if ('questionId' in target) return openQuestion(target.questionId)
    if ('field' in target && props.onField) return props.onField(target.field)
    navigate(`/investigacoes/${item.id}/${'tab' in target ? target.tab : 'relatorio'}`, {
      state: 'tab' in target && target.view ? { view: target.view } : null,
    })
  }

  const groups = [
    { level: 'warning', title: 'Rever antes de concluir', Icon: TriangleAlert },
    { level: 'missing', title: 'Informações que faltam', Icon: CircleAlert },
  ] as const
  const containment = result.facts.containment?.state === 'known' ? result.facts.containment.label : 'Não avaliada'

  return (
    <div className={styles.stack}>
      <section className={styles.card} aria-label="Panorama do caso">
        <h3>O que o caso mostra até aqui</h3>
        <p>{item.summary || 'O resumo do alerta ainda está vazio.'}</p>
        <dl className={styles.numbers}>
          <div>
            <dt>Evidências</dt>
            <dd>{item.evidence.length}</dd>
          </div>
          <div>
            <dt>Dispositivos observados</dt>
            <dd>{result.scope.hosts.length}</dd>
          </div>
          <div>
            <dt>Impacto</dt>
            <dd>{IMPACT_LEVEL[result.impact.level]}</dd>
          </div>
          <div>
            <dt>Contenção</dt>
            <dd>{containment}</dd>
          </div>
        </dl>
        <p className={styles.small}>{result.scope.statement}</p>
      </section>
      {points.length === 0 && (
        <p className={styles.card}>
          <CircleCheck aria-hidden="true" size={18} style={{ verticalAlign: '-4px' }} /> Nenhum ponto em aberto.
        </p>
      )}
      {groups.map(({ level, title, Icon }) => {
        const list = points.filter((point) => point.level === level)
        if (list.length === 0) return null
        return (
          <section key={level} aria-label={title}>
            <h3>
              {title} ({list.length})
            </h3>
            <ul className={styles.list} data-tone="gap">
              {list.map((point) => (
                <li key={point.id}>
                  <Icon aria-hidden="true" />
                  <button type="button" className={styles.linkButton} onClick={() => open(point)}>
                    {point.text}
                  </button>
                  {point.blocking && <Tag tone="amber">Impede finalizar</Tag>}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
