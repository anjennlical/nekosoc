import { analyzeEntity, isPort } from '../entities/analyze'
import { parseIp } from '../entities/ip'
import type { QueryParam } from '../query-builder/spl'
import { refang } from '../text'
import type { ParamType } from '../types'

export type Validation = { ok: true; value: string } | { ok: false; error: string }

const fail = (error: string): Validation => ({ ok: false, error })

/** Quebras de linha, controles e caracteres invisíveis podem esconder outro conteúdo. */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/

/** Confere o formato e devolve o valor normalizado. Não avalia reputação. */
export function validateValue(type: ParamType, raw: string): Validation {
  const text = refang(raw)
  if (!text) return fail('Informe um valor.')
  if (HIDDEN.test(text)) return fail('O valor tem quebras de linha ou caracteres invisíveis.')
  if (text.length > 2000) return fail('O valor é longo demais.')
  switch (type) {
    case 'ip': {
      const ip = parseIp(text)
      return ip ? { ok: true, value: ip.value } : fail('Isto não é um endereço IPv4 ou IPv6 válido.')
    }
    case 'port':
      return isPort(text) ? { ok: true, value: text } : fail('A porta vai de 1 a 65535.')
    case 'url': {
      const found = analyzeEntity(text)
      return found?.type === 'url' || found?.type === 'domain'
        ? { ok: true, value: found.value }
        : fail('Informe uma URL com http ou https, ou só o domínio.')
    }
    case 'email': {
      const found = analyzeEntity(text)
      return found?.type === 'email'
        ? { ok: true, value: found.value }
        : fail('Informe um endereço de e-mail completo.')
    }
    default:
      return { ok: true, value: text }
  }
}

const PARAM_TYPE: Partial<Record<QueryParam, ParamType>> = {
  sourceIp: 'ip',
  destinationIp: 'ip',
  url: 'url',
  sender: 'email',
  recipient: 'email',
}

export function validateParam(param: QueryParam, raw: string): Validation {
  if (param === 'at') {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) && !Number.isNaN(Date.parse(raw))
      ? { ok: true, value: raw }
      : fail('Escolha data e hora.')
  }
  if (param === 'minutes') {
    return /^\d{1,4}$/.test(raw.trim()) && Number(raw) >= 1 && Number(raw) <= 1440
      ? { ok: true, value: raw.trim() }
      : fail('Use de 1 a 1440 minutos.')
  }
  return validateValue(PARAM_TYPE[param] ?? 'text', raw)
}
