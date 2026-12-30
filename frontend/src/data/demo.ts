import { localStamp } from '../domain/dates'
import { FIREWALL_PLAYBOOK } from '../domain/playbooks/firewall'
import { newRun } from '../domain/playbooks/registry'
import { LAB_MAPPING } from '../domain/query-builder/fields'
import { newReport } from '../domain/report'
import type { Investigation, NotebookNote, RichDoc, WorkspaceData } from '../domain/types'
import { upgradeCase, type CaseV2 } from './migrate'

/**
 * Dados inteiramente sintéticos. IPs das faixas de documentação (RFC 5737) ou privadas, e
 * domínios .example (RFC 2606), que não existem na internet.
 */

export const text = (value: string, ...marks: string[]): RichDoc => ({
  type: 'text',
  text: value,
  ...(marks.length && { marks: marks.map((type) => ({ type })) }),
})
export const paragraph = (...content: (RichDoc | string)[]): RichDoc => ({
  type: 'paragraph',
  content: content.map((part) => (typeof part === 'string' ? text(part) : part)),
})
const list = (...items: string[]): RichDoc => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
})
const code = (value: string): RichDoc => ({ type: 'codeBlock', content: [text(value)] })
const table = (...rows: string[][]): RichDoc => ({
  type: 'table',
  content: rows.map((row, index) => ({
    type: 'tableRow',
    content: row.map((cell) => ({
      type: index === 0 ? 'tableHeader' : 'tableCell',
      content: [paragraph(cell)],
    })),
  })),
})
export const doc = (...content: RichDoc[]): RichDoc => ({ type: 'doc', content })
export const emptyDoc = () => doc({ type: 'paragraph' })

const URL = 'http://rastreio-entrega.example/confirmar?pedido=48213'

