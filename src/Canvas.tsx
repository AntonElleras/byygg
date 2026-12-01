// Ritytan. Allt ritas som SVG där en enhet = 1 mm, så det som syns på skärmen
// är exakt det som finns i ritningsdatan.

import { useEffect, useRef, useState } from 'react'
import {
  type Bounds,
  type Drawing,
  type Shape,
  type ShapeType,
  isDegenerate,
  lineLength,
  moveShape,
  round1,
  shapeFromDrag,
  snap,
} from './model'

export type Tool = 'select' | ShapeType

/** Vilken del av ritningen som syns: övre vänstra hörnet (mm) och zoom (pixlar per mm). */
export interface View {
  x: number
  y: number
  scale: number
}

interface Props {
  drawing: Drawing
  tool: Tool
  snapStep: number
  showDims: boolean
  selectedId: string | null
  view: View
  onViewChange: (v: View) => void
  onSelect: (id: string | null) => void
  onAddShape: (s: Shape) => void
  onReplaceShape: (s: Shape) => void
  onCursor: (p: { x: number; y: number } | null) => void
}

type Drag =
  | { kind: 'draw'; start: { x: number; y: number }; preview: Shape | null }
  | { kind: 'move'; start: { x: number; y: number }; original: Shape; preview: Shape }
  | { kind: 'pan'; startClient: { x: number; y: number }; startView: View }

const MIN_SCALE = 0.05
const MAX_SCALE = 40

export function fitView(b: Bounds | null, width: number, height: number): View {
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
  const { drawing, tool, snapStep, showDims, selectedId, view } = props
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })
  const [drag, setDrag] = useState<Drag | null>(null)

  // Följ ritytans storlek när fönstret ändras.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Zooma med scrollhjulet runt muspekaren. Lyssnaren måste vara "non-passive"
  // för att sidan inte ska scrolla samtidigt.
  const viewRef = useRef(view)
  viewRef.current = view
  const onViewChangeRef = useRef(props.onViewChange)
  onViewChangeRef.current = props.onViewChange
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
      onViewChangeRef.current({ x: mx - px / scale, y: my - py / scale, scale })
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
      const shape = id ? drawing.shapes.find((s) => s.id === id) : undefined
      if (shape) {
        props.onSelect(shape.id)
        setDrag({ kind: 'move', start: toMm(e), original: shape, preview: shape })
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
        props.onViewChange({ ...drag.startView, x: drag.startView.x - dx, y: drag.startView.y - dy })
        break
      }
      case 'draw':
        setDrag({ ...drag, preview: shapeFromDrag(tool as ShapeType, drag.start, snapped(p)) })
        break
      case 'move': {
        const dx = round1(snap(p.x - drag.start.x, snapStep))
        const dy = round1(snap(p.y - drag.start.y, snapStep))
        setDrag({ ...drag, preview: moveShape(drag.original, dx, dy) })
        break
      }
    }
  }

  function onPointerUp() {
    if (drag?.kind === 'draw' && drag.preview && !isDegenerate(drag.preview)) {
      props.onAddShape(drag.preview)
    }
    if (drag?.kind === 'move' && drag.preview !== drag.original) {
      props.onReplaceShape(drag.preview)
    }
    setDrag(null)
  }

  // Det som visas: ritningen, med den del som flyttas just nu utbytt.
  const shapes =
    drag?.kind === 'move'
      ? drawing.shapes.map((s) => (s.id === drag.original.id ? drag.preview : s))
      : drawing.shapes
  const preview = drag?.kind === 'draw' ? drag.preview : null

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

      {shapes.map((s) => (
        <ShapeView key={s.id} shape={s} selected={s.id === selectedId} />
      ))}
      {preview && <ShapeView shape={preview} selected preview />}

      {showDims &&
        shapes.map((s) => <Dimensions key={`d-${s.id}`} shape={s} px={px} />)}
      {preview && <Dimensions shape={preview} px={px} />}
    </svg>
  )
}

function ShapeView({ shape: s, selected, preview }: { shape: Shape; selected: boolean; preview?: boolean }) {
  const cls = `shape${selected ? ' selected' : ''}${preview ? ' preview' : ''}`
  const common = { 'data-shape-id': preview ? undefined : s.id, className: cls }
  switch (s.type) {
    case 'line':
      return (
        <g {...common}>
          {/* Bred osynlig linje så att den är lätt att klicka på. */}
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} className="hit" vectorEffect="non-scaling-stroke" />
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} vectorEffect="non-scaling-stroke" />
        </g>
      )
    case 'rect':
      return <rect {...common} x={s.x} y={s.y} width={s.width} height={s.height} vectorEffect="non-scaling-stroke" />
    case 'circle':
      return <circle {...common} cx={s.cx} cy={s.cy} r={s.r} vectorEffect="non-scaling-stroke" />
  }
}

/** Måttangivelser som text bredvid varje del. */
function Dimensions({ shape: s, px }: { shape: Shape; px: number }) {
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
  switch (s.type) {
    case 'rect':
      return (
        <g className="dims">
          {t(s.x + s.width / 2, s.y - gap, `${round1(s.width)}`)}
          {t(s.x - gap, s.y + s.height / 2, `${round1(s.height)}`, 'middle', -90)}
        </g>
      )
    case 'circle':
      return <g className="dims">{t(s.cx + s.r * 0.72 + gap, s.cy - s.r * 0.72 - gap, `Ø${round1(s.r * 2)}`, 'start')}</g>
    case 'line':
      return (
        <g className="dims">
          {t((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2 - gap, `${round1(lineLength(s))}`)}
        </g>
      )
  }
}
