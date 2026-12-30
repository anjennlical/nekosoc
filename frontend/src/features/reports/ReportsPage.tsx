import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '../../data/store'
import { moment } from '../../domain/dates'
import { CLASSIFICATION } from '../../domain/labels'
import { reportOptions } from '../../data/actions'
import { reportSections } from '../../domain/reports/state'
import type { Investigation } from '../../domain/types'
import { Neko } from '../../mascot/Neko'
import { Empty, Progress, ui } from '../../ui'
import page from '../page.module.css'
import list from '../list.module.css'

export function ReportsPage() {
  const { cases } = useWorkspace()
  const drafts = cases.filter((item) => !item.report.finalizedAt)
  const done = cases
    .filter((item) => item.report.finalizedAt)
    .toSorted((a, b) => b.report.finalizedAt!.localeCompare(a.report.finalizedAt!))
  return (
    <div className={page.page}>
      <header className={page.head}>
        <div>
          <h1>Relatórios</h1>
          <p>Cada investigação tem o seu. Continue de onde parou.</p>
        </div>
        <Neko className={page.neko} />
      </header>
      {cases.length === 0 && (
        <Empty
          title="Nenhum relatório ainda"
          action={
            <Link className={ui.button} to="/investigacoes/nova">
              Iniciar investigação
            </Link>
          }
        >
          O relatório nasce junto com a investigação.
        </Empty>
      )}
      <Group title="Em preparo" items={drafts} />
      <Group title="Finalizados" items={done} />
    </div>
  )
}

function Group({ title, items }: { title: string; items: Investigation[] }) {
  if (items.length === 0) return null
  return (
    <section className={list.group}>
      <h2>{title}</h2>
      <ul className={list.list}>
        {items.map((item) => {
          const options = reportOptions(item)
          const total = options.profile.sections.length + 2
          const filled =
            reportSections(item, item.report.language, options).filter(({ text }) => text.trim()).length +
            Number(item.report.classification !== '') +
            Number(item.report.escalation !== '')
          return (
            <li key={item.id}>
              <Link to={`/investigacoes/${item.id}/relatorio`}>
                <span className="mono">{item.alertId}</span>
                <span className={list.main}>
                  <strong>{item.title}</strong>
                  <span>
                    {item.report.finalizedAt
                      ? `${item.report.classification && CLASSIFICATION[item.report.classification]}, ${moment(item.report.finalizedAt)}`
                      : `${filled} de ${total} campos preenchidos, ${options.profile.name}`}
                  </span>
                </span>
                {!item.report.finalizedAt && (
                  <span className={list.progress}>
                    <Progress value={filled / total} label={`Relatório ${item.alertId}`} />
                  </span>
                )}
                <ArrowRight aria-hidden="true" className={list.arrow} />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
