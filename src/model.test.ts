import { describe, expect, it } from 'vitest'
import {
  DrawingFormatError,
  billOfMaterials,
  cylinderDims,
  describePart,
  drawingBounds,
  emptyDrawing,
  makePart,
  movePart,
  parseDrawing,
  partFromView,
  project,
  setCylinderDims,
  snap,
  viewDelta,
  viewDepth,
} from './model'

const box = makePart({ name: 'Låda', x: 10, y: 20, z: 30, sx: 100, sy: 50, sz: 40 })

describe('projektion till ritningsvyer', () => {
  it('visar en låda som rektangel i alla tre vyer', () => {
    expect(project(box, 'front')).toEqual({ kind: 'rect', u: 10, v: -70, w: 100, h: 40 })
    expect(project(box, 'side')).toEqual({ kind: 'rect', u: 20, v: -70, w: 50, h: 40 })
    expect(project(box, 'top')).toEqual({ kind: 'rect', u: 10, v: -70, w: 100, h: 50 })
  })

  it('visar en cylinder som cirkel i vyn längs dess axel och som rektangel i de andra', () => {
    const wheel = makePart({ kind: 'cylinder', axis: 'x', x: 0, y: 0, z: 0, sx: 20, sy: 60, sz: 60 })
    expect(project(wheel, 'side')).toEqual({ kind: 'circle', cu: 30, cv: -30, r: 30 })
    expect(project(wheel, 'front')).toMatchObject({ kind: 'rect', w: 20, h: 60 })
    expect(cylinderDims(wheel)).toEqual({ diameter: 60, length: 20 })
    expect(cylinderDims(setCylinderDims(wheel, 80, 25))).toEqual({ diameter: 80, length: 25 })
  })

  it('ritar delar längre bak först', () => {
    const back = makePart({ x: 0, y: 100, z: 0, sx: 10, sy: 10, sz: 10 })
    const front = makePart({ x: 0, y: 0, z: 0, sx: 10, sy: 10, sz: 10 })
    expect(viewDepth(back, 'front')).toBeGreaterThan(viewDepth(front, 'front'))
  })

  it('översätter drag i en vy till rätt riktning i 3D', () => {
    expect(viewDelta('front', 5, 10)).toEqual([5, 0, -10])
    expect(viewDelta('top', 5, 10)).toEqual([5, -10, 0])
    const moved = movePart(box, ...viewDelta('side', 5, -5))
    expect(moved).toMatchObject({ x: 10, y: 25, z: 35 })
  })

  it('skapar en del från en rektangel ritad framifrån', () => {
    const p = partFromView('front', 'box', { u: 0, v: -50 }, { u: 80, v: 0 }, 20)
    expect(p).toMatchObject({ x: 0, y: 0, z: 0, sx: 80, sy: 20, sz: 50 })
    expect(project(p, 'front')).toEqual({ kind: 'rect', u: 0, v: -50, w: 80, h: 50 })
  })

  it('skapar en cylinder som pekar mot betraktaren', () => {
    const c = partFromView('top', 'cylinder', { u: 50, v: -50 }, { u: 60, v: -50 }, 30)
    expect(c).toMatchObject({ kind: 'cylinder', axis: 'z', sz: 30 })
    expect(project(c, 'top')).toEqual({ kind: 'circle', cu: 50, cv: -50, r: 10 })
  })
})

describe('hjälpfunktioner', () => {
  it('snäpper mot rutnätet', () => {
    expect(snap(12, 5)).toBe(10)
    expect(snap(13, 0)).toBe(13)
  })

  it('räknar ut konstruktionens yttermått', () => {
    const d = emptyDrawing()
    expect(drawingBounds(d)).toBeNull()
    d.parts.push(box, makePart({ x: -5, y: 0, z: 0, sx: 5, sy: 5, sz: 200 }))
    expect(drawingBounds(d)).toEqual({ min: [-5, 0, 0], max: [110, 70, 200] })
  })

  it('beskriver delar med mått', () => {
    expect(describePart(box)).toBe('Låda 100 × 50 × 40 mm')
  })
})

