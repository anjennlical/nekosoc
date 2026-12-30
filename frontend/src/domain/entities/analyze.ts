import type { TemplateId } from '../query-builder/fields'
import { refang } from '../text'
import type { IndicatorType } from '../types'
import { parseIp, type IpRange } from './ip'

export type EntityType = IndicatorType | 'port' | 'user' | 'host' | 'event'

export interface EntityAnalysis {
  type: EntityType
  value: string
  /** Descrição sintática: "IPv4 privado", "SHA-256". Nunca é reputação. */
  label: string
  context: string
  limits: string[]
  methods: { text: string; template?: TemplateId }[]
}

type Notes = Omit<EntityAnalysis, 'type' | 'value'>

const IP_NOTES: Record<IpRange, Notes> = {
  private: {
    label: 'privado',
    context: 'Endereço de rede interna, que não é roteado na internet.',
    limits: [
      'A mesma faixa existe em milhões de redes. Ela não prova que o dispositivo é da empresa.',
      'O endereço pode mudar de dono com DHCP. Confira quem o usava no horário do evento.',
    ],
    methods: [
      { text: 'Identificar o ativo no inventário, no horário do evento' },
      { text: 'Ver a atividade deste endereço no SIEM', template: 'history-source' },
    ],
  },
  loopback: {
    label: 'loopback',
    context: 'O dispositivo falando com ele mesmo.',
    limits: ['Não identifica qual dispositivo gerou o registro.'],
    methods: [{ text: 'Procurar no registro o nome do host e o processo' }],
  },
  link_local: {
    label: 'link-local',
    context: 'Endereço automático, válido só no segmento de rede local.',
    limits: ['Costuma indicar falha de DHCP ou configuração automática, não um ataque.'],
    methods: [{ text: 'Identificar o dispositivo pelo nome do host ou MAC' }],
  },
  documentation: {
    label: 'reservado para documentação',
    context: 'Faixa usada em exemplos e laboratórios. Não deveria aparecer em tráfego real.',
    limits: ['Em um laboratório, costuma representar um endereço externo fictício.'],
    methods: [{ text: 'Ver quem se comunicou com ele', template: 'scope-destination' }],
  },
  shared: {
    label: 'compartilhado (CGNAT)',
    context: 'Faixa usada por provedores entre o cliente e a internet.',
    limits: ['Vários clientes podem aparecer atrás do mesmo endereço.'],
    methods: [{ text: 'Ver a atividade deste endereço no SIEM', template: 'history-source' }],
  },
  multicast: {
    label: 'multicast',
    context: 'Destino de grupo, usado por descoberta de serviços e streaming.',
    limits: ['Não representa um dispositivo único.'],
    methods: [{ text: 'Verificar qual protocolo usa este grupo' }],
  },
  unspecified: {
    label: 'não especificado',
    context: 'Ausência de endereço, ou "todas as interfaces".',
    limits: ['Não identifica origem nem destino.'],
    methods: [{ text: 'Conferir o registro original' }],
  },
  reserved: {
    label: 'reservado',
    context: 'Faixa de uso especial, que não deveria aparecer em tráfego comum.',
    limits: ['Pode indicar erro de coleta ou endereço forjado.'],
    methods: [{ text: 'Conferir o registro original' }],
  },
  public: {
    label: 'público',
    context: 'Endereço roteável na internet.',
    limits: [
      'Ser público não torna o endereço malicioso.',
      'Um endereço pode hospedar muitos sites, e um site pode usar muitos endereços.',
    ],
    methods: [
      { text: 'Consultar a reputação em uma fonte à sua escolha e registrar qual foi' },
      { text: 'Ver quem se comunicou com ele', template: 'scope-destination' },
    ],
  },
}

const HASHES: Record<number, string> = { 32: 'MD5', 40: 'SHA-1', 64: 'SHA-256' }
const HOST = /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i

export const isDomain = (text: string) => HOST.test(text.replace(/\.$/, ''))

