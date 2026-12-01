# Byygg

Ett ritverktyg för ingenjörsritningar där AI:n kan konstruera åt dig, och där du sedan kan justera för hand eller fortsätta prata med AI:n. Appen ska också räkna ut vad det skulle kosta i material att bygga det som är ritat.

## Plan

1. **Ritverktyget, utan AI.** Rita rektanglar, cirklar och linjer i millimeter, ändra mått, namn och material, samt spara och öppna ritningar. *(klart)*
2. **AI:n konstruerar åt dig.** Skriv en kort beskrivning eller klistra in en hel plan, så väljer AI:n mått och material och ritar.
3. **Prata vidare och ändra.** AI:n ändrar bara det du ber om. Du kan ångra och se historik.
4. **Materiallista och kostnad.** En materiallista och en kostnadsuppskattning tas fram ur ritningen, och du kan exportera till PDF/DXF.

## Kom igång

Du behöver [Node.js](https://nodejs.org) (version 20 eller senare).

```bash
npm install     # hämtar det som appen behöver (en gång)
npm run dev     # startar appen, öppna länken som skrivs ut
npm test        # kör de automatiska testerna
```

## Så fungerar det

- Varje ritning är **data**, inte en bild: en lista med delar och deras mått i millimeter (se `src/model.ts`). Det gör att AI:n senare kan läsa och skriva ritningar exakt.
- `src/Canvas.tsx` ritar upp datan och hanterar musen.
- `src/PropertiesPanel.tsx` är panelen där du ändrar mått.
- `src/storage.ts` sparar ritningen i webbläsaren och som `.byygg.json`-filer.

### Kortkommandon

| Tangent | Gör |
| --- | --- |
| V | Markera och flytta |
| R / C / L | Rita rektangel, cirkel eller linje |
| Delete | Ta bort markerad del |
| Esc | Avmarkera |
| Scrollhjul | Zooma |
| Dra i bakgrunden | Flytta vyn |
