# Roots

A daily word puzzle: one ancient root, and as many modern words grown from it as the player can find, in English, Spanish, Portuguese and French (or English, German, Dutch and Swedish for Germanic roots).

The full design is in [docs/design.md](docs/design.md). The original drafts of the answer keys are in [docs/draft-keys.md](docs/draft-keys.md).

## Play it

**Double-click `play.html`.** It holds the whole game and every puzzle in one file and needs nothing else. After changing anything in `src/` or `keys/`, rebuild it with `npm run build`.

## Develop it

You need Node 18 or later. There are no dependencies and no build step.

```bash
npm run serve        # http://localhost:8080
npm test             # matching, scoring, share, schedule and checker tests
npm run check        # checks every key file
npm run e2e          # phone-sized play-through (needs Playwright + Chromium)
npm run build        # rebuild play.html
node tools/build-standalone.mjs --hosted out.html   # page content only, for a host that adds its own <head> (e.g. a claude.ai artifact)
```

For testing, the URL accepts `?date=2026-11-19` to pretend it is that day, and `?puzzle=ferre` to play any key outside the schedule.

## Layout

| Path | What it is |
| --- | --- |
| `keys/<id>.json` | One answer key per puzzle; the source of truth, edited by hand |
| `keys/schedule.json` | One puzzle per date; the puzzle number is its position in the list |
| `src/engine/` | Pure logic with no DOM: normalizing, matching, scoring, share text, schedule |
| `src/ui/game.js`, `game.css` | The whole game as one embeddable piece, `mountGame(element, options)` |
| `index.html` | A standalone page that mounts the game |
| `tools/check-keys.mjs` | The key checker |
| `annotations/<id>.txt`, `tools/annotate.mjs` | Definitions and word-part breakdowns, written as plain text and merged into a key file |
| `tools/new-key-from-sheet.mjs` | Builds a brand-new key from `annotations/<id>.txt` (with a tier column) and `annotations/<id>.meta.json`; used for *sedere* |
| `tools/import-drafts.mjs` | The one-time converter from `docs/draft-keys.md` (will not overwrite existing keys) |

## Key files

```json
{
  "id": "caput",
  "status": "draft",
  "root": { "form": "caput", "transliteration": "caput", "family": "latin", "meaning": "head",
            "principalParts": ["caput", "capitis"], "stems": ["capit-"] },
  "languages": ["en", "es", "pt", "fr"],
  "difficulty": "easy",
  "tiers": { "core": { "label": "Core", "scoring": "always" },
             "bonus": { "label": "Bonus", "scoring": "bonus" } },
  "entries": [
    { "word": "cape", "lang": "en", "tier": "core", "gloss": "headland",
      "path": "Latin caput → English", "variants": [], "reviewed": false }
  ],
  "notRelated": [
    { "word": "cape", "lang": "en", "sense": "cloak", "why": "from Late Latin cappa, not caput", "reviewed": false }
  ],
  "notes": ["Draft: …"]
}
```

- **status**: `draft` or `ready`. The checker fails a `ready` puzzle that has any unreviewed entry.
- **displayStems**: the stems shown big on the play screen, chosen for the shapes players actually see in modern words (*caput*: `capit, chef, chief, cab, chap`). The scholarly `stems` stay for reference. The checker fails a display stem that appears in no key word. Some words are left uncovered on purpose as surprises for the reveal (*precipice*, *biceps*).
- **tiers**: each puzzle names its own tiers. `scoring: "always"` counts like core, and `scoring: "bonus"` follows the player's bonus setting. *dare* has a `compounds` tier, *graphō* has `technical`, and *bonus* has `bene`. All three count as core for now; change one word in the file to try them as bonus.
- **gloss / sense**: tell apart two words with the same spelling (*cape* the headland counts; *cape* the cloak does not).
- **variants**: extra accepted spellings and endings. Matching already ignores capitals, accents, hyphens and apostrophes, but it never guesses endings, so *chefs* is accepted only if it is listed.
- **Bundles**: use `"roots": [{ "id": …, … }, …]` instead of `root`, and give every entry a `root`. The engine and checker support this; no bundle puzzle exists yet.
- **definition, source, morphemes**: what the reveal shows when a word is opened. `morphemes` lists the word's parts (`{ "part": "capit", "meaning": "head", "root": true }`), and `source` names the older word those parts belong to when they are not the parts of the modern spelling (*chapter*: Latin *capitulum*). Edit them in `annotations/<id>.txt` and run `node tools/annotate.mjs keys/<id>.json annotations/<id>.txt`. So far only *caput*, *graphō* and *hūs* have them.
- **notes**: the draft's Flags notes, copied word for word, plus anything the import changed.

## Embedding in the practice app

```js
import { mountGame } from './src/ui/game.js';   // and load src/ui/game.css
mountGame(el, {
  keysUrl: '/roots/keys/',
  onFlag: (flag) => api.post('/roots/flags', flag),  // "It belongs" suggestions
  storage: myStorage,                                // optional getItem/setItem
  shareUrl: 'https://…',
});
```

All styles are scoped under `.roots-game`. Without `onFlag`, suggestions are kept in local storage and can be copied from the reveal screen.

## Languages, hints and streaks

Players choose the languages they play (English alone by default). Score,
totals, tabs, accent keys, the share block and the reveal count only those;
a word from another language is recognised and offered as "Add Spanish".
A hint describes one unfound word (length, first letters, definition if the key
has one) and is counted in the share block. A streak day counts once a word is
found in the current daily puzzle. The road from here to a public site is in
`docs/launch-plan.md`.

## Reviewing the word lists

`npm run build:review` writes `review.html`: one card per key entry with three
verdicts (correct, fix it, remove) and a note. Decisions are kept in the
browser; "Copy my review" exports them, and `node tools/apply-review.mjs
<file>` marks, removes and lists fixes in the key files. `docs/puzzle-bank.md`
estimates how many puzzles English can support and drafts the first eight weeks.

## Bonus scoring setting

The setting is on the Today screen, because the design leaves it open. It has three modes:

- `off`: bonus words are accepted but not scored.
- `extra`: bonus words add to the score, which can pass 100%.
- `counted`: bonus words count like core words.
