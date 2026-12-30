import { requestBlob } from './api'
import type { ReportDocument } from '../domain/reports/document'

const MAX_BYTES = 8_000_000
/** Nome de arquivo aceito no Windows, sem caminhos. */
export const fileName = (...parts: string[]) =>
  parts.join('-').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 120) || 'nekosoc'

export function saveFile(name: string, content: Blob | string, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type: `${type};charset=utf-8` }) : content
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Lê um arquivo como texto. Aceita o UTF-16 que o PowerShell costuma gerar. */
export async function readText(file: File, limit = MAX_BYTES): Promise<string> {
  if (file.size > limit) throw new Error(`O arquivo passa de ${Math.round(limit / 1_000_000)} MB.`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    // Arquivos antigos do Windows. Um binário ainda é recusado depois, pelos bytes nulos.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export const exportPdf = (document: ReportDocument) => requestBlob('/export/pdf', document)
