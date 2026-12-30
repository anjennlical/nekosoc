import { fire, gapsOf, type FiredRule, type Gap, type Rule } from './classification'
import { all, any, holds, is, not, type Facts } from './facts'
import { NO_MORE_EVIDENCE } from './scope'

export type ImpactLevel =
  | 'confirmed_compromise'
  | 'possible_compromise'
  | 'exposure'
  | 'allowed'
  | 'blocked'
  | 'inconclusive'

export interface ImpactAssessment {
  level: ImpactLevel
  rules: FiredRule[]
  gaps: Gap[]
  statement: string
}

/** Do mais grave para o menos grave. A primeira regra que dispara define o nível. */
const IMPACT_RULES: (Rule & { level: ImpactLevel })[] = [
  { id: 'IMP-01', level: 'confirmed_compromise', when: is('compromise', 'confirmed'), text: 'O comprometimento foi confirmado.' },
  { id: 'IMP-02', level: 'possible_compromise', when: is('compromise', 'signs'), text: 'Há atividade incomum depois do alerta.' },
  { id: 'IMP-03', level: 'possible_compromise', when: is('credentials', 'yes'), text: 'Credenciais podem ter sido enviadas.' },
  { id: 'IMP-04', level: 'possible_compromise', when: is('attachment', 'opened'), text: 'O anexo foi aberto.' },
  { id: 'IMP-05', level: 'possible_compromise', when: is('authAbuse', 'yes'), text: 'A conta teve acesso não autorizado.' },
  { id: 'IMP-06', level: 'possible_compromise', when: all(is('authResult', 'both', 'success'), is('authContext', 'no')), text: 'Houve autenticação bem-sucedida fora do contexto esperado.' },
  { id: 'IMP-07', level: 'exposure', when: is('allowedOther', 'yes'), text: 'Outra conexão com o destino foi permitida.' },
  { id: 'IMP-08', level: 'exposure', when: all(is('action', 'allowed'), any(is('reputation', 'malicious', 'suspicious'))), text: 'Uma conexão com um destino suspeito foi permitida.' },
  { id: 'IMP-09', level: 'exposure', when: all(is('delivery', 'delivered'), any(is('impersonation', 'yes'), is('pressure', 'yes'), is('reputation', 'malicious'))), text: 'Uma mensagem suspeita chegou à caixa de entrada.' },
  { id: 'IMP-10', level: 'allowed', when: is('action', 'allowed'), text: 'A conexão foi permitida.' },
  { id: 'IMP-11', level: 'blocked', when: is('action', 'blocked'), text: 'A tentativa registrada foi bloqueada.' },
  { id: 'IMP-12', level: 'blocked', when: is('delivery', 'blocked'), text: 'A mensagem foi retida antes de chegar à pessoa.' },
  { id: 'IMP-13', level: 'blocked', when: is('authResult', 'failed'), text: 'Todas as tentativas registradas falharam.' },
]

const STATEMENT: Record<ImpactLevel, string> = {
  confirmed_compromise: 'Há comprometimento confirmado. A resposta ao incidente tem prioridade.',
  possible_compromise: 'Há sinais compatíveis com comprometimento. Eles ainda precisam de confirmação.',
  exposure: 'Houve exposição a algo suspeito. Exposição não é o mesmo que comprometimento.',
  allowed: 'A ação foi permitida. O conteúdo e o destino precisam ser avaliados.',
  blocked: 'A ação registrada foi bloqueada. Isso não descreve o que aconteceu fora desse registro.',
  inconclusive: 'Os registros não permitem afirmar o impacto.',
}

export function assessImpact(facts: Facts): ImpactAssessment {
  const fired = fire(IMPACT_RULES, facts)
  const level = IMPACT_RULES.find((rule) => rule.id === fired[0]?.id)?.level ?? 'inconclusive'
  const applicable = (['compromise', 'allowedOther', 'credentials', 'containment'] as const).filter((id) => facts[id])
  const clean = holds(all(is('compromise', 'none'), not(is('coverage', 'none'))), facts)
  return {
    level,
    rules: fired,
    gaps: gapsOf(applicable, facts),
    statement: clean ? `${STATEMENT[level]} ${NO_MORE_EVIDENCE}` : STATEMENT[level],
  }
}
