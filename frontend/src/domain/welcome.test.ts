import { expect, it } from 'vitest'
import type { Investigation } from './types'
import { welcomeLine } from './welcome'

const make = (status: string, isDemo = false) => ({ status, isDemo }) as Investigation
it('a saudação segue o estado real dos casos, sem contar demonstrações', () => {
  expect(welcomeLine({ cases: [make('open', true)] })).toContain('primeira investigação')
  expect(welcomeLine({ cases: [make('investigating')] })).toBe('Vamos continuar de onde paramos?')
  expect(welcomeLine({ cases: [make('open'), make('waiting')] })).toContain('2 casos')
  expect(welcomeLine({ cases: [make('closed')] })).toContain('mais um alerta')
})
