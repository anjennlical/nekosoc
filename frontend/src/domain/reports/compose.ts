import { hostOf } from '../entities/analyze'
import { caseEntities } from '../entities/catalog'
import { isObservation } from '../entities/extract'
import { parseIp } from '../entities/ip'
import { correlate, relationTitle } from '../correlations/correlate'
import { evaluate, type Evaluation } from '../investigation-engine/evaluate'
import { getPlaybook } from '../playbooks/registry'
import { currentDecision, evidenceCode } from '../report'
import { hasMaliciousSignal, type FiredRule } from '../rules/classification'
import { relatedConnections } from '../rules/contradictions'
import type { FactId } from '../rules/facts'
import { defang } from '../text'
import { buildTimeline } from '../timeline'
import type { GeneratedSection, IndicatorType, Investigation, Language, SectionId, TraceRef } from '../types'
import {
  CONTRADICTION_EN, DECISION, ENTITY_TYPE, FACT_EN, IMPACT_PHRASE, KIND_PHRASE, REPUTATION_PHRASE, RULE_EN,
  say, SEVERITY_PHRASE, STATE_PHRASE, TEMPLATE_VERSION, VERIFICATION_PHRASE, type Phrase,
} from './phrases'
import { SECTION_LIBRARY } from './profiles'
import { caseActions } from './remediation'

/** Trecho do relatório: um template, o texto nos dois idiomas e o que o sustenta. */
export interface Segment {
  template: string
  text: Phrase
  refs: TraceRef[]
}

export interface ComposeOptions {
  defang: boolean
  zone: number
  result?: Evaluation
}

interface Context {
  item: Investigation
  result: Evaluation
  options: ComposeOptions
  code: (id: string) => string
  safe: (value: string, type?: string) => string
}

const ref = (kind: TraceRef['kind'], ...ids: string[]): TraceRef[] => ids.map((id) => ({ kind, id }))
const evidenceRefs = (ids: string[]) => ref('evidence', ...ids)
const both = (text: string) => say(text, text)
const join = (...parts: Phrase[]): Phrase => ({ pt: parts.map((part) => part.pt).join(''), en: parts.map((part) => part.en).join('') })

/** Horário da fonte. Em inglês, no formato ISO, para não confundir dia e mês. */
const when = (stamp: string): Phrase => {
  const [day, clock = ''] = stamp.split('T')
  return say(`${day.split('-').reverse().join('/')} ${clock}`.trim(), `${day} ${clock}`.trim())
}

const plural = (count: number, one: Phrase, many: Phrase) => (count === 1 ? one : many)

function context(item: Investigation, options: ComposeOptions): Context {
  const codes = new Map(item.evidence.map((entry) => [entry.id, evidenceCode(entry.number)]))
  return {
    item,
    result: options.result ?? evaluate(item),
    options,
    code: (id) => codes.get(id) ?? '',
    safe: (value, type) => {
      const ip = parseIp(value)
      // Endereço interno não é perigoso, e desarmado fica difícil de pesquisar.
      if (!options.defang || ip?.range === 'private') return value
      const kind = type ?? (ip ? 'ip' : hostOf(value) ? 'url' : '')
      return ['ip', 'url', 'domain', 'email'].includes(kind) ? defang(value, kind as IndicatorType) : value
    },
  }
}

const cite = (ctx: Context, ids: string[]) => {
  const codes = [...new Set(ids.map(ctx.code).filter(Boolean))].sort()
  return codes.length > 0 ? ` (${codes.join(', ')})` : ''
}

const ruleSegment = (ctx: Context, rule: FiredRule): Segment => ({
  template: rule.id,
  text: join(
    say(rule.text, RULE_EN[rule.id]),
    rule.evidenceIds.length > 0 ? both(cite(ctx, rule.evidenceIds)) : say(' (sem evidência vinculada)', ' (no linked evidence)'),
  ),
  refs: [
    ...ref('rule', rule.id),
    ...rule.facts.flatMap((id) => (ctx.result.facts[id] ? ref('answer', ctx.result.facts[id].questionId) : [])),
    ...evidenceRefs(rule.evidenceIds),
  ],
})

