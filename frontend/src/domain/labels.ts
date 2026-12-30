import type { RelationLevel } from './correlations/correlate'
import type { Suggestion } from './rules/classification'
import type { EscalationSuggestion } from './rules/escalation'
import type { ImpactLevel } from './rules/impact'
import type {
  ActionStatus,
  CaseStatus,
  Classification,
  Escalation,
  EvidenceBody,
  EvidenceKind,
  ImportFormat,
  IndicatorType,
  NetworkRecord,
  RelationKind,
  Reputation,
  Severity,
  SourceType,
  StageStatus,
  Verification,
} from './types'

export const SEVERITY: Record<Severity, string> = {
  critical: 'Crítica',
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa',
}

export const STATUS: Record<CaseStatus, string> = {
  open: 'Aberto',
  investigating: 'Em investigação',
  waiting: 'Aguardando',
  closed: 'Concluído',
}

export const EVIDENCE_KIND: Record<EvidenceKind, { label: string; hint: string }> = {
  evidence: { label: 'Fato observado', hint: 'O que a fonte mostra, sem interpretação' },
  reported: { label: 'Resultado informado', hint: 'O que você consultou por fora e trouxe para cá' },
  inference: { label: 'Inferência', hint: 'O que você deduz dos fatos registrados' },
  hypothesis: { label: 'Hipótese', hint: 'O que você supõe e ainda precisa testar' },
  conclusion: { label: 'Conclusão', hint: 'O que as evidências sustentam' },
}

export const EVIDENCE_FORMAT: Record<EvidenceBody['format'], string> = {
  text: 'Texto',
  log: 'Log',
  network: 'Rede',
  table: 'Tabela livre',
  records: 'Importado',
}

export const NETWORK_COLUMNS: { key: Exclude<keyof NetworkRecord, 'extra' | 'links'>; label: string; example: string }[] = [
  { key: 'timestamp', label: 'Timestamp', example: '14:07:31' },
  { key: 'sourceIp', label: 'Source IP', example: '10.0.0.5' },
  { key: 'sourcePort', label: 'Source Port', example: '51544' },
  { key: 'destinationIp', label: 'Destination IP', example: '203.0.113.10' },
  { key: 'destinationPort', label: 'Destination Port', example: '443' },
  { key: 'protocol', label: 'Protocol', example: 'TCP' },
  { key: 'url', label: 'URL', example: 'http://site.example' },
  { key: 'action', label: 'Action', example: 'Blocked' },
  { key: 'datasource', label: 'Datasource', example: 'firewall' },
]

export const INDICATOR_TYPE: Record<IndicatorType, string> = {
  ip: 'IP',
  domain: 'Domínio',
  url: 'URL',
  hash: 'Hash',
  email: 'E-mail',
}

export const REPUTATION: Record<Reputation, string> = {
  malicious: 'Maliciosa',
  suspicious: 'Suspeita',
  clean: 'Limpa',
  unknown: 'Desconhecida',
}

export const STAGE_STATUS: Record<StageStatus | 'current', string> = {
  done: 'Concluída',
  current: 'Etapa atual',
  pending: 'Pendente',
  partial: 'Em andamento',
  insufficient: 'Informação insuficiente',
  review: 'Precisa de revisão',
}

export const CLASSIFICATION: Record<Exclude<Classification, ''>, string> = {
  true_positive: 'True Positive',
  false_positive: 'False Positive',
  inconclusive: 'Inconclusivo',
}

export const ESCALATION: Record<Exclude<Escalation, ''>, string> = {
  yes: 'Escalonar',
  no: 'Não escalonar',
}

export const CASE_CATEGORIES = [
  'Phishing / Firewall',
  'Phishing',
  'URL maliciosa',
  'Autenticação',
  'Malware',
  'Força bruta',
  'Acesso não autorizado',
  'Exfiltração de dados',
  'Processo suspeito',
]

export const NOTE_CATEGORIES = [
  'Redes',
  'Linux',
  'Splunk',
  'Wazuh',
  'Protocolos',
  'Modelo OSI',
  'Procedimentos SOC',
]

export const ACTION_STATUS: Record<ActionStatus, string> = {
  recommended: 'Recomendada',
  pending: 'Pendente',
  done: 'Confirmada como executada',
  not_applicable: 'Não aplicável',
}

export const RELATION_KIND: Record<RelationKind, string> = {
  'email-url': 'E-mail e URL',
  'url-connection': 'URL e conexão',
  'ip-asset': 'IP e ativo',
  'user-device': 'Conta e dispositivo',
  'hash-file': 'Hash e arquivo',
  'indicator-case': 'Indicador e investigação',
  other: 'Outra relação',
}

export const IMPORT_FORMAT: Record<ImportFormat, string> = {
  json: 'JSON',
  ndjson: 'JSON por linha',
  csv: 'CSV',
  tsv: 'TSV',
  table: 'Tabela de SIEM',
  kv: 'chave=valor',
  headers: 'Campos por linha',
  text: 'Texto livre',
}

export const SOURCE_TYPE: Record<SourceType, string> = {
  siem: 'SIEM',
  firewall: 'Firewall',
  email: 'E-mail',
  threat_intel: 'Threat Intelligence',
  inventory: 'Inventário de ativos',
  manual: 'Observação manual',
}

export const VERIFICATION: Record<Verification, string> = {
  unverified: 'Não verificada',
  verified: 'Conferida na fonte',
  disputed: 'Contestada',
}

export const SUGGESTION: Record<Suggestion, string> = {
  true_positive: 'True Positive',
  false_positive: 'False Positive',
  benign_positive: 'Benign Positive',
  insufficient: 'Evidência insuficiente',
  investigating: 'Em investigação',
}

export const IMPACT_LEVEL: Record<ImpactLevel, string> = {
  confirmed_compromise: 'Comprometimento confirmado',
  possible_compromise: 'Possível comprometimento',
  exposure: 'Potencial exposição',
  allowed: 'Ação permitida',
  blocked: 'Ação bloqueada',
  inconclusive: 'Impacto inconclusivo',
}

export const ESCALATION_SUGGESTION: Record<EscalationSuggestion, string> = {
  escalate: 'Escalonar',
  consider: 'Avaliar escalonamento',
  not_indicated: 'Sem indicação de escalonar',
  insufficient: 'Informação insuficiente',
}

export const RELATION_LEVEL: Record<RelationLevel, string> = {
  hypothesis: 'Hipótese de causa',
  direct: 'Correspondência direta',
  contextual: 'Relação contextual',
  insufficient: 'Evidência insuficiente',
}
