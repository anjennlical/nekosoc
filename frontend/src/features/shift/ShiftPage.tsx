import { ArrowRight, CloudMoon, CloudSun, Coffee, FolderHeart, GraduationCap, NotebookTabs, Play, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Clouds, Sparkles } from '../../app/Decor'
import { activeShift, isPaused, writeShift } from '../../data/actions'
import { usePreferences, useWorkspace } from '../../data/store'
import { greeting, isToday, longDate, moment, relativeDay } from '../../domain/dates'
import { progress } from '../../domain/investigation-engine/flow'
import { getPlaybook, getStage } from '../../domain/playbooks/registry'
import type { NotebookNote, Shift, WorkspaceData } from '../../domain/types'
import { welcomeLine } from '../../domain/welcome'
import { Neko } from '../../mascot/Neko'
import { Progress, ui } from '../../ui'
import { DemoTag, SeverityTag } from '../../ui/tags'
import { duration, shiftSummary, workedMinutes } from '../../domain/shift'
import { ShiftControls, StartShift, useNow } from '../journal/JournalPage'
import { CaseRow } from '../cases/CasesPage'
import { TUTORIAL_ID } from '../onboarding/scenario'
import { isFinished, STEPS } from '../onboarding/tutorial'
import list from '../list.module.css'
import styles from './shift.module.css'

export function ShiftPage() {
  const data = useWorkspace()
  const { analystName, onboarding } = usePreferences()
  const now = useNow()

  const shift = activeShift(data)
  const open = data.cases.filter((item) => item.status !== 'closed')
  const doneToday = data.cases.filter((item) => isToday(item.closedAt))
  const last = open.find((item) => item.id === data.lastCaseId) ?? open[0]
  const daytime = now.getHours() >= 5 && now.getHours() < 18
  const Sky = daytime ? CloudSun : CloudMoon

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <Sky aria-hidden="true" className={styles.sky} />
        <div>
          <h1>
            {greeting(now.getHours())}
            {analystName.trim() && `, ${analystName.trim()}`}!
          </h1>
          <p>{welcomeLine(data)}</p>
          <p className={styles.date}>{longDate(now)}</p>
        </div>
        <Clouds className={styles.heroClouds} />
        <Sparkles className={styles.heroSparkles} />
        <Neko className={styles.heroNeko} />
      </header>

      <div className={styles.columns}>
        <div>
          <section className={styles.resume} data-tour="shift" aria-labelledby="resume-title">
            {last ? (
              <>
                <h2 id="resume-title">
                  <FolderHeart aria-hidden="true" /> Continuar de onde parou
                </h2>
                <p className={styles.resumeCase}>
                  <span className="mono">{last.alertId}</span>
                  <strong>{last.title}</strong>
                  <SeverityTag value={last.severity} />
                  {last.isDemo && <DemoTag />}
                </p>
                <div className={styles.resumeProgress}>
                  <Progress value={progress(last).ratio} label="Progresso do caso" />
                  <span>
                    {last.mode === 'guided'
                      ? `Próximo passo: ${getStage(getPlaybook(last.run.playbookId), last.run.stage).short.toLowerCase()}`
                      : `${progress(last).done} de ${progress(last).total} etapas`}
                  </span>
                </div>
                <div className={styles.resumeActions}>
                  <Link
                    className={`${ui.button} ${ui.primary}`}
                    to={`/investigacoes/${last.id}${last.mode === 'guided' ? '/guia' : ''}`}
                  >
                    <Play aria-hidden="true" /> Retomar caso
                  </Link>
                  <Link className={ui.button} to="/investigacoes/nova">
                    <Plus aria-hidden="true" /> Iniciar investigação
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h2 id="resume-title">
                  <Coffee aria-hidden="true" /> Mesa livre
                </h2>
                <p className="muted">Nenhuma investigação aberta. Quando chegar um alerta, comece por aqui.</p>
                <div className={styles.resumeActions}>
                  <Link className={`${ui.button} ${ui.primary}`} to="/investigacoes/nova">
                    <Plus aria-hidden="true" /> Iniciar investigação
                  </Link>
                </div>
              </>
            )}
          </section>

          {data.tutorial && !isFinished(onboarding) && (
            <p className={styles.tutorial}>
              <GraduationCap aria-hidden="true" />
              <span>
                <strong>Seu tutorial está guardado.</strong> Etapa {onboarding.tutorialStep + 1} de {STEPS.length}.
              </span>
              <Link className={ui.quiet} to={`/investigacoes/${TUTORIAL_ID}`}>
                Continuar <ArrowRight aria-hidden="true" />
              </Link>
            </p>
          )}

          <section className={list.group}>
            <h2>Investigações abertas</h2>
            {open.length ? (
              <ul className={list.list}>
                {open.map((item) => (
                  <CaseRow key={item.id} item={item} />
                ))}
              </ul>
            ) : (
              <p className="muted">Nada em aberto.</p>
            )}
          </section>
          <section className={list.group}>
            <h2>Concluídas hoje</h2>
            {doneToday.length ? (
              <ul className={list.list}>
                {doneToday.map((item) => (
                  <CaseRow key={item.id} item={item} />
                ))}
              </ul>
            ) : (
              <p className="muted">Nenhuma até agora. Um caso bem documentado vale mais que três às pressas.</p>
            )}
          </section>
        </div>

        <aside className={styles.side} aria-label="Turno e anotações">
          <ShiftBlock shift={shift} data={data} now={now} />
          <RecentNotes notes={data.notebook} />
        </aside>
      </div>
    </div>
  )
}

