import {
  BookOpen,
  CircleCheck,
  EllipsisVertical,
  FolderHeart,
  Hourglass,
  PanelRightOpen,
  RotateCcw,
  Shuffle,
  Trash2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { editCase, removeItem, reopenCase } from '../../data/actions'
import { setPreferences, usePreferences } from '../../data/store'
import { sourceTime } from '../../domain/dates'
import { SEVERITY, STATUS } from '../../domain/labels'
import type { CaseStatus, Investigation, Severity } from '../../domain/types'
import { Menu, Options, Segmented } from '../../ui'
import { DemoTag, SeverityTag, StatusTag } from '../../ui/tags'
import styles from './workspace.module.css'

export function CaseHeader({ item }: { item: Investigation }) {
  const navigate = useNavigate()
  const { panelCollapsed } = usePreferences()
  const closed = item.status === 'closed'

  const setStatus = (status: CaseStatus) => {
    if (status === 'closed') navigate(`/investigacoes/${item.id}/relatorio`)
    else if (closed) reopenCase(item.id)
    else editCase(item.id, (draft) => void (draft.status = status))
  }

  return (
    <header className={styles.header}>
      <FolderHeart className={styles.folder} aria-hidden="true" />
      <div className={styles.heading}>
        <h1 className="sr-only">
          {item.alertId}, {item.title}
        </h1>
        <div className={styles.idRow}>
          <span className={`mono ${styles.alertId}`}>{item.alertId}</span>
          {item.isDemo && <DemoTag />}
        </div>
        <textarea
          rows={1}
          className={styles.title}
          aria-label="Título da investigação"
          value={item.title}
          maxLength={160}
          onChange={(event) => editCase(item.id, (draft) => void (draft.title = event.target.value.replace(/\n/g, ' ')))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          onBlur={() => {
            if (!item.title.trim())
              editCase(item.id, (draft) => void (draft.title = 'Investigação sem título'))
          }}
        />
        <div className={styles.meta}>
          <span>{item.category || 'Sem categoria'}</span>
          <span className="mono">{sourceTime(item.eventTime)}</span>
        </div>
      </div>
      <div className={styles.headerSide}>
        <div className={styles.headerTags}>
          <label className={styles.tagSelect}>
            <StatusTag value={item.status} />
            <select
              aria-label="Status"
              value={item.status}
              onChange={(event) => setStatus(event.target.value as CaseStatus)}
            >
              <Options labels={STATUS} />
            </select>
          </label>
          <label className={styles.tagSelect} data-tour="case-severity">
            <SeverityTag value={item.severity} />
            <select
              aria-label="Severidade"
              value={item.severity}
              onChange={(event) =>
                editCase(item.id, (draft) => void (draft.severity = event.target.value as Severity))
              }
            >
              <Options labels={SEVERITY} />
            </select>
          </label>
          <Menu
            label="Ações da investigação"
            icon={<EllipsisVertical aria-hidden="true" />}
            items={[
              {
                label: 'Mostrar playbook',
                icon: <PanelRightOpen />,
                disabled: !panelCollapsed,
                run: () => setPreferences({ panelCollapsed: false }),
              },
              {
                label: 'Deixar aguardando',
                icon: <Hourglass />,
                disabled: closed || item.status === 'waiting',
                run: () => setStatus('waiting'),
              },
              closed
                ? { label: 'Reabrir investigação', icon: <RotateCcw />, run: () => reopenCase(item.id) }
                : {
                    label: 'Revisar e concluir',
                    icon: <CircleCheck />,
                    run: () => navigate(`/investigacoes/${item.id}/relatorio`),
                  },
              {
                label: 'Excluir investigação',
                icon: <Trash2 />,
                separated: true,
                run: () => {
                  navigate('/investigacoes')
                  removeItem((data) => data.cases, item.id, `${item.alertId} foi excluída.`)
                },
              },
            ]}
          />
        </div>
        <Segmented
          label="Modo de investigação"
          value={item.mode}
          options={[
            { value: 'guided', label: 'Guiado', icon: <BookOpen aria-hidden="true" /> },
            { value: 'free', label: 'Livre', icon: <Shuffle aria-hidden="true" /> },
          ]}
          onChange={(mode) => {
            editCase(item.id, (draft) => void (draft.mode = mode))
            if (mode === 'free') navigate(`/investigacoes/${item.id}`, { replace: true })
          }}
        />
      </div>
    </header>
  )
}
