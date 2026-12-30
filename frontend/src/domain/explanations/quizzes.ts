/** Perguntas de raciocínio. São sobre conceitos: a resposta nunca entra nos fatos do caso. */
export interface Quiz {
  id: string
  concept: string
  question: string
  correct: string
  options: { value: string; label: string; why: string }[]
}

export const QUIZZES: Quiz[] = [
  {
    id: 'scope-pivot',
    concept: 'Pivoting por destino',
    question: 'Qual indicador ajuda a descobrir se outras máquinas acessaram o mesmo destino?',
    correct: 'destination',
    options: [
      { value: 'source', label: 'Source IP', why: 'Mostra tudo o que uma única máquina fez. As outras ficam de fora.' },
      { value: 'destination', label: 'Destination IP', why: 'É o que as máquinas teriam em comum. Fixar o destino revela todas as origens.' },
      { value: 'port', label: 'Source Port', why: 'É temporária e muda a cada conexão. Não liga uma máquina à outra.' },
      { value: 'protocol', label: 'Protocolo', why: 'TCP aparece em quase todo o tráfego. É amplo demais para separar este caso.' },
    ],
  },
  {
    id: 'private-ip',
    concept: 'Endereços privados',
    question: 'O que um Source IP privado permite afirmar?',
    correct: 'range',
    options: [
      { value: 'company', label: 'Que o dispositivo é da empresa', why: 'Um aparelho pessoal na mesma rede também recebe um IP privado.' },
      { value: 'range', label: 'Que o endereço não é roteado na internet', why: 'É só isso que a faixa garante. A identidade do dispositivo vem do inventário.' },
      { value: 'safe', label: 'Que a origem é confiável', why: 'Um dispositivo interno também pode estar comprometido.' },
    ],
  },
  {
    id: 'reputation',
    concept: 'Limites da reputação',
    question: 'A URL não tem nenhuma detecção. O que isso significa?',
    correct: 'unknown',
    options: [
      { value: 'safe', label: 'Que ela é segura', why: 'Sites criados há poucas horas costumam não ter detecção.' },
      { value: 'unknown', label: 'Que a fonte ainda não tem motivo para marcá-la', why: 'Falta de detecção é falta de informação, não um atestado.' },
      { value: 'fp', label: 'Que o alerta é False Positive', why: 'A classificação depende da atividade, e não de uma fonte só.' },
    ],
  },
  {
    id: 'causality',
    concept: 'Correlação e causa',
    question: 'Um e-mail chegou com uma URL e, minutos depois, o firewall registrou a mesma URL. O que está provado?',
    correct: 'both',
    options: [
      { value: 'click', label: 'Que a pessoa clicou no link', why: 'É provável, mas um filtro de segurança ou outra pessoa também pode ter aberto a URL.' },
      { value: 'both', label: 'Que as duas fontes registraram a mesma URL, nessa ordem', why: 'Isso é o que os registros mostram. O clique continua sendo uma hipótese a testar.' },
      { value: 'nothing', label: 'Nada, porque são fontes diferentes', why: 'Fontes diferentes concordando dão força à relação, mesmo sem provar a causa.' },
    ],
  },
  {
    id: 'blocked',
    concept: 'Bloqueio e classificação',
    question: 'O firewall bloqueou o acesso a uma URL maliciosa. O alerta pode ser True Positive?',
    correct: 'yes',
    options: [
      { value: 'yes', label: 'Sim, a detecção estava certa', why: 'True Positive fala da detecção. A ameaça era real, mesmo que o controle tenha funcionado.' },
      { value: 'no', label: 'Não, porque nada passou', why: 'O bloqueio reduz o impacto, mas não muda o fato de que a tentativa aconteceu.' },
      { value: 'compromise', label: 'Só se houver comprometimento', why: 'Comprometimento é outra pergunta, respondida na avaliação de impacto.' },
    ],
  },
  {
    id: 'absence',
    concept: 'Ausência de evidência',
    question: 'A busca não encontrou outros dispositivos. Como registrar isso?',
    correct: 'consulted',
    options: [
      { value: 'none', label: 'Nenhum outro dispositivo foi afetado', why: 'Afirma mais do que a busca mostrou. Pode haver dispositivos sem coleta de logs.' },
      { value: 'consulted', label: 'Nada foi identificado nos registros consultados', why: 'Diz exatamente o que foi verificado e deixa o limite visível.' },
      { value: 'skip', label: 'Não é preciso registrar', why: 'Uma busca sem resultado também é informação, e evita que alguém a refaça.' },
    ],
  },
  {
    id: 'spray',
    concept: 'Padrões de autenticação',
    question: 'Uma origem tentou uma senha em 40 contas diferentes. Que padrão é esse?',
    correct: 'spray',
    options: [
      { value: 'brute', label: 'Força bruta em uma conta', why: 'A força bruta concentra muitas tentativas na mesma conta.' },
      { value: 'spray', label: 'Password spraying', why: 'Poucas tentativas por conta evitam o bloqueio e passam despercebidas em cada uma.' },
      { value: 'typo', label: 'Erro de digitação', why: 'Um erro de digitação se repete na mesma conta, não em 40.' },
    ],
  },
  {
    id: 'sender',
    concept: 'Remetente forjado',
    question: 'O campo From mostra o domínio correto da empresa. O e-mail é legítimo?',
    correct: 'headers',
    options: [
      { value: 'yes', label: 'Sim, o domínio está certo', why: 'O campo From é texto e pode ser forjado.' },
      { value: 'headers', label: 'Falta conferir SPF, DKIM e DMARC', why: 'Essas verificações mostram se o servidor podia enviar em nome do domínio.' },
      { value: 'no', label: 'Não, phishing sempre usa o domínio real', why: 'Muitas campanhas usam domínios parecidos ou sem relação.' },
    ],
  },
]

export const getQuiz = (id: string) => QUIZZES.find((quiz) => quiz.id === id)
