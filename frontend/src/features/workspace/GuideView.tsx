import { ArrowLeft, ArrowRight, CircleHelp, MessageSquarePlus, Paperclip, Plus } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { advance, answerQuestion, decide, goTo } from '../../data/actions'
import { usePreferences } from '../../data/store'
import { mentor } from '../../data/mentor'
import { isTraining } from '../onboarding/scenario'
import { analyzeAs } from '../../domain/entities/analyze'
import { isObservation } from '../../domain/entities/extract'
import { getQuiz } from '../../domain/explanations/quizzes'
import { adviceFor, evaluate, type Evaluation } from '../../domain/investigation-engine/evaluate'
import {
  currentPosition,
  getAnswer,
  isAnswered,
  previousPosition,
  visibleQuestions,
} from '../../domain/investigation-engine/flow'
import { CLASSIFICATION, ESCALATION } from '../../domain/labels'
import { getPlaybook, getStage } from '../../domain/playbooks/registry'
import type { QueryParam } from '../../domain/query-builder/spl'
import { candidates } from '../../domain/query-builder/suggest'
import { evidenceCode } from '../../domain/report'
import type { Answer, Investigation, Question } from '../../domain/types'
import { validateValue } from '../../domain/validators/params'
import { Button, Chevron, Collapse, ui } from '../../ui'
import { KindTag } from '../../ui/tags'
import { notify } from '../../ui/toasts'
import { IndicatorForm, IndicatorList } from '../indicators/Indicators'
import { EntityNotes } from './Entities'
import {
  AdviceCard,
  ClassificationInsight,
  ConceptNote,
  EscalationInsight,
  ImpactInsight,
  QuizCard,
  ScopeInsight,
} from './Insight'
import { STAGE_ICON } from './PlaybookPanel'
import { RelationList } from './Relations'
import { ReviewPoints } from './ReviewPoints'
import styles from './guide.module.css'
import insight from './insight.module.css'

/** Uma pergunta por vez, no centro da tela. O caminho vem do motor. */
export function GuideView({ item }: { item: Investigation }) {
  const navigate = useNavigate()
  const result = useMemo(() => evaluate(item), [item])
  const playbook = getPlaybook(item.run.playbookId)
  const position = currentPosition(item)
  const stage = getStage(playbook, position.stage)
  const questions = visibleQuestions(item, stage.id, result.facts)
  const question = questions.find(({ id }) => id === position.questionId) ?? questions[0]
  const index = questions.indexOf(question)
  const Icon = STAGE_ICON[stage.id]
  const previous = previousPosition(item)
  const closed = item.status === 'closed'

  if (item.mode === 'free') return <Navigate to={`/investigacoes/${item.id}`} replace />

  function next() {
    const { finishedStage, ended } = advance(item.id)
    if (finishedStage === 'insufficient') {
      notify(`${stage.short}: ficou sinalizada por falta de informação.`, { tone: 'info' })
    } else if (finishedStage === 'partial') {
      notify(`${stage.short}: ainda há perguntas sem resposta.`, { tone: 'info' })
    } else if (finishedStage === 'done') notify(`${stage.short}: etapa concluída.`)
    if (ended) navigate(`/investigacoes/${item.id}/relatorio`)
  }

  return (
    <section className={styles.guide} data-tour="guide" aria-labelledby="question-title">
      <header>
        <span className={styles.stageName}>
          <Icon aria-hidden="true" /> {stage.title}
        </span>
        <span className="muted">
          Etapa {playbook.stages.indexOf(stage) + 1} de {playbook.stages.length}
        </span>
        <ol className={styles.steps} aria-label={`Pergunta ${index + 1} de ${questions.length}`}>
          {questions.map((entry, number) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-label={`Pergunta ${number + 1}`}
                aria-current={entry === question ? 'step' : undefined}
                data-answered={isAnswered(item, entry)}
                onClick={() => goTo(item.id, { stage: stage.id, questionId: entry.id })}
              />
            </li>
          ))}
        </ol>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={question.id}
          className={styles.question}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={{ duration: 0.18 }}
        >
          <h2 id="question-title">{question.title}</h2>
          {question.help && <p className="muted">{question.help}</p>}
          <fieldset disabled={closed} className={styles.body}>
            <legend className="sr-only">Resposta</legend>
            <QuestionControl item={item} question={question} result={result} />
            <Extras item={item} question={question} />
          </fieldset>
          <Guidance key={question.id} item={item} question={question} />
          {stage.id === 'scope' && index === questions.length - 1 && <ScopeInsight item={item} result={result} />}
          {stage.id === 'impact' && index === questions.length - 1 && <ImpactInsight item={item} result={result} />}
        </motion.div>
      </AnimatePresence>

      <footer>
        <Button disabled={!previous} onClick={() => previous && goTo(item.id, previous)}>
          <ArrowLeft aria-hidden="true" /> Voltar
        </Button>
        <Button variant="primary" onClick={next}>
          {index < questions.length - 1
            ? 'Próxima pergunta'
            : stage.id === 'report'
              ? 'Ir para o relatório'
              : `Concluir ${stage.short.toLowerCase()}`}
          <ArrowRight aria-hidden="true" />
        </Button>
      </footer>
    </section>
  )
}