const known = (ctx: Context, id: FactId, ...values: string[]) => {
  const fact = ctx.result.facts[id]
  return fact?.state === 'known' && values.includes(fact.value)
}
const factRefs = (ctx: Context, ...ids: FactId[]): TraceRef[] =>
  ids.flatMap((id) => {
    const fact = ctx.result.facts[id]
    return fact ? [...ref('answer', fact.questionId), ...evidenceRefs(fact.evidenceIds)] : []
  })

/** Escopo só é afirmado quando alguém procurou outros dispositivos e disse quanto foi consultado. */
const scopeKnown = (ctx: Context) =>
  ctx.result.facts.otherHosts?.state === 'known' && ctx.result.facts.coverage?.state === 'known'

const NOTHING_ELSE = say(
  'Nenhuma evidência adicional de comprometimento foi identificada nos registros consultados.',
  'No additional evidence of compromise was identified within the reviewed logs.',
)

// --- Seções -------------------------------------------------------------------------------------------

const TOPIC: Record<string, Phrase> = {
  phishing: say('atividade relacionada a phishing', 'phishing-related activity'),
  'malicious-url-firewall': say('atividade de rede suspeita', 'suspicious network activity'),
  'suspicious-authentication': say('atividade de autenticação suspeita', 'suspicious authentication activity'),
}

function connectionSummary(ctx: Context): Segment[] {
  const list = relatedConnections(ctx.item).filter((entry) => entry.action !== null)
  if (list.length === 0) return []
  const actions = new Set(list.map((entry) => entry.action))
  const refs = evidenceRefs([...new Set(list.map((entry) => entry.evidenceId))])
  const source = list.length === 1 ? say('O registro consultado mostra', 'The reviewed record shows') : say('Os registros consultados mostram', 'The reviewed records show')
  if (scopeKnown(ctx)) {
    const hosts = new Set(list.map((entry) => entry.source)).size
    const outcome =
      actions.size > 1
        ? say('com conexões permitidas e bloqueadas', 'with both allowed and blocked connections')
        : actions.has('blocked')
          ? plural(list.length, say('e que a conexão registrada foi bloqueada', 'and that the recorded connection was blocked'), say('e que as conexões registradas foram bloqueadas', 'and that the recorded connections were blocked'))
          : plural(list.length, say('e que a conexão registrada foi permitida', 'and that the recorded connection was allowed'), say('e que as conexões registradas foram permitidas', 'and that the recorded connections were allowed'))
    const who = plural(hosts, say('um host observado tentou', 'one observed host attempted'), say(`${hosts} hosts observados tentaram`, `${hosts} observed hosts attempted`))
    return [{
      template: 'SUM-02',
      text: join(source, say(' que ', ' that '), who, say(' acessar o destino ', ' to access the destination '), outcome, both('.')),
      refs: [...refs, ...factRefs(ctx, 'otherHosts', 'coverage')],
    }]
  }
  // Sem escopo investigado, nada é dito sobre quantos dispositivos existem.
  const outcome =
    actions.size > 1
      ? say('conexões permitidas e bloqueadas para o destino', 'both allowed and blocked connections to the destination')
      : actions.has('blocked')
        ? say('uma tentativa de conexão bloqueada para o destino', 'a blocked connection attempt to the destination')
        : say('uma conexão permitida para o destino', 'an allowed connection to the destination')
  return [{ template: 'SUM-03', text: join(source, both(' '), outcome, both('.')), refs }]
}

