// Dellistan med kostnad, och informationen som AI:n tagit fram:
// beskrivning, antaganden, kopplingar och monteringssteg.

import { CATEGORY_LABEL, type Drawing, billOfMaterials } from './model'

const kr = (v: number) => `${Math.round(v).toLocaleString('sv-SE')} kr`

export function BomPanel({ drawing }: { drawing: Drawing }) {
  const bom = billOfMaterials(drawing)
  if (bom.rows.length === 0) {
    return (
      <section className="panel">
        <p className="hint">Dellistan fylls i när konstruktionen har delar.</p>
      </section>
    )
  }
  return (
    <section className="panel">
      <div className="bom-total">
        <span>Uppskattad kostnad</span>
        <strong>{kr(bom.total)}</strong>
      </div>
      {bom.unknownPrices > 0 && (
        <p className="hint">
          {bom.unknownPrices} {bom.unknownPrices === 1 ? 'rad saknar' : 'rader saknar'} pris. Du kan sätta priset på
          delen under fliken Delar.
        </p>
      )}
      <table className="bom">
        <thead>
          <tr>
            <th>Del</th>
            <th className="num">St</th>
            <th className="num">Summa</th>
          </tr>
        </thead>
        <tbody>
          {bom.rows.map((r, i) => (
            <tr key={i}>
              <td>
                <div>{r.name}</div>
                <div className="muted small">
                  {[r.spec, r.material, `${r.size} mm`, CATEGORY_LABEL[r.category]].filter(Boolean).join(' · ')}
                </div>
              </td>
              <td className="num">{r.count}</td>
              <td className="num">{r.price > 0 ? kr(r.total) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Priserna är AI:ns uppskattningar för vanliga svenska butiker och kan skilja sig från verkligheten.</p>
    </section>
  )
}

export function InfoPanel({ drawing }: { drawing: Drawing }) {
  const empty =
    !drawing.summary && drawing.assumptions.length === 0 && drawing.connections.length === 0 && drawing.assembly.length === 0
  if (empty) {
    return (
      <section className="panel">
        <p className="hint">
          Här visas AI:ns beskrivning, antaganden, kopplingsschema och monteringssteg när den har konstruerat något.
        </p>
      </section>
    )
  }
  return (
    <section className="panel info">
      {drawing.summary && <p>{drawing.summary}</p>}
      {drawing.assumptions.length > 0 && (
        <>
          <h3>AI:ns antaganden</h3>
          <ul>
            {drawing.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </>
      )}
      {drawing.connections.length > 0 && (
        <>
          <h3>Kopplingar</h3>
          <ul className="connections">
            {drawing.connections.map((c, i) => (
              <li key={i}>
                <b>{c.from}</b> → <b>{c.to}</b>
                {c.description && <div className="muted small">{c.description}</div>}
              </li>
            ))}
          </ul>
        </>
      )}
      {drawing.assembly.length > 0 && (
        <>
          <h3>Montering</h3>
          <ol>
            {drawing.assembly.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