/** Primeiro a pergunta de raciocínio, depois a orientação. Pular é sempre possível. */
function Guidance({ item, question }: { item: Investigation; question: Question }) {
  const { learning } = usePreferences()
  const quiz = question.quiz ? getQuiz(question.quiz) : undefined
  // Um conceito já respondido neste caso não volta a aparecer.
  const [fresh, setFresh] = useState(quiz !== undefined && item.quiz[quiz.id] === undefined)
  const ready = question.type === 'relations' || isAnswered(item, question)
  const advice = adviceFor(item, question)
  const showQuiz = learning && fresh && ready && quiz !== undefined && item.status !== 'closed'
  const waiting = showQuiz && item.quiz[quiz.id] === undefined
  return (
    <>
      {showQuiz && <QuizCard item={item} quiz={quiz} onSkip={() => setFresh(false)} />}
      {advice && !waiting && <AdviceCard item={item} advice={advice} />}
    </>
  )
}

function QuestionControl({ item, question, result }: { item: Investigation; question: Question; result: Evaluation }) {
  const answer = getAnswer(item, question)
  const set = (value: Answer['value']) => answerQuestion(item.id, question, { value })
  const text = typeof answer?.value === 'string' && !answer.state ? answer.value : ''

  switch (question.type) {
    case 'choice':
      return <Choices label={question.title} options={question.options} value={text} onChange={set} />
    case 'value':
      return <ValueInput item={item} question={question} value={text} onChange={set} />
    case 'text':
    case 'notes':
      return (
        <textarea
          className={ui.input}
          aria-label={question.title}
          rows={question.type === 'notes' ? 5 : 3}
          placeholder={question.placeholder}
          value={text}
          onChange={(event) => set(event.target.value)}
        />
      )
    case 'indicators':
      return <IndicatorQuestion item={item} />
    case 'relations':
      return <RelationList item={item} />
    case 'classification':
      return (
        <div className={insight.stack}>
          <ClassificationInsight item={item} result={result} />
          <Choices
            label={question.title}
            options={Object.entries(CLASSIFICATION).map(([value, label]) => ({ value, label }))}
            value={item.report.classification}
            onChange={(value) => decide(item.id, { classification: value as keyof typeof CLASSIFICATION })}
          />
        </div>
      )
    case 'escalation':
      return (
        <div className={insight.stack}>
          <EscalationInsight item={item} result={result} />
          <Choices
            label={question.title}
            options={Object.entries(ESCALATION).map(([value, label]) => ({ value, label }))}
            value={item.report.escalation}
            onChange={(value) => decide(item.id, { escalation: value as keyof typeof ESCALATION })}
          />
        </div>
      )
    case 'review':
      return <ReviewPoints item={item} result={result} />
  }
}

