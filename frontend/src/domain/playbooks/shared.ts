import { is } from '../rules/facts'
import type { Option, Question, Stage } from '../types'

/** Perguntas que servem a mais de um playbook. O ID é estável: respostas salvas dependem dele. */

export const YES_NO: Option[] = [
  { value: 'yes', label: 'Sim' },
  { value: 'no', label: 'Não' },
  { value: 'inconclusive', label: 'Inconclusivo', gap: true },
]

export const match: Question = {
  id: 'triage.match',
  type: 'choice',
  sets: 'match',
  title: 'O registro original confirma o que o alerta descreve?',
  help: 'Compare quem, o quê e quando.',
  why: 'Alertas resumem eventos e podem omitir detalhes. Conferir o registro evita investigar o dispositivo ou o horário errado.',
  concept: 'O alerta é a interpretação de uma regra. O registro é o que a fonte gravou. Quando os dois divergem, o registro tem mais peso, mas também pode estar incompleto.',
  needs: 'O registro bruto no SIEM ou na ferramenta que gerou o alerta',
  fields: ['time', 'eventId'],
  options: YES_NO,
  advice: {
    yes: { explain: 'O alerta corresponde a um evento real. Isso ainda não diz se a atividade era maliciosa.' },
    no: {
      explain: 'Se o registro não mostra o que o alerta descreve, confira se você está vendo o evento certo antes de concluir que a detecção errou.',
      actions: [{ text: 'Procurar o indicador em todas as fontes', template: 'raw-search' }],
    },
    inconclusive: { explain: 'Falta comparar o alerta com o registro bruto. Anote qual fonte você não conseguiu consultar.' },
  },
}

export const summary: Question = {
  id: 'triage.summary',
  type: 'text',
  title: 'Em uma frase, o que aconteceu?',
  placeholder: 'Quem fez o quê, quando e com qual resultado',
  why: 'Se a frase sai com facilidade, você entendeu o alerta. Se falta alguma parte, ela é a próxima coisa a procurar.',
}

export const source: Question = {
  id: 'entities.source',
  type: 'value',
  param: 'ip',
  title: 'Qual é o endereço IP de origem?',
  placeholder: 'Ex.: 10.0.0.5',
  why: 'A origem é quem iniciou a comunicação. Ela é o ponto de partida para reconstruir o que aconteceu antes e depois.',
  concept: 'Em um registro de firewall, origem é quem abriu a conexão. Se houver NAT ou proxy no caminho, o endereço pode ser o do intermediário.',
  fields: ['sourceIp'],
  needs: 'Campo de origem no registro',
}

export const sourcePrivate: Question = {
  id: 'entities.private',
  type: 'choice',
  sets: 'sourcePrivate',
  title: 'O Source IP pertence a uma faixa privada?',
  help: 'Privadas: 10.0.0.0/8, 172.16.0.0/12 e 192.168.0.0/16.',
  why: 'Isso separa um dispositivo que você pode procurar no inventário de um endereço externo, que pede outra investigação.',
  concept: 'Endereços privados não são roteados na internet. A mesma faixa é reutilizada em redes diferentes.',
  fields: ['sourceIp'],
  quiz: 'private-ip',
  options: YES_NO,
  advice: {
    yes: {
      explain: 'O endereço não é roteável na internet. Ele aponta para uma rede interna, mas não prova que o dispositivo pertence à empresa.',
      actions: [
        { text: 'Identificar o ativo no inventário, no horário do evento' },
        { text: 'Ver o histórico deste endereço no SIEM', template: 'history-source' },
      ],
    },
    no: {
      explain: 'A origem é externa. Antes de julgar, descubra a direção: pode ser um servidor respondendo, uma pessoa trabalhando de fora ou um desconhecido.',
      actions: [
        { text: 'Consultar a reputação em uma fonte à sua escolha e registrar qual foi' },
        { text: 'Ver com quem este endereço se comunicou', template: 'pivot-destination' },
      ],
    },
    inconclusive: { explain: 'Sem um endereço legível não dá para saber a faixa. Registre na observação o que o campo mostrava.' },
  },
}

