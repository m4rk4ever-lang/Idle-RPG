# Idle-RPG: Dreamwalkers (working title)

A cozy idle adventure game for phones. A chibi Dreamknight auto-battles through dream worlds, levels up, collects and fuses gear, and keeps going while you are away ("While you slept…" at night, "While you were away…" otherwise).

Built with TypeScript, Phaser 3 and Vite. Android and iOS builds come later via Capacitor (iOS needs a Mac with Xcode).

## Run it

```bash
npm install
npm run dev
```

Then open the printed address (on your phone: same Wi-Fi, use the "Network" address).

```bash
npm run build
```

builds a static site into `dist/` (relative paths, so it works from any folder).

## Balance check

```bash
npx tsx tools/sim.ts 24
```

simulates 24 hours of play for a fresh save (check-in every 10 minutes) and prints the milestones.

## Where things are

| Path | What |
| --- | --- |
| `DESIGN.md` | Design document (Dutch): every decision so far |
| `src/data/` | Numbers: balance, zones and monsters, skills |
| `src/game/` | Rules, no drawing: model, live combat, offline progress, items, save |
| `src/scenes/BattleScene.ts` | Draws the battle (Phaser) |
| `src/ui/ui.ts` | HUD and the Hero / Gear / Dreams tabs (HTML) |
| `src/art/manifest.ts` | The art contract: which file is which texture |
| `public/art/` | Processed game art |
| `art/source/` | Original art from Nano Banana |
| `art/NANO_BANANA_PROMPTS.md` | Prompts for the art; `art/TODO_ART.md` lists what is still missing |
| `tools/` | Art processing scripts (Python) and the balance simulation |

Replace a file in `public/art/` with new art of the same name and size ratio and the game picks it up without code changes. Missing art falls back to placeholders.

## Prototype notes

`debug` in `src/main.ts` is on: the Dreams tab has test buttons (Away 1h, Night, +10K dust, Reset save). Turn it off for a release.

## Android-app (APK)

De app is een Capacitor-schil om dezelfde webgame. Bouwen (Java 21, Android SDK met platform 37, Node 24+):

```bash
ANDROID_HOME=/pad/naar/android-sdk npm run apk
```

Het resultaat staat in `release/dreamwalkers-debug.apk`. Krijg je "429 Too Many Requests" van Maven Central, zet dan `MIRROR=1` ervoor.

**Meldingen** (`src/game/notify.ts`), alleen in de app, uit te zetten in Instellingen:
- *Your dream is full*: als de offline-tijd vol is.
- *A new moon gift*: de volgende ochtend om 09:00.
- *Boss is waiting*: alleen als je al op de boss-stage staat; nooit eerder dan 30 minuten na vertrek.

Nooit tussen 22:00 en 08:00 (dan schuift de melding naar 08:00). Meldingen die dicht bij elkaar liggen worden samengevoegd, en bij het openen van de app worden ze allemaal gewist.

De app-id `app.dreamwalkers.idle` is tijdelijk, tot de naam vastligt. Na een release in de Play Store kan die niet meer veranderen.
