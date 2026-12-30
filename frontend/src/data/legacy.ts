import { LAB_MAPPING } from '../domain/query-builder/fields'
import { analyzeEntity } from '../domain/entities/analyze'
import { newRun } from '../domain/playbooks/registry'
import { newReport } from '../domain/report'
import type { Evidence, Indicator, RichDoc, WorkspaceData } from '../domain/types'
import { doc, paragraph } from './demo'
import { upgradeCase, type CaseV2 } from './migrate'

type Row = Record<string, string | number | null>
export type LegacyTables = Record<string, Row[]>

const str = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value))
/** O banco antigo guarda UTC sem fuso. */
const utc = (value: string | number | null) => new Date(`${str(value).replace(' ', 'T').slice(0, 19)}Z`).toISOString()
const local = (day: string, clock: string) => new Date(`${day}T${clock.slice(0, 8)}`)
const lines = (text: string): RichDoc[] => text.split(/\r?\n/).filter((line) => line.trim()).map((line) => paragraph(line))

const STATUS: Record<string, CaseV2['status']> = { open: 'open', in_progress: 'investigating', on_hold: 'waiting', closed: 'closed' }
const SOURCE: Record<string, Evidence['sourceType']> = { log: 'siem', query: 'siem', email: 'email', network: 'firewall' }
const TYPE: Record<string, Indicator['type']> = {
  source_ip: 'ip', destination_ip: 'ip', sender: 'email', recipient: 'email', url: 'url', domain: 'domain', hash: 'hash',
}
const ROLE: Record<string, string> = { source_ip: 'IP de origem', destination_ip: 'IP de destino', sender: 'Remetente', recipient: 'Destinatário' }

/**
 * Converte os casos da v0.1. Os exemplos daquela versão ficam de fora. O que não tem campo
 * correspondente vai para as anotações, com o nome que tinha.
 */
export function convertLegacy(tables: LegacyTables): WorkspaceData {
  const own = (name: string) => (tables[name] ?? []).filter((row) => !row.is_demo)
  const of = (name: string, id: string | number | null) => (tables[name] ?? []).filter((row) => row.investigation_id === id)
  const cases = own('investigations').map((row) => {
    const id = `v01-${row.id}`
    const updatedAt = utc(row.updated_at)
    const report = newReport()
    const classification = str(row.classification)
    report.classification = classification === 'true_positive' || classification === 'false_positive' ? classification : ''
    report.escalation = row.escalation === 'escalated' ? 'yes' : row.escalation === 'not_required' ? 'no' : ''
    report.sections.pt.escalationReason = str(row.escalation_reason)
    const closed = row.status === 'closed'
    if (closed) report.finalizedAt = updatedAt
    const steps = of('steps', row.id)
    const notes = doc(
      paragraph('Importado da versão 0.1.'),
      ...(classification === 'benign_true_positive' ? [paragraph('Classificação anterior: Benign True Positive.')] : []),
      ...(str(row.conclusion).trim() ? [paragraph('Conclusão:'), ...lines(str(row.conclusion))] : []),
      ...of('notes', row.id).flatMap((note) => lines(str(note.body))),
      ...(steps.length > 0 ? [paragraph('Etapas do roteiro anterior:'), ...steps.map((step) => paragraph(`${step.done ? 'Feita' : 'Não feita'}: ${str(step.title)}`))] : []),
    )
    const old: CaseV2 = {
      id,
      alertId: str(row.external_id) || `V01-${row.id}`,
      title: str(row.title),
      category: str(row.category),
      severity: row.severity === 'informational' ? 'low' : (str(row.severity) as CaseV2['severity']),
      status: STATUS[str(row.status)] ?? 'open',
      alertSource: str(row.alert_source),
      eventTime: str(row.event_time).replace(' ', 'T').slice(0, 19),
      detectedAt: '',
      window: { from: '', to: '' },
      summary: str(row.description),
      isDemo: false,
      mode: 'free',
      evidenceSeq: Number(row.evidence_seq) || 0,
      evidence: of('evidence', row.id).map((entry) => ({
        id: `${id}-e${entry.id}`,
        caseId: id,
        number: Number(entry.number),
        kind: 'evidence',
        title: str(entry.title),
        sourceType: SOURCE[str(entry.kind)] ?? 'manual',
        source: str(entry.source),
        verification: 'unverified',
        observedAt: '',
        body: { format: 'log', text: str(entry.content) },
        observation: str(entry.analysis),
        createdAt: utc(entry.created_at),
      })),
      indicators: of('indicators', row.id).map((entry) => {
        const type = TYPE[str(entry.type)] ?? 'domain'
        const role = ROLE[str(entry.type)]
        return {
          id: `${id}-i${entry.id}`,
          type,
          value: analyzeEntity(str(entry.value))?.value ?? str(entry.value),
          reputation: str(entry.reputation) as Indicator['reputation'],
          source: str(entry.source),
          notes: [role, str(entry.notes)].filter(Boolean).join('. '),
          createdAt: utc(entry.created_at),
        }
      }),
      timeline: [],
      notes,
      run: newRun(),
      queries: [],
      relations: [],
      quiz: {},
      history: [{ id: `${id}-imported`, at: updatedAt, key: 'migrated', text: 'Caso importado da versão 0.1' }],
      report,
      createdAt: utc(row.created_at),
      updatedAt,
      closedAt: closed ? updatedAt : null,
    }
    return upgradeCase(old)
  })
  const shiftCases = tables.shift_investigations ?? []
  const noteCases = tables.knowledge_investigations ?? []
  const known = new Set(cases.map(({ id }) => id))
  const linked = (rows: Row[], key: string, id: string | number | null) =>
    rows.filter((row) => row[key] === id).map((row) => `v01-${row.investigation_id}`).filter((entry) => known.has(entry))
  return {
    version: 3,
    lastCaseId: null,
    cases,
    shifts: own('shifts').map((row) => {
      const start = local(str(row.date), str(row.start_time))
      const end = row.end_time ? local(str(row.date), str(row.end_time)) : start
      // Um turno que passou da meia-noite termina no dia seguinte.
      if (end < start) end.setDate(end.getDate() + 1)
      return {
        id: `v01-turno-${row.id}`,
        title: str(row.title),
        startedAt: start.toISOString(),
        endedAt: end.toISOString(),
        pauses: [],
        caseIds: linked(shiftCases, 'shift_id', row.id),
        notes: [str(row.context), str(row.notes), row.end_time ? '' : 'O fim deste turno não foi registrado na versão 0.1.'].filter((text) => text.trim()).join('\n'),
        activities: [],
        handoff: '',
        closing: null,
        isDemo: false,
      }
    }),
    notebook: own('knowledge_notes').map((row) => ({
      id: `v01-nota-${row.id}`,
      title: str(row.title),
      category: str(row.category),
      tags: [],
      favorite: false,
      caseId: linked(noteCases, 'knowledge_note_id', row.id)[0] ?? null,
      body: doc(...(str(row.body).trim() ? lines(str(row.body)) : [{ type: 'paragraph' }])),
      isDemo: false,
      createdAt: utc(row.created_at),
      updatedAt: utc(row.updated_at),
    })),
    fieldMapping: LAB_MAPPING,
    learning: {},
    profiles: [],
    defaultProfileId: 'tryhackme',
  }
}
