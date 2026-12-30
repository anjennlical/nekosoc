import { hostOf } from '../entities/analyze'
import { refang } from '../text'
import { validateParam } from '../validators/params'
import { isFieldName, type FieldMapping, type LogicalField, type TemplateId } from './fields'

export type QueryParam =
  | 'sourceIp'
  | 'destinationIp'
  | 'url'
  | 'sender'
  | 'recipient'
  | 'user'
  | 'datasource'
  | 'term'
  | 'action'
  | 'at'
  | 'minutes'

export type QueryValues = Partial<Record<QueryParam, string>>

export interface QueryPart {
  text: string
  explain: string
  /** Começa um novo comando, depois de `|`. */
  pipe?: boolean
}

export interface Template {
  id: TemplateId
  group: string
  title: string
  objective: string
  params: QueryParam[]
  /** Indicador principal da consulta. */
  indicator: QueryParam
  expected: string
  observe: string
  next: string
  build: (tools: Tools) => QueryPart[]
}

interface Tools {
  equals: (field: LogicalField, param: QueryParam) => string
  field: (field: LogicalField) => string
  quoted: (param: QueryParam) => string
  value: (param: QueryParam) => string
}

export const PARAM_LABEL: Record<QueryParam, string> = {
  sourceIp: 'IP de origem',
  destinationIp: 'IP de destino',
  url: 'URL ou domínio',
  sender: 'Remetente',
  recipient: 'Destinatário',
  user: 'Usuário',
  datasource: 'Fonte de dados',
  term: 'Termo',
  action: 'Valor da ação',
  at: 'Horário central',
  minutes: 'Minutos antes e depois',
}

export const PARAM_DEFAULT: QueryValues = { datasource: 'firewall', action: 'Allowed', minutes: '30' }

