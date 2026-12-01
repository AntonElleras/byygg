import { describe, expect, it } from 'vitest'
import {
  DrawingFormatError,
  describeShape,
  drawingBounds,
  emptyDrawing,
  isDegenerate,
  moveShape,
  parseDrawing,
  shapeFromDrag,
  snap,
} from './model'

describe('shapeFromDrag', () => {
  it('normaliserar en rektangel som dras uppåt-vänster', () => {
    const r = shapeFromDrag('rect', { x: 100, y: 80 }, { x: 20, y: 40 })
    expect(r).toMatchObject({ type: 'rect', x: 20, y: 40, width: 80, height: 40 })
  })

  it('räknar ut cirkelns radie från dragavståndet', () => {
    const c = shapeFromDrag('circle', { x: 0, y: 0 }, { x: 30, y: 40 })
    expect(c).toMatchObject({ type: 'circle', cx: 0, cy: 0, r: 50 })
  })

  it('ser ett klick utan drag som en för liten form', () => {
    expect(isDegenerate(shapeFromDrag('rect', { x: 5, y: 5 }, { x: 5, y: 5 }))).toBe(true)
    expect(isDegenerate(shapeFromDrag('line', { x: 0, y: 0 }, { x: 10, y: 0 }))).toBe(false)
  })
})

describe('snap', () => {
  it('avrundar till närmaste steg', () => {
    expect(snap(12, 5)).toBe(10)
    expect(snap(13, 5)).toBe(15)
    expect(snap(13, 0)).toBe(13)
  })
})

describe('moveShape och bounds', () => {
  it('flyttar alla punkter i en linje', () => {
    const l = shapeFromDrag('line', { x: 0, y: 0 }, { x: 10, y: 10 })
    expect(moveShape(l, 5, -5)).toMatchObject({ x1: 5, y1: -5, x2: 15, y2: 5 })
  })

  it('räknar ut ritningens yttermått', () => {
    const d = emptyDrawing()
    d.shapes.push(shapeFromDrag('rect', { x: 0, y: 0 }, { x: 80, y: 40 }))
    d.shapes.push(shapeFromDrag('circle', { x: 100, y: 20 }, { x: 110, y: 20 }))
    expect(drawingBounds(d)).toEqual({ minX: 0, minY: 0, maxX: 110, maxY: 40 })
    expect(drawingBounds(emptyDrawing())).toBeNull()
  })

  it('beskriver delar med mått', () => {
    const c = shapeFromDrag('circle', { x: 0, y: 0 }, { x: 2.5, y: 0 })
    expect(describeShape(c)).toBe('Cirkel Ø5 mm')
  })
})

describe('parseDrawing', () => {
  it('läser in en giltig ritning och fyller i saknade fält', () => {
    const d = parseDrawing({
      name: 'Fästplåt',
      shapes: [
        { type: 'rect', x: 0, y: 0, width: 80, height: 40, material: 'Stålplåt 3 mm' },
        { type: 'circle', cx: 10, cy: 10, r: 2.5 },
      ],
    })
    expect(d.name).toBe('Fästplåt')
    expect(d.shapes).toHaveLength(2)
    expect(d.shapes[1].id).toBeTruthy()
    expect(d.shapes[1].material).toBe('')
  })

  it('ger nya id till dubbletter', () => {
    const d = parseDrawing({
      shapes: [
        { id: 'a', type: 'circle', cx: 0, cy: 0, r: 1 },
        { id: 'a', type: 'circle', cx: 5, cy: 0, r: 1 },
      ],
    })
    expect(d.shapes[0].id).not.toBe(d.shapes[1].id)
  })

  it('stoppar felaktiga ritningar med ett begripligt fel', () => {
    expect(() => parseDrawing(null)).toThrow(DrawingFormatError)
    expect(() => parseDrawing({})).toThrow(/shapes/)
    expect(() => parseDrawing({ shapes: [{ type: 'rect', x: 0, y: 0, width: 'stor', height: 1 }] })).toThrow(
      /Del 1: "width" måste vara ett tal/,
    )
    expect(() => parseDrawing({ shapes: [{ type: 'circle', cx: 0, cy: 0, r: -1 }] })).toThrow(/radien/)
    expect(() => parseDrawing({ shapes: [{ type: 'triangel' }] })).toThrow(/okänd typ/)
  })
})
