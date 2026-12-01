// Konstruktionens datamodell (version 2, 3D).
//
// En konstruktion är bara data: en lista med delar, där varje del är en låda
// eller en cylinder med position och mått i millimeter. Ur samma data ritas
// 3D-vyn, de tre ritningsvyerna och dellistan. Det gör att både du och AI:n
// kan läsa och ändra konstruktionen exakt.
//
// Koordinater (som i de flesta CAD-program):
//   x = bredd, åt höger
//   y = djup, bakåt (bort från den som tittar framifrån)
//   z = höjd, uppåt
// Varje del beskrivs av sitt minsta hörn (x, y, z) och sin storlek (sx, sy, sz).

export type PartKind = 'box' | 'cylinder'
export type Axis = 'x' | 'y' | 'z'

export const CATEGORIES = ['stomme', 'mekanik', 'elektronik', 'fläkt/filter', 'fästelement', 'övrigt'] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABEL: Record<Category, string> = {
  stomme: 'Stomme',
  mekanik: 'Mekanik',
  elektronik: 'Elektronik',
  'fläkt/filter': 'Fläkt/filter',
  fästelement: 'Fästelement',
  övrigt: 'Övrigt',
}

export interface Part {
  id: string
  /** Namn på delen, t.ex. "Sidovägg vänster" eller "Partikelsensor". */
  name: string
  kind: PartKind
  /** För cylindrar: längs vilken axel den ligger. Ignoreras för lådor. */
  axis: Axis
  category: Category
  /** Material, t.ex. "Plywood björk 6 mm" eller "PLA (3D-utskrift)". */
  material: string
  /** Modell eller specifikation, t.ex. "Plantower PMS5003" eller "DC-motor 6 V, 200 rpm". */
  spec: string
  /** Ungefärligt pris per styck i kronor. 0 = okänt. */
  price: number
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
}

/** En elektrisk eller mekanisk koppling mellan två delar, t.ex. en sladd. */
export interface Connection {
  from: string
  to: string
  description: string
}

export interface Drawing {
  version: 2
  name: string
  unit: 'mm'
  parts: Part[]
  /** Kort beskrivning av konstruktionen. */
  summary: string
  /** Val som AI:n gjort åt dig. */
  assumptions: string[]
  /** Kopplingsschema i textform. */
  connections: Connection[]
  /** Monteringssteg i ordning. */
  assembly: string[]
}

export function emptyDrawing(name = 'Ny konstruktion'): Drawing {
  return { version: 2, name, unit: 'mm', parts: [], summary: '', assumptions: [], connections: [], assembly: [] }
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

export function makePart(p: Partial<Part> & Pick<Part, 'x' | 'y' | 'z' | 'sx' | 'sy' | 'sz'>): Part {
  return {
    id: newId(),
    name: '',
    kind: 'box',
    axis: 'z',
    category: 'stomme',
    material: '',
    spec: '',
    price: 0,
    ...p,
  }
}

export function movePart(p: Part, dx: number, dy: number, dz: number): Part {
  return { ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz }
}

/** Cylinderns diameter och längd utifrån dess axel. */
export function cylinderDims(p: Part): { diameter: number; length: number } {
  switch (p.axis) {
    case 'x':
      return { diameter: Math.max(p.sy, p.sz), length: p.sx }
    case 'y':
      return { diameter: Math.max(p.sx, p.sz), length: p.sy }
    case 'z':
      return { diameter: Math.max(p.sx, p.sy), length: p.sz }
  }
}

/** Sätter cylinderns diameter och längd och räknar om storleken. */
export function setCylinderDims(p: Part, diameter: number, length: number): Part {
  switch (p.axis) {
    case 'x':
      return { ...p, sx: length, sy: diameter, sz: diameter }
    case 'y':
      return { ...p, sx: diameter, sy: length, sz: diameter }
    case 'z':
      return { ...p, sx: diameter, sy: diameter, sz: length }
  }
}

export interface Bounds3 {
  min: [number, number, number]
  max: [number, number, number]
}

export function drawingBounds(d: Drawing): Bounds3 | null {
  if (d.parts.length === 0) return null
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const p of d.parts) {
    const lo = [p.x, p.y, p.z]
    const hi = [p.x + p.sx, p.y + p.sy, p.z + p.sz]
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], lo[i])
      max[i] = Math.max(max[i], hi[i])
    }
  }
  return { min, max }
}

/** Kort beskrivning av en del, t.ex. "Bottenplatta 200 × 150 × 6 mm". */
export function describePart(p: Part): string {
  const title = p.name || (p.kind === 'box' ? 'Låda' : 'Cylinder')
  if (p.kind === 'cylinder') {
    const { diameter, length } = cylinderDims(p)
    return `${title} Ø${round1(diameter)} × ${round1(length)} mm`
  }
  return `${title} ${round1(p.sx)} × ${round1(p.sy)} × ${round1(p.sz)} mm`
}

// ---------------------------------------------------------------------------
// Ritningsvyer. Varje vy är en projektion av 3D-modellen på ett plan.
// u växer åt höger och v nedåt på skärmen, som i SVG.
// ---------------------------------------------------------------------------