function ShiftBlock({ shift, data, now }: { shift?: Shift; data: WorkspaceData; now: Date }) {
  if (!shift) {
    return (
      <section className={styles.block}>
        <StartShift data={data} />
        {data.shifts.length > 0 && <Link className={ui.quiet} to="/diario">Ver o diário de turnos <ArrowRight aria-hidden="true" /></Link>}
      </section>
    )
  }
  return (
    <section className={styles.block}>
      <header>
        <h2>{isPaused(shift) ? 'Turno pausado' : 'Turno em andamento'}</h2>
        <Link to={`/diario/${shift.id}`} className={ui.quiet}>
          Diário <ArrowRight aria-hidden="true" />
        </Link>
      </header>
      <p className={styles.shiftTitle}>
        <strong>{shift.title}</strong>
        {shift.isDemo && <DemoTag />}
      </p>
      <p className="muted">
        Desde {moment(shift.startedAt).toLowerCase()} ({duration(workedMinutes(shift, now))})
      </p>
      <h3>Resumo do turno</h3>
      <p>{shiftSummary(shift, data)}</p>
      <label className={styles.handoff}>
        <span>Para lembrar no próximo turno</span>
        <textarea
          className={ui.input}
          rows={2}
          placeholder="O que ficou pendente?"
          value={shift.handoff}
          onChange={(event) => writeShift(shift.id, { handoff: event.target.value })}
        />
      </label>
      <ShiftControls shift={shift} />
    </section>
  )
}

function RecentNotes({ notes }: { notes: NotebookNote[] }) {
  const recent = notes.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4)
  const days = [...new Set(recent.map((note) => relativeDay(note.updatedAt)))]
  return (
    <section className={styles.block}>
      <header>
        <h2>Anotações recentes</h2>
        <Link to="/caderno" className={ui.quiet}>
          Caderno <ArrowRight aria-hidden="true" />
        </Link>
      </header>
      {recent.length === 0 && <p className="muted">O caderno está em branco.</p>}
      {days.map((day) => (
        <div key={day} className={styles.day}>
          <h3>{day}</h3>
          <ul>
            {recent
              .filter((note) => relativeDay(note.updatedAt) === day)
              .map((note) => (
                <li key={note.id}>
                  <Link to={`/caderno/${note.id}`}>
                    <NotebookTabs aria-hidden="true" />
                    <span>
                      {note.title || 'Sem título'} <small>{note.category}</small>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