function executiveSummary(ctx: Context): Segment[] {
  const { item, result } = ctx
  const { classification, escalation } = item.report
  const segments: Segment[] = []
  const malicious = item.indicators.find((entry) => entry.reputation === 'malicious')
  if (classification === 'true_positive' && hasMaliciousSignal(result.facts)) {
    const topic = TOPIC[item.run.playbookId] ?? say('atividade maliciosa', 'malicious activity')
    const withIndicator = malicious
      ? say(` envolvendo ${{ url: 'uma URL maliciosa', domain: 'um domínio malicioso', ip: 'um endereço IP malicioso', hash: 'um arquivo malicioso', email: 'uma conta de e-mail maliciosa' }[malicious.type]}`,
          ` involving a malicious ${{ url: 'URL', domain: 'domain', ip: 'IP address', hash: 'file', email: 'email account' }[malicious.type]}`)
      : both('')
    segments.push({
      template: 'SUM-01',
      text: join(say('A investigação identificou ', 'The investigation identified '), topic, withIndicator, both('.')),
      refs: [...ref('decision', 'classification'), ...(malicious ? ref('indicator', malicious.id) : []), ...result.classification.rules.flatMap((rule) => evidenceRefs(rule.evidenceIds))],
    })
  } else {
    segments.push({
      template: 'SUM-00',
      text: say(`A investigação analisou o alerta ${item.alertId}: ${item.title}.`, `The investigation reviewed alert ${item.alertId}: ${item.title}.`),
      refs: ref('field', 'alertId', 'title'),
    })
  }
  if (known(ctx, 'delivery', 'delivered')) {
    segments.push({ template: 'SUM-04', text: say('A mensagem foi entregue ao destinatário.', 'The message was delivered to the recipient.'), refs: factRefs(ctx, 'delivery') })
  } else if (known(ctx, 'delivery', 'blocked')) {
    segments.push({ template: 'SUM-05', text: say('A mensagem foi retida antes de chegar ao destinatário.', 'The message was held before reaching the recipient.'), refs: factRefs(ctx, 'delivery') })
  }
  segments.push(...connectionSummary(ctx))
  segments.push(...compromiseSegment(ctx))
  if (result.contradictions.length > 0) {
    segments.push({
      template: 'SUM-09',
      text: say('O caso tem informações contraditórias e precisa de revisão.', 'The case contains contradictory information and requires review.'),
      refs: result.contradictions.flatMap((entry) => [...ref('answer', entry.questionId), ...evidenceRefs(entry.evidenceIds)]),
    })
  }
  if (classification) {
    segments.push({
      template: 'SUM-07',
      text: join(say('O alerta foi classificado como ', 'The alert was classified as '), DECISION[classification],
        escalation === 'yes' ? say(' e foi escalonado', ' and escalated') : escalation === 'no' ? say(' e não foi escalonado', ' and was not escalated') : both(''), both('.')),
      refs: ref('decision', 'classification', ...(escalation ? ['escalation'] : [])),
    })
  }
  return segments
}

function compromiseSegment(ctx: Context): Segment[] {
  if (known(ctx, 'compromise', 'confirmed')) return [{ template: 'CMP-01', text: say('O comprometimento foi confirmado.', 'Compromise was confirmed.'), refs: factRefs(ctx, 'compromise') }]
  if (known(ctx, 'compromise', 'signs')) return [{ template: 'CMP-02', text: say('Há atividade incomum que pode indicar comprometimento e precisa de confirmação.', 'Unusual activity that may indicate compromise was observed and requires confirmation.'), refs: factRefs(ctx, 'compromise') }]
  // "Só o próprio alerta" não é cobertura suficiente para falar em ausência de evidência.
  if (known(ctx, 'compromise', 'none') && !known(ctx, 'coverage', 'none')) return [{ template: 'CMP-03', text: NOTHING_ELSE, refs: factRefs(ctx, 'compromise') }]
  return []
}

function alertDetails({ item }: Context): Segment[] {
  const line = (template: string, field: string, pt: string, en: string, value: string | Phrase): Segment[] => {
    const text = typeof value === 'string' ? both(value) : value
    return text.pt ? [{ template, text: join(say(`${pt}: `, `${en}: `), text), refs: ref('field', field) }] : []
  }
  return [
    ...line('ALR-01', 'alertId', 'Alerta', 'Alert', item.alertId),
    ...line('ALR-02', 'title', 'Título', 'Title', item.title),
    ...line('ALR-03', 'category', 'Categoria', 'Category', item.category),
    ...line('ALR-04', 'severity', 'Severidade', 'Severity', SEVERITY_PHRASE[item.severity]),
    ...line('ALR-05', 'alertSource', 'Origem do alerta', 'Alert source', item.alertSource),
    ...line('ALR-06', 'summary', 'Descrição', 'Description', item.summary),
  ]
}