/** 0 - v i stället för -v, så att 0 inte blir -0. */
const neg = (v: number) => 0 - v

export type ViewName = 'front' | 'side' | 'top'

export const VIEW_LABEL: Record<ViewName, string> = {
  front: 'Framifrån',
  side: 'Från sidan',
  top: 'Ovanifrån',
}

export type Projected =
  | { kind: 'rect'; u: number; v: number; w: number; h: number }
  | { kind: 'circle'; cu: number; cv: number; r: number }

/** Vilken axel man tittar längs i varje vy. */
const VIEW_DEPTH_AXIS: Record<ViewName, Axis> = { front: 'y', side: 'x', top: 'z' }

export function project(p: Part, view: ViewName): Projected {
  if (p.kind === 'cylinder' && p.axis === VIEW_DEPTH_AXIS[view]) {
    const r = cylinderDims(p).diameter / 2
    switch (view) {
      case 'front':
        return { kind: 'circle', cu: p.x + p.sx / 2, cv: neg(p.z + p.sz / 2), r }
      case 'side':
        return { kind: 'circle', cu: p.y + p.sy / 2, cv: neg(p.z + p.sz / 2), r }
      case 'top':
        return { kind: 'circle', cu: p.x + p.sx / 2, cv: neg(p.y + p.sy / 2), r }
    }
  }
  switch (view) {
    case 'front':
      return { kind: 'rect', u: p.x, v: neg(p.z + p.sz), w: p.sx, h: p.sz }
    case 'side':
      return { kind: 'rect', u: p.y, v: neg(p.z + p.sz), w: p.sy, h: p.sz }
    case 'top':
      return { kind: 'rect', u: p.x, v: neg(p.y + p.sy), w: p.sx, h: p.sy }
  }
}

/**
 * Hur långt bort från betraktaren delen ligger i en vy. Används för att rita
 * delar längst bak först, så att de närmaste hamnar överst.
 */
export function viewDepth(p: Part, view: ViewName): number {
  switch (view) {
    case 'front':
      return p.y // framifrån: större y = längre bak
    case 'side':
      return neg(p.x + p.sx) // från höger sida: mindre x = längre bort
    case 'top':
      return neg(p.z + p.sz) // ovanifrån: lägre z = längre bort
  }
}

/** Översätter en förflyttning på skärmen (du, dv) i en vy till en förflyttning i 3D. */
export function viewDelta(view: ViewName, du: number, dv: number): [number, number, number] {
  switch (view) {
    case 'front':
      return [du, 0, -dv]
    case 'side':
      return [0, du, -dv]
    case 'top':
      return [du, -dv, 0]
  }
}

/** Skapar en ny del från en rektangel som ritats i en vy. Djupet sätts till `depth`. */
export function partFromView(
  view: ViewName,
  kind: PartKind,
  a: { u: number; v: number },
  b: { u: number; v: number },
  depth: number,
): Part {
  if (kind === 'cylinder') {
    // Dras från mittpunkt till kanten; cylindern pekar rakt mot betraktaren.
    const r = round1(Math.hypot(b.u - a.u, b.v - a.v))
    const d = 2 * r
    const axis = VIEW_DEPTH_AXIS[view]
    switch (view) {
      case 'front':
        return makePart({ kind, axis, x: a.u - r, y: 0, z: neg(a.v) - r, sx: d, sy: depth, sz: d })
      case 'side':
        return makePart({ kind, axis, x: 0, y: a.u - r, z: neg(a.v) - r, sx: depth, sy: d, sz: d })
      case 'top':
        return makePart({ kind, axis, x: a.u - r, y: neg(a.v) - r, z: 0, sx: d, sy: d, sz: depth })
    }
  }
  const u0 = Math.min(a.u, b.u)
  const w = Math.abs(b.u - a.u)
  const vBottom = Math.max(a.v, b.v) // nedersta kanten på skärmen = lägst i 3D
  const h = Math.abs(b.v - a.v)
  switch (view) {
    case 'front':
      return makePart({ x: u0, y: 0, z: neg(vBottom), sx: w, sy: depth, sz: h })
    case 'side':
      return makePart({ x: 0, y: u0, z: neg(vBottom), sx: depth, sy: w, sz: h })
    case 'top':
      return makePart({ x: u0, y: neg(vBottom), z: 0, sx: w, sy: h, sz: depth })
  }
}

export function isTooSmall(p: Part): boolean {
  return p.sx < 1 || p.sy < 1 || p.sz < 1
}

// ---------------------------------------------------------------------------
// Dellista: delar med samma namn, modell och material räknas ihop.
// ---------------------------------------------------------------------------

export interface BomRow {
  name: string
  spec: string
  material: string
  category: Category
  count: number
  price: number
  total: number
  size: string
}