export const direction: Question = {
  id: 'entities.direction',
  type: 'choice',
  sets: 'direction',
  title: 'Qual é a direção da conexão?',
  when: is('sourcePrivate', 'no'),
  why: 'Uma origem externa muda a pergunta principal: alguém tentou entrar, ou o registro mostra um cliente remoto?',
  concept: 'Direção é definida por quem iniciou a conexão, e não por quem enviou mais dados.',
  fields: ['sourceIp', 'destinationIp', 'destinationPort'],
  options: [
    { value: 'inbound', label: 'De fora para dentro' },
    { value: 'remote', label: 'Cliente remoto conhecido' },
    { value: 'external', label: 'Entre endereços externos' },
    { value: 'inconclusive', label: 'Inconclusivo', gap: true },
  ],
  advice: {
    inbound: { explain: 'Verifique se o serviço de destino deveria estar exposto e se houve outras tentativas da mesma origem.', actions: [{ text: 'Listar os destinos desta origem', template: 'pivot-destination' }] },
    remote: { explain: 'Confirme com quem usa a conta ou o dispositivo. Um cliente conhecido também pode estar comprometido.' },
    external: { explain: 'Um registro só com endereços externos pode ser efeito de proxy ou NAT. Confira como a fonte coleta os dados.' },
    inconclusive: { explain: 'Compare portas e horários. A porta alta e temporária costuma estar do lado de quem iniciou.' },
  },
}

export const destination: Question = {
  id: 'entities.destination',
  type: 'value',
  param: 'ip',
  title: 'Qual é o endereço IP de destino?',
  placeholder: 'Ex.: 203.0.113.10',
  why: 'O destino é o que outras possíveis vítimas teriam em comum. Ele guia a busca de escopo.',
  fields: ['destinationIp'],
  needs: 'Campo de destino no registro',
}

export const owner: Question = {
  id: 'entities.owner',
  type: 'choice',
  title: 'Você sabe quem usa o dispositivo de origem?',
  when: is('sourcePrivate', 'yes'),
  why: 'Um IP identifica uma interface de rede. Saber quem a usa ajuda a entender o motivo do acesso e com quem falar.',
  needs: 'Inventário de ativos ou registros de DHCP e login',
  options: YES_NO,
  advice: {
    no: { explain: 'O endereço pode ter mudado de dispositivo. Consulte DHCP ou logins no horário do evento.', actions: [{ text: 'Procurar o endereço em outras fontes', template: 'history-source' }] },
  },
}

export const url: Question = {
  id: 'indicators.url',
  type: 'value',
  param: 'url',
  title: 'Qual URL ou domínio aparece no caso?',
  help: 'Copie como texto. Não abra o endereço.',
  placeholder: 'Ex.: hxxp://site[.]example/pagina',
  why: 'A URL é mais específica que o IP. Ela continua útil mesmo quando o endereço muda.',
  concept: 'Um domínio pode apontar para vários IPs, e um IP pode hospedar vários domínios. Por isso vale pesquisar os dois.',
  fields: ['url'],
}

export const indicators: Question = {
  id: 'indicators.list',
  type: 'indicators',
  title: 'Quais indicadores vale registrar?',
  why: 'Indicadores registrados podem ser pesquisados em outras fontes. É assim que um alerta isolado se conecta a outros eventos.',
}

