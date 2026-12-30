import type { Investigation, Playbook } from '../types'
import type { Contradiction } from './contradictions'
import { FACT_LABEL, all, any, factsIn, holds, is, type Condition, type FactId, type Facts } from './facts'

export type Suggestion =
  | 'true_positive'
  | 'false_positive'
  | 'benign_positive'
  | 'insufficient'
  | 'investigating'

export interface FiredRule {
  id: string
  text: string
  facts: FactId[]
  evidenceIds: string[]
}

export interface Gap {
  fact: FactId
  text: string
  questionId: string | null
}

export interface ClassificationResult {
  suggestion: Suggestion
  summary: string
  rules: FiredRule[]
  gaps: Gap[]
  limits: string[]
}

export interface Rule {
  id: string
  when: Condition
  text: string
}

/** Cada regra basta para sustentar atividade maliciosa, desde que tenha evidência vinculada. */
export const MALICIOUS_RULES: Rule[] = [
  { id: 'MAL-01', when: is('reputation', 'malicious'), text: 'Uma fonte consultada na investigação marcou o indicador como malicioso.' },
  { id: 'MAL-02', when: all(is('impersonation', 'yes'), is('pressure', 'yes')), text: 'A mensagem imita uma marca ou pessoa e faz um pedido suspeito.' },
  { id: 'MAL-03', when: is('credentials', 'yes'), text: 'Há registro de envio de credenciais ao destino suspeito.' },
  { id: 'MAL-04', when: is('compromise', 'confirmed'), text: 'Há comprometimento confirmado.' },
  { id: 'MAL-05', when: is('authAbuse', 'yes'), text: 'Há evidência de acesso não autorizado à conta.' },
  { id: 'MAL-06', when: all(is('authPattern', 'burst', 'spray'), is('authContext', 'no')), text: 'O padrão das tentativas indica adivinhação de senha, e a origem não é esperada.' },
]

/** Sinais que apoiam a suspeita, mas não bastam sozinhos. */
export const SUPPORTING_RULES: Rule[] = [
  { id: 'SUP-01', when: is('reputation', 'suspicious'), text: 'A fonte consultada considera o indicador suspeito, sem confirmar que é malicioso.' },
  { id: 'SUP-02', when: is('impersonation', 'yes'), text: 'A mensagem imita uma marca ou pessoa.' },
  { id: 'SUP-03', when: is('pressure', 'yes'), text: 'O conteúdo pressiona a pessoa ou pede dados.' },
  { id: 'SUP-04', when: is('compromise', 'signs'), text: 'Há atividade incomum que pode indicar comprometimento.' },
  { id: 'SUP-05', when: is('authPattern', 'burst', 'spray'), text: 'O padrão das tentativas é compatível com adivinhação de senha.' },
  { id: 'SUP-06', when: is('authContext', 'no'), text: 'O acesso foge do contexto esperado da conta.' },
]

export const BENIGN_RULES: Rule[] = [
  { id: 'BEN-01', when: is('legit', 'yes'), text: 'Existe uma explicação legítima confirmada para a atividade.' },
  { id: 'BEN-02', when: is('match', 'no'), text: 'O registro original não confirma o que o alerta descreve.' },
]

export const fire = (rules: Rule[], facts: Facts): FiredRule[] =>
  rules
    .filter((rule) => holds(rule.when, facts))
    .map((rule) => {
      const used = [...new Set(factsIn(rule.when))].filter((id) => holds(is(id, facts[id]?.value ?? ''), facts))
      return {
        id: rule.id,
        text: rule.text,
        facts: used,
        evidenceIds: [...new Set(used.flatMap((id) => facts[id]!.evidenceIds))],
      }
    })

const STATE_TEXT = {
  unverified: 'ainda não respondido',
  unknown: 'marcado como desconhecido',
  inconclusive: 'investigado, mas inconclusivo',
} as const

