import type { FactId, FactState } from '../rules/facts'
import type { Language } from '../types'

/** O mesmo conteúdo nos dois idiomas. Quem monta o relatório nunca escolhe só um. */
export type Phrase = Record<Language, string>
export const say = (pt: string, en: string): Phrase => ({ pt, en })

/** Versão das frases e das condições. Fica gravada em cada seção gerada. */
export const TEMPLATE_VERSION = '1.0.0'

export const RULE_EN: Record<string, string> = {
  'MAL-01': 'A source consulted during the investigation reported the indicator as malicious.',
  'MAL-02': 'The message impersonates a brand or person and makes a suspicious request.',
  'MAL-03': 'There is a record of credentials being submitted to the suspicious destination.',
  'MAL-04': 'Compromise has been confirmed.',
  'MAL-05': 'There is evidence of unauthorized access to the account.',
  'MAL-06': 'The attempt pattern indicates password guessing, and the source is not expected.',
  'SUP-01': 'The source consulted considers the indicator suspicious, without confirming it as malicious.',
  'SUP-02': 'The message impersonates a brand or person.',
  'SUP-03': 'The content pressures the recipient or asks for data.',
  'SUP-04': 'There is unusual activity that may indicate compromise.',
  'SUP-05': 'The attempt pattern is consistent with password guessing.',
  'SUP-06': 'The access does not match the expected context of the account.',
  'BEN-01': 'There is a confirmed legitimate explanation for the activity.',
  'BEN-02': 'The original record does not confirm what the alert describes.',
  'IMP-01': 'Compromise was confirmed.',
  'IMP-02': 'Unusual activity was observed after the alert.',
  'IMP-03': 'Credentials may have been submitted.',
  'IMP-04': 'The attachment was opened.',
  'IMP-05': 'The account was accessed without authorization.',
  'IMP-06': 'There was a successful authentication outside the expected context.',
  'IMP-07': 'Another connection to the destination was allowed.',
  'IMP-08': 'A connection to a suspicious destination was allowed.',
  'IMP-09': 'A suspicious message reached the inbox.',
  'IMP-10': 'The connection was allowed.',
  'IMP-11': 'The recorded attempt was blocked.',
  'IMP-12': 'The message was held before reaching the recipient.',
  'IMP-13': 'All recorded attempts failed.',
  'ESC-01': 'A connection to a malicious destination was allowed.',
  'ESC-02': 'There is evidence or there are signs of compromise.',
  'ESC-03': 'Credentials may be exposed.',
  'ESC-04': 'More than one asset or person is involved.',
  'ESC-05': 'Visibility is insufficient to measure the scope.',
  'ESC-06': 'The asset or account is critical.',
  'ESC-07': 'An action that depends on another team is still required.',
  'ESC-08': 'The attachment was opened on the device.',
  'ESC-09': 'There was a successful authentication outside the expected context.',
  'ESC-10': 'The case information is contradictory.',
}

export const FACT_EN: Record<FactId, string> = {
  match: 'Whether the record confirms the alert',
  sourcePrivate: 'Whether the source is a private address',
  direction: 'Connection direction',
  action: 'Firewall action',
  reputation: 'Reported reputation',
  legit: 'Legitimate explanation',
  delivery: 'Email delivery',
  impersonation: 'Impersonation of a brand or person',
  pressure: 'Suspicious request in the content',
  attachment: 'Attachment status',
  access: 'Attempt to access the link',
  credentials: 'Credential submission',
  otherHosts: 'Other devices involved',
  otherRecipients: 'Other recipients',
  coverage: 'Coverage of the reviewed logs',
  allowedOther: 'Another allowed connection',
  compromise: 'Signs of compromise',
  containment: 'Containment',
  criticality: 'Criticality of the asset or account',
  authResult: 'Result of the attempts',
  authPattern: 'Pattern of the attempts',
  authContext: 'Expected access context',
  authAbuse: 'Evidence of unauthorized access',
}