function Choices(props: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <fieldset className={styles.choices}>
      <legend className="sr-only">{props.label}</legend>
      {props.options.map((option) => (
        <label key={option.value} data-checked={option.value === props.value}>
          <input
            type="radio"
            name={props.label}
            checked={option.value === props.value}
            onChange={() => props.onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}

const CANDIDATE: Record<string, QueryParam> = {
  'entities.source': 'sourceIp',
  'entities.destination': 'destinationIp',
  'indicators.url': 'url',
  'entities.sender': 'sender',
  'entities.recipient': 'recipient',
  'entities.account': 'user',
}

function ValueInput(props: {
  item: Investigation
  question: Extract<Question, { type: 'value' }>
  value: string
  onChange: (value: string) => void
}) {
  const { item, question, value } = props
  const [touched, setTouched] = useState(false)
  const check = value.trim() ? validateValue(question.param, value) : null
  const param = CANDIDATE[question.id]
  const found = param ? candidates(item, param).filter((entry) => entry !== value).slice(0, 3) : []
  const type = question.param === 'text' ? null : question.param
  return (
    <div className={styles.value}>
      <input
        className={`${ui.input} mono`}
        aria-label={question.title}
        aria-invalid={(touched && check && !check.ok) || undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={2000}
        placeholder={question.placeholder}
        value={value}
        onChange={(event) => props.onChange(event.target.value)}
        onBlur={() => {
          setTouched(true)
          if (check?.ok && question.id === 'entities.source' && !isTraining(item.id)) mentor('source')
          if (check?.ok && check.value !== value) props.onChange(check.value)
        }}
      />
      {touched && check && !check.ok && (
        <p className={ui.error} role="alert">
          {check.error}
        </p>
      )}
      {found.length > 0 && (
        <p className={styles.found}>
          <span className="muted">Nas evidências:</span>
          {found.map((entry) => (
            <button key={entry} type="button" className="mono" onClick={() => props.onChange(entry)}>
              {entry}
            </button>
          ))}
        </p>
      )}
      {check?.ok && type && (
        <div className={insight.card}>
          <strong>{analyzeAs(type, check.value).label}</strong>
          <EntityNotes item={item} analysis={analyzeAs(type, check.value)} />
        </div>
      )}
    </div>
  )
}

function EvidencePicker(props: {
  item: Investigation
  value: string[]
  onChange: (value: string[]) => void
}) {
  const navigate = useNavigate()
  const { item, value } = props
  return (
    <fieldset className={styles.picker}>
      <legend className="sr-only">Evidências relacionadas</legend>
      {item.evidence.filter(isObservation).map((evidence) => (
        <label key={evidence.id} data-checked={value.includes(evidence.id)}>
          <input
            type="checkbox"
            checked={value.includes(evidence.id)}
            onChange={(event) =>
              props.onChange(
                event.target.checked
                  ? [...value, evidence.id]
                  : value.filter((id) => id !== evidence.id),
              )
            }
          />
          <span className="mono">{evidenceCode(evidence.number)}</span>
          <span>{evidence.title}</span>
          <KindTag value={evidence.kind} />
        </label>
      ))}
      <Button
        variant="quiet"
        onClick={() => navigate(`/investigacoes/${item.id}/evidencias`, { state: { compose: true } })}
      >
        <Plus aria-hidden="true" /> Registrar nova evidência
      </Button>
    </fieldset>
  )
}

function IndicatorQuestion({ item }: { item: Investigation }) {
  const [adding, setAdding] = useState(item.indicators.length === 0)
  return (
    <div>
      <IndicatorList caseId={item.id} items={item.indicators} compact />
      <Collapse open={adding}>
        <IndicatorForm caseId={item.id} onClose={() => setAdding(false)} />
      </Collapse>
      {!adding && (
        <Button variant="quiet" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> Registrar indicador
        </Button>
      )}
    </div>
  )
}

const NO_STATE: Question['type'][] = ['classification', 'escalation', 'relations', 'review', 'notes']

function Extras({ item, question }: { item: Investigation; question: Question }) {
  const answer = item.run.answers[question.id]
  const [open, setOpen] = useState<'why' | 'evidence' | 'remark' | null>(null)
  const toggle = (panel: typeof open) => setOpen(open === panel ? null : panel)
  const linked = item.evidence.filter(({ id }) => answer?.evidenceIds?.includes(id)).length
  const state = (value: NonNullable<Answer['state']>, label: string) => (
    <label className={styles.insufficient}>
      <input
        type="checkbox"
        checked={answer?.state === value}
        onChange={(event) =>
          answerQuestion(item.id, question, { state: event.target.checked ? value : undefined })
        }
      />
      {label}
    </label>
  )
  return (
    <div className={styles.extras}>
      {!NO_STATE.includes(question.type) && (
        <div className={styles.states}>
          {state('unknown', 'Ainda não sei')}
          {state('not_applicable', 'Não se aplica')}
        </div>
      )}
      <div className={styles.toggles}>
        {question.sets && (
          <Button variant="quiet" aria-expanded={open === 'evidence'} onClick={() => toggle('evidence')}>
            <Paperclip aria-hidden="true" />
            {linked === 0 ? 'Vincular evidência' : linked === 1 ? '1 evidência vinculada' : `${linked} evidências vinculadas`}
            <Chevron open={open === 'evidence'} />
          </Button>
        )}
        <Button variant="quiet" aria-expanded={open === 'why'} onClick={() => toggle('why')}>
          <CircleHelp aria-hidden="true" /> Por que estamos investigando isso? <Chevron open={open === 'why'} />
        </Button>
        {question.type !== 'notes' && (
          <Button variant="quiet" aria-expanded={open === 'remark'} onClick={() => toggle('remark')}>
            <MessageSquarePlus aria-hidden="true" /> {answer?.remark ? 'Ver observação' : 'Observação'}
            <Chevron open={open === 'remark'} />
          </Button>
        )}
      </div>
      <Collapse open={open === 'evidence'}>
        {question.needs && <p className="muted">Onde procurar: {question.needs}.</p>}
        <EvidencePicker
          item={item}
          value={answer?.evidenceIds ?? []}
          onChange={(evidenceIds) => answerQuestion(item.id, question, { evidenceIds })}
        />
      </Collapse>
      <Collapse open={open === 'why'}>
        <div className={insight.stack}>
          <p className={insight.card}>{question.why}</p>
          {question.concept && <ConceptNote text={question.concept} />}
        </div>
      </Collapse>
      <Collapse open={open === 'remark'}>
        <textarea
          className={ui.input}
          rows={2}
          aria-label="Observação complementar"
          placeholder="Contexto, dúvida ou ressalva sobre esta resposta"
          value={answer?.remark ?? ''}
          onChange={(event) => answerQuestion(item.id, question, { remark: event.target.value })}
        />
      </Collapse>
    </div>
  )
}
