import {
  BadgeCheck,
  Fingerprint,
  GitBranch,
  Link2,
  ListChecks,
  PencilLine,
  Plus,
  ScanSearch,
  Scale,
  Siren,
  TextCursorInput,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PLAYBOOKS } from '../../domain/playbooks/registry'
import type { Question, Stage } from '../../domain/types'
import { Neko } from '../../mascot/Neko'
import { Chevron, Collapse, ui } from '../../ui'
import page from '../page.module.css'
import { STAGE_ICON } from '../workspace/PlaybookPanel'
import styles from './playbooks.module.css'

const QUESTION_TYPE: Record<Question['type'], { label: string; Icon: typeof Plus }> = {
  choice: { label: 'Múltipla escolha', Icon: ListChecks },
  value: { label: 'Valor conferido pelo formato', Icon: ScanSearch },
  text: { label: 'Texto', Icon: TextCursorInput },
  notes: { label: 'Observações', Icon: PencilLine },
  indicators: { label: 'Indicadores', Icon: Fingerprint },
  relations: { label: 'Relações entre evidências', Icon: Link2 },
  classification: { label: 'Decisão sua', Icon: Scale },
  escalation: { label: 'Decisão sua', Icon: Siren },
  review: { label: 'Revisão do caso', Icon: BadgeCheck },
}

export function PlaybooksPage() {
  return (
    <div className={page.page}>
      <header className={page.head}>
        <div>
          <h1>Playbooks</h1>
          <p>Roteiros de perguntas para não depender da memória no meio de um alerta.</p>
        </div>
        <Neko className={page.neko} />
      </header>
      {PLAYBOOKS.map((playbook) => (
        <article key={playbook.id}>
          <header className={styles.head}>
            <div>
              <h2>{playbook.title}</h2>
              <p className="muted">
                {playbook.summary} Versão {playbook.version}.
              </p>
            </div>
            <Link to="/investigacoes/nova" state={{ playbook: playbook.id }} className={`${ui.button} ${ui.primary}`}>
              <Plus aria-hidden="true" /> Usar em um novo caso
            </Link>
          </header>
          <ol className={styles.path}>
            {playbook.stages.map((stage, index) => (
              <StageItem key={stage.id} stage={stage} number={index + 1} />
            ))}
          </ol>
        </article>
      ))}
    </div>
  )
}

function StageItem({ stage, number }: { stage: Stage; number: number }) {
  const [open, setOpen] = useState(false)
  const Icon = STAGE_ICON[stage.id]
  return (
    <li className={styles.stage}>
      <span className={styles.number} aria-hidden="true">
        {number}
      </span>
      <div>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon aria-hidden="true" />
          <span>
            <strong>{stage.title}</strong>
            <span className="muted">{stage.description}</span>
          </span>
          <Chevron open={open} />
        </button>
        <Collapse open={open}>
          <ul className={styles.questions}>
            {stage.questions.map((question) => {
              const type = QUESTION_TYPE[question.type]
              return (
                <li key={question.id}>
                  <h3>{question.title}</h3>
                  <span className={styles.type}>
                    <type.Icon aria-hidden="true" /> {type.label}
                  </span>
                  {question.when && (
                    <span className={styles.type}>
                      <GitBranch aria-hidden="true" /> Aparece conforme as respostas
                    </span>
                  )}
                  <p className="muted">{question.why}</p>
                </li>
              )
            })}
          </ul>
        </Collapse>
      </div>
    </li>
  )
}
