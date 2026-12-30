import {
  addIndicator, addQuery, answerQuestion, blankCase, decide, editCase, goTo, importEvidence, recordResult,
} from '../../data/actions'
import { getPreferences, getWorkspace, mutate, setPreferences } from '../../data/store'
import { interpret } from '../../domain/importer/interpret'
import { getPlaybook } from '../../domain/playbooks/registry'
import { buildQuery, getTemplate } from '../../domain/query-builder/spl'
import { suggestValues } from '../../domain/query-builder/suggest'
import type { Investigation, Onboarding, Question, StageId } from '../../domain/types'
import type { Mood } from '../../mascot/mood'
import { ALERT, CLUES, SAMPLE, SIMULATED, TUTORIAL_ID, type Clue } from './scenario'

export interface Task {
  id: string
  /** O que fazer, em uma frase. */
  text: string
  tab: '' | 'evidencias' | 'indicadores' | 'consultas' | 'guia' | 'relatorio'
  /** Componente real a destacar (atributo data-tour). */
  target?: string
  state?: object
  question?: { stage: StageId; id: string }
  done: (item: Investigation, marks: string[]) => boolean
  /** Faz a tarefa pela pessoa, com as mesmas ações da interface. */
  assist?: { label: string; run: () => void }
}

export interface Step {
  id: string
  title: string
  mood: Mood
  intro: string
  tasks: Task[]
  /** Fecha a etapa com a ideia principal. */
  takeaway: string
}

const question = (stage: StageId, id: string): Question =>
  getPlaybook('malicious-url-firewall').stages.find((entry) => entry.id === stage)!.questions.find((entry) => entry.id === id)!

const answered = (item: Investigation, id: string) => {
  const answer = item.run.answers[id]
  return Boolean(answer && (answer.state || answer.value !== ''))
}

const reply = (stage: StageId, id: string, value: string) => () => {
  goTo(TUTORIAL_ID, { stage, questionId: id })
  answerQuestion(TUTORIAL_ID, question(stage, id), { value })
}

const ask = (stage: StageId, id: string, text: string, value: string): Task => ({
  id, text, tab: 'guia', target: 'guide', question: { stage, id },
  done: (item) => answered(item, id),
  assist: { label: 'Responder por mim', run: reply(stage, id, value) },
})

/** Registra o indicador e já responde a pergunta correspondente do playbook. */
const ANSWERS: Record<Clue['id'], [StageId, string]> = {
  source: ['entities', 'entities.source'],
  destination: ['entities', 'entities.destination'],
  url: ['indicators', 'indicators.url'],
}

export function registerClue(clue: Clue) {
  const known = getWorkspace().tutorial?.indicators.some(({ value }) => value === clue.value)
  if (known) return
  const { type, value, reputation, source, notes } = clue
  addIndicator(TUTORIAL_ID, { type, value, reputation, source, notes })
  answerQuestion(TUTORIAL_ID, question(...ANSWERS[clue.id]), { value })
}

const saveQuery = () => {
  const { tutorial, fieldMapping } = getWorkspace()
  if (!tutorial) return
  const built = buildQuery('scope-destination', suggestValues(tutorial, 'scope-destination'), fieldMapping)
  if (built.ok) addQuery(TUTORIAL_ID, { templateId: 'scope-destination', title: getTemplate('scope-destination').title, spl: built.spl })
}

/** O resultado é inventado e fica marcado como simulação. Ele não vira evidência. */
export function applySimulation() {
  const query = getWorkspace().tutorial?.queries.find(({ status }) => status === 'planned')
  if (query) recordResult(TUTORIAL_ID, query.id, { spl: query.spl, resultCount: '1', result: SIMULATED.text, asEvidence: false })
}

const importSample = () => {
  const { dataset } = interpret(SAMPLE.text)
  importEvidence(TUTORIAL_ID, {
    title: 'Bloqueios do firewall', source: ALERT.source, sourceType: 'firewall', kind: 'evidence',
    observation: 'O firewall bloqueou as duas tentativas de abrir a URL.', dataset, entities: new Map(),
  })
}

const linkEvidence = () => {
  const evidence = getWorkspace().tutorial?.evidence[0]
  if (evidence) answerQuestion(TUTORIAL_ID, question('indicators', 'indicators.reputation'), { evidenceIds: [evidence.id] })
}