export const STATE_PHRASE: Record<Exclude<FactState, 'known' | 'not_applicable'>, Phrase> = {
  unverified: say('não verificado', 'not verified'),
  unknown: say('desconhecido', 'unknown'),
  inconclusive: say('investigado, mas inconclusivo', 'investigated, but inconclusive'),
}

export const CONTRADICTION_EN: Record<string, string> = {
  'action-allowed': 'The recorded answer says the firewall blocked the activity, but the evidence contains an allowed connection.',
  'action-blocked': 'The recorded answer says the firewall allowed the activity, but the evidence only shows blocked connections.',
  'other-allowed': 'The recorded answer says no connection was allowed, but the evidence contains an allowed connection.',
  'other-hosts': 'The recorded answer says no other devices were involved, but the evidence shows more than one source for the same destination.',
  'source-range': 'The recorded answer about the source address range does not match the address.',
  reputation: 'The recorded answer says there was no detection, but a case indicator is marked as malicious.',
}

export const DECISION: Record<string, Phrase> = {
  true_positive: say('True Positive', 'True Positive'),
  false_positive: say('False Positive', 'False Positive'),
  inconclusive: say('Inconclusivo', 'Inconclusive'),
  yes: say('Sim', 'Yes'),
  no: say('Não', 'No'),
}

export const ENTITY_TYPE: Record<string, Phrase> = {
  ip: say('Endereço IP', 'IP address'),
  domain: say('Domínio', 'Domain'),
  url: say('URL', 'URL'),
  hash: say('Hash', 'Hash'),
  email: say('Conta de e-mail', 'Email account'),
  port: say('Porta', 'Port'),
  user: say('Conta de usuário', 'User account'),
  host: say('Dispositivo', 'Host'),
  event: say('Evento', 'Event'),
}

export const REPUTATION_PHRASE: Record<string, Phrase> = {
  malicious: say('maliciosa', 'malicious'),
  suspicious: say('suspeita', 'suspicious'),
  clean: say('limpa', 'clean'),
  unknown: say('desconhecida', 'unknown'),
}

export const SEVERITY_PHRASE: Record<string, Phrase> = {
  low: say('Baixa', 'Low'),
  medium: say('Média', 'Medium'),
  high: say('Alta', 'High'),
  critical: say('Crítica', 'Critical'),
}

export const VERIFICATION_PHRASE: Record<string, Phrase> = {
  unverified: say('não verificada', 'not verified'),
  verified: say('conferida na fonte', 'verified at the source'),
  disputed: say('contestada', 'disputed'),
}

export const KIND_PHRASE: Record<string, Phrase> = {
  evidence: say('fato observado', 'observed fact'),
  reported: say('resultado informado', 'reported result'),
  inference: say('inferência', 'inference'),
  hypothesis: say('hipótese', 'hypothesis'),
  conclusion: say('conclusão', 'conclusion'),
}

export const IMPACT_PHRASE: Record<string, Phrase> = {
  confirmed_compromise: say('O comprometimento está confirmado.', 'Compromise is confirmed.'),
  possible_compromise: say('Há sinais compatíveis com comprometimento, que ainda precisam de confirmação.', 'There are signs consistent with compromise, which still require confirmation.'),
  exposure: say('Houve exposição a algo suspeito. Exposição não é o mesmo que comprometimento.', 'There was exposure to suspicious content. Exposure is not the same as compromise.'),
  allowed: say('A atividade registrada foi permitida.', 'The recorded activity was allowed.'),
  blocked: say('A atividade registrada foi bloqueada. Isso não descreve o que aconteceu fora dos registros consultados.', 'The recorded activity was blocked. This does not describe anything outside the reviewed logs.'),
  inconclusive: say('Os registros não permitem afirmar o impacto.', 'The records do not allow the impact to be determined.'),
}
