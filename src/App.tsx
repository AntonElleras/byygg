import { useEffect, useRef, useState } from 'react'
import './App.css'
import { Canvas, type Tool, type View, fitView } from './Canvas'
import { type Drawing, type Shape, drawingBounds, emptyDrawing, moveShape, newId } from './model'
import { AiPanel } from './AiPanel'
import { PropertiesPanel } from './PropertiesPanel'
import { downloadDrawing, loadAutosave, readDrawingFile, saveAutosave } from './storage'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Markera', key: 'V' },
  { id: 'rect', label: 'Rektangel', key: 'R' },
  { id: 'circle', label: 'Cirkel', key: 'C' },
  { id: 'line', label: 'Linje', key: 'L' },
]

const SNAP_OPTIONS = [0, 1, 5, 10]

export default function App() {
  const [drawing, setDrawing] = useState<Drawing>(loadAutosave)
  const [tool, setTool] = useState<Tool>('select')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [snapStep, setSnapStep] = useState(5)
  const [showDims, setShowDims] = useState(true)
  const [view, setView] = useState<View>({ x: -20, y: -20, scale: 3 })
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Ritningen innan AI:n ersatte den, så att du kan ångra.
  const [beforeAi, setBeforeAi] = useState<Drawing | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const canvasBox = useRef<HTMLDivElement>(null)

  useEffect(() => saveAutosave(drawing), [drawing])

  const selected = drawing.shapes.find((s) => s.id === selectedId) ?? null

  function update(fn: (shapes: Shape[]) => Shape[]) {
    setDrawing((d) => ({ ...d, shapes: fn(d.shapes) }))
  }
  const replaceShape = (s: Shape) => update((shapes) => shapes.map((x) => (x.id === s.id ? s : x)))
  const deleteShape = (id: string) => {
    update((shapes) => shapes.filter((x) => x.id !== id))
    setSelectedId(null)
  }
  const duplicateShape = (id: string) => {
    const s = drawing.shapes.find((x) => x.id === id)
    if (!s) return
    const copy = { ...moveShape(s, 10, 10), id: newId() }
    update((shapes) => [...shapes, copy])
    setSelectedId(copy.id)
  }

  function fit(d: Drawing = drawing) {
    const el = canvasBox.current
    if (el) setView(fitView(drawingBounds(d), el.clientWidth, el.clientHeight))
  }

  // Visa hela ritningen när appen startar.
  useEffect(() => {
    fit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Kortkommandon (inte när du skriver i ett textfält).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault()
        deleteShape(selectedId)
        return
      }
      if (e.key === 'Escape') {
        setSelectedId(null)
        setTool('select')
        return
      }
      const match = TOOLS.find((x) => x.key === e.key.toUpperCase())
      if (match) setTool(match.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function newDrawing() {
    if (drawing.shapes.length > 0 && !window.confirm('Börja om med en tom ritning? Spara först om du vill behålla den.')) {
      return
    }
    setDrawing(emptyDrawing())
    setSelectedId(null)
    fit(emptyDrawing())
  }

  async function openFile(file: File) {
    try {
      const d = await readDrawingFile(file)
      setDrawing(d)
      setSelectedId(null)
      setError(null)
      fit(d)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte öppna filen')
    }
  }

  return (
    <div className="app">
      <header className="toolbar">
        <span className="logo">Byygg</span>
        <div className="group" role="group" aria-label="Verktyg">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? 'active' : ''}
              onClick={() => setTool(t.id)}
              title={`${t.label} (${t.key})`}
              aria-pressed={tool === t.id}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="group">
          <label className="inline">
            Snäpp
            <select value={snapStep} onChange={(e) => setSnapStep(Number(e.target.value))}>
              {SNAP_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 0 ? 'Av' : `${s} mm`}
                </option>
              ))}
            </select>
          </label>
          <label className="inline">
            <input type="checkbox" checked={showDims} onChange={(e) => setShowDims(e.target.checked)} />
            Visa mått
          </label>
          <button onClick={() => fit()}>Visa allt</button>
        </div>
        <div className="group right">
          <button onClick={newDrawing}>Ny</button>
          <button onClick={() => fileInput.current?.click()}>Öppna fil</button>
          <button onClick={() => downloadDrawing(drawing)}>Spara fil</button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) openFile(f)
              e.target.value = ''
            }}
          />
        </div>
      </header>

      {error && (
        <div className="error" role="alert">
          {error}
          <button onClick={() => setError(null)} aria-label="Stäng">
            ×
          </button>
        </div>
      )}

      <main className="workspace">
        <div className="canvas-box" ref={canvasBox}>
          <Canvas
            drawing={drawing}
            tool={tool}
            snapStep={snapStep}
            showDims={showDims}
            selectedId={selectedId}
            view={view}
            onViewChange={setView}
            onSelect={setSelectedId}
            onAddShape={(s) => {
              update((shapes) => [...shapes, s])
              setSelectedId(s.id)
            }}
            onReplaceShape={replaceShape}
            onCursor={setCursor}
          />
          <div className="status">
            {cursor ? `X ${cursor.x}  Y ${cursor.y} mm` : 'Scrolla för att zooma, dra i bakgrunden för att flytta vyn'}
          </div>
        </div>
        <aside className="sidebar">
          <AiPanel
            canUndo={beforeAi !== null}
            onConstructed={(d) => {
              setBeforeAi(drawing)
              setDrawing(d)
              setSelectedId(null)
              setTool('select')
              fit(d)
            }}
            onUndo={() => {
              if (!beforeAi) return
              setDrawing(beforeAi)
              setSelectedId(null)
              fit(beforeAi)
              setBeforeAi(null)
            }}
          />
          <PropertiesPanel
          key={selectedId ?? 'none'}
          drawing={drawing}
          selected={selected}
          onChange={replaceShape}
          onDelete={deleteShape}
          onDuplicate={duplicateShape}
          onSelect={(id) => {
            setSelectedId(id)
            setTool('select')
          }}
          onRename={(name) => setDrawing((d) => ({ ...d, name: name.trim() || 'Namnlös ritning' }))}
          />
        </aside>
      </main>
    </div>
  )
}
