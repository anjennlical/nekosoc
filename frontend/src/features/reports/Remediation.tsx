import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { addAction, caseList, removeItem, setActionStatus } from '../../data/actions'
import type { Evaluation } from '../../domain/investigation-engine/evaluate'
import { ACTION_STATUS } from '../../domain/labels'
import { caseActions } from '../../domain/reports/remediation'
import type { ActionStatus, Investigation } from '../../domain/types'
import { Button, IconButton, Options, ui } from '../../ui'
import styles from './report.module.css'

/** Recomendar, estar pendente e ter sido feita são coisas diferentes. O app não executa nenhuma. */
export function Remediation({ item, result, disabled }: { item: Investigation; result: Evaluation; disabled: boolean }) {
  const actions = caseActions(item, result)
  const [adding, setAdding] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = String(new FormData(event.currentTarget).get('action')).trim()
    if (!text) return
    addAction(item.id, text)
    setAdding(false)
  }
  return (
    <fieldset className={styles.section} disabled={disabled}>
      <div className={styles.sectionHead}>
        <h3>Ações de remediação</h3>
        <span className="muted">Só você confirma que uma ação foi feita</span>
      </div>
      {actions.length === 0 && <p className="muted">Nenhuma ação sugerida com o que foi registrado.</p>}
      <ul className={styles.actions}>
        {actions.map((action) => (
          <li key={action.id} data-status={action.status}>
            <span>{action.text.pt}</span>
            <select
              className={ui.input}
              aria-label={`Situação de: ${action.text.pt}`}
              value={action.status}
              onChange={(event) => setActionStatus(item.id, { id: action.id, text: action.text.pt }, { status: event.target.value as ActionStatus })}
            >
              <Options labels={ACTION_STATUS} />
            </select>
            {action.custom && (
              <IconButton label={`Excluir ação: ${action.text.pt}`} onClick={() => removeItem(caseList(item.id, 'actions'), action.id, 'Ação excluída.')}>
                <Trash2 aria-hidden="true" />
              </IconButton>
            )}
            {action.status !== 'recommended' && (
              <input
                className={ui.input}
                aria-label={`Observação sobre: ${action.text.pt}`}
                placeholder={action.status === 'done' ? 'Quem fez e quando?' : 'Observação'}
                value={action.note}
                onChange={(event) => setActionStatus(item.id, { id: action.id, text: action.text.pt }, { note: event.target.value })}
              />
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <form className={styles.addAction} onSubmit={submit}>
          <input className={ui.input} name="action" aria-label="Nova ação" autoFocus maxLength={500} placeholder="Descreva a ação" />
          <Button type="submit" variant="primary">Incluir</Button>
          <Button onClick={() => setAdding(false)}>Cancelar</Button>
        </form>
      ) : (
        <Button variant="quiet" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" /> Outra ação
        </Button>
      )}
    </fieldset>
  )
}
