/** Comunicação com o backend local. Nenhum outro arquivo usa `fetch`. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export type Transport = <T>(method: string, path: string, body?: unknown) => Promise<T>

const OFFLINE = 'O NekoSOC não respondeu. Confira se a janela do start.bat continua aberta.'

async function send(method: string, path: string, body?: unknown) {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  if (!response.ok) {
    const detail = await response.json().then((content: { detail?: unknown }) => content.detail, () => null)
    throw new ApiError(response.status, typeof detail === 'string' ? detail : response.status >= 500 ? OFFLINE : 'O conteúdo não foi aceito.')
  }
  return response
}

export const request: Transport = async (method, path, body) => {
  const response = await send(method, path, body)
  return response.status === 204 ? undefined : await response.json()
}

export const requestBlob = async (path: string, body: unknown) => (await send('POST', path, body)).blob()