/** Dentro de aspas, só a barra invertida e as aspas têm significado para o SPL. */
export const escapeSpl = (value: string) =>
  `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

const splTime = (stamp: string, minutes: number) => {
  // Aritmética em UTC só para somar minutos: o horário continua sendo o da fonte.
  const date = new Date(new Date(`${stamp}Z`).getTime() + minutes * 60_000)
  const [day, clock] = date.toISOString().slice(0, 19).split('T')
  const [year, month, dayOfMonth] = day.split('-')
  return `"${month}/${dayOfMonth}/${year}:${clock}"`
}

const search = (field: LogicalField, param: QueryParam, explain: string) => (t: Tools): QueryPart => ({
  text: t.equals(field, param),
  explain,
})
const table = (...fields: LogicalField[]) => (t: Tools): QueryPart => ({
  text: `table ${fields.map(t.field).join(' ')}`,
  explain: 'Mostra só as colunas que interessam, uma linha por evento.',
  pipe: true,
})
const countBy = (explain: string, ...fields: LogicalField[]) => (t: Tools): QueryPart => ({
  text: `stats count by ${fields.map(t.field).join(', ')}`,
  explain,
  pipe: true,
})
const from = (source: string, explain: string) => (t: Tools): QueryPart => ({
  text: `${t.field('datasource')}=${escapeSpl(source)}`,
  explain,
})
const parts =
  (...makers: ((t: Tools) => QueryPart)[]) =>
  (t: Tools) =>
    makers.map((make) => make(t))

export const TEMPLATES: Template[] = [
  {
    id: 'raw-search',
    group: 'Pesquisa básica',
    title: 'Procurar um termo em tudo',
    objective: 'Descobrir em quais fontes um valor aparece.',
    params: ['term'],
    indicator: 'term',
    expected: 'Eventos de qualquer fonte que contenham o termo.',
    observe: 'Quais fontes citam o valor e em que campo ele está.',
    next: 'Refaça a busca com o nome do campo, que é mais precisa.',
    build: (t) => [{ text: t.quoted('term'), explain: 'Procura o texto exato no evento inteiro, sem escolher um campo.' }],
  },
  {
    id: 'source',
    group: 'Pesquisa básica',
    title: 'Eventos de uma origem',
    objective: 'Ver tudo o que partiu de um endereço.',
    params: ['sourceIp'],
    indicator: 'sourceIp',
    expected: 'Todos os eventos em que o endereço aparece como origem.',
    observe: 'Quais destinos e fontes aparecem.',
    next: 'Se vierem muitos eventos, use o histórico em tabela.',
    build: parts(search('sourceIp', 'sourceIp', 'Filtra pelo endereço de origem.')),
  },
  {
    id: 'destination',
    group: 'Pesquisa básica',
    title: 'Eventos para um destino',
    objective: 'Ver toda comunicação com um endereço.',
    params: ['destinationIp'],
    indicator: 'destinationIp',
    expected: 'Eventos em que o endereço aparece como destino.',
    observe: 'Se há mais de uma origem.',
    next: 'Agrupe por origem para medir o escopo.',
    build: parts(search('destinationIp', 'destinationIp', 'Filtra pelo endereço de destino.')),
  },
  {
    id: 'url',
    group: 'Pesquisa básica',
    title: 'Eventos com uma URL',
    objective: 'Encontrar registros com a mesma URL.',
    params: ['url'],
    indicator: 'url',
    expected: 'Eventos em que o campo de URL tem exatamente este valor.',
    observe: 'Se nada voltar, a fonte pode gravar só o domínio ou só o caminho.',
    next: 'Procure também o domínio como termo livre.',
    build: parts(search('url', 'url', 'Compara o campo inteiro. Não é uma busca parcial.')),
  },
  {
    id: 'datasource',
    group: 'Pesquisa básica',
    title: 'Eventos de uma fonte',
    objective: 'Conhecer o que uma fonte registra.',
    params: ['datasource'],
    indicator: 'datasource',
    expected: 'Todos os eventos da fonte no período selecionado.',
    observe: 'Os nomes dos campos e o primeiro e o último horário.',
    next: 'Ajuste os nomes dos campos em Configurações se forem diferentes.',
    build: parts(search('datasource', 'datasource', 'Filtra pela fonte de dados.')),
  },
  {
    id: 'pivot-destination',
    group: 'Pivoting',
    title: 'Da origem para os destinos',
    objective: 'Partir de um dispositivo e listar com quem ele falou.',
    params: ['sourceIp'],
    indicator: 'sourceIp',
    expected: 'Uma linha por destino e ação, com a contagem.',
    observe: 'Destinos raros ou que só aparecem perto do alerta.',
    next: 'Use um destino suspeito como ponto de partida da próxima busca.',
    build: parts(
      search('sourceIp', 'sourceIp', 'Fixa o dispositivo de partida.'),
      countBy('Conta eventos para cada par de destino e ação.', 'destinationIp', 'action'),
    ),
  },
  {
    id: 'pivot-source',
    group: 'Pivoting',
    title: 'Do destino para as URLs',
    objective: 'Partir de um destino e ver quais URLs levaram a ele.',
    params: ['destinationIp'],
    indicator: 'destinationIp',
    expected: 'As URLs registradas para o destino, com a contagem.',
    observe: 'Se há mais de um domínio no mesmo endereço.',
    next: 'Procure cada URL nova nos e-mails.',
    build: parts(
      search('destinationIp', 'destinationIp', 'Fixa o destino.'),
      countBy('Conta eventos por URL e origem.', 'url', 'sourceIp'),
    ),
  },
  {
    id: 'history-source',
    group: 'Histórico de atividade',
    title: 'Histórico de um dispositivo',
    objective: 'Entender o que o dispositivo fez antes e depois do alerta.',
    params: ['sourceIp'],
    indicator: 'sourceIp',
    expected: 'Uma tabela com horário, destino, URL e ação.',
    observe: 'O que muda depois do horário do alerta e o que já era rotina.',
    next: 'Registre como evidência os eventos próximos ao alerta.',
    build: parts(
      search('sourceIp', 'sourceIp', 'Filtra pelo dispositivo.'),
      table('time', 'sourceIp', 'destinationIp', 'url', 'action'),
    ),
  },
  {
    id: 'scope-destination',
    group: 'Análise de escopo',
    title: 'Quem mais acessou este destino',
    objective: 'Descobrir outros dispositivos que tentaram o mesmo destino.',
    params: ['destinationIp'],
    indicator: 'destinationIp',
    expected: 'Uma linha por origem e ação, com a contagem.',
    observe: 'Quantas origens diferentes existem e se alguma conexão foi permitida.',
    next: 'Investigue primeiro as origens com conexão permitida.',
    build: parts(
      search('destinationIp', 'destinationIp', 'Fixa o destino, que é o que as vítimas têm em comum.'),
      countBy('Conta eventos para cada origem e ação.', 'sourceIp', 'action'),
    ),
  },
  {
    id: 'scope-url',
    group: 'Análise de escopo',
    title: 'Quem mais acessou esta URL',
    objective: 'Medir o alcance pela URL, mesmo que o IP tenha mudado.',
    params: ['url'],
    indicator: 'url',
    expected: 'Uma linha por origem e ação.',
    observe: 'Origens que não apareceram na busca pelo IP.',
    next: 'Compare com a busca pelo destino.',
    build: parts(
      search('url', 'url', 'Fixa a URL.'),
      countBy('Conta eventos para cada origem e ação.', 'sourceIp', 'action'),
    ),
  },
  {
    id: 'temporal',
    group: 'Correlação temporal',
    title: 'Eventos próximos ao alerta',
    objective: 'Ver o que aconteceu com um valor ao redor de um horário.',
    params: ['term', 'at', 'minutes'],
    indicator: 'term',
    expected: 'Eventos do período, do mais antigo para o mais novo.',
    observe: 'A ordem dos eventos. Ela sugere relação, mas não prova causa.',
    next: 'Registre os eventos relevantes na linha do tempo.',
    build: (t) => {
      const minutes = Number(t.value('minutes'))
      return [
        { text: t.quoted('term'), explain: 'O valor que liga os eventos.' },
        {
          text: `earliest=${splTime(t.value('at'), -minutes)}`,
          explain: `Começa ${minutes} minutos antes. O SIEM interpreta no fuso da sua conta.`,
        },
        { text: `latest=${splTime(t.value('at'), minutes)}`, explain: `Termina ${minutes} minutos depois.` },
        { text: `sort 0 ${t.field('time')}`, explain: 'Ordena do mais antigo para o mais novo, sem limite de linhas.', pipe: true },
      ]
    },
  },
  {
    id: 'group-actions',
    group: 'Agrupamento',
    title: 'Permitidos e bloqueados',
    objective: 'Saber se alguma conexão com o destino passou.',
    params: ['destinationIp'],
    indicator: 'destinationIp',
    expected: 'Uma linha por ação, com a contagem.',
    observe: 'Qualquer valor que indique conexão permitida.',
    next: 'Se houver permitidas, veja de quais origens.',
    build: parts(
      search('destinationIp', 'destinationIp', 'Filtra pelo destino.'),
      countBy('Conta eventos por ação.', 'action'),
    ),
  },
  {
    id: 'sender',
    group: 'Investigação de e-mail',
    title: 'E-mails de um remetente',
    objective: 'Ver as mensagens enviadas por um endereço.',
    params: ['sender'],
    indicator: 'sender',
    expected: 'Eventos de e-mail com este remetente.',
    observe: 'Se é a primeira vez que ele escreve para a organização.',
    next: 'Agrupe por destinatário para ver quem recebeu.',
    build: parts(search('sender', 'sender', 'Filtra pelo remetente declarado, que pode ser forjado.')),
  },
  {
    id: 'recipient',
    group: 'Investigação de e-mail',
    title: 'E-mails de um destinatário',
    objective: 'Ver o que uma pessoa recebeu.',
    params: ['recipient'],
    indicator: 'recipient',
    expected: 'Eventos de e-mail com este destinatário.',
    observe: 'Mensagens parecidas em horários próximos.',
    next: 'Compare os horários com a atividade do dispositivo.',
    build: parts(search('recipient', 'recipient', 'Filtra pelo destinatário.')),
  },
  {
    id: 'email-campaign',
    group: 'Investigação de e-mail',
    title: 'Quem recebeu a mesma campanha',
    objective: 'Contar destinatários do mesmo remetente.',
    params: ['sender'],
    indicator: 'sender',
    expected: 'Uma linha por destinatário e assunto.',
    observe: 'Quantas pessoas receberam e se o assunto varia.',
    next: 'Se houver mais de uma pessoa, procure acessos de cada uma.',
    build: parts(
      from('email', 'Limita a busca aos registros de e-mail.'),
      search('sender', 'sender', 'Fixa o remetente.'),
      countBy('Conta mensagens por destinatário e assunto.', 'recipient', 'subject'),
    ),
  },
  {
    id: 'email-url',
    group: 'Investigação de e-mail',
    title: 'E-mails que citam a URL',
    objective: 'Descobrir se a URL chegou por e-mail.',
    params: ['term'],
    indicator: 'term',
    expected: 'E-mails cujo registro contém o domínio ou a URL.',
    observe: 'O horário de chegada em relação à tentativa de acesso.',
    next: 'Registre o e-mail como evidência. A ordem dos eventos não prova um clique.',
    build: (t) => [
      from('email', 'Limita a busca aos registros de e-mail.')(t),
      { text: t.quoted('term'), explain: 'Procura o texto no corpo ou em qualquer campo do e-mail.' },
    ],
  },
  {
    id: 'firewall-connections',
    group: 'Investigação de firewall',
    title: 'Conexões entre origem e destino',
    objective: 'Detalhar as conexões entre dois endereços.',
    params: ['sourceIp', 'destinationIp'],
    indicator: 'destinationIp',
    expected: 'Uma linha por conexão, com porta e ação.',
    observe: 'Repetição em intervalos regulares e troca de porta.',
    next: 'Se todas foram bloqueadas, verifique outros destinos do mesmo dispositivo.',
    build: parts(
      from('firewall', 'Limita a busca ao firewall.'),
      search('sourceIp', 'sourceIp', 'Fixa a origem.'),
      search('destinationIp', 'destinationIp', 'Fixa o destino.'),
      table('time', 'sourceIp', 'destinationIp', 'destinationPort', 'protocol', 'action'),
    ),
  },
  {
    id: 'firewall-allowed',
    group: 'Investigação de firewall',
    title: 'Conexões com uma ação específica',
    objective: 'Procurar conexões permitidas com o destino.',
    params: ['destinationIp', 'action'],
    indicator: 'destinationIp',
    expected: 'As origens que tiveram essa ação. Nenhum resultado também informa.',
    observe: 'Confira em outro evento como o seu ambiente escreve a ação.',
    next: 'Conexões permitidas pedem análise do dispositivo e do que foi trafegado.',
    build: parts(
      from('firewall', 'Limita a busca ao firewall.'),
      search('destinationIp', 'destinationIp', 'Fixa o destino.'),
      search('action', 'action', 'Filtra pelo resultado da conexão.'),
      countBy('Conta por origem.', 'sourceIp'),
    ),
  },
  {
    id: 'auth-user',
    group: 'Análise de autenticação',
    title: 'Autenticações de uma conta',
    objective: 'Ver tentativas, origens e resultados de uma conta.',
    params: ['user'],
    indicator: 'user',
    expected: 'Uma linha por tentativa.',
    observe: 'Origens novas e a passagem de falhas para sucesso.',
    next: 'Leve a origem desconhecida para a busca por origem.',
    build: parts(
      search('user', 'user', 'Filtra pela conta.'),
      table('time', 'user', 'sourceIp', 'host', 'service', 'action'),
    ),
  },
  {
    id: 'auth-origin',
    group: 'Análise de autenticação',
    title: 'Contas testadas por uma origem',
    objective: 'Diferenciar ataque a uma conta de ataque a várias.',
    params: ['sourceIp'],
    indicator: 'sourceIp',
    expected: 'Uma linha por conta e resultado.',
    observe: 'Muitas contas com poucas falhas cada sugerem password spraying.',
    next: 'Se houver algum sucesso, investigue essa conta primeiro.',
    build: parts(
      search('sourceIp', 'sourceIp', 'Fixa a origem das tentativas.'),
      countBy('Conta tentativas por conta e resultado.', 'user', 'action'),
    ),
  },
  {
    id: 'auth-summary',
    group: 'Análise de autenticação',
    title: 'Origens e resultados de uma conta',
    objective: 'Resumir de onde a conta autentica.',
    params: ['user'],
    indicator: 'user',
    expected: 'Uma linha por origem e resultado.',
    observe: 'Origens com muitas falhas ou que aparecem uma única vez.',
    next: 'Confirme com a pessoa se reconhece a origem.',
    build: parts(
      search('user', 'user', 'Filtra pela conta.'),
      countBy('Conta tentativas por origem e resultado.', 'sourceIp', 'action'),
    ),
  },
]

export const getTemplate = (id: TemplateId) => TEMPLATES.find((template) => template.id === id)!

export type BuiltQuery =
  | { ok: true; spl: string; parts: QueryPart[]; warnings: string[] }
  | { ok: false; errors: Partial<Record<QueryParam | 'mapping', string>> }

/** Monta a consulta. Não executa nada e não supõe que foi executada. */
export function buildQuery(id: TemplateId, input: QueryValues, mapping: FieldMapping): BuiltQuery {
  const template = getTemplate(id)
  const errors: Partial<Record<QueryParam | 'mapping', string>> = {}
  const values: QueryValues = {}
  for (const param of template.params) {
    const result = validateParam(param, input[param] ?? '')
    if (result.ok) values[param] = result.value
    else errors[param] = result.error
  }
  const bad = Object.values(mapping).find((name) => !isFieldName(name))
  if (bad !== undefined) errors.mapping = `O nome de campo “${bad}” não é válido. Corrija em Configurações.`
  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const value = (param: QueryParam) => values[param]!
  const built = template.build({
    value,
    field: (field) => mapping[field],
    quoted: (param) => escapeSpl(value(param)),
    equals: (field, param) => `${mapping[field]}=${escapeSpl(value(param))}`,
  })
  const spl = built.map((part, index) => `${index === 0 ? '' : part.pipe ? ' | ' : ' '}${part.text}`).join('')
  const warnings = template.params.some((param) => value(param).includes('*'))
    ? ['O asterisco é um curinga no SPL: a busca pode trazer mais do que o valor exato.']
    : []
  return { ok: true, spl, parts: built, warnings }
}

/** Domínio de uma URL, para buscas em texto livre. */
export const termFor = (text: string) => hostOf(refang(text)) ?? refang(text)
