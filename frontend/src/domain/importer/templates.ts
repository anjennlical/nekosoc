import { logicalField } from '../entities/extract'
import type { TableTemplateId } from '../types'

export interface TableTemplate {
  id: TableTemplateId
  title: string
  columns: { id: string; label: string }[]
}

/** As colunas usam o nome lógico do campo, por isso as regras do motor leem estas tabelas. */
export const TABLE_TEMPLATES: TableTemplate[] = [
  {
    id: 'network',
    title: 'Network Events',
    columns: [
      { id: 'time', label: 'Timestamp' },
      { id: 'sourceIp', label: 'Source IP' },
      { id: 'destinationIp', label: 'Destination IP' },
      { id: 'sourcePort', label: 'Source Port' },
      { id: 'destinationPort', label: 'Destination Port' },
      { id: 'protocol', label: 'Protocol' },
      { id: 'url', label: 'URL' },
      { id: 'action', label: 'Action' },
      { id: 'datasource', label: 'Datasource' },
    ],
  },
  {
    id: 'email',
    title: 'Email Investigation',
    columns: [
      { id: 'time', label: 'Timestamp' },
      { id: 'sender', label: 'Sender' },
      { id: 'recipient', label: 'Recipient' },
      { id: 'subject', label: 'Subject' },
      { id: 'action', label: 'Delivery status' },
      { id: 'url', label: 'URLs' },
      { id: 'attachment', label: 'Attachments' },
      { id: 'datasource', label: 'Datasource' },
    ],
  },
  {
    id: 'auth',
    title: 'Authentication Events',
    columns: [
      { id: 'time', label: 'Timestamp' },
      { id: 'user', label: 'Username' },
      { id: 'sourceIp', label: 'Source IP' },
      { id: 'destinationIp', label: 'Destination' },
      { id: 'action', label: 'Authentication result' },
      { id: 'service', label: 'Service' },
      { id: 'datasource', label: 'Datasource' },
    ],
  },
  {
    id: 'intel',
    title: 'Threat Intelligence',
    columns: [
      { id: 'indicator', label: 'Indicator' },
      { id: 'indicatorType', label: 'Indicator type' },
      { id: 'reputation', label: 'Reputation' },
      { id: 'verificationSource', label: 'Verification source' },
      { id: 'verificationDate', label: 'Verification date' },
      { id: 'observations', label: 'Observations' },
    ],
  },
  { id: 'generic', title: 'Outros campos', columns: [] },
]

export const getTableTemplate = (id: TableTemplateId) => TABLE_TEMPLATES.find((entry) => entry.id === id)!

const INTEL: Record<string, string> = {
  indicator: 'indicator ioc observable value indicador',
  indicatorType: 'indicatortype ioctype type tipo',
  reputation: 'reputation verdict disposition reputacao veredito',
  verificationSource: 'verificationsource source provider fonte vendor',
  verificationDate: 'verificationdate date checked lastseen data',
  observations: 'observations comment comments notes description observacoes',
}
const plain = (name: string) => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Coluna do template para um campo da fonte. null quando não há correspondência conhecida. */
export function columnFor(template: TableTemplateId, name: string): string | null {
  // Campos aninhados, como data.srcip, valem pelo último trecho.
  const names = [name, name.split('.').at(-1)!]
  for (const candidate of names) {
    if (template === 'intel') {
      const found = Object.entries(INTEL).find(([, aliases]) => aliases.split(' ').includes(plain(candidate)))
      if (found) return found[0]
    }
    const field = logicalField(candidate)
    if (field) return field
  }
  return null
}

/** Escolhe a tabela pelos campos presentes. Na dúvida, fica em "Outros campos". */
export function guessTemplate(names: string[]): TableTemplateId {
  const fields = new Set(names.map((name) => columnFor('generic', name)))
  const has = (...ids: string[]) => ids.every((id) => fields.has(id))
  const words = new Set(names.map(plain))
  if ((words.has('indicator') || words.has('ioc') || words.has('indicador')) && !has('destinationIp')) return 'intel'
  if (has('sender') || (has('recipient') && has('subject'))) return 'email'
  if (has('user') && !has('url') && !has('destinationPort') && (has('action') || has('service') || has('sourceIp'))) return 'auth'
  if (has('sourceIp') || has('destinationIp') || has('url')) return 'network'
  return 'generic'
}
