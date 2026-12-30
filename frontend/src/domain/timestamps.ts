/** Leitura de horários de logs. Nada é completado: sem data, sem ano ou ambíguo pede revisão. */

export interface ParsedStamp {
  /** AAAA-MM-DDTHH:MM:SS como na fonte. */
  local: string
  /** "Z" ou "-03:00". Vazio quando a fonte não informa. */
  offset: string
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const pad = (value: string | number) => String(value).padStart(2, '0')

function build(y: string, m: string | number, d: string, clock: string, offset = ''): ParsedStamp | null {
  const local = `${y}-${pad(m)}-${pad(d)}T${clock.length === 5 ? `${clock}:00` : clock.slice(0, 8)}`
  const date = new Date(`${local}Z`)
  // Recusa 31/02 em vez de deixar virar 03/03.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 19) !== local) return null
  const zone = /^([+-]\d{2}):?(\d{2})$/.exec(offset)
  return { local, offset: zone ? `${zone[1]}:${zone[2]}` : /^(z|utc|gmt)$/i.test(offset) ? 'Z' : '' }
}

export function parseStamp(text: string): ParsedStamp | null {
  const value = text.trim().replace(/^\[|\]$/g, '')
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i.exec(value)
  if (iso) return build(iso[1], iso[2], iso[3], iso[4], iso[5])
  const apache = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}:\d{2}:\d{2})\s*([+-]\d{4})?$/.exec(value)
  if (apache) {
    const month = MONTHS.indexOf(apache[2].toLowerCase()) + 1
    return month ? build(apache[3], month, apache[1], apache[4], apache[5]) : null
  }
  const slash = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})[T ,]+(\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i.exec(value)
  if (slash) {
    const [, first, second, year, clock, offset] = slash
    // 03/04 pode ser 3 de abril ou 4 de março. Só decide quando um dos números não pode ser mês.
    if (Number(first) > 12) return build(year, second, first, clock, offset)
    if (Number(second) > 12 || first === second) return build(year, first, second, clock, offset)
    return null
  }
  const epoch = /^(\d{10})(?:\.\d+)?$|^(\d{13})$/.exec(value)
  if (epoch) {
    const date = new Date(epoch[1] ? Number(epoch[1]) * 1000 : Number(epoch[2]))
    return { local: date.toISOString().slice(0, 19), offset: 'Z' }
  }
  return null
}

/** Instante em UTC, só quando o fuso é conhecido. */
export function toUtc(local: string, offset: string): string | null {
  if (!local || !offset || !local.includes('T')) return null
  const date = new Date(`${local}${offset}`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 19) + 'Z'
}

/** Relógio de um instante em UTC no fuso pedido, em minutos a leste de Greenwich. */
export function wallClock(utc: string, zone: number): string {
  return new Date(Date.parse(utc) + zone * 60_000).toISOString().slice(0, 19)
}

export const isZone = (text: string) => /^(Z|[+-]\d{2}:\d{2})?$/.test(text)
