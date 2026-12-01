# Byygg

Ett ritverktyg för ingenjörsritningar där AI:n kan konstruera åt dig, och där du sedan kan justera för hand eller fortsätta prata med AI:n. Appen ska också räkna ut vad det skulle kosta i material att bygga det som är ritat.

## Plan

1. **Ritverktyget, utan AI.** *(klart)*
2. **AI:n konstruerar åt dig** från en beskrivning eller en hel plan. *(klart)*
3. **Kompletta konstruktioner i 3D.** Riktiga komponenter (sensorer, motorer, fläktar, filter, datorkort), tre ritningsvyer och en 3D-vy, kopplingsschema, monteringssteg och en dellista med kostnad. *(klart)*
4. **Prata vidare och ändra**, t.ex. "byt till en starkare motor", med ångra och historik.
5. **Export till PDF.**
6. **Kod till roboten eller mätaren**, skriven av AI:n.

## Använda appen på nätet (Vercel)

Appen kan ligga på nätet så att du bara öppnar en länk. Den uppdateras automatiskt varje gång något mergas till `main`.

1. Logga in på [vercel.com](https://vercel.com) med ditt GitHub-konto och välj **Add New → Project**. Importera repot **byygg** (ge Vercel tillgång till det om du blir tillfrågad).
2. Under **Environment Variables**, innan du trycker på Deploy, lägger du till:
   - `ANTHROPIC_API_KEY` = din API-nyckel
   - `APP_PASSWORD` = ett lösenord du hittar på. Det krävs för att använda AI:n, så att ingen annan kan spendera dina pengar.
3. Tryck på **Deploy**. Efter någon minut får du en länk, till exempel `byygg-xxxx.vercel.app`.

Första gången du använder AI:n frågar appen efter lösenordet och kommer sedan ihåg det i webbläsaren. Själva ritverktyget fungerar utan lösenord, men det är bara AI:n som kostar pengar.

Serverfunktionen ligger i `api/construct.ts` och får köra i upp till 5 minuter (`vercel.json`).

## Kom igång

Du behöver [Node.js](https://nodejs.org) (version 20 eller senare).

```bash
npm install     # hämtar det som appen behöver (en gång)
npm run dev     # startar appen, öppna länken som skrivs ut
npm test        # kör de automatiska testerna
```

## Koppla in AI:n

1. Skapa en API-nyckel på [console.anthropic.com](https://console.anthropic.com) (under **API Keys**) och sätt in lite pengar under **Billing**.
2. Skapa en fil som heter `.env.local` i projektmappen (samma mapp som `package.json`) med den här raden:
   ```
   ANTHROPIC_API_KEY=din-nyckel-här
   ```
3. Starta om appen med `npm run dev`.

`.env.local` laddas aldrig upp till GitHub, och nyckeln skickas aldrig till webbläsaren. Bara appens lilla server på din dator använder den (`server/`). En stor konstruktion kostar ungefär 2–10 kronor i AI-anrop.

## Så fungerar det

- Varje konstruktion är **data**, inte en bild: en lista med 3D-delar (lådor och cylindrar) med position, mått i millimeter, kategori, modell och pris (se `src/model.ts`). Ritningsvyerna, 3D-vyn och dellistan räknas ut ur samma data.
- `src/Canvas.tsx` ritar en ritningsvy (framifrån, från sidan eller ovanifrån) och hanterar musen.
- `src/ThreeView.tsx` är 3D-vyn (three.js).
- `src/InfoPanels.tsx` visar dellistan med kostnad och AI:ns kopplingar och monteringssteg.
- `src/PropertiesPanel.tsx` är panelen där du ändrar mått.
- `src/storage.ts` sparar ritningen i webbläsaren och som `.byygg.json`-filer.
- `src/AiPanel.tsx` är rutan där du ber AI:n konstruera.
- `server/construct.ts` innehåller instruktionerna till AI:n och kontrollerar svaret innan det visas.

### Kortkommandon

| Tangent | Gör |
| --- | --- |
| 1–5 | Byt vy: alla, 3D, framifrån, från sidan, ovanifrån |
| V | Markera och flytta |
| B / C | Rita låda eller cylinder i en ritningsvy |
| Delete | Ta bort markerad del |
| Esc | Avmarkera |
| Scrollhjul | Zooma |
| Dra i bakgrunden | Flytta vyn |
