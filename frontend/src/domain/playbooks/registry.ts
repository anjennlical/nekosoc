import type { Playbook, PlaybookRun, Stage, StageId } from '../types'
import { AUTH_PLAYBOOK } from './authentication'
import { FIREWALL_PLAYBOOK } from './firewall'
import { PHISHING_PLAYBOOK } from './phishing'

/** Para incluir um playbook, crie o arquivo de conteúdo e acrescente aqui. */
export const PLAYBOOKS: Playbook[] = [PHISHING_PLAYBOOK, FIREWALL_PLAYBOOK, AUTH_PLAYBOOK]

export const getPlaybook = (id: string) =>
  PLAYBOOKS.find((playbook) => playbook.id === id) ?? FIREWALL_PLAYBOOK

export const getStage = (playbook: Playbook, id: StageId): Stage =>
  playbook.stages.find((stage) => stage.id === id) ?? playbook.stages[0]

export function newRun(playbook: Playbook = FIREWALL_PLAYBOOK): PlaybookRun {
  return {
    playbookId: playbook.id,
    playbookVersion: playbook.version,
    stage: playbook.stages[0].id,
    questionId: playbook.stages[0].questions[0].id,
    answers: {},
    flags: {},
  }
}