function demoCaseV2(now: Date): CaseV2 {
  const day = localStamp(new Date(now.getTime() - 86_400_000)).slice(0, 10)
  const created = now.toISOString()
  const run = newRun(FIREWALL_PLAYBOOK)
  const report = newReport()

  run.stage = 'scope'
  run.questionId = 'scope.hosts'
  run.flags = { correlation: 'review' }
  run.answers = {
    'triage.action': { value: 'blocked', evidenceIds: ['demo-e1'] },
    'triage.match': { value: 'yes', evidenceIds: ['demo-e1'] },
    'triage.summary': {
      value: 'Às 14:07, o host 10.20.2.17 tentou abrir uma URL marcada como maliciosa e o firewall bloqueou.',
    },
    'entities.source': { value: '10.20.2.17' },
    'entities.private': { value: 'yes' },
    'entities.owner': { value: 'yes' },
    'entities.destination': { value: '203.0.113.11' },
    'entities.port': { value: '80' },
    'indicators.url': { value: URL },
    'indicators.reputation': { value: 'malicious', evidenceIds: ['demo-e4'] },
    'correlation.origin': { value: 'email', evidenceIds: ['demo-e2'] },
    'correlation.sequence': {
      value: 'O e-mail chegou às 14:02 e o bloqueio aconteceu às 14:07.',
      remark: 'Conferir se os dois relógios usam o mesmo fuso.',
    },
  }

  report.evidenceIds = ['demo-e1', 'demo-e2']

  return {
    id: 'lab-8816',
    alertId: 'LAB-8816',
    title: 'Acesso a URL de phishing bloqueado',
    category: 'URL maliciosa',
    severity: 'high',
    status: 'investigating',
    alertSource: 'Firewall do laboratório',
    eventTime: `${day}T14:07:31`,
    detectedAt: `${day}T14:07:40`,
    window: { from: `${day}T13:00:00`, to: `${day}T15:00:00` },
    summary:
      'Um e-mail falso de entrega levou um dispositivo a tentar abrir uma URL maliciosa. O firewall bloqueou a conexão.',
    isDemo: true,
    mode: 'guided',
    evidenceSeq: 4,
    evidence: [
      {
        id: 'demo-e1',
        caseId: 'lab-8816',
        number: 1,
        kind: 'evidence',
        title: 'Conexão bloqueada pelo firewall',
        sourceType: 'firewall',
        source: 'Firewall do laboratório',
        verification: 'verified',
        observedAt: `${day}T14:07:31`,
        body: {
          format: 'network',
          records: [
            {
              timestamp: `${day} 14:07:31`,
              sourceIp: '10.20.2.17',
              sourcePort: '51544',
              destinationIp: '203.0.113.11',
              destinationPort: '80',
              protocol: 'TCP',
              url: URL,
              action: 'Blocked',
              datasource: 'firewall',
            },
          ],
        },
        observation: 'O registro cita a mesma URL do e-mail.',
        createdAt: created,
      },
      {
        id: 'demo-e2',
        caseId: 'lab-8816',
        number: 2,
        kind: 'evidence',
        title: 'E-mail falso de entrega',
        sourceType: 'email',
        source: 'Caixa de entrada do laboratório',
        verification: 'verified',
        observedAt: `${day}T14:02:10`,
        body: {
          format: 'log',
          text: `From: "Central de Entregas" <avisos@rastreio-entrega.example>
To: analista.lab@empresa-lab.example
Date: ${day} 14:02:10
Subject: Sua encomenda está retida: confirme o endereço em 24h

Não conseguimos entregar seu pacote.
Confirme seus dados para evitar a devolução:
${URL}`,
        },
        observation: 'Urgência artificial e pedido de dados pessoais.',
        createdAt: created,
      },
      {
        id: 'demo-e3',
        caseId: 'lab-8816',
        number: 3,
        kind: 'hypothesis',
        title: 'A pessoa clicou no link do e-mail',
        sourceType: 'manual',
        source: 'Comparação entre E-01 e E-02',
        verification: 'unverified',
        observedAt: `${day}T14:07:31`,
        body: {
          format: 'text',
          text: 'Cinco minutos separam o recebimento e a tentativa de acesso, com a mesma URL. Falta confirmar com quem usa o dispositivo.',
        },
        observation: '',
        createdAt: created,
      },
      {
        id: 'demo-e4',
        caseId: 'lab-8816',
        number: 4,
        kind: 'reported',
        title: 'Reputação da URL',
        sourceType: 'threat_intel',
        source: 'Reputação demonstrativa',
        verification: 'unverified',
        observedAt: `${day}T14:20:00`,
        body: { format: 'text', text: `${URL}\nResultado informado: maliciosa` },
        observation: 'Dado fictício. Nenhuma consulta foi feita.',
        createdAt: created,
      },
    ],
    indicators: [
      {
        id: 'demo-i1',
        type: 'url',
        value: URL,
        reputation: 'malicious',
        source: 'Reputação demonstrativa',
        notes: 'Presente no e-mail e no log do firewall.',
        createdAt: created,
      },
      {
        id: 'demo-i2',
        type: 'domain',
        value: 'rastreio-entrega.example',
        reputation: 'malicious',
        source: 'Reputação demonstrativa',
        notes: '',
        createdAt: created,
      },
      {
        id: 'demo-i3',
        type: 'ip',
        value: '203.0.113.11',
        reputation: 'suspicious',
        source: 'Log do firewall',
        notes: 'Destino da conexão, porta 80.',
        createdAt: created,
      },
      {
        id: 'demo-i4',
        type: 'ip',
        value: '10.20.2.17',
        reputation: 'unknown',
        source: '',
        notes: 'Dispositivo interno observado.',
        createdAt: created,
      },
    ],
    timeline: [
      {
        id: 'demo-t1',
        at: `${day}T14:02:10`,
        icon: 'mail',
        title: 'E-mail recebido',
        description: 'Mensagem falsa de entrega com um link para confirmar dados.',
        tags: ['E-mail', 'Phishing'],
      },
      {
        id: 'demo-t2',
        at: `${day}T14:07:31`,
        icon: 'shield',
        title: 'Firewall bloqueou',
        description: 'Conexão de 10.20.2.17 para 203.0.113.11, porta 80, bloqueada.',
        tags: ['Firewall', 'Bloqueio'],
      },
      {
        id: 'demo-t3',
        at: `${day}T14:09:00`,
        icon: 'search',
        title: 'Busca no SIEM',
        description: 'Primeira busca pelo IP de destino. Um dispositivo observado até aqui.',
        tags: ['SIEM', 'Escopo'],
      },
    ],
    notes: doc(
      paragraph(
        'O bloqueio responde ',
        text('se a conexão passou', 'bold'),
        '. Ainda falta entender por que ela foi tentada.',
      ),
      list('Repetir a busca pelo domínio, não só pelo IP', 'Ver quem mais recebeu o e-mail'),
    ),
    run,
    queries: [],
    relations: [],
    quiz: {},
    history: [{ id: 'demo-h1', key: 'created', at: created, text: 'Investigação de demonstração aberta' }],
    report,
    createdAt: created,
    updatedAt: created,
    closedAt: null,
  }
}

