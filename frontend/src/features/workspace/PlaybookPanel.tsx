import {
  ArrowRight,
  BadgeCheck,
  ChartNoAxesColumnIncreasing,
  Check,
  CircleAlert,
  Clock,
  Ellipsis,
  FileText,
  Fingerprint,
  Flag,
  FlagOff,
  Link2,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Play,
  RefreshCcw,
  Scale,
  Search,
  ShieldAlert,
  Siren,
  Target,
  type LucideIcon,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PixelHearts, Sparkles } from '../../app/Decor'
import { goTo, setFlag } from '../../data/actions'
import { setPreferences, usePreferences } from '../../data/store'
import {
  currentPosition,
  isAnswered,
  isGap,
  progress,
  readFacts,
  stageStatus,
  visibleQuestions,
} from '../../domain/investigation-engine/flow'
import { STAGE_STATUS } from '../../domain/labels'
import { getPlaybook } from '../../domain/playbooks/registry'
import type { Investigation, Stage, StageId, StageStatus } from '../../domain/types'
import { Neko } from '../../mascot/Neko'
import { Button, Chevron, Collapse, IconButton, Progress } from '../../ui'
import styles from './playbook.module.css'

export const STAGE_ICON: Record<StageId, LucideIcon> = {
  triage: Target,
  entities: Network,
  indicators: ChartNoAxesColumnIncreasing,
  correlation: Link2,
  scope: Search,
  impact: ShieldAlert,
  classification: Scale,
  escalation: Siren,
  report: FileText,
}

export const STATUS_MARK: Record<StageStatus, LucideIcon | null> = {
  done: Check,
  insufficient: CircleAlert,
  review: RefreshCcw,
  pending: null,
  partial: Ellipsis,
}

export function PlaybookPanel({ item }: { item: Investigation }) {
  const { panelCollapsed, focusMode } = usePreferences()
  const { done, total, ratio } = progress(item)
  const playbook = getPlaybook(item.run.playbookId)
  const guided = item.mode === 'guided'

  if (panelCollapsed || focusMode) {
    return (
      <aside className={styles.rail} aria-label="Playbook recolhido">
        <IconButton
          label="Mostrar playbook"
          onClick={() => setPreferences({ panelCollapsed: false, focusMode: false })}
        >
          <PanelRightOpen aria-hidden="true" />
        </IconButton>
        <ol aria-label={`${done} de ${total} etapas concluídas`}>
          {playbook.stages.map((stage) => (
            <li
              key={stage.id}
              data-status={stageStatus(item, stage.id)}
              data-current={guided && stage.id === item.run.stage}
              title={stage.title}
            />
          ))}
        </ol>
        <span className="mono">
          {done}/{total}
        </span>
      </aside>
    )
  }

  return (
    <aside className={styles.panel} aria-label="Playbook e progresso">
      <div className={styles.perch}>
        <Sparkles className={styles.sparkles} />
        <Neko pose="peek" className={styles.neko} />
        <PixelHearts className={styles.hearts} />
      </div>
      <div className={styles.sheet}>
        <header className={styles.panelHead}>
          <div>
            <h2>{guided ? 'Playbook guiado' : 'Modo livre'}</h2>
            <p>{guided ? playbook.title : 'Registre na ordem que preferir'}</p>
          </div>
          <IconButton label="Recolher painel" onClick={() => setPreferences({ panelCollapsed: true })}>
            <PanelRightClose aria-hidden="true" />
          </IconButton>
        </header>
        <div className={styles.progress}>
          <Progress value={ratio} label="Progresso da investigação" />
          <span>
            {done} de {total} etapas concluídas
          </span>
        </div>
        {guided ? <GuidedStages item={item} /> : <FreeStages item={item} />}
      </div>
    </aside>
  )
}