function time(ctx: Context): Segment[] {
  const { item, result } = ctx
  const segments: Segment[] = []
  const observed = buildTimeline(item, { zone: ctx.options.zone }).filter((entry) => entry.kind === 'observed' && entry.at && entry.id !== 'auto-detected')
  if (item.eventTime) {
    segments.push({ template: 'TIM-01', text: join(say('Atividade: ', 'Activity: '), when(item.eventTime)), refs: ref('field', 'eventTime') })
  }
  if (observed.length > 0) {
    const [first, last] = [observed[0], observed.at(-1)!]
    const same = first.at === last.at
    if (!same || !item.eventTime) {
      segments.push({
        template: 'TIM-02',
        text: same
          ? join(say('Evento registrado: ', 'Recorded event: '), when(first.at))
          : join(say('Eventos registrados: ', 'Recorded events: '), when(first.at), say(' a ', ' to '), when(last.at)),
        refs: evidenceRefs([...new Set([...first.evidenceIds, ...last.evidenceIds])]),
      })
    }
  }
  if (item.detectedAt) segments.push({ template: 'TIM-03', text: join(say('Detecção: ', 'Detected: '), when(item.detectedAt)), refs: ref('field', 'detectedAt') })
  if (result.scope.window) segments.push(windowSegment(ctx))
  if (segments.length > 0) {
    segments.push({
      template: 'TIM-05',
      text: item.timezone
        ? say(`Fuso das fontes: ${item.timezone === 'Z' ? 'UTC' : `UTC${item.timezone}`}`, `Source time zone: ${item.timezone === 'Z' ? 'UTC' : `UTC${item.timezone}`}`)
        : say('Fuso das fontes: não informado', 'Source time zone: not provided'),
      refs: ref('field', 'timezone'),
    })
  }
  return segments
}

const windowSegment = ({ result }: Context): Segment => ({
  template: 'TIM-04',
  text: join(say('Período consultado: ', 'Reviewed period: '), when(result.scope.window!.from), say(' a ', ' to '), when(result.scope.window!.to)),
  refs: ref('field', 'window'),
})

function scope(ctx: Context): Segment[] {
  const { item, result } = ctx
  const segments: Segment[] = [
    result.scope.window
      ? windowSegment(ctx)
      : { template: 'SCO-01', text: say('O período consultado não foi informado.', 'The reviewed time period was not provided.'), refs: ref('field', 'window') },
  ]
  const executed = item.queries.filter((query) => query.status === 'executed')
  for (const query of executed) {
    segments.push({
      template: 'SCO-02',
      text: say(`Consulta executada: ${query.spl}${query.resultCount && ` (resultados informados: ${query.resultCount})`}`, `Query executed: ${query.spl}${query.resultCount && ` (reported results: ${query.resultCount})`}`),
      refs: [...ref('query', query.id), ...evidenceRefs(query.evidenceId ? [query.evidenceId] : [])],
    })
  }
  const coverage = result.facts.coverage
  if (coverage?.state === 'known') {
    const text = {
      full: say('Todas as fontes de registro consideradas relevantes foram consultadas.', 'All log sources considered relevant were reviewed.'),
      partial: say('Só uma parte das fontes de registro foi consultada.', 'Only part of the log sources was reviewed.'),
      none: say('Só o próprio alerta estava disponível para consulta.', 'Only the alert itself was available for review.'),
    }[coverage.value]
    if (text) segments.push({ template: 'SCO-03', text, refs: factRefs(ctx, 'coverage') })
  }
  segments.push(...hostScope(ctx))
  if (known(ctx, 'otherRecipients', 'yes')) segments.push({ template: 'SCO-06', text: say('Outras pessoas receberam a mesma mensagem.', 'Other recipients received the same message.'), refs: factRefs(ctx, 'otherRecipients') })
  if (known(ctx, 'otherRecipients', 'no') && !known(ctx, 'coverage', 'none')) segments.push({ template: 'SCO-07', text: say('Nenhum outro destinatário foi identificado nos registros consultados.', 'No other recipients were identified within the reviewed logs.'), refs: factRefs(ctx, 'otherRecipients') })
  return segments
}

