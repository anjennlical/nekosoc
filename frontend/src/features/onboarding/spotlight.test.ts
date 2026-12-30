import { describe, expect, it } from 'vitest'
import { placeBalloon, type Rect } from './spotlight'

const VIEWS = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 600 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('balão do tour', () => {
  it.each(VIEWS)('em $width×$height, nunca corta o texto nem cobre o destaque', (view) => {
    const balloon = { width: Math.min(360, view.width - 24), height: 200 }
    for (const width of [40, 300, view.width]) {
      for (const height of [30, 200, view.height * 3]) {
        for (const x of [-20, 0, view.width / 2, view.width - 40]) {
          for (const y of [-300, 0, view.height / 2, view.height - 30]) {
            const { spot, ...place } = placeBalloon({ x, y, width, height }, balloon, view)
            expect(place.x).toBeGreaterThanOrEqual(0)
            expect(place.y).toBeGreaterThanOrEqual(0)
            expect(place.x + balloon.width).toBeLessThanOrEqual(view.width)
            expect(place.y + balloon.height).toBeLessThanOrEqual(view.height)
            expect(overlap({ ...place, ...balloon }, spot)).toBe(false)
          }
        }
      }
    }
  })
  it('prefere ficar logo abaixo do componente', () => {
    expect(placeBalloon({ x: 500, y: 80, width: 200, height: 40 }, { width: 360, height: 200 }, VIEWS[0])).toMatchObject({ side: 'below', arrow: 180 })
  })
})
