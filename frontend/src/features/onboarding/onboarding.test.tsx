import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../app/App'
import { closeTip, mentor } from '../../data/mentor'
import { DEFAULT_PREFERENCES, NEW_ONBOARDING } from '../../data/repository'
import { getPreferences, getWorkspace, loadWorkspace, saveNow, setPreferences } from '../../data/store'
import type { Onboarding } from '../../domain/types'
import { memoryRepository } from '../../test-support'
import { openTutorial, setOnboarding } from './tutorial'

function open(path = '/') {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  return { user: userEvent.setup(), ...view }
}
const start = (onboarding: Partial<Onboarding> = {}) => {
  setPreferences({ ...DEFAULT_PREFERENCES, motion: 'reduced', onboarding: { ...NEW_ONBOARDING, ...onboarding } })
  return saveNow()
}

beforeEach(async () => {
  localStorage.clear()
  closeTip()
  void start()
  await loadWorkspace(memoryRepository())
})

describe('introdução', () => {
  it('leva da abertura ao caminho só com o teclado, e as escolhas valem no app', async () => {
    const { user } = open()
    expect(await screen.findByRole('heading', { name: 'Oi! Que bom ter você aqui.' })).toBeTruthy()
    await user.tab()
    expect(document.activeElement?.textContent).toContain('Vamos começar!')
    await user.keyboard('{Enter}')
    await user.type(await screen.findByLabelText('Nome ou apelido'), 'Mika{Enter}')
    await user.click(await screen.findByRole('radio', { name: /Já trabalho com segurança/ }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(await screen.findByRole('button', { name: /Ir direto ao trabalho/ }))
    expect(await screen.findByRole('heading', { name: /, Mika!/ })).toBeTruthy()
    expect(getPreferences()).toMatchObject({
      analystName: 'Mika', usage: 'work', learning: false, mentoring: false, onboarding: { screen: 'done' },
    })
    expect(getWorkspace().defaultProfileId).toBe('professional')
  })

  it('pular abre o app na hora, e a introdução não volta na próxima abertura', async () => {
    const { user, unmount } = open()
    await user.click(await screen.findByRole('button', { name: 'Pular introdução' }))
    expect(await screen.findByRole('link', { name: 'Retomar caso' })).toBeTruthy()
    await saveNow()
    unmount()
    open()
    expect(await screen.findByRole('link', { name: 'Retomar caso' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pular introdução' })).toBeNull()
  })

  it('continua da tela em que parou', async () => {
    await start({ screen: 'usage' })
    await saveNow()
    localStorage.clear()
    open()
    expect(await screen.findByRole('heading', { name: 'Como você pretende utilizar o NekoSOC?' })).toBeTruthy()
  })

  it.each([
    [/Minha primeira investigação/, 'Conhecendo o alerta'],
    [/Conhecer o workspace/, 'Meu turno'],
    [/Aprender conceitos SOC/, 'Aprender conceitos SOC'],
  ])('o caminho %s abre a tela certa', async (path, heading) => {
    await start({ screen: 'path' })
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: path }))
    expect(await screen.findByRole('heading', { name: heading })).toBeTruthy()
  })
})

describe('tutorial na tela', () => {
  it('percebe a tarefa feita na interface e volta ao mesmo ponto', async () => {
    await start({ screen: 'done' })
    openTutorial()
    await saveNow()
    const { user, unmount } = open('/investigacoes/tutorial')
    await user.type(await screen.findByLabelText('Resumo do alerta'), 'Acesso bloqueado')
    const coach = screen.getByRole('complementary', { name: 'Tutorial com a Neko' })
    await user.click(await within(coach).findByRole('button', { name: 'Continuar' }))
    await user.selectOptions(screen.getByLabelText('Severidade'), 'high')
    await user.click(await within(coach).findByRole('button', { name: 'Continuar' }))
    await user.click(await within(coach).findByRole('button', { name: 'Próxima etapa' }))
    expect(getPreferences().onboarding).toMatchObject({ tutorialStep: 1, tutorialDone: ['alert'] })
    await saveNow()
    unmount()
    open('/')
    expect(await screen.findByText(/Seu tutorial está guardado/)).toBeTruthy()
  })
  it('só mostra a cena final para quem concluiu', async () => {
    await start({ screen: 'done' })
    open('/conclusao')
    expect(await screen.findByRole('link', { name: 'Retomar caso' })).toBeTruthy()
  })
})

describe('tour', () => {
  it('avança, volta, pausa com Esc e continua da mesma parada', async () => {
    await start({ screen: 'done', tourActive: true })
    const { user } = open()
    await screen.findByRole('dialog', { name: 'Meu turno' })
    await user.keyboard('{ArrowRight}')
    await screen.findByRole('dialog', { name: 'Investigações' })
    await user.keyboard('{ArrowRight}')
    await screen.findByRole('dialog', { name: 'Evidence Inbox' })
    await user.keyboard('{ArrowLeft}{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(getPreferences().onboarding).toMatchObject({ tourActive: false, tourStep: 1, tourDone: false })
    act(() => setOnboarding({ tourActive: true }))
    expect(await screen.findByRole('dialog', { name: 'Investigações' })).toBeTruthy()
  })
  it('o caso de exemplo não entra nas suas investigações', async () => {
    await start({ screen: 'done', tourActive: true, tourStep: 4 })
    const before = getWorkspace()
    open('/investigacoes/exemplo/indicadores')
    await screen.findByRole('dialog', { name: 'Indicadores' })
    expect(getWorkspace().cases).toEqual(before.cases)
  })
})

describe('mentoria', () => {
  it('mostra cada dica uma vez', async () => {
    await start({ screen: 'done' })
    const { user } = open('/investigacoes/nova')
    expect(await screen.findByText(/ponto de partida de toda investigação/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Entendi' }))
    await waitFor(() => expect(screen.queryByText(/ponto de partida/)).toBeNull())
    act(() => mentor('case'))
    expect(screen.queryByText(/ponto de partida/)).toBeNull()
    expect(getPreferences().onboarding.tips).toEqual(['case'])
  })
  it('desligada nas configurações, não aparece nem conta como vista', async () => {
    await start({ screen: 'done' })
    setPreferences({ mentoring: false })
    await saveNow()
    open('/investigacoes/nova')
    await screen.findByRole('heading', { name: 'Nova investigação' })
    expect(screen.queryByText(/ponto de partida/)).toBeNull()
    expect(getPreferences().onboarding.tips).toEqual([])
  })
})