function GuidedStages({ item }: { item: Investigation }) {
  const navigate = useNavigate()
  const { stages } = getPlaybook(item.run.playbookId)
  const [open, setOpen] = useState<StageId | null>(null)
  const position = currentPosition(item)
  const current = stages.find((stage) => stage.id === position.stage)!

  function openQuestion(stage: StageId, questionId: string) {
    goTo(item.id, { stage, questionId })
    navigate(`/investigacoes/${item.id}/guia`)
  }

  return (
    <>
      <ol className={styles.stages}>
        {stages.map((stage) => (
          <StageRow
            key={stage.id}
            item={item}
            stage={stage}
            current={stage.id === current.id}
            open={open === stage.id}
            onToggle={() => setOpen(open === stage.id ? null : stage.id)}
            onQuestion={(questionId) => openQuestion(stage.id, questionId)}
          />
        ))}
      </ol>
      <div className={styles.cta}>
        {item.status === 'closed' ? (
          <Button onClick={() => navigate(`/investigacoes/${item.id}/relatorio`)}>
            Ver relatório final
            <ArrowRight aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="primary" onClick={() => openQuestion(position.stage, position.questionId)}>
            <Play aria-hidden="true" fill="currentColor" />
            Continuar etapa: {current.short}
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </>
  )
}

function StageRow(props: {
  item: Investigation
  stage: Stage
  current: boolean
  open: boolean
  onToggle: () => void
  onQuestion: (questionId: string) => void
}) {
  const { item, stage, current, open } = props
  const facts = readFacts(item)
  const status = stageStatus(item, stage.id, facts)
  const Icon = STAGE_ICON[stage.id]
  const label = STAGE_STATUS[current && status === 'pending' ? 'current' : status]
  return (
    <li className={styles.stage} data-status={status} data-current={current}>
      <button type="button" className={styles.stageHead} aria-expanded={open} onClick={props.onToggle}>
        <StageMark status={status} />
        <Icon aria-hidden="true" className={styles.stageIcon} />
        <span className={styles.stageText}>
          <strong>{stage.short}</strong>
          <span>{status === 'done' || status === 'pending' ? stage.description : label}</span>
          {(status === 'done' || status === 'pending') && <span className="sr-only">, {label}</span>}
        </span>
        <Chevron open={open} />
      </button>
      <Collapse open={open}>
        <div className={styles.stageBody}>
          <ul>
            {visibleQuestions(item, stage.id, facts).map((question) => {
              const gap = isGap(item, question)
              return (
                <li key={question.id}>
                  <button type="button" onClick={() => props.onQuestion(question.id)}>
                    <i
                      data-state={gap ? 'insufficient' : isAnswered(item, question) ? 'answered' : 'empty'}
                    />
                    {question.title}
                    <span className="sr-only">
                      {gap
                        ? ' (sem informação)'
                        : isAnswered(item, question)
                          ? ' (respondida)'
                          : ' (sem resposta)'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {status !== 'pending' && (
            <Button
              variant="quiet"
              onClick={() =>
                setFlag(item.id, stage.id, status === 'review' ? null : 'review')
              }
            >
              {status === 'review' ? <FlagOff aria-hidden="true" /> : <Flag aria-hidden="true" />}
              {status === 'review' ? 'Marcar como revisada' : 'Marcar para revisar'}
            </Button>
          )}
        </div>
      </Collapse>
    </li>
  )
}

export function StageMark({ status }: { status: StageStatus }) {
  const Mark = STATUS_MARK[status]
  return (
    <span className={styles.mark} data-status={status} aria-hidden="true">
      {Mark && (
        <motion.span
          key={status}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 18 }}
        >
          <Mark size={15} strokeWidth={3} />
        </motion.span>
      )}
    </span>
  )
}

const QUICK_ADD = [
  { tab: 'evidencias', label: 'Evidência', Icon: Paperclip },
  { tab: 'indicadores', label: 'Indicador', Icon: Fingerprint },
  { tab: 'linha-do-tempo', label: 'Evento', Icon: Clock },
  { tab: 'relatorio', label: 'Relatório', Icon: BadgeCheck },
]

/** Mesmo progresso do modo guiado, mas em qualquer ordem e sem perguntas. */
function FreeStages({ item }: { item: Investigation }) {
  const navigate = useNavigate()
  const { stages } = getPlaybook(item.run.playbookId)
  return (
    <>
      <div className={styles.quickAdd} role="group" aria-label="Ir para o registro">
        {QUICK_ADD.map(({ tab, label, Icon }) => (
          <button
            type="button"
            key={tab}
            onClick={() => navigate(`/investigacoes/${item.id}/${tab}`, { state: { compose: true } })}
          >
            <Icon aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <h3 className={styles.freeTitle}>O que já cobri</h3>
      <ul className={styles.stages}>
        {stages.map((stage) => {
          const status = stageStatus(item, stage.id)
          const done = status === 'done'
          return (
            <li key={stage.id} className={styles.stage} data-status={status}>
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                className={styles.stageHead}
                onClick={() => setFlag(item.id, stage.id, done ? null : 'done')}
              >
                <StageMark status={status} />
                <span className={styles.stageText}>
                  <strong>{stage.short}</strong>
                  {(status === 'review' || status === 'insufficient') && (
                    <span>{STAGE_STATUS[status]}</span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