function hostScope(ctx: Context): Segment[] {
  if (known(ctx, 'otherHosts', 'yes')) return [{ template: 'SCO-04', text: say('Outros dispositivos se comunicaram com o mesmo destino.', 'Other devices communicated with the same destination.'), refs: factRefs(ctx, 'otherHosts') }]
  if (known(ctx, 'otherHosts', 'no') && scopeKnown(ctx) && !known(ctx, 'coverage', 'none')) {
    return [{ template: 'SCO-05', text: say('Nenhum outro dispositivo foi identificado nos registros consultados.', 'No other devices were identified within the reviewed logs.'), refs: factRefs(ctx, 'otherHosts', 'coverage') }]
  }
  return []
}

/** Perguntas cujo valor identifica quem foi afetado. Responder conta como revisar a entidade. */
const AFFECTED_ANSWERS = ['entities.source', 'entities.recipient', 'entities.account']

export function affectedEntities(item: Investigation) {
  const answered = new Map(
    AFFECTED_ANSWERS.flatMap((id) => {
      const value = item.run.answers[id]?.value
      return typeof value === 'string' && value.trim() ? [[value.trim().toLowerCase(), id] as const] : []
    }),
  )
  return caseEntities(item)
    .map((entity) => ({ entity, answer: answered.get(entity.value.toLowerCase()) }))
    .filter(({ entity, answer }) => !entity.threat && entity.saved?.status !== 'dismissed' && (entity.saved?.status === 'accepted' || answer))
}

function entities(ctx: Context): Segment[] {
  return affectedEntities(ctx.item).map(({ entity, answer }) => ({
    template: 'ENT-01',
    text: join(ENTITY_TYPE[entity.type], both(`: ${ctx.safe(entity.value, entity.type)}${cite(ctx, entity.evidenceIds)}`)),
    refs: [...(entity.saved ? ref('entity', entity.saved.id) : []), ...(answer ? ref('answer', answer) : []), ...evidenceRefs(entity.evidenceIds)],
  }))
}

function timeline(ctx: Context): Segment[] {
  return buildTimeline(ctx.item, { zone: ctx.options.zone })
    .filter((entry) => entry.at && !entry.id.startsWith('auto-decision'))
    .map((entry) => ({
      template: entry.kind === 'action' ? 'TML-02' : 'TML-01',
      text: join(when(entry.clock), say(entry.kind === 'action' ? ' [ação da análise] ' : ' ', entry.kind === 'action' ? ' [analyst action] ' : ' '),
        eventPhrase(ctx, entry), both(cite(ctx, entry.evidenceIds))),
      refs: [...(entry.automatic ? [] : ref('event', entry.id)), ...evidenceRefs(entry.evidenceIds)],
    }))
}

