// Ritytan. Allt ritas som SVG där en enhet = 1 mm, så det som syns på skärmen
// är exakt det som finns i ritningsdatan.

import { useEffect, useRef, useState } from 'react'
import {
  type Drawing,
  type Part,
  type PartKind,
  type Projected,
  type ViewName,
  isTooSmall,
  movePart,
  partFromView,
  project,
  round1,
  snap,
  viewDelta,
  viewDepth,
} from './model'

export type Tool = 'select' | PartKind

/** Yttermått i en ritningsvy (u åt höger, v nedåt). */
export interface Bounds2 {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function viewBounds(parts: Part[], view: ViewName): Bounds2 | null {
  if (parts.length === 0) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of parts) {
    const q = project(p, view)
    const [x0, y0, x1, y1] =
      q.kind === 'rect' ? [q.u, q.v, q.u + q.w, q.v + q.h] : [q.cu - q.r, q.cv - q.r, q.cu + q.r, q.cv + q.r]
    minX = Math.min(minX, x0)
    minY = Math.min(minY, y0)
    maxX = Math.max(maxX, x1)
    maxY = Math.max(maxY, y1)
  }
  return { minX, minY, maxX, maxY }
}

/** Vilken del av ritningen som syns: övre vänstra hörnet (mm) och zoom (pixlar per mm). */
export interface View {
  x: number
  y: number
  scale: number
}

interface Props {
  drawing: Drawing
  viewName: ViewName
  /** Djup (mm) för nya delar som ritas i den här vyn. */
  newDepth: number
  tool: Tool
  snapStep: number
  showDims: boolean
  selectedId: string | null
  /** Ökas för att be vyn visa hela konstruktionen igen. */
  fitSignal: number
  onSelect: (id: string | null) => void
  onAddPart: (p: Part) => void
  onReplacePart: (p: Part) => void
  onCursor: (p: { x: number; y: number } | null) => void
}

type Drag =
  | { kind: 'draw'; start: { x: number; y: number }; preview: Part | null }
  | { kind: 'move'; start: { x: number; y: number }; original: Part; preview: Part }
  | { kind: 'pan'; startClient: { x: number; y: number }; startView: View }

const MIN_SCALE = 0.05
const MAX_SCALE = 40

export function fitView(b: Bounds2 | null, width: number, height: number): View {
  if (!b || width <= 0 || height <= 0) return { x: -20, y: -20, scale: 3 }
  const w = Math.max(b.maxX - b.minX, 10)
  const h = Math.max(b.maxY - b.minY, 10)
  const margin = 60 // pixlar runt ritningen, plats för måtten
  const scale = Math.min(
    MAX_SCALE,
    Math.max(MIN_SCALE, Math.min((width - 2 * margin) / w, (height - 2 * margin) / h)),
  )
  return {
    x: (b.minX + b.maxX) / 2 - width / scale / 2,
    y: (b.minY + b.maxY) / 2 - height / scale / 2,
    scale,
  }
}

