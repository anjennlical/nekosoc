import { fire, gapsOf, type FiredRule, type Gap, type Rule } from './classification'
import type { Contradiction } from './contradictions'
import { all, any, is, type FactId, type Facts } from './facts'

export type EscalationSuggestion = 'escalate' | 'consider' | 'not_indicated' | 'insufficient'
export type Weight = 'escalate' | 'consider' | 'ignore'

/** Uma organização pode trazer a própria política sem mudar as regras. */
export interface EscalationPolicy {
  id: string
  version: string
  title: string
  weights: Record<string, Weight>
  /** Fatos que precisam estar respondidos para dizer que não há indicação de escalonar. */
  required: FactId[]
  /** Ações de remediação que esta organização trata em outro processo. */
  skipActions: string[]
}

export const ESCALATION_RULES: Rule[] = [
  { id: 'ESC-01', when: all(is('reputation', 'malicious'), any(is('action', 'allowed'), is('allowedOther', 'yes'))), text: 'Uma conexão com um destino malicioso foi permitida.' },
  { id: 'ESC-02', when: is('compromise', 'confirmed', 'signs'), text: 'Há evidência ou sinais de comprometimento.' },
  { id: 'ESC-03', when: any(is('credentials', 'yes'), is('authAbuse', 'yes')), text: 'Credenciais podem estar expostas.' },
  { id: 'ESC-04', when: any(is('otherHosts', 'yes'), is('otherRecipients', 'yes')), text: 'Há mais de um ativo ou pessoa envolvidos.' },
  { id: 'ESC-05', when: is('coverage', 'partial', 'none'), text: 'A visibilidade é insuficiente para medir o alcance.' },
  { id: 'ESC-06', when: is('criticality', 'yes'), text: 'O ativo ou a conta é crítico.' },
  { id: 'ESC-07', when: is('containment', 'needed'), text: 'Falta uma ação que depende de outra equipe.' },
  { id: 'ESC-08', when: is('attachment', 'opened'), text: 'O anexo foi aberto no dispositivo.' },
  { id: 'ESC-09', when: all(is('authResult', 'both', 'success'), is('authContext', 'no')), text: 'Houve autenticação bem-sucedida fora do contexto esperado.' },
]
const CONFLICT = 'ESC-10'

export const LAB_POLICY: EscalationPolicy = {
  id: 'lab',
  version: '1.0.0',
  title: 'Perfil de laboratório',
  weights: {
    'ESC-01': 'escalate',
    'ESC-02': 'escalate',
    'ESC-03': 'escalate',
    'ESC-04': 'consider',
    'ESC-05': 'consider',
    'ESC-06': 'consider',
    'ESC-07': 'escalate',
    'ESC-08': 'escalate',
    'ESC-09': 'escalate',
    [CONFLICT]: 'consider',
  },
  required: ['coverage', 'compromise', 'containment', 'otherHosts', 'otherRecipients', 'allowedOther', 'credentials'],
  skipActions: [],
}

/** Mais cautelosa: alcance, criticidade e contradição já pedem escalonamento. */
export const PROFESSIONAL_POLICY: EscalationPolicy = {
  ...LAB_POLICY,
  id: 'professional',
  title: 'Perfil profissional',
  weights: { ...LAB_POLICY.weights, 'ESC-04': 'escalate', 'ESC-06': 'escalate' },
}

/** Para incluir a política de uma organização, acrescente aqui e escolha no perfil de relatório. */
export const POLICIES: EscalationPolicy[] = [LAB_POLICY, PROFESSIONAL_POLICY]

export const getPolicy = (id: string) => POLICIES.find((policy) => policy.id === id) ?? LAB_POLICY

export interface EscalationResult {
  suggestion: EscalationSuggestion
  summary: string
  rules: FiredRule[]
  gaps: Gap[]
  policy: string
}

const SUMMARY: Record<EscalationSuggestion, string> = {
  escalate: 'Há motivo para escalonar, segundo a política em uso.',
  consider: 'Há pontos que pedem avaliação antes de decidir não escalonar.',
  not_indicated: 'Nenhum critério de escalonamento foi atingido com o que foi registrado.',
  insufficient: 'Faltam informações para dizer que não é preciso escalonar.',
}

/** Não recebe a classificação de propósito: um bloqueio ou um True Positive não decidem isto. */
export function assessEscalation(
  facts: Facts,
  contradictions: Contradiction[],
  policy: EscalationPolicy = LAB_POLICY,
): EscalationResult {
  const fired = fire(ESCALATION_RULES, facts)
  if (contradictions.length > 0) {
    fired.push({
      id: CONFLICT,
      text: 'As informações do caso se contradizem.',
      facts: [...new Set(contradictions.flatMap((entry) => entry.facts))],
      evidenceIds: [...new Set(contradictions.flatMap((entry) => entry.evidenceIds))],
    })
  }
  const weight = (rule: FiredRule) => policy.weights[rule.id] ?? 'consider'
  const rules = fired.filter((rule) => weight(rule) !== 'ignore')
  // Só cobra o que este playbook pergunta.
  const gaps = gapsOf(policy.required.filter((id) => facts[id]), facts)
  const suggestion = rules.some((rule) => weight(rule) === 'escalate')
    ? 'escalate'
    : rules.length > 0
      ? 'consider'
      : gaps.length > 0
        ? 'insufficient'
        : 'not_indicated'
  return { suggestion, summary: SUMMARY[suggestion], rules, gaps, policy: `${policy.title} ${policy.version}` }
}
