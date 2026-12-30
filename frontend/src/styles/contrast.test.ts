import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/styles/tokens.css', 'utf8')

function theme(name: string) {
  const block = css.split(`[data-theme='${name}'] {`)[1].split('}')[0]
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((match) => [match[1], match[2]]),
  )
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const SURFACES = ['bg', 'surface', 'surface-2', 'sidebar', 'code-bg']
const TEXT: [string, string[]][] = [
  ['text', [...SURFACES, 'surface-3', 'selected']],
  ['text-2', SURFACES],
  ['link', [...SURFACES, 'selected']],
  ['on-primary', ['primary', 'primary-hover']],
  ['lavender-text', [...SURFACES, 'lavender-bg']],
  ['rose-text', ['rose-bg', 'surface']],
  ['success-text', ['success-bg', 'bg', 'surface']],
  ['warning-text', ['warning-bg', 'bg', 'surface']],
]
const SHAPES: [string, string[]][] = [
  ['primary', ['bg', 'surface', 'selected']],
  ['control', ['bg', 'surface']],
]

describe.each(['strawberry', 'midnight'])('tema %s', (name) => {
  const colors = theme(name)
  it.each([
    ...TEXT.flatMap(([front, backs]) => backs.map((back) => [front, back, 4.5] as const)),
    ...SHAPES.flatMap(([front, backs]) => backs.map((back) => [front, back, 3] as const)),
  ])('%s sobre %s cumpre %s:1', (front, back, minimum) => {
    expect(contrast(colors[front], colors[back])).toBeGreaterThanOrEqual(minimum)
  })
})
