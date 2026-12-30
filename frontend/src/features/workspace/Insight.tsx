import {
  ArrowRight,
  BookOpen,
  CircleAlert,
  CircleCheck,
  GraduationCap,
  Info,
  Lightbulb,
  ListChecks,
  Radar,
  Scale,
  ShieldAlert,
  Siren,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { answerQuiz, goTo } from '../../data/actions'
import { usePreferences } from '../../data/store'
import type { Quiz } from '../../domain/explanations/quizzes'
import type { Evaluation } from '../../domain/investigation-engine/evaluate'
import { ESCALATION_SUGGESTION, IMPACT_LEVEL, SUGGESTION } from '../../domain/labels'
import { getPlaybook } from '../../domain/playbooks/registry'
import type { TemplateId } from '../../domain/query-builder/fields'
import { evidenceCode } from '../../domain/report'
import type { FiredRule, Gap } from '../../domain/rules/classification'
import { sourceTime } from '../../domain/dates'
import type { Advice, Investigation } from '../../domain/types'
import { react } from '../../mascot/mood'
import { Button, Chevron, Collapse } from '../../ui'
import styles from './insight.module.css'

/** Abre a pergunta que o motor aponta. */
export function useOpenQuestion(item: Investigation) {
  const navigate = useNavigate()
  return (questionId: string) => {
    const stage = getPlaybook(item.run.playbookId).stages.find(({ questions }) =>
      questions.some(({ id }) => id === questionId),
    )
    if (!stage) return
    goTo(item.id, { stage: stage.id, questionId })
    navigate(`/investigacoes/${item.id}/guia`)
  }
}

function useOpenQuery(item: Investigation) {
  const navigate = useNavigate()
  return (template: TemplateId) => navigate(`/investigacoes/${item.id}/consultas`, { state: { template } })
}

const codes = (item: Investigation, ids: string[]) =>
  item.evidence.filter(({ id }) => ids.includes(id)).map(({ number }) => evidenceCode(number)).join(', ')

function Rules({ item, title, rules }: { item: Investigation; title: string; rules: FiredRule[] }) {
  if (rules.length === 0) return null
  return (
    <div className={styles.group}>
      <h4>{title}</h4>
      <ul className={styles.list}>
        {rules.map((rule) => (
          <li key={rule.id}>
            <CircleCheck aria-hidden="true" />
            <span>
              {rule.text}{' '}
              <span className={styles.rule}>
                Regra {rule.id}, {rule.evidenceIds.length ? codes(item, rule.evidenceIds) : 'sem evidência vinculada'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Gaps({ item, gaps }: { item: Investigation; gaps: Gap[] }) {
  const open = useOpenQuestion(item)
  if (gaps.length === 0) return null
  return (
    <div className={styles.group}>
      <h4>O que falta saber</h4>
      <ul className={styles.list} data-tone="gap">
        {gaps.map((gap) => (
          <li key={gap.fact}>
            <CircleAlert aria-hidden="true" />
            {gap.questionId ? (
              <button type="button" className={styles.linkButton} onClick={() => open(gap.questionId!)}>
                {gap.text}
              </button>
            ) : (
              gap.text
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Limits({ limits }: { limits: string[] }) {
  const [open, setOpen] = useState(false)
  if (limits.length === 0) return null
  return (
    <div>
      <Button variant="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Info aria-hidden="true" /> O que isto não permite afirmar <Chevron open={open} />
      </Button>
      <Collapse open={open}>
        <ul className={styles.list}>
          {limits.map((limit) => (
            <li key={limit}>
              <Info aria-hidden="true" /> {limit}
            </li>
          ))}
        </ul>
      </Collapse>
    </div>
  )
}

function Contradictions({ item, result }: { item: Investigation; result: Evaluation }) {
  const open = useOpenQuestion(item)
  if (result.contradictions.length === 0) return null
  return (
    <div className={styles.group}>
      <h4>Informações que se contradizem</h4>
      <ul className={styles.list} data-tone="gap">
        {result.contradictions.map((entry) => (
          <li key={entry.id}>
            <CircleAlert aria-hidden="true" />
            <button type="button" className={styles.linkButton} onClick={() => open(entry.questionId)}>
              {entry.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface Props {
  item: Investigation
  result: Evaluation
}

export function ClassificationInsight({ item, result }: Props) {
  const { classification } = result
  return (
    <section className={styles.card} aria-label="Sugestão de classificação">
      <h3 className={styles.suggestion}>
        <Scale aria-hidden="true" /> Sugestão: {SUGGESTION[classification.suggestion]}
      </h3>
      <p>{classification.summary}</p>
      <Rules item={item} title="O que pesou" rules={classification.rules} />
      <Contradictions item={item} result={result} />
      <Gaps item={item} gaps={classification.gaps} />
      <Limits limits={classification.limits} />
    </section>
  )
}

export function EscalationInsight({ item, result }: Props) {
  const { escalation } = result
  return (
    <section className={styles.card} aria-label="Sugestão de escalonamento">
      <h3 className={styles.suggestion}>
        <Siren aria-hidden="true" /> {ESCALATION_SUGGESTION[escalation.suggestion]}
      </h3>
      <p>{escalation.summary}</p>
      <Rules item={item} title="Critérios atingidos" rules={escalation.rules} />
      <Contradictions item={item} result={result} />
      <Gaps item={item} gaps={escalation.gaps} />
      <p className={styles.small}>
        Política: {escalation.policy}. Esta avaliação não depende da classificação.
      </p>
    </section>
  )
}

export function ScopeInsight({ item, result }: Props) {
  const { scope } = result
  return (
    <section className={styles.card} aria-label="Escopo observado">
      <h3>
        <Radar aria-hidden="true" /> Escopo observado até aqui
      </h3>
      <p>{scope.statement}</p>
      <dl className={styles.numbers}>
        <div>
          <dt>Dispositivos</dt>
          <dd>{scope.hosts.join(', ') || 'Nenhum registrado'}</dd>
        </div>
        <div>
          <dt>Usuários</dt>
          <dd>{scope.users.join(', ') || 'Nenhum registrado'}</dd>
        </div>
        <div>
          <dt>Janela consultada</dt>
          <dd>
            {scope.window ? `${sourceTime(scope.window.from)} a ${sourceTime(scope.window.to)}` : 'Não informada'}
          </dd>
        </div>
      </dl>
      <Gaps item={item} gaps={scope.gaps} />
      <Limits limits={scope.limits} />
    </section>
  )
}

export function ImpactInsight({ item, result }: Props) {
  const { impact } = result
  return (
    <section className={styles.card} aria-label="Impacto avaliado">
      <h3>
        <ShieldAlert aria-hidden="true" /> {IMPACT_LEVEL[impact.level]}
      </h3>
      <p>{impact.statement}</p>
      <Rules item={item} title="O que pesou" rules={impact.rules} />
      <Gaps item={item} gaps={impact.gaps} />
    </section>
  )
}

/** Orientação ligada à resposta que acabou de ser dada. */
export function AdviceCard({ item, advice }: { item: Investigation; advice: Advice }) {
  const openQuery = useOpenQuery(item)
  return (
    <section className={styles.card} aria-label="Orientação">
      <h3>
        <Lightbulb aria-hidden="true" /> O que isso significa
      </h3>
      <p>{advice.explain}</p>
      {advice.actions && (
        <div className={styles.group}>
          <h4>Próximos passos sugeridos</h4>
          <ul className={styles.list}>
            {advice.actions.map((action) => (
              <li key={action.text}>
                <ArrowRight aria-hidden="true" />
                {action.template ? (
                  <button type="button" className={styles.linkButton} onClick={() => openQuery(action.template!)}>
                    {action.text}
                  </button>
                ) : (
                  action.text
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Recomendações de todas as respostas do caso, sem as consultas já executadas. */
export function NextSteps({ item, result }: Props) {
  const openQuery = useOpenQuery(item)
  const open = useOpenQuestion(item)
  const hypotheses = item.evidence.filter(({ kind, verification }) => kind === 'hypothesis' && verification === 'unverified')
  const actions = result.actions.slice(0, 3)
  if (actions.length + hypotheses.length + result.contradictions.length === 0) return null
  return (
    <section className={styles.card} aria-label="Próximos passos">
      <h3>
        <ListChecks aria-hidden="true" /> Próximos passos sugeridos
      </h3>
      <Contradictions item={item} result={result} />
      <ul className={styles.list}>
        {actions.map((action) => (
          <li key={action.id}>
            <ArrowRight aria-hidden="true" />
            <span>
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => (action.template ? openQuery(action.template) : open(action.questionId))}
              >
                {action.text}
              </button>{' '}
              <span className={styles.rule}>por causa de: {action.because}</span>
            </span>
          </li>
        ))}
        {hypotheses.map((entry) => (
          <li key={entry.id}>
            <Lightbulb aria-hidden="true" />
            <span>
              Testar a hipótese {evidenceCode(entry.number)}: {entry.title}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Pergunta de raciocínio. Fica visualmente separada das perguntas do caso. */
export function QuizCard(props: { item: Investigation; quiz: Quiz; onSkip: () => void }) {
  const { item, quiz } = props
  const chosen = item.quiz[quiz.id]
  const right = chosen === quiz.correct
  return (
    <section className={`${styles.card} ${styles.lavender}`} aria-label="Pergunta de aprendizado">
      <h3>
        <GraduationCap aria-hidden="true" /> {quiz.question}
      </h3>
      <p className={styles.small} style={{ color: 'inherit' }}>
        Pergunta de aprendizado. A resposta não entra no caso.
      </p>
      <div className={styles.options}>
        {quiz.options.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={chosen !== undefined}
            data-chosen={option.value === chosen}
            data-correct={chosen !== undefined && option.value === quiz.correct}
            onClick={() => {
              answerQuiz(item.id, quiz.id, option.value)
              react(option.value === quiz.correct ? 'success' : 'thinking')
            }}
          >
            <span>
              {chosen !== undefined && option.value === quiz.correct && <CircleCheck aria-hidden="true" />}
              {option.label}
              {option.value === chosen && <span className="sr-only"> (sua escolha)</span>}
            </span>
            {chosen !== undefined && <small>{option.why}</small>}
          </button>
        ))}
      </div>
      <div className={styles.actionsRow}>
        {chosen === undefined ? (
          <Button variant="quiet" onClick={props.onSkip}>
            Pular
          </Button>
        ) : (
          <p role="status">
            {right
              ? 'Isso mesmo. Veja também por que as outras não respondem diretamente.'
              : 'Quase. Compare a explicação da sua escolha com a opção marcada. Guardamos este conceito para você rever.'}
          </p>
        )}
      </div>
    </section>
  )
}

export function ConceptNote({ text }: { text: string }) {
  const { learning } = usePreferences()
  if (!learning) return null
  return (
    <p className={`${styles.card} ${styles.lavender}`}>
      <BookOpen aria-hidden="true" size={17} style={{ verticalAlign: '-3px', marginRight: 8 }} />
      {text}
    </p>
  )
}