export const reputation: Question = {
  id: 'indicators.reputation',
  type: 'choice',
  sets: 'reputation',
  title: 'O que a fonte de reputação consultada informa?',
  help: 'Vincule a evidência com o resultado e o nome da fonte.',
  why: 'A reputação é uma pista, não um veredito. Fontes diferentes podem discordar.',
  concept: 'O NekoSOC não consulta reputação. O que fica registrado é o que você informou e de onde veio.',
  quiz: 'reputation',
  needs: 'Resultado de uma fonte de Threat Intelligence, com nome e horário da consulta',
  options: [
    { value: 'malicious', label: 'Maliciosa' },
    { value: 'suspicious', label: 'Suspeita' },
    { value: 'none', label: 'Sem detecção' },
    { value: 'unchecked', label: 'Ainda não consultei', gap: true },
  ],
  advice: {
    malicious: { explain: 'Registre a fonte. Isso apoia a detecção, mas não diz se alguém foi afetado.', actions: [{ text: 'Ver quem acessou a mesma URL', template: 'scope-url' }] },
    suspicious: { explain: 'Uma suspeita sozinha não sustenta uma classificação. Procure comportamento que a confirme ou descarte.' },
    none: { explain: 'Sem detecção não é o mesmo que seguro. Sites recém-criados costumam não aparecer em nenhuma fonte.' },
    unchecked: { explain: 'Consulte por fora, sem abrir a URL, e volte com o resultado.' },
  },
}

export const relations: Question = {
  id: 'correlation.relations',
  type: 'relations',
  title: 'As relações entre as evidências fazem sentido?',
  help: 'Confirme, rejeite ou anote cada uma.',
  why: 'Um único registro pode enganar. Quando fontes independentes concordam, a explicação fica mais sólida.',
  concept: 'Correlação mostra que dois registros têm algo em comum. Causa exige descartar outras explicações.',
  quiz: 'causality',
}

export const sequence: Question = {
  id: 'correlation.sequence',
  type: 'text',
  title: 'Em que ordem os eventos aconteceram?',
  placeholder: 'Primeiro… depois… por fim…',
  why: 'A ordem elimina hipóteses: um e-mail recebido depois do acesso não pode ter levado a ele.',
  concept: 'Fontes diferentes podem usar fusos diferentes. Confira antes de comparar minutos.',
}

export const otherHosts: Question = {
  id: 'scope.hosts',
  type: 'choice',
  sets: 'otherHosts',
  title: 'Outros dispositivos tentaram acessar o mesmo destino?',
  help: 'Busque pelo destino e pela URL, não só pelo dispositivo do alerta.',
  why: 'Uma campanha raramente mira uma pessoa só. Procurar pelo destino revela quem mais recebeu a mesma isca.',
  quiz: 'scope-pivot',
  needs: 'Resultado de uma busca por destino ou URL no SIEM',
  fields: ['destinationIp', 'url', 'sourceIp'],
  options: YES_NO,
  advice: {
    yes: { explain: 'O alcance passa do dispositivo do alerta. Comece pelas origens com conexão permitida.', actions: [{ text: 'Separar permitidos e bloqueados', template: 'group-actions' }] },
    no: { explain: 'Registre como “nada identificado nos registros consultados” e informe a janela de tempo.' },
    inconclusive: { explain: 'Faça a busca pelo destino e registre o resultado, mesmo vazio.', actions: [{ text: 'Ver quem mais acessou o destino', template: 'scope-destination' }, { text: 'Repetir pela URL', template: 'scope-url' }] },
  },
}

export const otherRecipients: Question = {
  id: 'scope.recipients',
  type: 'choice',
  sets: 'otherRecipients',
  title: 'Outras pessoas receberam a mesma mensagem?',
  why: 'Quem recebeu e ainda não abriu continua em risco. Essa informação orienta a remoção da mensagem.',
  needs: 'Busca por remetente ou assunto nos registros de e-mail',
  fields: ['sender', 'recipient', 'subject'],
  options: YES_NO,
  advice: {
    yes: { explain: 'Liste os destinatários e procure acessos de cada um.', actions: [{ text: 'Contar destinatários da campanha', template: 'email-campaign' }] },
    inconclusive: { explain: 'Procure pelo remetente e depois pelo assunto, que costuma se repetir.', actions: [{ text: 'Buscar pelo remetente', template: 'sender' }] },
  },
}

