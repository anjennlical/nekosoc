import { beforeEach, describe, expect, it } from 'vitest'
import { createCase, startShift } from '../../data/actions'
import { DEFAULT_PREFERENCES } from '../../data/repository'
import { getPreferences, getWorkspace, loadWorkspace, restoreDemo, saveNow, setPreferences } from '../../data/store'
import { evaluate } from '../../domain/investigation-engine/evaluate'
import { reportSections } from '../../domain/reports/state'
import { reportOptions } from '../../data/actions'
import { memoryRepository } from '../../test-support'
import { TUTORIAL_ID } from './scenario'
import { applySimulation, discardTutorial, finishTutorial, isFinished, keepTutorial, mark, openTutorial, STEPS } from './tutorial'

const tutorial = () => getWorkspace().tutorial!
const done = () => getPreferences().onboarding.tutorialDone

/** Percorre o tutorial com o botão "fazer por mim" de cada tarefa. */
function complete() {
  for (const step of STEPS) {
    for (const task of step.tasks) {
      expect(task.done(tutorial(), done()), task.id).toBe(false)
      if (task.id === 'compare') mark('compare')
      else if (task.id === 'result') applySimulation()
      else task.assist!.run()
      if (tutorial().report.language === 'en') mark('report.en')
      expect(task.done(tutorial(), done()), task.id).toBe(true)
    }
  }
}

let repository = memoryRepository()
beforeEach(async () => {
  localStorage.clear()
  setPreferences({ ...DEFAULT_PREFERENCES })
  repository = memoryRepository()
  await loadWorkspace(repository)
  discardTutorial()
})

describe('tutorial', () => {
  it('cumpre as sete etapas sem tocar em nada real', () => {
    startShift('Turno')
    const before = getWorkspace()
    openTutorial()
    complete()
    const after = getWorkspace()
    expect(STEPS).toHaveLength(7)
    expect({ ...after, tutorial: null }).toEqual({ ...before, tutorial: null })
    expect(after.cases).toBe(before.cases)
    expect(after.shifts).toBe(before.shifts)
    expect(after.learning).toBe(before.learning)
  })

  it('chega a uma sugestão que as respostas sustentam e a um relatório nos dois idiomas', () => {
    openTutorial()
    complete()
    const result = evaluate(tutorial())
    expect(result.classification.suggestion).toBe('true_positive')
    expect(result.contradictions).toEqual([])
    expect(result.classification.rules.flatMap(({ evidenceIds }) => evidenceIds)).toContain(tutorial().evidence[0].id)
    for (const language of ['pt', 'en'] as const) {
      const text = reportSections(tutorial(), language, reportOptions(tutorial())).map((entry) => entry.text).join('\n')
      expect(text).toContain('conta-verificada[.]example')
      expect(text).toContain('10.20.4.33')
    }
  })

  it('a simulação não vira evidência', () => {
    openTutorial()
    complete()
    expect(tutorial().queries[0].result).toContain('SIMULAÇÃO')
    expect(tutorial().evidence).toHaveLength(1)
    expect(tutorial().evidence[0].body.format).toBe('records')
  })

  it('continua de onde parou depois de fechar o app', async () => {
    openTutorial()
    STEPS[0].tasks[0].assist!.run()
    mark('compare')
    await saveNow()
    await loadWorkspace(repository)
    openTutorial()
    expect(tutorial().summary).toContain('firewall')
    expect(done()).toEqual(['compare'])
  })

  it('reinicia, descarta ou guarda uma cópia sem apagar investigações', () => {
    const own = createCase({ alertId: '', title: 'Minha', category: '', severity: 'low', eventTime: '', summary: '', mode: 'free' })
    openTutorial()
    complete()
    finishTutorial()
    expect(isFinished(getPreferences().onboarding)).toBe(true)
    const count = getWorkspace().cases.length
    const copy = keepTutorial()
    expect(getWorkspace().tutorial).toBeNull()
    expect(getWorkspace().cases).toHaveLength(count + 1)
    expect(getWorkspace().cases.find(({ id }) => id === copy)).toMatchObject({ isDemo: true, alertId: 'TUTORIAL-001' })
    // Refazer o exemplo original não leva a cópia junto.
    restoreDemo()
    expect(getWorkspace().cases.map(({ id }) => id)).toEqual(expect.arrayContaining([own, copy]))
    openTutorial(true)
    expect(tutorial()).toMatchObject({ id: TUTORIAL_ID, summary: '', evidence: [] })
    expect(isFinished(getPreferences().onboarding)).toBe(false)
    discardTutorial()
    expect(getWorkspace().cases.map(({ id }) => id)).toEqual(expect.arrayContaining([own, copy]))
  })
})