/** Os eventos automáticos têm frases próprias. Um título escrito por você fica como está. */
function eventPhrase(ctx: Context, entry: ReturnType<typeof buildTimeline>[number]): Phrase {
  if (!entry.automatic) return both([entry.title, entry.description].filter(Boolean).join(': '))
  if (entry.id === 'auto-detected') return say('Alerta gerado', 'Alert generated')
  if (entry.id === 'auto-opened') return say('Investigação aberta', 'Investigation opened')
  const query = ctx.item.queries.find(({ id }) => entry.id === `auto-query-${id}`)
  if (query) return say(`Consulta executada: ${query.title}`, `Query executed: ${query.spl}`)
  const indicator = ctx.item.indicators.find(({ id }) => entry.id === `auto-indicator-${id}`)
  if (indicator) {
    const value = ctx.safe(indicator.value, indicator.type)
    return say(`Reputação registrada para ${value}: ${REPUTATION_PHRASE[indicator.reputation].pt}`, `Reputation recorded for ${value}: ${REPUTATION_PHRASE[indicator.reputation].en}`)
  }
  const safe = entry.description.replace(/https?:\/\/\S+|\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (value) => ctx.safe(value))
  const title = entry.title.replace(/[^\s:]+@[^\s:]+/g, (value) => ctx.safe(value, 'email'))
  const swap = (text: string) =>
    text
      .replace(/^E-mail de /, 'Email from ').replace('remetente não informado', 'unspecified sender')
      .replace(/^Autenticação de /, 'Authentication by ').replace(/^Conexão/, 'Connection')
      .replace(/^De (\S+) para (\S+)/, 'From $1 to $2').replace(/^Para (\S+)/, 'To $1')
      .replace(', porta ', ', port ').replace('Assunto: ', 'Subject: ').replace('Situação: ', 'Status: ')
      .replace(/^Origem /, 'Source ').replace('. Serviço ', '. Service ')
      .replace(/Primeiro de (\d+) registros/, 'First of $1 records').replace(/Último de (\d+) registros/, 'Last of $1 records')
  const generated = /^auto-.*-\d+$/.test(entry.id)
  const full = [title, safe].filter(Boolean).join('. ')
  return generated ? say(full, [swap(title), swap(safe)].filter(Boolean).join('. ')) : both(title)
}

function findings(ctx: Context): Segment[] {
  const { item } = ctx
  const evidence = item.evidence.filter((entry) => isObservation(entry) && (item.report.evidenceIds.length === 0 || item.report.evidenceIds.includes(entry.id)))
  return [
    ...evidence.map((entry): Segment => ({
      template: 'FND-01',
      text: join(both(`${evidenceCode(entry.number)} ${entry.title} (`), KIND_PHRASE[entry.kind], both(`${entry.source && `, ${entry.source}`})`), both(entry.observation && `: ${entry.observation}`)),
      refs: evidenceRefs([entry.id]),
    })),
    ...correlate(item)
      .filter((relation) => relation.review?.verdict === 'confirmed')
      .map((relation): Segment => ({
        template: 'FND-02',
        text: say(
          `Relação confirmada entre ${relationTitle(relation)}: ${relation.level === 'hypothesis' ? 'a sequência é compatível com um clique, sem provar a causa' : 'há valores em comum nos registros'}.`,
          `Confirmed relationship between ${relationTitle(relation).replace(' e ', ' and ')}: ${relation.level === 'hypothesis' ? 'the sequence is consistent with a click, but does not prove causation' : 'the records share common values'}.`,
        ),
        refs: evidenceRefs([relation.a.id, relation.b.id]),
      })),
  ]
}

function attackIndicators(ctx: Context): Segment[] {
  return ctx.item.indicators
    .filter((entry) => entry.reputation === 'malicious' || entry.reputation === 'suspicious')
    .map((entry) => ({
      template: 'IOC-01',
      text: join(
        ENTITY_TYPE[entry.type], both(`: ${ctx.safe(entry.value, entry.type)} (`), REPUTATION_PHRASE[entry.reputation],
        entry.source ? say(`, segundo ${entry.source})`, `, according to ${entry.source})`) : say(', fonte não informada)', ', source not provided)'),
      ),
      refs: ref('indicator', entry.id),
    }))
}

function impact(ctx: Context): Segment[] {
  const { result } = ctx
  return [
    { template: 'IMA-01', text: IMPACT_PHRASE[result.impact.level], refs: result.impact.rules.flatMap((rule) => ruleSegment(ctx, rule).refs) },
    ...result.impact.rules.map((rule) => ruleSegment(ctx, rule)),
    ...compromiseSegment(ctx).filter((segment) => segment.template === 'CMP-03'),
    ...(known(ctx, 'containment', 'needed') ? [{ template: 'IMA-02', text: say('Ainda falta uma ação de contenção de outra equipe.', 'A containment action by another team is still pending.'), refs: factRefs(ctx, 'containment') }] : []),
  ]
}

