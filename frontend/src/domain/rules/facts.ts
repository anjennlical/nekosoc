/** Fatos que as respostas registram. As regras leem só isto, nunca o texto das perguntas. */
export type FactId =
  | 'match'
  | 'sourcePrivate'
  | 'direction'
  | 'action'
  | 'reputation'
  | 'legit'
  | 'delivery'
  | 'impersonation'
  | 'pressure'
  | 'attachment'
  | 'access'
  | 'credentials'
  | 'otherHosts'
  | 'otherRecipients'
  | 'coverage'
  | 'allowedOther'
  | 'compromise'
  | 'containment'
  | 'criticality'
  | 'authResult'
  | 'authPattern'
  | 'authContext'
  | 'authAbuse'

export type Condition =
  | { fact: FactId; is: string[] }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }

/**
 * unknown: a analista registrou que ainda não sabe. unverified: ninguém respondeu.
 * inconclusive: foi investigado, mas os registros não permitem concluir.
 */
export type FactState = 'known' | 'unknown' | 'unverified' | 'not_applicable' | 'inconclusive'

export interface Fact {
  state: FactState
  value: string
  label: string
  questionId: string
  /** Evidências de observação que a analista vinculou à resposta. */
  evidenceIds: string[]
}

export type Facts = Partial<Record<FactId, Fact>>

export const FACT_LABEL: Record<FactId, string> = {
  match: 'Se o registro confirma o alerta',
  sourcePrivate: 'Se a origem é um endereço privado',
  direction: 'Direção da conexão',
  action: 'Ação do firewall',
  reputation: 'Reputação informada',
  legit: 'Explicação legítima',
  delivery: 'Entrega do e-mail',
  impersonation: 'Imitação de marca ou pessoa',
  pressure: 'Pedido suspeito no conteúdo',
  attachment: 'Situação do anexo',
  access: 'Tentativa de acesso ao link',
  credentials: 'Envio de credenciais',
  otherHosts: 'Outros dispositivos envolvidos',
  otherRecipients: 'Outros destinatários',
  coverage: 'Cobertura dos registros consultados',
  allowedOther: 'Outra conexão permitida',
  compromise: 'Sinais de comprometimento',
  containment: 'Contenção',
  criticality: 'Criticidade do ativo ou da conta',
  authResult: 'Resultado das tentativas',
  authPattern: 'Padrão das tentativas',
  authContext: 'Contexto esperado do acesso',
  authAbuse: 'Evidência de acesso não autorizado',
}

/** Uma lacuna nunca satisfaz uma condição: não saber é diferente de "não". */
export function holds(condition: Condition, facts: Facts): boolean {
  if ('all' in condition) return condition.all.every((part) => holds(part, facts))
  if ('any' in condition) return condition.any.some((part) => holds(part, facts))
  if ('not' in condition) return !holds(condition.not, facts)
  const fact = facts[condition.fact]
  return fact?.state === 'known' && condition.is.includes(fact.value)
}

export const is = (fact: FactId, ...values: string[]): Condition => ({ fact, is: values })
export const all = (...parts: Condition[]): Condition => ({ all: parts })
export const any = (...parts: Condition[]): Condition => ({ any: parts })
export const not = (part: Condition): Condition => ({ not: part })

/** Fatos citados pela condição, para explicar de onde veio cada recomendação. */
export function factsIn(condition: Condition): FactId[] {
  if ('all' in condition) return condition.all.flatMap(factsIn)
  if ('any' in condition) return condition.any.flatMap(factsIn)
  if ('not' in condition) return []
  return [condition.fact]
}
