import { analyzeEntity, hostOf } from '../entities/analyze'
import { extract, isObservation } from '../entities/extract'
import type { Investigation } from '../types'
import type { LogicalField, TemplateId } from './fields'
import { PARAM_DEFAULT, getTemplate, type QueryParam, type QueryValues } from './spl'

const ANSWER: Partial<Record<QueryParam, string>> = {
  sourceIp: 'entities.source',
  destinationIp: 'entities.destination',
  url: 'indicators.url',
  sender: 'entities.sender',
  recipient: 'entities.recipient',
  user: 'entities.account',
}
const FIELD: Partial<Record<QueryParam, LogicalField>> = {
  sourceIp: 'sourceIp',
  destinationIp: 'destinationIp',
  url: 'url',
  sender: 'sender',
  recipient: 'recipient',
  user: 'user',
}

/** Valores já registrados no caso, para preencher consultas e perguntas. */
export function candidates(item: Investigation, param: QueryParam): string[] {
  const answer = ANSWER[param] ? item.run.answers[ANSWER[param]] : undefined
  const field = FIELD[param]
  const list = [
    ...(typeof answer?.value === 'string' && !answer.state ? [answer.value] : []),
    ...(field
      ? item.evidence.filter(isObservation).flatMap((entry) => extract(entry).records.flatMap((record) => record[field] ?? []))
      : []),
    ...(param === 'url' ? item.indicators.filter(({ type }) => type === 'url').map(({ value }) => value) : []),
  ]
  return [...new Set(list.filter(Boolean).map((value) => analyzeEntity(value)?.value ?? value))]
}

export function suggestValues(item: Investigation, template: TemplateId): QueryValues {
  const url = candidates(item, 'url')[0]
  const domain = url ? (hostOf(url) ?? url) : undefined
  return Object.fromEntries(
    getTemplate(template).params.map((param) => [
      param,
      param === 'term'
        ? (domain ?? candidates(item, 'destinationIp')[0] ?? candidates(item, 'user')[0] ?? '')
        : param === 'at'
          ? item.eventTime
          : (candidates(item, param)[0] ?? PARAM_DEFAULT[param] ?? ''),
    ]),
  )
}