export const coverage: Question = {
  id: 'scope.coverage',
  type: 'choice',
  sets: 'coverage',
  title: 'O que os registros consultados cobrem?',
  why: 'Uma busca vazia só vale para o que ela alcança. Sem saber a cobertura, “não encontrei” não informa muito.',
  concept: 'Cobertura depende de quais dispositivos enviam logs, de quais fontes existem e do período que elas guardam.',
  quiz: 'absence',
  options: [
    { value: 'full', label: 'Todas as fontes relevantes' },
    { value: 'partial', label: 'Só uma parte' },
    { value: 'none', label: 'Só o próprio alerta' },
  ],
  advice: {
    partial: { explain: 'Anote quais fontes ou horários ficaram de fora. Isso entra nas limitações do relatório.' },
    none: { explain: 'Com um único registro, escopo e impacto continuam em aberto.' },
  },
}

export const allowedOther: Question = {
  id: 'impact.allowed',
  type: 'choice',
  sets: 'allowedOther',
  title: 'Alguma outra conexão com o destino foi permitida?',
  why: 'O alerta mostra um evento. Outra tentativa, por outra porta ou em outro horário, pode ter passado.',
  needs: 'Contagem de ações do firewall para o destino',
  fields: ['destinationIp', 'action'],
  options: YES_NO,
  advice: {
    yes: { explain: 'Identifique a origem e o horário. Uma conexão permitida pode ter entregado conteúdo.', actions: [{ text: 'Listar as origens permitidas', template: 'firewall-allowed' }] },
    inconclusive: { explain: 'Agrupe as conexões pela ação para ver se algo passou.', actions: [{ text: 'Separar permitidos e bloqueados', template: 'group-actions' }] },
  },
}

export const compromise: Question = {
  id: 'impact.activity',
  type: 'choice',
  sets: 'compromise',
  title: 'Há sinais de comprometimento depois do alerta?',
  why: 'Processos novos, logins e conexões inesperadas mudam a prioridade do caso.',
  concept: 'Não encontrar nada só vale para as fontes que você consultou. Um dispositivo sem coleta não mostra nem o que é normal.',
  needs: 'Registros do dispositivo ou da conta, depois do horário do alerta',
  options: [
    { value: 'none', label: 'Nada nos registros consultados' },
    { value: 'signs', label: 'Encontrei atividade incomum' },
    { value: 'confirmed', label: 'Comprometimento confirmado' },
    { value: 'nodata', label: 'Não tenho registros', gap: true },
  ],
  advice: {
    none: { explain: 'Escreva assim no relatório: nenhuma evidência adicional de comprometimento foi identificada nos registros consultados.' },
    signs: { explain: 'Registre cada sinal como evidência. Atividade incomum pode ter explicação legítima.', actions: [{ text: 'Ver o histórico do dispositivo', template: 'history-source' }] },
    confirmed: { explain: 'Preserve os registros e escalone. Evite desligar o dispositivo sem orientação, porque isso apaga dados da memória.' },
    nodata: { explain: 'Sem registros, o impacto fica inconclusivo. Peça acesso ou escalone por falta de visibilidade.' },
  },
}

export const containment: Question = {
  id: 'impact.containment',
  type: 'choice',
  sets: 'containment',
  title: 'O que falta para conter a ameaça?',
  why: 'Um bloqueio pontual não remove a mensagem, não troca senhas e não impede outra tentativa.',
  options: [
    { value: 'done', label: 'Nada pendente que eu saiba' },
    { value: 'needed', label: 'Falta ação de outra equipe' },
    { value: 'inconclusive', label: 'Ainda não sei', gap: true },
  ],
  advice: {
    needed: { explain: 'Descreva a ação e quem pode executá-la. Isso é um motivo direto para escalonar.' },
  },
}

