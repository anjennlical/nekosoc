import type { Evaluation } from '../investigation-engine/evaluate'
import { getPolicy } from '../rules/escalation'
import type { FactId, Facts } from '../rules/facts'
import type { Investigation, RemediationAction, TraceRef } from '../types'
import { say, type Phrase } from './phrases'

interface RemediationRule {
  id: string
  facts: FactId[]
  when: (is: (fact: FactId, ...values: string[]) => boolean, open: (fact: FactId) => boolean) => boolean
  text: Phrase
}

/** `open` é verdadeiro quando a pergunta existe no playbook, mas ainda não tem resposta conclusiva. */
const RULES: RemediationRule[] = [
  { id: 'REM-01', facts: ['reputation', 'action'], when: (is) => is('reputation', 'malicious') && !is('action', 'blocked'), text: say('Bloquear a URL ou o domínio malicioso no firewall e no filtro de e-mail.', 'Block the malicious URL or domain at the firewall and email gateway.') },
  { id: 'REM-02', facts: ['reputation', 'action'], when: (is) => is('reputation', 'malicious') && is('action', 'blocked'), text: say('Manter o bloqueio da URL ou do domínio malicioso.', 'Keep the malicious URL or domain blocked.') },
  { id: 'REM-03', facts: ['delivery'], when: (is) => is('delivery', 'delivered') && (is('impersonation', 'yes') || is('pressure', 'yes') || is('reputation', 'malicious')), text: say('Solicitar a remoção da mensagem das caixas de entrada que a receberam.', 'Request removal of the message from the mailboxes that received it.') },
  { id: 'REM-04', facts: ['otherRecipients'], when: (is, open) => is('otherRecipients', 'yes') || open('otherRecipients'), text: say('Verificar se o mesmo e-mail está em outras caixas de entrada.', 'Review whether the same email is present in other mailboxes.') },
  { id: 'REM-05', facts: ['access', 'attachment'], when: (is, open) => is('access', 'yes') || is('attachment', 'opened') || open('access') || open('attachment'), text: say('Investigar possíveis interações com a URL ou com o anexo.', 'Investigate potential interactions with the URL or attachment.') },
  { id: 'REM-06', facts: ['credentials', 'authAbuse'], when: (is) => is('credentials', 'yes') || is('authAbuse', 'yes'), text: say('Trocar a senha da conta, encerrar as sessões abertas e revisar o segundo fator.', 'Reset the account password, revoke active sessions and review multi-factor authentication.') },
  { id: 'REM-07', facts: ['credentials'], when: (is, open) => is('access', 'yes') && open('credentials'), text: say('Confirmar com a pessoa se dados foram enviados e avaliar a troca de senha.', 'Confirm with the user whether any data was submitted and consider a password reset.') },
  { id: 'REM-08', facts: ['compromise', 'attachment'], when: (is) => is('compromise', 'signs', 'confirmed') || is('attachment', 'opened'), text: say('Avaliar o isolamento do dispositivo e preservar os registros para análise.', 'Assess isolating the device and preserve logs for analysis.') },
  { id: 'REM-09', facts: ['action', 'allowedOther'], when: (is) => is('action', 'allowed') || is('allowedOther', 'yes'), text: say('Verificar o que foi baixado ou enviado na conexão permitida.', 'Verify what was downloaded or sent over the allowed connection.') },
  { id: 'REM-10', facts: ['otherHosts'], when: (is) => is('otherHosts', 'yes'), text: say('Repetir a verificação nos outros dispositivos encontrados.', 'Repeat the review on the other devices identified.') },
  { id: 'REM-11', facts: ['otherHosts', 'coverage'], when: (is, open) => open('otherHosts') || open('coverage') || is('coverage', 'partial', 'none'), text: say('Confirmar o alcance da exposição nas fontes de registro que ficaram de fora.', 'Confirm the scope of exposure in the log sources that were not reviewed.') },
  { id: 'REM-12', facts: ['authPattern'], when: (is) => is('authPattern', 'burst', 'spray'), text: say('Avaliar o bloqueio da origem e o limite de tentativas do serviço.', 'Assess blocking the source and enforcing login attempt limits on the service.') },
  { id: 'REM-13', facts: ['legit'], when: (is) => is('legit', 'yes'), text: say('Avaliar um ajuste na regra de detecção para a atividade legítima confirmada.', 'Consider tuning the detection rule for the confirmed legitimate activity.') },
]

export const REMEDIATION_RULES = RULES.map(({ id, text }) => ({ id, text }))

export interface CaseAction {
  id: string
  text: Phrase
  custom: boolean
  status: RemediationAction['status']
  note: string
  refs: TraceRef[]
}

function applies(rule: RemediationRule, facts: Facts) {
  const is = (id: FactId, ...values: string[]) => facts[id]?.state === 'known' && values.includes(facts[id].value)
  const open = (id: FactId) => facts[id]?.state === 'unknown' || facts[id]?.state === 'inconclusive'
  return rule.when(is, open)
}

/**
 * Ações do caso. As sugeridas dependem dos fatos e da política. A situação de cada uma só muda por
 * decisão sua: uma ação já tratada continua na lista mesmo que a sugestão deixe de valer.
 */
export function caseActions(item: Investigation, result: Evaluation): CaseAction[] {
  const saved = new Map(item.actions.map((action) => [action.id, action]))
  const skip = new Set(getPolicy(item.report.policyId).skipActions)
  const suggested = RULES.filter(
    (rule) => (applies(rule, result.facts) && !skip.has(rule.id)) || (saved.get(rule.id)?.status ?? 'recommended') !== 'recommended',
  ).map((rule): CaseAction => {
    const known = saved.get(rule.id)
    return {
      id: rule.id,
      text: rule.text,
      custom: false,
      status: known?.status ?? 'recommended',
      note: known?.note ?? '',
      refs: [
        { kind: 'rule', id: rule.id },
        ...rule.facts.flatMap((id): TraceRef[] => {
          const fact = result.facts[id]
          return fact && fact.state !== 'unverified'
            ? [{ kind: 'answer', id: fact.questionId }, ...fact.evidenceIds.map((entry): TraceRef => ({ kind: 'evidence', id: entry }))]
            : []
        }),
      ],
    }
  })
  const rules = new Set(RULES.map(({ id }) => id))
  const custom = item.actions
    .filter(({ id }) => !rules.has(id))
    .map((action): CaseAction => ({
      id: action.id, text: say(action.text, action.text), custom: true, status: action.status, note: action.note,
      refs: [{ kind: 'action', id: action.id }],
    }))
  return [...suggested, ...custom]
}