export function billOfMaterials(d: Drawing): { rows: BomRow[]; total: number; unknownPrices: number } {
  const map = new Map<string, BomRow>()
  for (const p of d.parts) {
    const size =
      p.kind === 'cylinder'
        ? `Ø${round1(cylinderDims(p).diameter)} × ${round1(cylinderDims(p).length)}`
        : `${round1(p.sx)} × ${round1(p.sy)} × ${round1(p.sz)}`
    const key = [p.name, p.spec, p.material, size].join('|')
    const row = map.get(key)
    if (row) {
      row.count += 1
      row.total += p.price
    } else {
      map.set(key, {
        name: p.name || (p.kind === 'box' ? 'Låda' : 'Cylinder'),
        spec: p.spec,
        material: p.material,
        category: p.category,
        count: 1,
        price: p.price,
        total: p.price,
        size,
      })
    }
  }
  const rows = [...map.values()].sort(
    (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name, 'sv'),
  )
  return {
    rows,
    total: rows.reduce((s, r) => s + r.total, 0),
    unknownPrices: rows.filter((r) => r.price <= 0).length,
  }
}

// ---------------------------------------------------------------------------
// Kontroll av inläst data. Används när du öppnar en fil och när AI:n skickar
// en konstruktion: allt som inte följer formatet stoppas med ett tydligt fel.
// Gamla 2D-ritningar (version 1) läses in och görs om till tunna 3D-delar.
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

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

export function parsePart(raw: unknown, index: number): Part {
  const where = `Del ${index + 1}`
  if (typeof raw !== 'object' || raw === null) {
    throw new DrawingFormatError(`${where}: måste vara ett objekt`)
  }
  const o = raw as Record<string, unknown>
  if (o.kind !== 'box' && o.kind !== 'cylinder') {
    throw new DrawingFormatError(`${where}: okänd typ "${String(o.kind)}"`)
  }
  const sx = num(o, 'sx', where)
  const sy = num(o, 'sy', where)
  const sz = num(o, 'sz', where)
  if (sx <= 0 || sy <= 0 || sz <= 0) {
    throw new DrawingFormatError(`${where}: alla mått måste vara större än 0`)
  }
  const category = CATEGORIES.includes(o.category as Category) ? (o.category as Category) : 'övrigt'
  const axis: Axis = o.axis === 'x' || o.axis === 'y' || o.axis === 'z' ? o.axis : 'z'
  const price = typeof o.price === 'number' && Number.isFinite(o.price) && o.price > 0 ? o.price : 0
  return {
    id: typeof o.id === 'string' && o.id ? o.id : newId(),
    name: str(o, 'name'),
    kind: o.kind,
    axis,
    category,
    material: str(o, 'material'),
    spec: str(o, 'spec'),
    price,
    x: num(o, 'x', where),
    y: num(o, 'y', where),
    z: num(o, 'z', where),
    sx,
    sy,
    sz,
  }
}

/** Gör om en gammal 2D-del (version 1) till en tunn 3D-del sedd framifrån. */
function upgradeV1Shape(raw: unknown, index: number): Part | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  const where = `Del ${index + 1}`
  const base = { name: str(o, 'name'), material: str(o, 'material') }
  const t = 10 // tjocklek i mm för gamla 2D-delar
  if (o.type === 'rect') {
    const x = num(o, 'x', where)
    const y = num(o, 'y', where)
    const w = num(o, 'width', where)
    const h = num(o, 'height', where)
    return makePart({ ...base, x, y: 0, z: -(y + h), sx: w, sy: t, sz: h })
  }
  if (o.type === 'circle') {
    const r = num(o, 'r', where)
    const cx = num(o, 'cx', where)
    const cy = num(o, 'cy', where)
    return makePart({ ...base, kind: 'cylinder', axis: 'y', x: cx - r, y: 0, z: -cy - r, sx: 2 * r, sy: t, sz: 2 * r })
  }
  return null // linjer finns inte längre
}

export function parseDrawing(raw: unknown): Drawing {
  if (typeof raw !== 'object' || raw === null) {
    throw new DrawingFormatError('Filen innehåller ingen konstruktion')
  }
  const o = raw as Record<string, unknown>
  const name = typeof o.name === 'string' && o.name.trim() ? o.name : 'Namnlös konstruktion'

  let parts: Part[]
  if (Array.isArray(o.parts)) {
    parts = o.parts.map(parsePart)
  } else if (Array.isArray(o.shapes)) {
    parts = o.shapes.map(upgradeV1Shape).filter((p): p is Part => p !== null)
  } else {
    throw new DrawingFormatError('Konstruktionen saknar listan "parts"')
  }

  // Dubbletter av id skulle göra att markering och ändringar träffar fel del.
  const seen = new Set<string>()
  for (const p of parts) {
    if (seen.has(p.id)) p.id = newId()
    seen.add(p.id)
  }

  const connections = Array.isArray(o.connections)
    ? o.connections
        .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
        .map((c) => ({ from: str(c, 'from'), to: str(c, 'to'), description: str(c, 'description') }))
    : []

  return {
    version: 2,
    name,
    unit: 'mm',
    parts,
    summary: typeof o.summary === 'string' ? o.summary : '',
    assumptions: strList(o.assumptions),
    connections,
    assembly: strList(o.assembly),
  }
}
