/** Nome lógico de cada campo. O nome real depende do SIEM e vem do mapeamento. */
export type LogicalField =
  | 'time'
  | 'sourceIp'
  | 'sourcePort'
  | 'destinationIp'
  | 'destinationPort'
  | 'protocol'
  | 'url'
  | 'action'
  | 'datasource'
  | 'sender'
  | 'recipient'
  | 'subject'
  | 'attachment'
  | 'user'
  | 'host'
  | 'service'
  | 'eventId'
  | 'hash'

export type FieldMapping = Record<LogicalField, string>

export type TemplateId =
  | 'raw-search'
  | 'source'
  | 'destination'
  | 'url'
  | 'sender'
  | 'recipient'
  | 'datasource'
  | 'pivot-destination'
  | 'pivot-source'
  | 'history-source'
  | 'scope-destination'
  | 'scope-url'
  | 'temporal'
  | 'group-actions'
  | 'email-campaign'
  | 'email-url'
  | 'firewall-connections'
  | 'firewall-allowed'
  | 'auth-user'
  | 'auth-origin'
  | 'auth-summary'

export const FIELD_LABEL: Record<LogicalField, string> = {
  time: 'Horário',
  sourceIp: 'IP de origem',
  sourcePort: 'Porta de origem',
  destinationIp: 'IP de destino',
  destinationPort: 'Porta de destino',
  protocol: 'Protocolo',
  url: 'URL',
  action: 'Ação',
  datasource: 'Fonte de dados',
  sender: 'Remetente',
  recipient: 'Destinatário',
  subject: 'Assunto',
  attachment: 'Anexo',
  user: 'Usuário',
  host: 'Host',
  service: 'Serviço',
  eventId: 'ID do evento',
  hash: 'Hash',
}

/** Nomes do laboratório do TryHackMe informados na especificação; os demais seguem o mesmo estilo. */
export const LAB_MAPPING: FieldMapping = {
  time: '_time',
  sourceIp: 'SourceIP',
  sourcePort: 'SourcePort',
  destinationIp: 'DestinationIP',
  destinationPort: 'DestinationPort',
  protocol: 'Protocol',
  url: 'URL',
  action: 'Action',
  datasource: 'datasource',
  sender: 'sender',
  recipient: 'recipient',
  subject: 'subject',
  attachment: 'attachment',
  user: 'user',
  host: 'host',
  service: 'service',
  eventId: 'EventID',
  hash: 'hash',
}

/** Só nomes simples: qualquer outra coisa poderia mudar o sentido da consulta. */
export const isFieldName = (name: string) => /^[A-Za-z_][\w.]{0,63}$/.test(name)
