// Rutan där du ber AI:n konstruera något. Du kan skriva en kort beskrivning
// eller klistra in (eller ladda in) en hel plan.

import { useEffect, useRef, useState } from 'react'
import { type Drawing, parseDrawing } from './model'

interface Props {
  onConstructed: (d: Drawing) => void
  onUndo: () => void
  canUndo: boolean
  onShowInfo: () => void
}

const EXAMPLES = [
  'En luftkvalitetsmätare som mäter partiklar, CO₂, temperatur och luftfuktighet och visar det på en skärm',
  'En AI-styrd robotbil med kamera som kan undvika hinder',
  'En liten luftrenare för skrivbordet med HEPA-filter och fläkt',
]

const PASSWORD_KEY = 'byygg.password'

function loadPassword(): string {
  try {
    return localStorage.getItem(PASSWORD_KEY) ?? ''
  } catch {
    return ''
  }
}

function savePassword(pw: string) {
  try {
    localStorage.setItem(PASSWORD_KEY, pw)
  } catch {
    // Privat fönster: lösenordet gäller bara tills sidan laddas om.
  }
}

/** Servern vill ha appens lösenord (när appen ligger på nätet). */
export class PasswordNeededError extends Error {}

export async function requestConstruction(prompt: string, password: string): Promise<Drawing> {
  let res: Response
  try {
    res = await fetch('/api/construct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-byygg-password': password },
      body: JSON.stringify({ prompt }),
    })
  } catch {
    throw new Error('Kunde inte nå appens server. Kontrollera internetanslutningen (eller att npm run dev körs).')
  }
  const body = await res.json().catch(() => null)
  if (res.status === 401 && body?.needPassword) throw new PasswordNeededError(body.error)
  if (res.status === 504) {
    throw new Error('AI:n hann inte bli klar i tid. Försök igen, eller dela upp konstruktionen i mindre delar.')
  }
  if (!res.ok || !body) {
    throw new Error(body?.error ?? `Servern svarade med fel ${res.status}`)
  }
  return parseDrawing(body.drawing)
}

export function AiPanel({ onConstructed, onUndo, canUndo, onShowInfo }: Props) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Drawing | null>(null)
  const [password, setPassword] = useState(loadPassword)
  const [askPassword, setAskPassword] = useState(false)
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
      const d = await requestConstruction(prompt, password)
      onConstructed(d)
      setResult(d)
      setAskPassword(false)
    } catch (err) {
      setAskPassword(err instanceof PasswordNeededError)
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
        placeholder="Beskriv vad du vill bygga, eller klistra in hela din plan. AI:n väljer mått, material och komponenter som du inte anger."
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
      {askPassword && (
        <form
          className="password"
          onSubmit={(e) => {
            e.preventDefault()
            savePassword(password)
            submit()
          }}
        >
          <label className="field wide">
            <span>Appens lösenord</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
          </label>
          <button type="submit" className="primary" disabled={!password || busy}>
            Fortsätt
          </button>
        </form>
      )}
      {busy && <p className="hint">AI:n tänker igenom mått och material. Stora konstruktioner kan ta ett par minuter.</p>}
      {error && (
        <p className="ai-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="ai-result">
          <p>
            Klart! {result.parts.length} delar.{' '}
            {result.summary}
          </p>
          <div className="actions">
            <button onClick={onShowInfo}>Visa antaganden och montering</button>
            {canUndo && (
              <button
                onClick={() => {
                  onUndo()
                  setResult(null)
                }}
              >
                Ångra
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