export const STEPS: Step[] = [
  {
    id: 'alert',
    title: 'Conhecendo o alerta',
    mood: 'alert',
    intro: 'Um alerta é um aviso automático: uma ferramenta viu algo que combina com uma regra. Ele é o começo da história, não a conclusão.',
    tasks: [
      {
        id: 'summary', tab: '', target: 'case-summary',
        text: 'Conte no resumo o que o alerta diz.',
        done: (item) => item.summary.trim().length > 0,
        assist: { label: 'Levar o texto do alerta', run: () => editCase(TUTORIAL_ID, (item) => void (item.summary = ALERT.text)) },
      },
      {
        id: 'severity', tab: '', target: 'case-severity',
        text: 'Mude a severidade para Alta, como no alerta.',
        done: (item) => item.severity === 'high',
        assist: { label: 'Mudar por mim', run: () => editCase(TUTORIAL_ID, (item) => void (item.severity = 'high')) },
      },
    ],
    takeaway: 'Severidade é a urgência que a ferramenta sugeriu. Se foi mesmo uma ameaça, quem descobre é a investigação.',
  },
  {
    id: 'indicators',
    title: 'Identificando indicadores',
    mood: 'searching',
    intro: 'O registro do firewall traz três pistas importantes. Toque em cada uma para conhecer e registrar.',
    tasks: [
      {
        id: 'clues', tab: 'indicadores', target: 'indicators',
        text: 'Registre o Source IP, o Destination IP e a URL.',
        done: (item) => CLUES.every(({ value }) => item.indicators.some((entry) => entry.value === value)),
        assist: { label: 'Registrar as três', run: () => CLUES.forEach(registerClue) },
      },
      {
        id: 'compare', tab: 'indicadores', target: 'indicators',
        text: 'Qual das três já tem sinal de ser maliciosa?',
        done: (_, marks) => marks.includes('compare'),
      },
    ],
    takeaway: 'Entidade relacionada participou do evento. Indicador malicioso tem uma fonte que sustenta isso.',
  },
  {
    id: 'siem',
    title: 'Investigando no SIEM',
    mood: 'thinking',
    intro: 'O SIEM guarda os registros da empresa. Uma boa pergunta para ele: mais alguém tentou acessar o mesmo destino?',
    tasks: [
      {
        id: 'query', tab: 'consultas', target: 'spl', state: { template: 'scope-destination' },
        text: 'Copie a consulta, se quiser, e use “Guardar no caso”.',
        done: (item) => item.queries.length > 0,
        assist: { label: 'Guardar por mim', run: saveQuery },
      },
      {
        id: 'result', tab: 'consultas', target: 'queries',
        text: 'O NekoSOC nunca executa consultas. Aqui, o resultado é uma simulação.',
        done: (item) => item.queries.some(({ status }) => status === 'executed'),
      },
    ],
    takeaway: 'Só um dispositivo apareceu nos registros consultados. Isso vale para esta busca, não para a empresa inteira.',
  },
  {
    id: 'evidence',
    title: 'Registrando evidências',
    mood: 'searching',
    intro: 'Evidência é o registro que você realmente viu. O Evidence Inbox lê o arquivo e organiza os campos em uma tabela.',
    tasks: [
      {
        id: 'import', tab: 'evidencias', target: 'inbox', state: { import: true, sample: SAMPLE },
        text: 'Use “Interpretar”, confira a tabela e registre a evidência.',
        done: (item) => item.evidence.some(({ body }) => body.format === 'records'),
        assist: { label: 'Importar por mim', run: importSample },
      },
    ],
    takeaway: 'Cada coluna do arquivo virou um campo da tabela. O conteúdo original continua guardado inteiro.',
  },
  {
    id: 'playbook',
    title: 'Respondendo ao playbook',
    mood: 'thinking',
    intro: 'O playbook faz uma pergunta por vez. Suas respostas viram fatos, e regras fixas usam esses fatos para sugerir o que fazer.',
    tasks: [
      ask('triage', 'triage.action', 'O registro mostra Blocked. O que o firewall fez?', 'blocked'),
      ask('triage', 'triage.match', 'O registro que você importou confirma o alerta?', 'yes'),
      ask('indicators', 'indicators.reputation', 'O firewall marcou a URL como phishing. O que isso diz sobre ela?', 'malicious'),
      {
        id: 'link', tab: 'guia', target: 'guide', question: { stage: 'indicators', id: 'indicators.reputation' },
        text: 'Abra “Vincular evidência” e marque a E-01. Assim, a resposta tem de onde vir.',
        done: (item) => (item.run.answers['indicators.reputation']?.evidenceIds?.length ?? 0) > 0,
        assist: { label: 'Vincular por mim', run: linkEvidence },
      },
      ask('scope', 'scope.hosts', 'Na consulta simulada, apareceu mais algum dispositivo?', 'no'),
    ],
    takeaway: 'Nenhuma sugestão vem de adivinhação. Mesmos fatos, mesma sugestão, sempre com a regra à vista.',
  },
  {
    id: 'conclusion',
    title: 'Entendendo a conclusão',
    mood: 'thinking',
    intro: 'São três decisões separadas: o que causou (impacto), o que foi (classificação) e quem precisa agir (escalonamento).',
    tasks: [
      ask('impact', 'impact.activity', 'Impacto: há sinal de que o dispositivo foi comprometido?', 'none'),
      ask('classification', 'classification.legit', 'Classificação: existe uma explicação legítima confirmada para o acesso?', 'no'),
      {
        id: 'classification', tab: 'guia', target: 'guide', question: { stage: 'classification', id: 'classification.decision' },
        text: 'Agora escolha a classificação. A sugestão do motor aparece com as regras que pesaram.',
        done: (item) => item.report.classification !== '',
        assist: { label: 'Decidir por mim', run: () => decide(TUTORIAL_ID, { classification: 'true_positive' }) },
      },
      {
        id: 'escalation', tab: 'guia', target: 'guide', question: { stage: 'escalation', id: 'escalation.decision' },
        text: 'O motor avisa o que ainda não sabe, em vez de supor. Nada passou e ninguém mais apareceu: outra equipe precisa agir agora?',
        done: (item) => item.report.escalation !== '',
        assist: { label: 'Decidir por mim', run: () => decide(TUTORIAL_ID, { escalation: 'no' }) },
      },
    ],
    takeaway: 'Um alerta verdadeiro pode ter impacto baixo e não precisar de escalonamento. A sugestão é do motor, a decisão é sua. Perguntas de aprendizado nunca entram como evidência.',
  },
  {
    id: 'report',
    title: 'Meu primeiro Case Report',
    mood: 'success',
    intro: 'O relatório já está escrito com o que você registrou. Em cada seção dá para ver a origem do texto.',
    tasks: [
      {
        id: 'report.en', tab: 'relatorio', target: 'report-language',
        text: 'Troque o idioma para English e veja as mesmas informações.',
        done: (_, marks) => marks.includes('report.en'),
        assist: { label: 'Trocar por mim', run: () => editCase(TUTORIAL_ID, (item) => void (item.report.language = 'en')) },
      },
      {
        id: 'report.pt', tab: 'relatorio', target: 'report-language',
        text: 'Volte para Português, se preferir ler assim.',
        done: (item, marks) => marks.includes('report.en') && item.report.language === 'pt',
        assist: { label: 'Voltar por mim', run: () => editCase(TUTORIAL_ID, (item) => void (item.report.language = 'pt')) },
      },
    ],
    takeaway: 'Tudo o que você registrou sustentou o texto. Edite à vontade: o que você escreve nunca é substituído sem aviso.',
  },
]

