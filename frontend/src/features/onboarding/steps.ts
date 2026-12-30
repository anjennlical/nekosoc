import { getPreferences, setPreferences } from '../../data/store'
import type { Mood } from '../../mascot/mood'
import { EXAMPLE_ID } from './scenario'
import { setOnboarding } from './tutorial'

export interface TourStep {
  id: string
  title: string
  text: string
  mood: Mood
  to: string
  state?: object
  target: string
}

const example = `/investigacoes/${EXAMPLE_ID}`

/** As paradas dentro de um caso usam um exemplo que existe só na tela. Nada é gravado. */
export const TOUR: TourStep[] = [
  { id: 'shift', title: 'Meu turno', mood: 'idle', to: '/', target: 'shift', text: 'Sua mesa. Daqui você retoma o caso em andamento e vê o que ficou aberto.' },
  { id: 'cases', title: 'Investigações', mood: 'searching', to: '/investigacoes', target: 'cases', text: 'Todos os casos, em aberto e concluídos. Um caso novo também começa aqui.' },
  { id: 'inbox', title: 'Evidence Inbox', mood: 'thinking', to: `${example}/evidencias`, state: { import: true }, target: 'inbox', text: 'Cole um log ou abra um arquivo. Você confere tudo antes de registrar.' },
  { id: 'tables', title: 'Smart Evidence Tables', mood: 'success', to: `${example}/evidencias`, state: { view: 'tables' }, target: 'tables', text: 'As evidências viram tabelas para filtrar, corrigir e comparar.' },
  { id: 'indicators', title: 'Indicadores', mood: 'searching', to: `${example}/indicadores`, target: 'indicators', text: 'IPs, domínios e URLs do caso, com a reputação que você informou e de onde ela veio.' },
  { id: 'playbook', title: 'Playbooks', mood: 'thinking', to: `${example}/guia`, target: 'guide', text: 'Uma pergunta por vez. Suas respostas viram fatos e sugerem o próximo passo.' },
  { id: 'spl', title: 'SPL Query Builder', mood: 'searching', to: `${example}/consultas`, target: 'spl', text: 'Escolha o que quer descobrir e copie a consulta. Quem executa é você, no seu SIEM.' },
  { id: 'timeline', title: 'Linha do tempo', mood: 'idle', to: `${example}/linha-do-tempo`, target: 'timeline', text: 'O que aconteceu, em ordem, com o horário e a fonte de cada evento.' },
  { id: 'report', title: 'Case Report', mood: 'success', to: `${example}/relatorio`, target: 'report', text: 'O texto nasce do que você registrou, em português e inglês, e mostra a origem de cada trecho.' },
  { id: 'notebook', title: 'Caderno', mood: 'idle', to: '/caderno', target: 'notebook', text: 'Procedimentos, consultas favoritas e o que você aprendeu. Fica fora dos casos.' },
  { id: 'focus', title: 'Modo foco', mood: 'sleeping', to: '/', target: 'focus', text: 'Muita coisa na tela? Aqui o menu, a Neko e as decorações dão uma pausa.' },
]

/** Começa ou continua de onde o tour parou. Devolve a primeira tela. */
export function startTour(restart = false): string {
  const { onboarding, focusMode } = getPreferences()
  const step = restart || onboarding.tourDone || !TOUR[onboarding.tourStep] ? 0 : onboarding.tourStep
  if (focusMode) setPreferences({ focusMode: false })
  setOnboarding({ screen: 'done', tourActive: true, tourStep: step })
  return TOUR[step].to
}