/** Lê a URL sem acessá-la. Só http, https e ftp interessam aqui. */
export function parseUrl(text: string): URL | null {
  if (!/^(https?|ftp):\/\/[^\s<>"]+$/i.test(text)) return null
  try {
    return new URL(text)
  } catch {
    return null
  }
}

export const hostOf = (url: string) => parseUrl(url)?.hostname.replace(/^\[|\]$/g, '') ?? null

/** Reconhece o formato do valor. Não consulta nada e não diz se é malicioso. */
export function analyzeEntity(raw: string): EntityAnalysis | null {
  const value = refang(raw)
  const ip = parseIp(value)
  if (ip) {
    const notes = IP_NOTES[ip.range]
    return { ...notes, type: 'ip', value: ip.value, label: `IPv${ip.version} ${notes.label}` }
  }
  if (/^[0-9a-f]+$/i.test(value) && HASHES[value.length]) {
    return {
      type: 'hash',
      value: value.toLowerCase(),
      label: HASHES[value.length],
      context: 'Impressão digital de um arquivo. Mudar um byte muda o hash.',
      limits: [
        'O tamanho sugere o algoritmo, mas não prova que o valor veio de um arquivo.',
        'Não haver detecção não significa que o arquivo é seguro.',
        ...(value.length < 64
          ? ['Este algoritmo tem colisões conhecidas. Prefira SHA-256 quando existir.']
          : []),
      ],
      methods: [
        { text: 'Consultar o hash, em vez de enviar o arquivo, e registrar a fonte' },
        { text: 'Procurar outros dispositivos com o mesmo arquivo', template: 'raw-search' },
      ],
    }
  }
  const url = parseUrl(value)
  if (url) {
    return {
      type: 'url',
      value,
      label: url.protocol === 'http:' ? 'URL sem criptografia' : 'URL',
      context: `Recurso em ${hostOf(value)}.`,
      limits: [
        'Uma URL não pertence a um único IP. O domínio pode mudar de endereço ou usar uma CDN.',
        'O texto exibido em um e-mail pode ser diferente do destino real.',
        ...(url.username ? ['Há texto antes do @. O destino real é o que vem depois dele.'] : []),
        ...(url.hostname.includes('xn--')
          ? ['O domínio usa caracteres internacionais e pode imitar outro nome.']
          : []),
      ],
      methods: [
        { text: 'Procurar quem acessou a mesma URL', template: 'scope-url' },
        { text: 'Consultar a reputação sem abrir o endereço e registrar a fonte' },
      ],
    }
  }
  const mail = /^([^\s@<>"]+)@([^\s@<>"]+)$/.exec(value)
  if (mail && isDomain(mail[2])) {
    return {
      type: 'email',
      value: value.toLowerCase(),
      label: 'Endereço de e-mail',
      context: `Conta no domínio ${mail[2].toLowerCase()}.`,
      limits: [
        'O campo From pode ser forjado. Confira SPF, DKIM e DMARC nos cabeçalhos.',
        'Uma conta legítima também pode estar comprometida.',
      ],
      methods: [
        { text: 'Ver o que esta conta enviou', template: 'sender' },
        { text: 'Ver o que esta conta recebeu', template: 'recipient' },
      ],
    }
  }
  const port = /^(tcp|udp)\/(\d{1,5})$/i.exec(value) ?? /^(\d{1,5})\/(tcp|udp)$/i.exec(value)
  if (port) {
    const [number, protocol] = /^\d/.test(port[1]) ? [port[1], port[2]] : [port[2], port[1]]
    return isPort(number) ? portAnalysis(number, protocol.toUpperCase()) : null
  }
  if (isDomain(value)) {
    return {
      type: 'domain',
      value: value.toLowerCase().replace(/\.$/, ''),
      label: 'Domínio',
      context: 'Nome que o DNS traduz para um ou mais endereços.',
      limits: [
        'O endereço de hoje pode não ser o mesmo do horário do evento.',
        'Domínio recente ou estranho é uma pista, não uma prova.',
      ],
      methods: [
        { text: 'Procurar o domínio em todas as fontes', template: 'raw-search' },
        { text: 'Consultar a reputação e a data de registro e anotar a fonte' },
      ],
    }
  }
  return null
}

const SERVICES: Record<string, string> = {
  '21': 'FTP',
  '22': 'SSH',
  '25': 'SMTP',
  '53': 'DNS',
  '80': 'HTTP',
  '110': 'POP3',
  '143': 'IMAP',
  '443': 'HTTPS',
  '445': 'SMB',
  '3389': 'RDP',
}

export const isPort = (text: string) => /^\d{1,5}$/.test(text) && Number(text) >= 1 && Number(text) <= 65535

export function portAnalysis(number: string, protocol = ''): EntityAnalysis {
  const service = SERVICES[number]
  return {
    type: 'port',
    value: protocol ? `${protocol}/${number}` : number,
    label: protocol ? `Porta ${protocol}` : 'Porta',
    context: service
      ? `Porta normalmente usada por ${service}.`
      : Number(number) >= 49152
        ? 'Porta temporária, comum do lado de quem inicia a conexão.'
        : 'Sem serviço comum associado nesta lista.',
    limits: ['O número sugere o serviço, mas qualquer programa pode usar qualquer porta.'],
    methods: [{ text: 'Conferir no registro qual aplicação foi identificada' }],
  }
}

/** Descreve entidades que dependem do papel no registro, e não do formato. */
export function analyzeAs(type: EntityType, value: string): EntityAnalysis {
  const known = type === 'user' || type === 'host' || type === 'event' ? null : analyzeEntity(value)
  if (known) return known
  if (type === 'port') return portAnalysis(value)
  const base = { type, value, limits: [], methods: [] }
  if (type === 'user') {
    return {
      ...base,
      label: 'Conta de usuário',
      context: 'Identidade registrada pela fonte.',
      limits: ['A conta não prova quem estava usando o dispositivo.'],
      methods: [{ text: 'Ver as autenticações desta conta', template: 'auth-user' }],
    }
  }
  if (type === 'host') {
    return {
      ...base,
      label: 'Dispositivo',
      context: 'Nome de host registrado pela fonte.',
      limits: ['Confira no inventário se o nome corresponde ao ativo esperado.'],
      methods: [{ text: 'Procurar o host em todas as fontes', template: 'raw-search' }],
    }
  }
  return { ...base, label: type === 'event' ? 'Identificador de evento' : 'Valor', context: 'Valor registrado pela fonte.' }
}
