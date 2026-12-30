/**
 * Cenário do tutorial. Tudo é inventado: IPs das faixas de documentação (RFC 5737) ou privadas e
 * um domínio .example (RFC 2606), que não existe na internet.
 */
export const TUTORIAL_ID = 'tutorial'
/** Caso de demonstração que só existe na tela, durante o tour. */
export const EXAMPLE_ID = 'exemplo'

/** Casos em que as dicas da mentoria não aparecem. */
export const isTraining = (id: string) => id === TUTORIAL_ID || id === EXAMPLE_ID

const DAY = '2026-12-28'
export const SOURCE_IP = '10.20.4.33'
export const DESTINATION_IP = '203.0.113.58'
export const BAD_URL = 'http://conta-verificada.example/entrar?ref=7719'

export const ALERT = {
  id: 'TUTORIAL-001',
  title: 'Acesso bloqueado a uma URL maliciosa',
  source: 'Firewall de treino',
  severity: 'Alta',
  time: `${DAY}T10:14:22`,
  text: `O firewall bloqueou o dispositivo ${SOURCE_IP} ao tentar abrir uma página que imita um login. O link veio em um e-mail de phishing.`,
}

export const SAMPLE = {
  name: 'firewall-treino.csv',
  text: [
    'Timestamp,SourceIP,SourcePort,DestinationIP,DestinationPort,Protocol,URL,Action,ThreatCategory',
    `${DAY} 10:14:22,${SOURCE_IP},52114,${DESTINATION_IP},80,TCP,${BAD_URL},Blocked,phishing`,
    `${DAY} 10:14:41,${SOURCE_IP},52117,${DESTINATION_IP},80,TCP,${BAD_URL},Blocked,phishing`,
  ].join('\n'),
}

/** Resposta inventada para a consulta. O app não executa nada. */
export const SIMULATED = {
  columns: ['SourceIP', 'Action', 'count'],
  rows: [[SOURCE_IP, 'Blocked', '2']],
  text: `SIMULAÇÃO DO TUTORIAL\nSourceIP,Action,count\n${SOURCE_IP},Blocked,2`,
}

export const CLUES = [
  {
    id: 'source',
    field: 'Source IP',
    type: 'ip',
    value: SOURCE_IP,
    reputation: 'unknown',
    source: '',
    notes: 'Dispositivo que tentou o acesso. Entidade relacionada.',
    explain: 'De onde a conexão partiu. É um dispositivo da empresa: faz parte da história, mas isso não o torna malicioso.',
  },
  {
    id: 'destination',
    field: 'Destination IP',
    type: 'ip',
    value: DESTINATION_IP,
    reputation: 'unknown',
    source: '',
    notes: 'Servidor que responde pela página. Vale investigar.',
    explain: 'Para onde a conexão ia. Um mesmo servidor pode hospedar muitos sites, então ele ainda precisa ser verificado.',
  },
  {
    id: 'url',
    field: 'URL',
    type: 'url',
    value: BAD_URL,
    reputation: 'malicious',
    source: 'Categoria do firewall de treino',
    notes: 'Página que imita um login.',
    explain: 'O endereço exato da página falsa. O firewall de treino já tinha esta URL na lista de phishing.',
  },
] as const
export type Clue = (typeof CLUES)[number]
