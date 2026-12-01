// Spara och öppna ritningar.
//
// - Webbläsaren sparar automatiskt den ritning du jobbar med, så den finns kvar
//   om du laddar om sidan.
// - "Spara fil" laddar ner ritningen som en .json-fil som du kan ha kvar,
//   skicka till någon eller öppna igen med "Öppna fil".

import { type Drawing, emptyDrawing, parseDrawing } from './model'

const KEY = 'byygg.drawing.v1'

export function loadAutosave(): Drawing {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return parseDrawing(JSON.parse(raw))
  } catch {
    // Trasig eller blockerad lagring: börja med en tom ritning.
  }
  return emptyDrawing()
}

export function saveAutosave(d: Drawing): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    // Privat fönster eller full lagring: ritningen finns kvar tills sidan stängs.
  }
}

export function fileNameFor(d: Drawing): string {
  const safe = d.name
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return `${safe || 'ritning'}.byygg.json`
}

export function downloadDrawing(d: Drawing): void {
  const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileNameFor(d)
  a.click()
  URL.revokeObjectURL(url)
}

export async function readDrawingFile(file: File): Promise<Drawing> {
  const text = await file.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('Filen är inte en giltig ritningsfil (JSON)')
  }
  return parseDrawing(json)
}
