import { getPreferences, setPreferences } from './store'
import { createSignal } from './signal'

/** Dicas da primeira vez. Cada uma aparece uma única vez, no momento em que ajuda. */
export const TIPS = {
  case: 'Vamos começar pelos detalhes do alerta. Eles são o ponto de partida de toda investigação.',
  source: 'Esse endereço ajuda você a descobrir quais atividades foram iniciadas pelo dispositivo observado.',
  evidence: 'Ótimo! Agora sua conclusão poderá ser vinculada a uma informação que você realmente encontrou.',
  query: 'Consulta guardada. Execute no seu SIEM e traga o resultado, mesmo que ele venha vazio.',
  report: 'Antes de finalizar, confira se suas afirmações estão sustentadas pelas evidências registradas.',
}
export type TipId = keyof typeof TIPS

const tip = createSignal<TipId | null>(null)
export const useTip = tip.use
export const closeTip = () => tip.set(null)

export function mentor(id: TipId) {
  const { mentoring, focusMode, onboarding } = getPreferences()
  // No modo foco a dica espera: ela não é marcada como vista.
  if (!mentoring || focusMode || onboarding.tourActive || onboarding.tips.includes(id)) return
  setPreferences({ onboarding: { ...onboarding, tips: [...onboarding.tips, id] } })
  tip.set(id)
}