/** O que falta saber. "Não se aplica" não é lacuna. */
export const gapsOf = (ids: FactId[], facts: Facts): Gap[] =>
  ids.flatMap((id) => {
    const fact = facts[id]
    const state = fact?.state ?? 'unverified'
    if (state === 'known' || state === 'not_applicable') return []
    return [{ fact: id, text: `${FACT_LABEL[id]}: ${STATE_TEXT[state]}`, questionId: fact?.questionId ?? null }]
  })

const SUMMARY: Record<Suggestion, string> = {
  true_positive:
    'As evidências registradas sustentam atividade maliciosa. O alerta identificou uma ameaça real, mesmo que ela tenha sido bloqueada.',
  false_positive: 'O registro não confirma o alerta, e nada malicioso foi sustentado por evidência.',
  benign_positive:
    'O alerta descreveu algo que aconteceu, mas a atividade tem uma explicação legítima confirmada.',
  insufficient: 'O que foi registrado não sustenta uma classificação.',
  investigating: 'Ainda faltam respostas essenciais deste playbook.',
}

const LIMITS_TP = [
  'Não significa que houve comprometimento.',
  'Não significa que o incidente inteiro foi contido.',
  'Não significa que outros dispositivos ficaram de fora.',
  'Não dispensa a avaliação de escalonamento.',
]

/** Sugere. A classificação final é sempre da analista. */
export function classify(
  item: Investigation,
  playbook: Playbook,
  facts: Facts,
  contradictions: Contradiction[],
): ClassificationResult {
  const strong = fire(MALICIOUS_RULES, facts)
  const supported = strong.filter((rule) => rule.evidenceIds.length > 0)
  const support = fire(SUPPORTING_RULES, facts)
  const benign = fire(BENIGN_RULES, facts)
  const gaps = gapsOf(playbook.critical, facts)
  const unanswered = gaps.some(({ fact }) => (facts[fact]?.state ?? 'unverified') === 'unverified')
  // Um sinal de apoio já contido em uma regra mais forte não conta duas vezes.
  const covered = new Set(strong.flatMap((rule) => rule.facts))
  const rules = [...strong, ...support.filter((rule) => !rule.facts.every((id) => covered.has(id))), ...benign]
  const observed = item.evidence.some((entry) => entry.kind === 'evidence' && entry.verification !== 'disputed')

  const result = (suggestion: Suggestion, ...limits: string[]): ClassificationResult => ({
    suggestion,
    summary: SUMMARY[suggestion],
    rules,
    gaps,
    limits,
  })

  if (contradictions.length > 0) {
    return result('insufficient', 'Há informações contraditórias. Resolva-as antes de concluir.')
  }
  if (strong.length > 0 && benign.length > 0) {
    return result('insufficient', 'Há sinais maliciosos e uma explicação que os contradiz. Revise os dois lados.')
  }
  if (supported.length > 0 && observed) return result('true_positive', ...LIMITS_TP)
  if (unanswered) return result('investigating')
  if (strong.length > 0) {
    return result('insufficient', 'Há sinais maliciosos, mas nenhuma evidência vinculada às respostas que os registram.')
  }
  if (!observed) return result('insufficient', 'Nenhum fato observado em uma fonte foi registrado no caso.')
  if (benign.some((rule) => rule.evidenceIds.length > 0) && support.length === 0) {
    return holds(is('match', 'no'), facts)
      ? result('false_positive', 'Vale para os registros consultados e para a janela de tempo informada.')
      : result('benign_positive', 'No TryHackMe, escolha entre True Positive e False Positive conforme o enunciado do cenário.')
  }
  if (benign.length > 0) {
    return result(
      'insufficient',
      support.length > 0
        ? 'A explicação legítima convive com sinais suspeitos.'
        : 'A explicação legítima não tem evidência vinculada.',
    )
  }
  return result(
    'insufficient',
    'Ausência de detecção não prova que a atividade é legítima.',
    'Um IP público ou um domínio desconhecido não é malicioso por si só.',
  )
}

export const hasMaliciousSignal = (facts: Facts) =>
  holds(any(...MALICIOUS_RULES.map((rule) => rule.when)), facts)
