import { useEffect, useRef, useState } from 'react'
import './App.css'
import { AiPanel } from './AiPanel'
import { Canvas, type Tool } from './Canvas'
import { BomPanel, InfoPanel } from './InfoPanels'
import { type Drawing, type Part, type ViewName, VIEW_LABEL, emptyDrawing, movePart, newId } from './model'
import { PropertiesPanel } from './PropertiesPanel'
import { downloadDrawing, loadAutosave, readDrawingFile, saveAutosave } from './storage'
import { ThreeView } from './ThreeView'

type Layout = '3d' | ViewName | 'all'

const LAYOUTS: { id: Layout; label: string; key: string }[] = [
  { id: 'all', label: 'Alla vyer', key: '1' },
  { id: '3d', label: '3D', key: '2' },
  { id: 'front', label: VIEW_LABEL.front, key: '3' },
  { id: 'side', label: VIEW_LABEL.side, key: '4' },
  { id: 'top', label: VIEW_LABEL.top, key: '5' },
]

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Markera', key: 'V' },
  { id: 'box', label: 'Låda', key: 'B' },
  { id: 'cylinder', label: 'Cylinder', key: 'C' },
]

type SideTab = 'parts' | 'bom' | 'info'

const SNAP_OPTIONS = [0, 1, 5, 10]

export default function App() {
  const [drawing, setDrawing] = useState<Drawing>(loadAutosave)
  const [layout, setLayout] = useState<Layout>('all')
  const [tool, setTool] = useState<Tool>('select')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [snapStep, setSnapStep] = useState(5)
  const [showDims, setShowDims] = useState(true)
  const [newDepth, setNewDepth] = useState(20)
  const [fitSignal, setFitSignal] = useState(0)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sideTab, setSideTab] = useState<SideTab>('parts')
  // Konstruktionen innan AI:n ersatte den, så att du kan ångra.
  const [beforeAi, setBeforeAi] = useState<Drawing | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => saveAutosave(drawing), [drawing])

  const selected = drawing.parts.find((s) => s.id === selectedId) ?? null
  const fit = () => setFitSignal((n) => n + 1)

  function update(fn: (parts: Part[]) => Part[]) {
    setDrawing((d) => ({ ...d, parts: fn(d.parts) }))
  }
  const replacePart = (p: Part) => update((parts) => parts.map((x) => (x.id === p.id ? p : x)))
  const deletePart = (id: string) => {
    update((parts) => parts.filter((x) => x.id !== id))
    setSelectedId(null)
  }
  const duplicatePart = (id: string) => {
    const p = drawing.parts.find((x) => x.id === id)
    if (!p) return
    const copy = { ...movePart(p, 10, 0, 10), id: newId() }
    update((parts) => [...parts, copy])
    setSelectedId(copy.id)
  }
  const select = (id: string | null) => {
    setSelectedId(id)
    if (id) setSideTab('parts')
  }

  function replaceDrawing(d: Drawing) {
    setDrawing(d)
    setSelectedId(null)
    setTool('select')
    fit()
  }

  // Kortkommandon (inte när du skriver i ett textfält).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault()
        deletePart(selectedId)
        return
      }
      if (e.key === 'Escape') {
        setSelectedId(null)
        setTool('select')
        return
      }
      const t2 = TOOLS.find((x) => x.key === e.key.toUpperCase())
      if (t2) setTool(t2.id)
      const l = LAYOUTS.find((x) => x.key === e.key)
      if (l) setLayout(l.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function newDrawing() {
    if (drawing.parts.length > 0 && !window.confirm('Börja om med en tom konstruktion? Spara först om du vill behålla den.')) {
      return
    }
    replaceDrawing(emptyDrawing())
  }

  async function openFile(file: File) {
    try {
      replaceDrawing(await readDrawingFile(file))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunde inte öppna filen')
    }
  }

  const canvasProps = {
    drawing,
    tool,
    snapStep,
    showDims,
    selectedId,
    newDepth,
    fitSignal,
    onSelect: select,
    onAddPart: (p: Part) => {
      update((parts) => [...parts, p])
      select(p.id)
    },
    onReplacePart: replacePart,
    onCursor: setCursor,
  }

  const view2d = (v: ViewName, label = true) => (
    <div className="view-cell" key={v}>
      {label && <div className="view-label">{VIEW_LABEL[v]}</div>}
      <Canvas {...canvasProps} viewName={v} />
    </div>
  )
  const view3d = (
    <div className="view-cell" key="3d">
      <div className="view-label">3D: dra för att snurra</div>
      <ThreeView drawing={drawing} selectedId={selectedId} onSelect={select} fitSignal={fitSignal} />
    </div>
  )
  const has2d = layout !== '3d'

  return (
    <div className="app">
      <header className="toolbar">
        <span className="logo">Byygg</span>
        <div className="group" role="group" aria-label="Vy">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              className={layout === l.id ? 'active' : ''}
              onClick={() => setLayout(l.id)}
              title={`${l.label} (${l.key})`}
              aria-pressed={layout === l.id}
            >
              {l.label}
            </button>
          ))}
        </div>
        {has2d && (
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
            {tool !== 'select' && (
              <label className="inline" title="Hur djup en ny del blir, vinkelrätt mot vyn">
                Djup
                <input
                  className="small-input"
                  type="number"
                  min={1}
                  value={newDepth}
                  onChange={(e) => setNewDepth(Math.max(1, Number(e.target.value) || 1))}
                />
                mm
              </label>
            )}
          </div>
        )}
        <div className="group">
          {has2d && (
            <>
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
                Mått
              </label>
            </>
          )}
          <button onClick={fit}>Visa allt</button>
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
        <div className="canvas-box">
          <div className={`views layout-${layout}`}>
            {layout === 'all' && [view2d('front'), view2d('side'), view2d('top'), view3d]}
            {layout === '3d' && view3d}
            {(layout === 'front' || layout === 'side' || layout === 'top') && view2d(layout)}
          </div>
          <div className="status">
            {cursor ? `${cursor.x}, ${cursor.y} mm` : 'Scrolla för att zooma, dra i bakgrunden för att flytta vyn'}
          </div>
        </div>
        <aside className="sidebar">
          <AiPanel
            canUndo={beforeAi !== null}
            onShowInfo={() => setSideTab('info')}
            onConstructed={(d) => {
              setBeforeAi(drawing)
              replaceDrawing(d)
              setLayout('all')
            }}
            onUndo={() => {
              if (!beforeAi) return
              replaceDrawing(beforeAi)
              setBeforeAi(null)
            }}
          />
          <nav className="tabs" role="tablist">
            {(
              [
                ['parts', `Delar (${drawing.parts.length})`],
                ['bom', 'Dellista & kostnad'],
                ['info', 'Info'],
              ] as [SideTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={sideTab === id}
                className={sideTab === id ? 'active' : ''}
                onClick={() => setSideTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          {sideTab === 'parts' && (
            <PropertiesPanel
              key={selectedId ?? 'none'}
              drawing={drawing}
              selected={selected}
              onChange={replacePart}
              onDelete={deletePart}
              onDuplicate={duplicatePart}
              onSelect={(id) => {
                select(id)
                setTool('select')
              }}
              onRename={(name) => setDrawing((d) => ({ ...d, name: name.trim() || 'Namnlös konstruktion' }))}
            />
          )}
          {sideTab === 'bom' && <BomPanel drawing={drawing} />}
          {sideTab === 'info' && <InfoPanel drawing={drawing} />}
        </aside>
      </main>
    </div>
  )
}