export const criticality: Question = {
  id: 'impact.criticality',
  type: 'choice',
  sets: 'criticality',
  title: 'O ativo ou a conta é crítico para a organização?',
  why: 'O mesmo evento tem outro peso em um servidor de domínio ou na conta de quem administra a rede.',
  needs: 'Inventário de ativos ou lista de contas privilegiadas',
  options: YES_NO,
}

export const legit: Question = {
  id: 'classification.legit',
  type: 'choice',
  sets: 'legit',
  title: 'Existe uma explicação legítima confirmada?',
  help: 'Por exemplo, um teste autorizado ou uma rotina conhecida.',
  why: 'Procurar a explicação contrária evita concluir cedo demais, nos dois sentidos.',
  concept: 'Uma explicação plausível é uma hipótese. Ela só pesa na sugestão com evidência vinculada, como uma mudança aprovada.',
  options: YES_NO,
  advice: {
    yes: { explain: 'Vincule a evidência que confirma. Sem ela, a explicação conta como hipótese.' },
    no: { explain: 'Não ter explicação legítima não torna a atividade maliciosa.' },
  },
}

export const classification: Question = {
  id: 'classification.decision',
  type: 'classification',
  title: 'Como você classifica o alerta?',
  help: 'A decisão é sua. A mesma escolha aparece no relatório.',
  why: 'True Positive significa que a detecção estava certa sobre a atividade, mesmo que ela tenha sido bloqueada. False Positive significa que ela não aconteceu ou não era o que o alerta descreve.',
}

export const classificationReason: Question = {
  id: 'classification.reason',
  type: 'text',
  section: 'classificationReason',
  title: 'O que sustenta essa classificação?',
  placeholder: 'Cite as evidências pelo código, como E-01',
  why: 'Uma classificação sem evidência é opinião. Citar as que mais pesam permite que outra pessoa revise seu raciocínio.',
}

export const escalation: Question = {
  id: 'escalation.decision',
  type: 'escalation',
  title: 'O caso precisa ser escalonado?',
  help: 'A decisão é sua. A mesma escolha aparece no relatório.',
  why: 'Escalonar é passar o caso a quem tem acesso ou autoridade para agir. Isso não depende só da classificação.',
}

export const escalationReason: Question = {
  id: 'escalation.reason',
  type: 'text',
  section: 'escalationReason',
  title: 'O que levou a essa decisão?',
  placeholder: 'Impacto, escopo e ações que ainda faltam',
  why: 'Quem recebe o caso, ou quem o revisa depois, precisa entender o critério sem refazer a análise.',
}

/** Etapas idênticas em todos os playbooks. */
export const closingStages: Stage[] = [
  {
    id: 'classification',
    title: 'Classificação',
    short: 'Classificação',
    description: 'Decidir com base no que foi registrado.',
    questions: [legit, classification, classificationReason],
  },
  {
    id: 'escalation',
    title: 'Escalonamento',
    short: 'Escalonamento',
    description: 'Definir se o caso segue para outro nível.',
    questions: [escalation, escalationReason],
  },
  {
    id: 'report',
    title: 'Revisão final',
    short: 'Relatório',
    description: 'Rever o caso e registrar a conclusão.',
    questions: [
      {
        id: 'report.review',
        type: 'review',
        title: 'O que ainda merece atenção?',
        help: 'Você pode finalizar com lacunas, desde que elas fiquem registradas.',
        why: 'Reler o caso inteiro mostra conclusões sem evidência e campos esquecidos, enquanto ainda dá tempo de voltar.',
      },
      {
        id: 'report.notes',
        type: 'notes',
        optional: true,
        title: 'O que você aprendeu com este caso?',
        placeholder: 'Uma consulta nova, um conceito, algo a fazer diferente…',
        why: 'Escrever o aprendizado logo após o caso ajuda a lembrar dele no próximo.',
      },
    ],
  },
]