/** Última justificativa sua. Entra como foi escrita, sem tradução. */
function justification(ctx: Context, kind: 'classification' | 'escalation'): Segment[] {
  const last = currentDecision(ctx.item, kind)
  return last?.justification.trim()
    ? [{ template: 'DEC-01', text: join(say('Justificativa: ', 'Analyst justification: '), both(last.justification.trim())), refs: ref('decision', last.id) }]
    : []
}

function classificationReason(ctx: Context): Segment[] {
  const { item, result } = ctx
  const { classification } = item.report
  if (!classification) return []
  const rules = result.classification.rules.filter((rule) =>
    classification === 'inconclusive' ? true : rule.id.startsWith('BEN') === (classification === 'false_positive'),
  )
  const segments: Segment[] = [
    { template: 'CLS-01', text: join(say('O alerta foi classificado como ', 'The alert was classified as '), DECISION[classification], both('.')), refs: ref('decision', 'classification') },
    ...rules.map((rule) => ruleSegment(ctx, rule)),
    ...justification(ctx, 'classification'),
  ]
  if (rules.length === 0 && segments.length === 1) {
    segments.push({ template: 'CLS-02', text: say('Nenhuma regra do playbook sustenta esta classificação com o que foi registrado.', 'No playbook rule supports this classification based on what was recorded.'), refs: ref('decision', 'classification') })
  }
  if (classification === 'true_positive' && known(ctx, 'action', 'blocked') && !known(ctx, 'compromise', 'signs', 'confirmed')) {
    segments.push({ template: 'CLS-03', text: say('A detecção estava correta mesmo com o bloqueio: a classificação não significa que houve comprometimento.', 'The detection was correct even though the activity was blocked: the classification does not mean that a compromise occurred.'), refs: factRefs(ctx, 'action') })
  }
  return segments
}

function escalationReason(ctx: Context): Segment[] {
  const { item, result } = ctx
  const { escalation } = item.report
  if (!escalation) return []
  const segments: Segment[] = [
    {
      template: 'ESD-01',
      text: escalation === 'yes' ? say('O alerta precisa de escalonamento.', 'The alert requires escalation.') : say('O alerta não foi escalonado.', 'The alert was not escalated.'),
      refs: ref('decision', 'escalation'),
    },
    ...result.escalation.rules.map((rule) => ruleSegment(ctx, rule)),
  ]
  if (escalation === 'no') {
    if (known(ctx, 'action', 'blocked')) segments.push({ template: 'ESD-02', text: say('A atividade registrada foi bloqueada.', 'The recorded activity was blocked.'), refs: factRefs(ctx, 'action') })
    segments.push(...hostScope(ctx), ...compromiseSegment(ctx))
    if (known(ctx, 'containment', 'done')) segments.push({ template: 'ESD-03', text: say('Não há ação de contenção pendente conhecida.', 'There is no known pending containment action.'), refs: factRefs(ctx, 'containment') })
  }
  return [...segments, ...justification(ctx, 'escalation')]
}

function remediation(ctx: Context): Segment[] {
  const actions = caseActions(ctx.item, ctx.result)
  const prefix = {
    recommended: say('Recomendada: ', 'Recommended: '),
    pending: say('Pendente: ', 'Pending: '),
    done: say('Executada, segundo o registro da análise: ', 'Completed, as recorded by the analyst: '),
  }
  return (['recommended', 'pending', 'done'] as const).flatMap((status) =>
    actions.filter((action) => action.status === status).map((action) => ({
      template: action.custom ? 'REM-00' : action.id,
      text: join(prefix[status], action.text, both(action.note && ` (${action.note})`)),
      refs: action.refs,
    })),
  )
}

