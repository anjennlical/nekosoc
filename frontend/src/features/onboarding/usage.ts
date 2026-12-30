import { mutate, setPreferences } from '../../data/store'
import type { InvestigationMode, Preferences, UsageProfile } from '../../domain/types'

interface Usage {
  title: string
  text: string
  /** Comentário da Neko ao escolher. */
  reply: string
  /** O que muda de verdade no app. */
  changes: string[]
  preferences: Partial<Preferences>
  mode: InvestigationMode
  profileId: string
}

/** Cada perfil liga funções que já existem. Tudo pode ser mudado depois, uma por uma. */
export const USAGE: Record<UsageProfile, Usage> = {
  learning: {
    title: 'Estou aprendendo',
    text: 'Uma pergunta por vez, com o motivo de cada uma.',
    reply: 'Vou com você em cada passo.',
    changes: ['Investigação guiada', 'Perguntas de aprendizado', 'Dicas da Neko'],
    preferences: { learning: true, mentoring: true, panelCollapsed: false },
    mode: 'guided',
    profileId: 'tryhackme',
  },
  labs: {
    title: 'Estou praticando em laboratórios',
    text: 'Playbooks à mão e Case Report no formato do TryHackMe.',
    reply: 'Bora treinar com casos de laboratório!',
    changes: ['Investigação guiada', 'Perguntas de aprendizado', 'Case Report do TryHackMe'],
    preferences: { learning: true, mentoring: false, panelCollapsed: false },
    mode: 'guided',
    profileId: 'tryhackme',
  },
  work: {
    title: 'Já trabalho com segurança',
    text: 'Direto ao ponto: evidências, registro e documentação.',
    reply: 'Combinado. Fico por perto, sem interromper.',
    changes: ['Modo livre', 'Sem perguntas nem dicas', 'Relatório profissional completo'],
    preferences: { learning: false, mentoring: false, panelCollapsed: true },
    mode: 'free',
    profileId: 'professional',
  },
}
export const USAGES = Object.keys(USAGE) as UsageProfile[]

export function applyUsage(usage: UsageProfile) {
  setPreferences({ usage, ...USAGE[usage].preferences })
  mutate((data) => void (data.defaultProfileId = USAGE[usage].profileId))
}