const FINISHED = 'finished'
export const isFinished = ({ tutorialDone }: Onboarding) => tutorialDone.includes(FINISHED)

export const setOnboarding = (change: Partial<Onboarding>) =>
  setPreferences({ onboarding: { ...getPreferences().onboarding, ...change } })

export function mark(id: string) {
  const { tutorialDone } = getPreferences().onboarding
  if (!tutorialDone.includes(id)) setOnboarding({ tutorialDone: [...tutorialDone, id] })
}

const newTutorial = (): Investigation => {
  const item = blankCase(TUTORIAL_ID, {
    alertId: ALERT.id, title: ALERT.title, category: 'Phishing', severity: 'medium', eventTime: '', summary: '',
    mode: 'guided', playbookId: 'malicious-url-firewall', alertSource: ALERT.source, detectedAt: ALERT.time,
  })
  return { ...item, isDemo: true, report: { ...item.report, language: 'pt', profileId: 'tryhackme', policyId: 'lab' } }
}

/** Continua de onde parou, ou começa do zero. Nunca toca nas suas investigações. */
export function openTutorial(restart = false) {
  if (restart || !getWorkspace().tutorial) {
    const item = newTutorial()
    mutate((data) => void (data.tutorial = item))
    setOnboarding({ tutorialStep: 0, tutorialDone: [] })
  }
  return `/investigacoes/${TUTORIAL_ID}`
}

export const finishTutorial = () => mark(FINISHED)

export const discardTutorial = () => mutate((data) => void (data.tutorial = null))

/** A cópia vai para as suas investigações, identificada como demonstração. */
export function keepTutorial(): string {
  const id = crypto.randomUUID()
  mutate((data) => {
    if (!data.tutorial) return
    const copy = structuredClone(getWorkspace().tutorial!)
    data.cases.push({ ...copy, id, isDemo: true, evidence: copy.evidence.map((entry) => ({ ...entry, caseId: id })) })
    data.tutorial = null
  })
  return id
}