function limitations(ctx: Context): Segment[] {
  const { item, result } = ctx
  const segments: Segment[] = []
  if (!result.scope.window) segments.push({ template: 'LIM-01', text: say('O período consultado não foi informado.', 'The reviewed time period was not provided.'), refs: ref('field', 'window') })
  if (!item.timezone) segments.push({ template: 'LIM-02', text: say('O fuso horário das fontes não foi informado. Os horários estão como aparecem em cada fonte.', 'The source time zone was not provided. Times are shown as they appear in each source.'), refs: ref('field', 'timezone') })
  if (known(ctx, 'coverage', 'partial')) segments.push({ template: 'LIM-03', text: say('Os registros consultados cobrem só parte do ambiente ou do período.', 'The reviewed logs cover only part of the environment or period.'), refs: factRefs(ctx, 'coverage') })
  if (known(ctx, 'coverage', 'none')) segments.push({ template: 'LIM-04', text: say('Não foi possível consultar registros além do alerta.', 'It was not possible to review logs beyond the alert.'), refs: factRefs(ctx, 'coverage') })
  for (const entry of result.contradictions) {
    segments.push({ template: 'LIM-05', text: join(say('Precisa de revisão: ', 'Requires review: '), say(entry.text, CONTRADICTION_EN[entry.id] ?? 'The case contains contradictory information.')), refs: [...ref('answer', entry.questionId), ...evidenceRefs(entry.evidenceIds)] })
  }
  const gaps = new Map([...result.classification.gaps, ...result.scope.gaps, ...result.impact.gaps].map((gap) => [gap.fact, gap]))
  for (const [fact, gap] of gaps) {
    const state = result.facts[fact]?.state ?? 'unverified'
    if (state === 'known' || state === 'not_applicable') continue
    segments.push({ template: 'LIM-06', text: say(`${gap.text.split(':')[0]}: ${STATE_PHRASE[state].pt}.`, `${FACT_EN[fact]}: ${STATE_PHRASE[state].en}.`), refs: gap.questionId ? ref('answer', gap.questionId) : [] })
  }
  for (const entry of item.evidence.filter((candidate) => candidate.kind === 'hypothesis' && candidate.verification === 'unverified')) {
    segments.push({ template: 'LIM-07', text: say(`Hipótese não verificada: ${evidenceCode(entry.number)} ${entry.title}.`, `Unverified hypothesis: ${evidenceCode(entry.number)} ${entry.title}.`), refs: evidenceRefs([entry.id]) })
  }
  return segments
}

function references({ item }: Context): Segment[] {
  return item.evidence.map((entry) => ({
    template: 'REF-01',
    text: join(
      both(`${evidenceCode(entry.number)} ${entry.title}${entry.source && `, ${entry.source}`}`),
      entry.observedAt ? join(both(', '), when(entry.observedAt)) : both(''),
      both(', '), VERIFICATION_PHRASE[entry.verification],
    ),
    refs: evidenceRefs([entry.id]),
  }))
}

const COMPOSERS: Record<SectionId, (ctx: Context) => Segment[]> = {
  executiveSummary, alertDetails, time, scope, entities, timeline, findings, attackIndicators, impact,
  classificationReason, escalationReason, remediation, limitations, references,
}

/** Compõe uma seção. O mesmo caso, com as mesmas versões, sempre dá o mesmo texto. */
export const composeSection = (item: Investigation, section: SectionId, options: ComposeOptions): Segment[] =>
  COMPOSERS[section](context(item, options))

export function generateSection(
  item: Investigation,
  section: SectionId,
  language: Language,
  options: ComposeOptions,
  at: string,
): GeneratedSection {
  const segments = composeSection(item, section, options)
  return {
    text: segments.map(({ text }) => text[language]).join(SECTION_LIBRARY[section].layout === 'paragraph' ? ' ' : '\n'),
    trace: segments.map(({ template, text, refs }) => ({ template, text: text[language], refs: uniqueRefs(refs) })),
    templateVersion: TEMPLATE_VERSION,
    at,
  }
}

const uniqueRefs = (refs: TraceRef[]) => [...new Map(refs.map((entry) => [`${entry.kind}:${entry.id}`, entry])).values()]

export const playbookTitle = (item: Investigation) => `${getPlaybook(item.run.playbookId).title} ${item.run.playbookVersion}`
