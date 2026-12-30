import { useNavigate } from 'react-router-dom'
import { getPlaybook } from '../../domain/playbooks/registry'
import { evidenceCode } from '../../domain/report'
import { TEMPLATE_VERSION } from '../../domain/reports/phrases'
import type { SectionState } from '../../domain/reports/state'
import { visible } from '../../domain/text'
import type { Investigation, TraceRef } from '../../domain/types'
import { useOpenQuestion } from '../workspace/Insight'
import insight from '../workspace/insight.module.css'
import styles from './report.module.css'

const FIELD: Record<string, string> = {
  alertId: 'Código do alerta', title: 'Título do caso', category: 'Categoria', severity: 'Severidade', alertSource: 'Origem do alerta',
  summary: 'Resumo do alerta', eventTime: 'Horário da atividade', detectedAt: 'Horário da detecção', window: 'Período consultado', timezone: 'Fuso das fontes',
}

/** Cada trecho automático com o template e as informações que o sustentam. */
export function Trace({ item, section }: { item: Investigation; section: SectionState }) {
  const { trace, templateVersion } = section.automatic
  if (trace.length === 0) {
    return <p className={styles.panel}>Ainda não há dados no caso para compor esta seção.</p>
  }
  return (
    <div className={styles.panel}>
      {section.manual && <p className="muted">O texto acima é seu. Estas são as origens da versão automática.</p>}
      <ul className={styles.trace}>
        {trace.map((entry, index) => (
          <li key={index}>
            <p>{entry.text}</p>
            <div>
              <span className={insight.rule}>Template {entry.template}</span>
              {entry.refs.filter(({ kind }) => kind !== 'rule').map((ref) => <Ref key={`${ref.kind}${ref.id}`} item={item} entry={ref} />)}
            </div>
          </li>
        ))}
      </ul>
      <p className={insight.rule}>Textos versão {templateVersion}{templateVersion !== TEMPLATE_VERSION && ` (atual: ${TEMPLATE_VERSION})`}</p>
    </div>
  )
}

function Ref({ item, entry }: { item: Investigation; entry: TraceRef }) {
  const navigate = useNavigate()
  const openQuestion = useOpenQuestion(item)
  const go = (tab: string, view?: string) => navigate(`/investigacoes/${item.id}${tab && `/${tab}`}`, { state: view ? { view } : null })
  const target = ((): [string, (() => void) | null] => {
    switch (entry.kind) {
      case 'evidence': {
        const evidence = item.evidence.find(({ id }) => id === entry.id)
        return [evidence ? `${evidenceCode(evidence.number)} ${evidence.title}` : 'Evidência excluída', evidence ? () => go('evidencias') : null]
      }
      case 'answer': {
        const question = getPlaybook(item.run.playbookId).stages.flatMap(({ questions }) => questions).find(({ id }) => id === entry.id)
        return [question ? `Resposta: ${question.title}` : 'Resposta do playbook', question ? () => openQuestion(entry.id) : null]
      }
      case 'indicator':
        return [`Indicador: ${visible(item.indicators.find(({ id }) => id === entry.id)?.value ?? 'excluído')}`, () => go('indicadores')]
      case 'entity':
        return [`Entidade: ${visible(item.entities.find(({ id }) => id === entry.id)?.value ?? '')}`, () => go('indicadores', 'entities')]
      case 'query':
        return ['Consulta registrada', () => go('consultas')]
      case 'event':
        return ['Evento da linha do tempo', () => go('linha-do-tempo')]
      case 'field':
        return [FIELD[entry.id] ?? 'Dado do caso', () => go('')]
      case 'decision':
        return [entry.id === 'escalation' ? 'Sua decisão de escalonamento' : 'Sua decisão', null]
      default:
        return ['Ação registrada por você', null]
    }
  })()
  const [label, open] = target
  return open ? <button type="button" className={insight.linkButton} onClick={open}>{label}</button> : <span>{label}</span>
}