export function Canvas(props: Props) {
  const { drawing, viewName, tool, snapStep, showDims, selectedId, fitSignal } = props
  const [view, setView] = useState<View>({ x: -20, y: -120, scale: 3 })
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })
  const [measured, setMeasured] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)

  // Följ ritytans storlek när fönstret ändras.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
      setMeasured(true)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Visa hela konstruktionen när vyn öppnas eller när någon ber om det.
  useEffect(() => {
    if (measured) setView(fitView(viewBounds(drawing.parts, viewName), size.width, size.height))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal, measured, viewName])

  // Zooma med scrollhjulet runt muspekaren. Lyssnaren måste vara "non-passive"
  // för att sidan inte ska scrolla samtidigt.
  const viewRef = useRef(view)
  viewRef.current = view
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current
      const rect = el.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * 0.0015)
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
      const mx = v.x + px / v.scale
      const my = v.y + py / v.scale
      setView({ x: mx - px / scale, y: my - py / scale, scale })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  function toMm(e: { clientX: number; clientY: number }) {
    const rect = svgRef.current!.getBoundingClientRect()
    return {
      x: view.x + (e.clientX - rect.left) / view.scale,
      y: view.y + (e.clientY - rect.top) / view.scale,
    }
  }

  function snapped(p: { x: number; y: number }) {
    return { x: round1(snap(p.x, snapStep)), y: round1(snap(p.y, snapStep)) }
  }

  function startPan(e: React.PointerEvent) {
    setDrag({ kind: 'pan', startClient: { x: e.clientX, y: e.clientY }, startView: view })
  }

  function onPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    // Spara ett mått som håller på att skrivas in i panelen innan markeringen byts,
    // så att det hamnar på rätt del.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    svgRef.current?.setPointerCapture(e.pointerId)
    // Mittenknappen panorerar alltid.
    if (e.button === 1) {
      e.preventDefault()
      startPan(e)
      return
    }
    if (e.button !== 0) return

    if (tool === 'select') {
      const target = e.target as Element
      const id = target.closest('[data-shape-id]')?.getAttribute('data-shape-id')
      const part = id ? drawing.parts.find((s) => s.id === id) : undefined
      if (part) {
        props.onSelect(part.id)
        setDrag({ kind: 'move', start: toMm(e), original: part, preview: part })
      } else {
        props.onSelect(null)
        startPan(e)
      }
      return
    }

    setDrag({ kind: 'draw', start: snapped(toMm(e)), preview: null })
  }

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const p = toMm(e)
    props.onCursor(snapped(p))
    if (!drag) return
    switch (drag.kind) {
      case 'pan': {
        const dx = (e.clientX - drag.startClient.x) / view.scale
        const dy = (e.clientY - drag.startClient.y) / view.scale
        setView({ ...drag.startView, x: drag.startView.x - dx, y: drag.startView.y - dy })
        break
      }
      case 'draw':
        setDrag({
          ...drag,
          preview: partFromView(
            viewName,
            tool as PartKind,
            { u: drag.start.x, v: drag.start.y },
            { u: snapped(p).x, v: snapped(p).y },
            props.newDepth,
          ),
        })
        break
      case 'move': {
        const dx = round1(snap(p.x - drag.start.x, snapStep))
        const dy = round1(snap(p.y - drag.start.y, snapStep))
        setDrag({ ...drag, preview: movePart(drag.original, ...viewDelta(viewName, dx, dy)) })
        break
      }
    }
  }

  function onPointerUp() {
    if (drag?.kind === 'draw' && drag.preview && !isTooSmall(drag.preview)) {
      props.onAddPart(drag.preview)
    }
    if (drag?.kind === 'move' && drag.preview !== drag.original) {
      props.onReplacePart(drag.preview)
    }
    setDrag(null)
  }

  // Det som visas: ritningen, med den del som flyttas just nu utbytt.
  const parts = (
    drag?.kind === 'move' ? drawing.parts.map((s) => (s.id === drag.original.id ? drag.preview : s)) : drawing.parts
  )
    .slice()
    .sort((a, b) => viewDepth(b, viewName) - viewDepth(a, viewName))
  const preview = drag?.kind === 'draw' ? drag.preview : null
  const total = viewBounds(parts, viewName)

  const vb = `${view.x} ${view.y} ${size.width / view.scale} ${size.height / view.scale}`
  const px = 1 / view.scale // en skärmpixel i mm
  const showMinorGrid = view.scale * 10 >= 6

  return (
    <svg
      ref={svgRef}
      className={`canvas tool-${tool}${drag?.kind === 'pan' ? ' panning' : ''}`}
      viewBox={vb}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => props.onCursor(null)}
      onContextMenu={(e) => e.preventDefault()}
      role="application"
      aria-label="Rityta"
    >
      <defs>
        <pattern id="grid-minor" width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M 10 0 L 0 0 0 10" className="grid-minor" vectorEffect="non-scaling-stroke" />
        </pattern>
        <pattern id="grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
          {showMinorGrid && <rect width="100" height="100" fill="url(#grid-minor)" />}
          <path d="M 100 0 L 0 0 0 100" className="grid-major" vectorEffect="non-scaling-stroke" />
        </pattern>
      </defs>
      <rect
        x={view.x}
        y={view.y}
        width={size.width / view.scale}
        height={size.height / view.scale}
        fill="url(#grid-major)"
      />
      {/* Origo (0, 0) */}
      <g className="origin">
        <line x1={0} y1={0} x2={30 * px} y2={0} vectorEffect="non-scaling-stroke" />
        <line x1={0} y1={0} x2={0} y2={30 * px} vectorEffect="non-scaling-stroke" />
      </g>

      {parts.map((p) => (
        <PartView key={p.id} part={p} q={project(p, viewName)} selected={p.id === selectedId} />
      ))}
      {preview && <PartView part={preview} q={project(preview, viewName)} selected preview />}

      {showDims &&
        parts
          .filter((p) => p.id === selectedId || parts.length <= 12)
          .map((p) => <Dimensions key={`d-${p.id}`} q={project(p, viewName)} px={px} />)}
      {showDims && total && parts.length > 1 && <TotalDimensions b={total} px={px} />}
      {preview && <Dimensions q={project(preview, viewName)} px={px} />}
    </svg>
  )
}

