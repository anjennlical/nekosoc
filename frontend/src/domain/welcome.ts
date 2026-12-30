import type { WorkspaceData } from './types'

/** Frase de abertura, tirada do que está de fato na mesa. */
export function welcomeLine(data: Pick<WorkspaceData, 'cases'>): string {
  const own = data.cases.filter(({ isDemo }) => !isDemo)
  const open = own.filter(({ status }) => status !== 'closed')
  if (open.length === 1) return 'Vamos continuar de onde paramos?'
  if (open.length > 1) return `Vamos continuar de onde paramos? São ${open.length} casos em aberto.`
  if (own.length > 0) return 'Tudo em dia por aqui. Vamos investigar mais um alerta?'
  return 'A mesa está pronta para a sua primeira investigação.'
}
