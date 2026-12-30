const longDay = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

const DAY = 86_400_000
const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

export const nowIso = () => new Date().toISOString()

export const longDate = (date: Date) => {
  const text = longDay.format(date)
  return text[0].toUpperCase() + text.slice(1)
}

export const time = (iso: string) => clock.format(new Date(iso))

export const daysAgo = (iso: string, now = new Date()) =>
  Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY)

export const isToday = (iso: string | null) => iso !== null && daysAgo(iso) === 0

export function relativeDay(iso: string) {
  const days = daysAgo(iso)
  if (days <= 0) return 'Hoje'
  if (days === 1) return 'Ontem'
  return shortDay.format(new Date(iso)).replace(' de ', ' ').replace('.', '')
}

export const moment = (iso: string) => `${relativeDay(iso)}, ${time(iso)}`

/** Valor para campos datetime-local, com segundos. */
export function localStamp(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 19)
}

/** Horário escrito na fonte: "2026-12-28T14:07:31" vira "28/12/2026 14:07:31". */
export function sourceTime(stamp: string) {
  if (!stamp) return 'Sem horário'
  const [day, hours = ''] = stamp.split('T')
  return `${day.split('-').reverse().join('/')} ${hours}`.trim()
}

export function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'Boa noite'
  if (hour < 12) return 'Bom dia'
  return hour < 18 ? 'Boa tarde' : 'Boa noite'
}
