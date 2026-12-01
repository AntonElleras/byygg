// Panelen "Delar": ändra mått, position, material och modell på den markerade
// delen, eller se en lista över alla delar när inget är markerat.

import { useEffect, useState } from 'react'
import {
  type Axis,
  CATEGORIES,
  CATEGORY_LABEL,
  type Category,
  type Drawing,
  type Part,
  cylinderDims,
  describePart,
  round1,
  setCylinderDims,
} from './model'

interface Props {
  drawing: Drawing
  selected: Part | null
  onChange: (p: Part) => void
  onDelete: (id: string) => void
  onDuplicate: (id: string) => void
  onSelect: (id: string) => void
  onRename: (name: string) => void
}

const AXIS_LABEL: Record<Axis, string> = { x: 'Sidled (x)', y: 'Djupled (y)', z: 'Höjdled (z)' }

export function PropertiesPanel({ drawing, selected, onChange, onDelete, onDuplicate, onSelect, onRename }: Props) {
  if (!selected) {
    return (
      <section className="panel">
        <TextField label="Konstruktionens namn" value={drawing.name} onCommit={onRename} />
        <h2>Delar ({drawing.parts.length})</h2>
        {drawing.parts.length === 0 ? (
          <p className="hint">
            Låt AI:n konstruera något, eller välj en ritningsvy och rita med <b>Låda</b> eller <b>Cylinder</b>. Klicka
            sedan på en del för att ändra den.
          </p>
        ) : (
          CATEGORIES.filter((c) => drawing.parts.some((p) => p.category === c)).map((c) => (
            <div key={c}>
              <h3>
                <span className={`swatch cat-${c.replace('/', '-')}`} /> {CATEGORY_LABEL[c]}
              </h3>
              <ul className="part-list">
                {drawing.parts
                  .filter((p) => p.category === c)
                  .map((p) => (
                    <li key={p.id}>
                      <button onClick={() => onSelect(p.id)}>
                        {describePart(p)}
                        {p.spec && <span className="muted"> · {p.spec}</span>}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
      </section>
    )
  }

  const p = selected
  const set = (patch: Partial<Part>) => onChange({ ...p, ...patch })

  return (
    <section className="panel">
      <h2>{p.kind === 'box' ? 'Låda' : 'Cylinder'}</h2>
      <TextField label="Namn" value={p.name} placeholder="t.ex. Bottenplatta" onCommit={(name) => set({ name })} />
      <label className="field wide">
        <span>Kategori</span>
        <select value={p.category} onChange={(e) => set({ category: e.target.value as Category })}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </label>
      <TextField
        label="Modell / specifikation"
        value={p.spec}
        placeholder="t.ex. Plantower PMS5003"
        onCommit={(spec) => set({ spec })}
      />
      <TextField
        label="Material"
        value={p.material}
        placeholder="t.ex. Plywood björk 6 mm"
        onCommit={(material) => set({ material })}
      />
      <div className="fields">
        <NumberField label="Pris/st (kr)" value={p.price} min={0} onCommit={(price) => set({ price })} />
      </div>

      <h3>Position (mm)</h3>
      <div className="fields three">
        <NumberField label="X" value={p.x} onCommit={(x) => set({ x })} />
        <NumberField label="Y" value={p.y} onCommit={(y) => set({ y })} />
        <NumberField label="Z" value={p.z} onCommit={(z) => set({ z })} />
      </div>

      <h3>Storlek (mm)</h3>
      {p.kind === 'box' ? (
        <div className="fields three">
          <NumberField label="Bredd" value={p.sx} min={0.1} onCommit={(sx) => set({ sx })} />
          <NumberField label="Djup" value={p.sy} min={0.1} onCommit={(sy) => set({ sy })} />
          <NumberField label="Höjd" value={p.sz} min={0.1} onCommit={(sz) => set({ sz })} />
        </div>
      ) : (
        <>
          <div className="fields">
            <NumberField
              label="Diameter Ø"
              value={cylinderDims(p).diameter}
              min={0.1}
              onCommit={(d) => onChange(setCylinderDims(p, d, cylinderDims(p).length))}
            />
            <NumberField
              label="Längd"
              value={cylinderDims(p).length}
              min={0.1}
              onCommit={(l) => onChange(setCylinderDims(p, cylinderDims(p).diameter, l))}
            />
          </div>
          <label className="field wide">
            <span>Riktning</span>
            <select
              value={p.axis}
              onChange={(e) => {
                const { diameter, length } = cylinderDims(p)
                onChange(setCylinderDims({ ...p, axis: e.target.value as Axis }, diameter, length))
              }}
            >
              {(['x', 'y', 'z'] as Axis[]).map((a) => (
                <option key={a} value={a}>
                  {AXIS_LABEL[a]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      <div className="actions">
        <button onClick={() => onDuplicate(p.id)}>Duplicera</button>
        <button className="danger" onClick={() => onDelete(p.id)}>
          Ta bort
        </button>
      </div>
      <p className="hint">Tips: dra delen i en ritningsvy för att flytta den. Delete tar bort, Esc avmarkerar.</p>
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