function PartView({ part, q, selected, preview }: { part: Part; q: Projected; selected: boolean; preview?: boolean }) {
  const cls = `shape cat-${part.category.replace('/', '-')}${selected ? ' selected' : ''}${preview ? ' preview' : ''}`
  const common = { 'data-shape-id': preview ? undefined : part.id, className: cls }
  const title = part.name || undefined
  if (q.kind === 'circle') {
    return (
      <circle {...common} cx={q.cu} cy={q.cv} r={q.r} vectorEffect="non-scaling-stroke">
        {title && <title>{title}</title>}
      </circle>
    )
  }
  return (
    <rect {...common} x={q.u} y={q.v} width={q.w} height={q.h} vectorEffect="non-scaling-stroke">
      {title && <title>{title}</title>}
    </rect>
  )
}

/** Måttangivelser som text bredvid varje del. */
function Dimensions({ q, px }: { q: Projected; px: number }) {
  const fontSize = 11 * px
  const gap = 6 * px
  const t = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end' = 'middle', rotate = 0) => (
    <text
      x={x}
      y={y}
      fontSize={fontSize}
      textAnchor={anchor}
      transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}
    >
      {text}
    </text>
  )
  if (q.kind === 'circle') {
    return <g className="dims">{t(q.cu + q.r * 0.72 + gap, q.cv - q.r * 0.72 - gap, `Ø${round1(q.r * 2)}`, 'start')}</g>
  }
  return (
    <g className="dims">
      {t(q.u + q.w / 2, q.v - gap, `${round1(q.w)}`)}
      {t(q.u - gap, q.v + q.h / 2, `${round1(q.h)}`, 'middle', -90)}
    </g>
  )
}

/** Yttermått för hela konstruktionen i vyn, med måttlinjer under och till höger. */
function TotalDimensions({ b, px }: { b: Bounds2; px: number }) {
  const off = 22 * px
  const tick = 4 * px
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const y = b.maxY + off
  const x = b.maxX + off
  return (
    <g className="dims total">
      <line x1={b.minX} y1={y} x2={b.maxX} y2={y} vectorEffect="non-scaling-stroke" />
      <line x1={b.minX} y1={y - tick} x2={b.minX} y2={y + tick} vectorEffect="non-scaling-stroke" />
      <line x1={b.maxX} y1={y - tick} x2={b.maxX} y2={y + tick} vectorEffect="non-scaling-stroke" />
      <text x={(b.minX + b.maxX) / 2} y={y + 14 * px} fontSize={12 * px} textAnchor="middle">
        {round1(w)}
      </text>
      <line x1={x} y1={b.minY} x2={x} y2={b.maxY} vectorEffect="non-scaling-stroke" />
      <line x1={x - tick} y1={b.minY} x2={x + tick} y2={b.minY} vectorEffect="non-scaling-stroke" />
      <line x1={x - tick} y1={b.maxY} x2={x + tick} y2={b.maxY} vectorEffect="non-scaling-stroke" />
      <text
        x={x + 14 * px}
        y={(b.minY + b.maxY) / 2}
        fontSize={12 * px}
        textAnchor="middle"
        transform={`rotate(-90 ${x + 14 * px} ${(b.minY + b.maxY) / 2})`}
      >
        {round1(h)}
      </text>
    </g>
  )
}