const DEMO_LINKS: Record<string, string[]> = { 'demo-t1': ['demo-e2'], 'demo-t2': ['demo-e1'] }

export function demoCase(now = new Date()): Investigation {
  const item = upgradeCase(demoCaseV2(now))
  return {
    ...item,
    timezone: '-03:00',
    entities: item.entities.map((entity, index) => ({
      ...entity,
      id: `demo-n${index + 1}`,
      status: ['10.20.2.17', 'analista.lab@empresa-lab.example'].includes(entity.value) ? 'accepted' : 'suggested',
    })),
    timeline: item.timeline.map((event) => ({ ...event, timezone: '-03:00', evidenceIds: DEMO_LINKS[event.id] ?? [] })),
  }
}

export function demoNotebook(now = new Date()): NotebookNote[] {
  const stamp = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString()
  const note = (
    id: string,
    hoursAgo: number,
    fields: Pick<NotebookNote, 'title' | 'category' | 'tags' | 'body'> & Partial<NotebookNote>,
  ): NotebookNote => ({
    id,
    favorite: false,
    caseId: null,
    isDemo: true,
    createdAt: stamp(hoursAgo),
    updatedAt: stamp(hoursAgo),
    ...fields,
  })
  return [
    note('demo-n1', 0, {
      title: 'Buscar um destino no Splunk',
      category: 'Splunk',
      tags: ['spl', 'escopo'],
      favorite: true,
      caseId: 'lab-8816',
      body: doc(
        paragraph('Para medir o escopo, comece pelo destino e veja quais origens aparecem:'),
        code(
          'DestinationIP="203.0.113.11" | stats count by SourceIP, Action',
        ),
        paragraph('Se o domínio tiver mais de um IP, repita a busca pela URL.'),
      ),
    }),
    note('demo-n2', 26, {
      title: 'Portas que aparecem toda hora',
      category: 'Redes',
      tags: ['portas', 'tcp'],
      body: doc(
        table(
          ['Porta', 'Protocolo', 'Uso comum'],
          ['22', 'TCP', 'SSH'],
          ['53', 'UDP e TCP', 'DNS'],
          ['80', 'TCP', 'HTTP, sem criptografia'],
          ['443', 'TCP', 'HTTPS'],
        ),
        paragraph('A porta sugere o serviço, mas não prova qual protocolo passou por ela.'),
      ),
    }),
    note('demo-n3', 50, {
      title: 'Onde cada alerta mora no modelo OSI',
      category: 'Modelo OSI',
      tags: ['osi'],
      body: doc(
        list(
          'Camada 3, rede: endereços IP',
          'Camada 4, transporte: portas, TCP e UDP',
          'Camada 7, aplicação: URL, DNS, e-mail',
        ),
        paragraph('Um firewall que bloqueia por URL enxerga até a camada 7.'),
      ),
    }),
  ]
}

export function demoWorkspace(now = new Date()): WorkspaceData {
  return {
    version: 3,
    lastCaseId: 'lab-8816',
    shifts: [
      {
        id: 'demo-shift',
        title: 'Laboratório SOC Simulator',
        startedAt: now.toISOString(),
        endedAt: null,
        pauses: [],
        caseIds: ['lab-8816'],
        notes: '',
        activities: [],
        handoff: '',
        closing: null,
        isDemo: true,
      },
    ],
    cases: [demoCase(now)],
    notebook: demoNotebook(now),
    fieldMapping: LAB_MAPPING,
    learning: {},
    profiles: [],
    defaultProfileId: 'tryhackme',
  }
}
