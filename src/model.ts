// Ritningens datamodell.
//
// En ritning är bara data: en lista med delar (linjer, rektanglar, cirklar)
// där alla mått är i millimeter. Det gör att både du och (senare) AI:n kan
// läsa och ändra ritningen exakt, i stället för att rita pixlar.
//
// Koordinater: x växer åt höger, y växer nedåt (som på en skärm).

export type ShapeType = 'line' | 'rect' | 'circle'

interface ShapeBase {
  id: string
  /** Namn på delen, t.ex. "Sidoregel vänster". */
  name: string
  /** Material, t.ex. "Regel 45×95". Används för materiallistan i steg 4. */
  material: string
}

export interface LineShape extends ShapeBase {
  type: 'line'
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface RectShape extends ShapeBase {
  type: 'rect'
  /** Övre vänstra hörnet. */
  x: number
  y: number
  width: number
  height: number
}

export interface CircleShape extends ShapeBase {
  type: 'circle'
  cx: number
  cy: number
  /** Radie. Diametern visas som Ø = 2 × radie. */
  r: number
}

export type Shape = LineShape | RectShape | CircleShape

export interface Drawing {
  version: 1
  name: string
  unit: 'mm'
  shapes: Shape[]
}

export function emptyDrawing(name = 'Ny ritning'): Drawing {
  return { version: 1, name, unit: 'mm', shapes: [] }
}

let counter = 0
export function newId(): string {
  counter += 1
  return `${Date.now().toString(36)}-${counter.toString(36)}`
}

/** Avrundar till närmaste steg (t.ex. 5 mm) för att "snäppa" mot rutnätet. */
export function snap(value: number, step: number): number {
  if (step <= 0) return value
  return Math.round(value / step) * step
}

/** Avrundar till en decimal så att mått inte blir 12.000000001. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function lineLength(l: LineShape): number {
  return Math.hypot(l.x2 - l.x1, l.y2 - l.y1)
}

/**
 * Skapar en form från två punkter (där musen trycktes ner och släpptes).
 * Rektanglar normaliseras så att bredd och höjd alltid är positiva.
 */
export function shapeFromDrag(
  type: ShapeType,
  a: { x: number; y: number },
  b: { x: number; y: number },
): Shape {
  const base = { id: newId(), name: '', material: '' }
  switch (type) {
    case 'line':
      return { ...base, type, x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    case 'rect':
      return {
        ...base,
        type,
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
      }
    case 'circle':
      return { ...base, type, cx: a.x, cy: a.y, r: round1(Math.hypot(b.x - a.x, b.y - a.y)) }
  }
}

/** En form är för liten för att vara avsiktlig (t.ex. ett vanligt klick). */
export function isDegenerate(s: Shape): boolean {
  switch (s.type) {
    case 'line':
      return lineLength(s) < 1
    case 'rect':
      return s.width < 1 || s.height < 1
    case 'circle':
      return s.r < 0.5
  }
}

export function moveShape<S extends Shape>(s: S, dx: number, dy: number): S {
  switch (s.type) {
    case 'line':
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy }
    case 'rect':
      return { ...s, x: s.x + dx, y: s.y + dy }
    case 'circle':
      return { ...s, cx: s.cx + dx, cy: s.cy + dy }
  }
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function shapeBounds(s: Shape): Bounds {
  switch (s.type) {
    case 'line':
      return {
        minX: Math.min(s.x1, s.x2),
        minY: Math.min(s.y1, s.y2),
        maxX: Math.max(s.x1, s.x2),
        maxY: Math.max(s.y1, s.y2),
      }
    case 'rect':
      return { minX: s.x, minY: s.y, maxX: s.x + s.width, maxY: s.y + s.height }
    case 'circle':
      return { minX: s.cx - s.r, minY: s.cy - s.r, maxX: s.cx + s.r, maxY: s.cy + s.r }
  }
}

/** Gränserna för hela ritningen, eller null om den är tom. */
export function drawingBounds(d: Drawing): Bounds | null {
  if (d.shapes.length === 0) return null
  return d.shapes.map(shapeBounds).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }))
}

export const TYPE_LABEL: Record<ShapeType, string> = {
  line: 'Linje',
  rect: 'Rektangel',
  circle: 'Cirkel',
}

/** Kort beskrivning av en del, t.ex. "Rektangel 80 × 40". */
export function describeShape(s: Shape): string {
  const title = s.name || TYPE_LABEL[s.type]
  switch (s.type) {
    case 'line':
      return `${title} ${round1(lineLength(s))} mm`
    case 'rect':
      return `${title} ${round1(s.width)} × ${round1(s.height)} mm`
    case 'circle':
      return `${title} Ø${round1(s.r * 2)} mm`
  }
}

// ---------------------------------------------------------------------------
// Kontroll av inläst data. Används när du öppnar en fil, och senare när AI:n
// skickar en ritning: allt som inte följer formatet stoppas med ett tydligt fel.
// ---------------------------------------------------------------------------

export class DrawingFormatError extends Error {}

function num(obj: Record<string, unknown>, key: string, where: string): number {
  const v = obj[key]
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new DrawingFormatError(`${where}: "${key}" måste vara ett tal`)
  }
  return v
}

function str(obj: Record<string, unknown>, key: string): string {
  const v = obj[key]
  return typeof v === 'string' ? v : ''
}

export function parseShape(raw: unknown, index: number): Shape {
  const where = `Del ${index + 1}`
  if (typeof raw !== 'object' || raw === null) {
    throw new DrawingFormatError(`${where}: måste vara ett objekt`)
  }
  const o = raw as Record<string, unknown>
  const base = {
    id: typeof o.id === 'string' && o.id ? o.id : newId(),
    name: str(o, 'name'),
    material: str(o, 'material'),
  }
  switch (o.type) {
    case 'line':
      return {
        ...base,
        type: 'line',
        x1: num(o, 'x1', where),
        y1: num(o, 'y1', where),
        x2: num(o, 'x2', where),
        y2: num(o, 'y2', where),
      }
    case 'rect': {
      const width = num(o, 'width', where)
      const height = num(o, 'height', where)
      if (width <= 0 || height <= 0) {
        throw new DrawingFormatError(`${where}: bredd och höjd måste vara större än 0`)
      }
      return { ...base, type: 'rect', x: num(o, 'x', where), y: num(o, 'y', where), width, height }
    }
    case 'circle': {
      const r = num(o, 'r', where)
      if (r <= 0) throw new DrawingFormatError(`${where}: radien måste vara större än 0`)
      return { ...base, type: 'circle', cx: num(o, 'cx', where), cy: num(o, 'cy', where), r }
    }
    default:
      throw new DrawingFormatError(`${where}: okänd typ "${String(o.type)}"`)
  }
}

export function parseDrawing(raw: unknown): Drawing {
  if (typeof raw !== 'object' || raw === null) {
    throw new DrawingFormatError('Filen innehåller ingen ritning')
  }
  const o = raw as Record<string, unknown>
  if (!Array.isArray(o.shapes)) {
    throw new DrawingFormatError('Ritningen saknar listan "shapes"')
  }
  const shapes = o.shapes.map(parseShape)
  // Dubbletter av id skulle göra att markering och ändringar träffar fel del.
  const seen = new Set<string>()
  for (const s of shapes) {
    if (seen.has(s.id)) s.id = newId()
    seen.add(s.id)
  }
  return {
    version: 1,
    name: typeof o.name === 'string' && o.name.trim() ? o.name : 'Namnlös ritning',
    unit: 'mm',
    shapes,
  }
}
