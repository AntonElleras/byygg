// Rutan där du ber AI:n konstruera något. Du kan skriva en kort beskrivning
// eller klistra in (eller ladda in) en hel plan.

import { useEffect, useRef, useState } from 'react'
import { type Drawing, parseDrawing } from './model'

interface Result {
  summary: string
  assumptions: string[]
}

interface Props {
  onConstructed: (d: Drawing) => void
  onUndo: () => void
  canUndo: boolean
}

const EXAMPLES = [
  'En bokhylla, 180 cm hög och 80 cm bred, med fyra hyllplan',
  'Fästplåt 80×40 mm med fyra hål Ø5 i hörnen',
  'En enkel arbetsbänk för garaget',
]

export async function requestConstruction(prompt: string): Promise<{ drawing: Drawing } & Result> {
  let res: Response
  try {
    res = await fetch('/api/construct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    })
  } catch {
    throw new Error('Kunde inte nå appens server. Kör du npm run dev?')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || !body) {
    throw new Error(body?.error ?? `Servern svarade med fel ${res.status}`)
  }
  return {
    drawing: parseDrawing(body.drawing),
    summary: String(body.summary ?? ''),
    assumptions: Array.isArray(body.assumptions) ? body.assumptions.map(String) : [],
  }
}

export function AiPanel({ onConstructed, onUndo, canUndo }: Props) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // Visa hur länge AI:n har arbetat, så att man ser att något händer.
  useEffect(() => {
    if (!busy) return
    setSeconds(0)
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [busy])

  async function submit() {
    if (!prompt.trim() || busy) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const r = await requestConstruction(prompt)
      onConstructed(r.drawing)
      setResult({ summary: r.summary, assumptions: r.assumptions })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Något gick fel')
    } finally {
      setBusy(false)
    }
  }

  async function loadPlan(file: File) {
    try {
      setPrompt(await file.text())
    } catch {
      setError('Kunde inte läsa filen')
    }
  }

  return (
    <section className="ai">
      <h2>Låt AI:n konstruera</h2>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
        }}
        placeholder="Beskriv vad du vill bygga, eller klistra in hela din plan. AI:n väljer mått och material som du inte anger."
        rows={5}
        disabled={busy}
        aria-label="Beskrivning eller plan"
      />
      {!prompt && (
        <div className="examples">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="chip" onClick={() => setPrompt(ex)}>
              {ex}
            </button>
          ))}
        </div>
      )}
      <div className="actions">
        <button className="primary" onClick={submit} disabled={busy || !prompt.trim()}>
          {busy ? `Konstruerar… ${seconds} s` : 'Konstruera'}
        </button>
        <button onClick={() => fileInput.current?.click()} disabled={busy} title="Ladda in en plan från en textfil">
          Ladda in plan
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".txt,.md,text/plain,text/markdown"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) loadPlan(f)
            e.target.value = ''
          }}
        />
      </div>
      {busy && <p className="hint">AI:n tänker igenom mått och material. Det brukar ta 20–90 sekunder.</p>}
      {error && (
        <p className="ai-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="ai-result">
          {result.summary && <p>{result.summary}</p>}
          {result.assumptions.length > 0 && (
            <>
              <h3>AI:ns antaganden</h3>
              <ul>
                {result.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </>
          )}
          {canUndo && (
            <button onClick={() => { onUndo(); setResult(null) }}>Ångra, ta tillbaka min förra ritning</button>
          )}
        </div>
      )}
    </section>
  )
}
