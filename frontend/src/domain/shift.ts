import { matches, refang } from './text'
import type { Investigation, Shift, WorkspaceData } from './types'

/** Minutos de trabalho, sem contar as pausas. */
export function workedMinutes(shift: Shift, now = new Date()): number {
  const end = shift.endedAt ? Date.parse(shift.endedAt) : now.getTime()
  const paused = shift.pauses.reduce((total, { from, to }) => total + Math.max(0, (to ? Date.parse(to) : end) - Date.parse(from)), 0)
  return Math.max(0, Math.floor((end - Date.parse(shift.startedAt) - paused) / 60_000))
}

export function duration(minutes: number) {
  if (minutes < 1) return 'menos de 1 min'
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Casos do turno. Enquanto ele corre, a situação é a de agora. Depois, a do encerramento. */
export function shiftCases(shift: Shift, cases: Investigation[]) {
  const byId = new Map(cases.map((item) => [item.id, item]))
  const isDone = (id: string) => (shift.closing ? shift.closing.done.includes(id) : byId.get(id)?.status === 'closed')
  const known = shift.caseIds.flatMap((id) => byId.get(id) ?? [])
  return {
    done: known.filter(({ id }) => isDone(id)),
    pending: known.filter(({ id }) => !isDone(id)),
    /** Citados no encerramento e excluídos depois. */
    missing: [...(shift.closing?.done ?? []), ...(shift.closing?.pending ?? [])].filter((id) => !byId.has(id)).length,
  }
}

/** Conta só o que foi registrado de verdade neste turno. */
export function shiftSummary(shift: Shift, data: WorkspaceData) {
  const during = (iso: string | null) => iso !== null && iso >= shift.startedAt && (!shift.endedAt || iso <= shift.endedAt)
  const count = (total: number, one: string, many: string) => (total ? [`${total} ${total === 1 ? one : many}`] : [])
  const parts = [
    ...count(data.cases.filter((item) => during(item.createdAt)).length, 'caso criado', 'casos criados'),
    ...count(data.cases.flatMap((item) => item.evidence).filter((item) => during(item.createdAt)).length, 'evidência registrada', 'evidências registradas'),
    ...count(data.cases.filter((item) => during(item.closedAt)).length, 'caso concluído', 'casos concluídos'),
    ...count(data.notebook.filter((note) => during(note.updatedAt)).length, 'nota no caderno', 'notas no caderno'),
    ...count(shift.activities.length, 'atividade', 'atividades'),
  ]
  return parts.length ? `${new Intl.ListFormat('pt-BR').format(parts)}.` : 'Nada registrado ainda.'
}

/** Pesquisa por palavra, indicador ou caso, e filtra por data local e categoria. */
export function searchShifts(data: WorkspaceData, filters: { query: string; from: string; to: string; category: string }): Shift[] {
  const day = (iso: string) => {
    const date = new Date(iso)
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  }
  const text = refang(filters.query)
  return data.shifts
    .filter((shift) => {
      const cases = data.cases.filter(({ id }) => shift.caseIds.includes(id))
      const date = day(shift.startedAt)
      return (
        (!filters.from || date >= filters.from) &&
        (!filters.to || date <= filters.to) &&
        (!filters.category || cases.some(({ category }) => category === filters.category)) &&
        matches(
          text, shift.title, shift.notes, shift.handoff, ...shift.activities.map((entry) => entry.text),
          ...cases.flatMap((item) => [item.alertId, item.title, item.category, ...item.indicators.map(({ value }) => value), ...item.entities.filter(({ status }) => status === 'accepted').map(({ value }) => value)]),
        )
      )
    })
    .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))
}