describe('dellista', () => {
  it('räknar ihop likadana delar och summerar priset', () => {
    const d = emptyDrawing()
    const wheel = { kind: 'cylinder' as const, axis: 'x' as const, category: 'mekanik' as const, name: 'Hjul', spec: '65 mm gummihjul', price: 25 }
    d.parts.push(
      makePart({ ...wheel, x: 0, y: 0, z: 0, sx: 26, sy: 65, sz: 65 }),
      makePart({ ...wheel, x: 200, y: 0, z: 0, sx: 26, sy: 65, sz: 65 }),
      makePart({ name: 'ESP32', category: 'elektronik', spec: 'ESP32 DevKitC', price: 99, x: 0, y: 0, z: 0, sx: 55, sy: 28, sz: 10 }),
      makePart({ name: 'Bottenplatta', category: 'stomme', x: 0, y: 0, z: 0, sx: 200, sy: 150, sz: 6 }),
    )
    const bom = billOfMaterials(d)
    expect(bom.rows.map((r) => [r.name, r.count])).toEqual([
      ['Bottenplatta', 1],
      ['Hjul', 2],
      ['ESP32', 1],
    ])
    expect(bom.total).toBe(149)
    expect(bom.unknownPrices).toBe(1)
  })
})

describe('parseDrawing', () => {
  it('läser in en giltig konstruktion och fyller i saknade fält', () => {
    const d = parseDrawing({
      name: 'Luftmätare',
      parts: [
        { kind: 'box', x: 0, y: 0, z: 0, sx: 100, sy: 60, sz: 3, category: 'stomme' },
        { kind: 'cylinder', axis: 'q', x: 0, y: 0, z: 0, sx: 40, sy: 40, sz: 10, category: 'påhittad', price: -3 },
      ],
      connections: [{ from: 'Sensor', to: 'ESP32', description: 'TX → GPIO16' }],
      assembly: ['Skruva fast sensorn'],
    })
    expect(d.version).toBe(2)
    expect(d.parts[1]).toMatchObject({ axis: 'z', category: 'övrigt', price: 0, material: '' })
    expect(d.connections).toEqual([{ from: 'Sensor', to: 'ESP32', description: 'TX → GPIO16' }])
    expect(d.assembly).toEqual(['Skruva fast sensorn'])
  })

  it('gör om gamla 2D-ritningar till 3D', () => {
    const d = parseDrawing({
      name: 'Fästplåt',
      shapes: [
        { type: 'rect', x: 0, y: 0, width: 80, height: 40, material: 'Stålplåt 3 mm' },
        { type: 'circle', cx: 10, cy: 10, r: 2.5 },
        { type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 },
      ],
    })
    expect(d.parts).toHaveLength(2)
    expect(project(d.parts[0], 'front')).toEqual({ kind: 'rect', u: 0, v: 0, w: 80, h: 40 })
    expect(project(d.parts[1], 'front')).toEqual({ kind: 'circle', cu: 10, cv: 10, r: 2.5 })
  })

  it('ger nya id till dubbletter', () => {
    const p = { id: 'a', kind: 'box', x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 }
    const d = parseDrawing({ parts: [p, p] })
    expect(d.parts[0].id).not.toBe(d.parts[1].id)
  })

  it('stoppar felaktiga konstruktioner med ett begripligt fel', () => {
    expect(() => parseDrawing(null)).toThrow(DrawingFormatError)
    expect(() => parseDrawing({})).toThrow(/parts/)
    expect(() => parseDrawing({ parts: [{ kind: 'box', x: 0, y: 0, z: 0, sx: 'stor', sy: 1, sz: 1 }] })).toThrow(
      /Del 1: "sx" måste vara ett tal/,
    )
    expect(() => parseDrawing({ parts: [{ kind: 'box', x: 0, y: 0, z: 0, sx: 0, sy: 1, sz: 1 }] })).toThrow(/större än 0/)
    expect(() => parseDrawing({ parts: [{ kind: 'kon' }] })).toThrow(/okänd typ/)
  })
})
