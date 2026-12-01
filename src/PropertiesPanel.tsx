// Panelen till höger: ändra mått, namn och material på den markerade delen,
// eller se en lista över alla delar när inget är markerat.

import { useEffect, useState } from 'react'
import { type Drawing, type Shape, TYPE_LABEL, describeShape, lineLength, round1 } from './model'

interface Props {
  drawing: Drawing
  selected: Shape | null
  onChange: (s: Shape) => void
  onDelete: (id: string) => void
  onDuplicate: (id: string) => void
  onSelect: (id: string) => void
  onRename: (name: string) => void
}

export function PropertiesPanel({ drawing, selected, onChange, onDelete, onDuplicate, onSelect, onRename }: Props) {
  if (!selected) {
    return (
      <section className="panel">
        <TextField label="Ritningens namn" value={drawing.name} onCommit={onRename} />
        <h2>Delar ({drawing.shapes.length})</h2>
        {drawing.shapes.length === 0 ? (
          <p className="hint">
            Välj <b>Rektangel</b>, <b>Cirkel</b> eller <b>Linje</b> i verktygsfältet och dra på ritytan för att
            rita. Klicka sedan på en del för att ändra dess mått.
          </p>
        ) : (
          <ul className="part-list">
            {drawing.shapes.map((s) => (
              <li key={s.id}>
                <button onClick={() => onSelect(s.id)}>
                  {describeShape(s)}
                  {s.material && <span className="muted"> · {s.material}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  const s = selected
  const set = (patch: Partial<Shape>) => onChange({ ...s, ...patch } as Shape)

  return (
    <section className="panel">
      <h2>{TYPE_LABEL[s.type]}</h2>
      <TextField label="Namn" value={s.name} placeholder="t.ex. Bottenplatta" onCommit={(name) => set({ name })} />
      <TextField
        label="Material"
        value={s.material}
        placeholder="t.ex. Plywood 12 mm"
        onCommit={(material) => set({ material })}
      />

      <h3>Mått (mm)</h3>
      <div className="fields">
        {s.type === 'rect' && (
          <>
            <NumberField label="X" value={s.x} onCommit={(x) => set({ x })} />
            <NumberField label="Y" value={s.y} onCommit={(y) => set({ y })} />
            <NumberField label="Bredd" value={s.width} min={0.1} onCommit={(width) => set({ width })} />
            <NumberField label="Höjd" value={s.height} min={0.1} onCommit={(height) => set({ height })} />
          </>
        )}
        {s.type === 'circle' && (
          <>
            <NumberField label="Mitt X" value={s.cx} onCommit={(cx) => set({ cx })} />
            <NumberField label="Mitt Y" value={s.cy} onCommit={(cy) => set({ cy })} />
            <NumberField label="Diameter Ø" value={s.r * 2} min={0.1} onCommit={(d) => set({ r: d / 2 })} />
          </>
        )}
        {s.type === 'line' && (
          <>
            <NumberField label="Start X" value={s.x1} onCommit={(x1) => set({ x1 })} />
            <NumberField label="Start Y" value={s.y1} onCommit={(y1) => set({ y1 })} />
            <NumberField label="Slut X" value={s.x2} onCommit={(x2) => set({ x2 })} />
            <NumberField label="Slut Y" value={s.y2} onCommit={(y2) => set({ y2 })} />
            <NumberField
              label="Längd"
              value={lineLength(s)}
              min={0.1}
              onCommit={(len) => {
                // Behåll riktningen och startpunkten, flytta slutpunkten.
                const cur = lineLength(s) || 1
                const k = len / cur
                set({ x2: s.x1 + (s.x2 - s.x1) * k, y2: s.y1 + (s.y2 - s.y1) * k })
              }}
            />
          </>
        )}
      </div>

      <div className="actions">
        <button onClick={() => onDuplicate(s.id)}>Duplicera</button>
        <button className="danger" onClick={() => onDelete(s.id)}>
          Ta bort
        </button>
      </div>
      <p className="hint">Tips: dra delen på ritytan för att flytta den. Delete tar bort, Esc avmarkerar.</p>
    </section>
  )
}

/**
 * Sifferfält som låter dig skriva fritt och sparar först när du trycker Enter
 * eller lämnar fältet. Ogiltiga värden återställs.
 */
function NumberField({
  label,
  value,
  min,
  onCommit,
}: {
  label: string
  value: number
  min?: number
  onCommit: (v: number) => void
}) {
  const shown = String(round1(value))
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])

  function commit() {
    const v = Number(text.replace(',', '.'))
    if (text.trim() === '' || !Number.isFinite(v) || (min !== undefined && v < min)) {
      setText(shown)
      return
    }
    if (round1(v) !== round1(value)) onCommit(v)
  }

  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(shown)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
    </label>
  )
}

function TextField({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string
  value: string
  placeholder?: string
  onCommit: (v: string) => void
}) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <label className="field wide">
      <span>{label}</span>
      <input
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== value && onCommit(text)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </label>
  )
}
