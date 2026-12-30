import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { editCase } from '../data/actions'
import { DEFAULT_PREFERENCES, NEW_ONBOARDING } from '../data/repository'
import { getWorkspace, loadWorkspace, saveNow, setPreferences } from '../data/store'
import { memoryRepository } from '../test-support'
import { App } from './App'

async function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  await screen.findByRole('main')
  return userEvent.setup()
}

beforeEach(async () => {
  localStorage.clear()
  setPreferences({ ...DEFAULT_PREFERENCES, motion: 'reduced', onboarding: { ...NEW_ONBOARDING, screen: 'done' } })
  await loadWorkspace(memoryRepository())
})

describe('telas', () => {
  it('mostra o turno com o caso demonstrativo e nenhuma conclusão inventada', async () => {
    await open('/')
    expect(await screen.findByRole('link', { name: 'Retomar caso' })).toBeTruthy()
    expect(screen.getByText(/Nenhuma até agora/)).toBeTruthy()
  })

  it('nunca transforma URL suspeita em link nem HTML de log em elemento', async () => {
    await open('/investigacoes/lab-8816/evidencias')
    await screen.findByRole('button', { name: 'Adicionar' })
    act(() =>
      editCase('lab-8816', (item) => {
        const log = item.evidence.find((entry) => entry.body.format !== 'network')!
        log.body = { format: 'log', text: '<img src=x onerror=alert(1)> http://ruim.example/' }
      }),
    )
    expect(await screen.findByText(/<img src=x onerror/)).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
    for (const link of document.querySelectorAll('a'))
      expect(link.getAttribute('href')).not.toMatch(/^https?:/)
  })

  it('troca entre guiado e livre sem perder a pergunta atual', async () => {
    const user = await open('/investigacoes/lab-8816/guia')
    await user.click(await screen.findByRole('radio', { name: 'Não' }))
    await user.click(screen.getByRole('radio', { name: 'Livre' }))
    expect(getWorkspace().cases[0]).toMatchObject({ mode: 'free', run: { stage: 'scope', questionId: 'scope.hosts' } })
    await user.click(screen.getByRole('radio', { name: 'Guiado' }))
    expect(Object.values(getWorkspace().cases[0].run.answers).some(({ value }) => value === 'no')).toBe(true)
  })

  it('libera a finalização com as duas decisões, mesmo com pontos em aberto', async () => {
    const user = await open('/investigacoes/lab-8816/relatorio')
    await user.click(await screen.findByRole('button', { name: 'Revisar antes de finalizar' }))
    const review = await screen.findByRole('region', { name: 'Revisão do relatório' })
    const finish = within(review).getByRole<HTMLButtonElement>('button', { name: 'Finalizar investigação' })
    expect(finish.disabled).toBe(true)
    act(() =>
      editCase('lab-8816', ({ report }) => {
        Object.assign(report, { classification: 'true_positive', escalation: 'no' })
      }),
    )
    expect(finish.disabled).toBe(false)
    await user.click(finish)
    expect(getWorkspace().cases[0].status).toBe('closed')
  })

  it('oculta a mascote e as decorações quando pedido', async () => {
    setPreferences({ mascot: false, decorations: false })
    await saveNow()
    await open('/')
    await screen.findByRole('link', { name: 'Retomar caso' })
    expect(document.querySelector('[data-mood]')).toBeNull()
  })
})
