# AGENTS.md

## What this repo is

No build, lint, typecheck, or git hooks. Normative and integration runners are in `tests/rules316/`. Files:

- `DaD.md` — full OCR'd text of *"Dragons at Dawn: Supplement I — Twilight"*
  (Daniel Hugh Boggs, 2011), ~7,555 lines. Source of truth **for map and
  settlement generation only** (see "Rule sources" below).
- `DaD_Hexcrawl.html` — a single-file, dependency-free generator (open directly
  in a browser). The tab bar is: «Гекс» (single-hex generation and history),
  «Карта» (map), «Встречи» (wilderness encounters plus collapsed travel
  tools), «Логова», «Сокровища». Internal tab ids remain `roll`, `map`,
  `encounter`, `lair`, `treasure`.
- `index.html` — redirect to `DaD_Hexcrawl.html`. The book references both the
  redirect and the HTML file name directly; keep both paths working.
- `progress.md` — status log; record durable state there.
- `README.md` — short public description of the app and the visual system.
- `docs/` — `VISUAL_AUDIT.md`, `DESIGN_SYSTEM.md`,
  `VISUAL_REDESIGN_REPORT.md`, `TEST_REPORT.md`,
  `FUTURE_RULES_MIGRATION.md`, `ENCOUNTERS_3.3.16.md`, `LAIRS_3.3.16.md`,
  `RULES_MAPPING_3.3.16.md`, `MIGRATION_REPORT.md`, `RULES_QUESTIONS.md`,
  `screenshots/` (before/after, Chromium 1440).

## Visual system (iteration I, 2026-12-12)

The generator shares the character sheet's design system
(`fame-fortune_charsheet/src/ui/style.css`, `origin/main` =
`4d9b5ca55c03ef9c7ba1be75235afd7ba98534bf`). The authority is
`docs/DESIGN_SYSTEM.md`; do not introduce a second palette or scale.

- **Tokens.** `--bg`, `--surface-1..3`, `--border(-strong)`, `--text`,
  `--text-2`, `--accent`, `--accent-ink`, `--positive`, `--negative`,
  `--negative-text`, `--info`, `--warning`; `--s1..--s6` = 4/8/12/16/24/32 px;
  controls 40 px, large 44 px, fields 42 px, radius 3 px, border 1 px.
  Body text is 18 px (`--text-base`); do not shrink it for compactness and do
  not uppercase field labels.
- **Themes.** `:root[data-theme="light"]`; default is `dark` (attribute set in
  `<html>`). The inline `<head>` script reads
  `localStorage['psiu:fame-fortune:theme']` before the stylesheet so there is
  no flash. `#themeToggle` toggles and persists; `meta[theme-color]` follows.
- **Fonts.** Gentium Book Plus (400/700, cyrillic + latin), Averia Serif
  Libre, Aladin, Noto Sans Runic, all embedded as base64 `woff2` with the OFL
  notices in the file header. Averia/Aladin have no Cyrillic: Russian
  headings fall back to Gentium by design.
- **Shell.** `.app-shell[data-screen="…"]` sets the working width: `roll` =
  1132 px, `encounter`/`lair`/`treasure` = 832 px, `map` = full width.
  Do not wrap everything in one card. `showTab()` owns tab state: it toggles
  `.tab-btn.active`, `aria-selected`, `tabindex`, the `hidden` attribute of
  `.tab` sections and `data-screen`; it also schedules the map resize.
- **Components.** Primary `button.action`; secondary `button`/`.tool-btn`;
  text `button.text-button`; danger `button.btn-clear`/`.danger`; menu
  `details.map-more`; fields `.controls`/`.fields`; facts `.facts`;
  result rows `.enc-step`; nested treasure `details.enc-cache`; empty
  `.empty`/`.hint`.
- **Map palette exception.** The canvas keeps `--map-paper` `#f4efe3`, pastel
  fills and vector glyphs in both themes; the theme changes the interface
  around the map only. PNG export uses `MAP_PALETTE`, not CSS variables.
- **Map canvas.** `.canvas-container` has an explicit height;
  `onMapShown()` waits for `requestAnimationFrame` before `resizeCanvas()`,
  because the shell width changes between tabs. Do not add a width transition
  to `.app-shell`: it made the canvas keep an intermediate width.
- **Line tools.** `mapFeatures[].points` are `[x, y]` pairs (drawing,
  `distToSeg`, hit-testing all read pairs). `eraseFeatureAt` takes the same
  pair form. This was broken before iteration I; do not reintroduce objects
  in `points`.

## Rule sources — two, by purpose

- **Map and settlements** ("Броски по таблице", "Генератор карты"):
  `DaD.md` is authoritative; never invent biome or settlement rules beyond it.
  Hex-internal placement is a separate presentation aid: the CoZ section
  «Детали гекса» (`CoZ_книга.md` lines 831–873, source outside this repo)
  supplies the edge + d6-sixths procedure; the continuous 1/6-grid (≈1.7 km
  fine hexes) is a presentation aid. It does not
  add terrain or population rules.
- **Travel, encounters and treasure** ("Генератор встреч"): normative for the
  migration is *«Поиски Славы и Удачи» 3.3.16* (11.12.2026) — Appendix I
  (inhabitants and encounter tables), Appendix III (treasure),
  «Исследование Дикой Местности», «Встречи». The Markdown source lives
  **outside** this repo at
  `Документы/Roleplay/lordsinexile/Поиски_Славы_и_Удачи_3.3.16.md`; do not
  commit the book or its exports here. The audit/migration prompts are
  `~/Загрузки/ПсИУ_Гекскроул_Миграция_3.3.16_Промты.md` (also outside the repo).
  Since II.6a the public «Встречи», «Логова» and «Сокровища» tabs run on
  3.3.16. The DaD «Гекс» and «Карта» tabs are a separate rule source and are
  not part of that engine; do not describe map output as 3.3.16.
- The encounter tab includes a compact travel block for random directions and getting lost.
- Do not derive encounter rules from `DaD.md`, and do not derive map rules from
  either ПсИУ book. The old "all rules from DaD.md" instruction is obsolete.

## PSIU 3.3.16 release candidate — II.6c

- Continue `migration/psiu-3.3.16`; I–II.6c are complete. Do not repeat the
  migration or edit main directly. Latest main was incorporated without code
  conflicts. Author acceptance and merge are separate from RC validation.
- Exactly five script blocks: early theme, `psiu316-rules`,
  `psiu316-campaign`, DaD map/history, `psiu316-ui`. Edition 2.0 tables,
  generators, handlers and dynamic markup were removed in commit `9159a87`.
  Never restore their probability distributions or use DaD for PSIU encounters.
- `PSIU316` is the pure normative engine. Public handlers call encounters,
  travel, navigation, detection, reinforcements, lairs, treasures/hoards and
  dragons. `stats-ready` / `procedures-ready` never imply complete simulation
  of every bestiary article; consult the coverage matrix and release report.
- `PSIUCampaign` owns schema V1, `psiu316CampaignV1`, typed entity roots,
  `$entity` links, stable item/instance IDs and actual changes in play.
  Population belongs to group; structure and Rune facts to lair; loot to
  treasure. Historical encounters are distinct from present inhabitants.
- Map identity scopes object IDs. Deleting a marker does not delete residents,
  treasures or artifacts. V2/V3/V4 import and the existing 10-km geometry stay
  compatible. Theme and hex history have separate storage keys.
- Saves use pending/backup/recovery; report storage errors and preserve export.
  `read().token` / `storageToken()` / `write(storage,campaign,expected)` prevent
  a stale tab from overwriting primary or pending data. Revisions are scoped
  to campaign ID: a previous campaign's high revision backup cannot replace
  a newly imported campaign. Do not introduce cloud collaboration or another schema.
- `hoards.profiles.prepare/complete` resume aggregate quantities through the
  existing lazy hoard. `profileResolution` preserves sources, applicable
  population, presence checks, completed quantities, separate quantity/value
  multipliers and pending decisions. Inputs are aggregate amounts BEFORE
  the explicit quantity multiplier. Range bounds scale by qualifying population.
- Completing a profile appends only its delta to the canonical treasure owner.
  Preserve remaining coins, historical items, dispositions, IDs and lazy slots.
  Old `unexpanded` saves require explicit reconciliation; never reconstruct
  historical rolls. Troll communal quantities are 100–600 gold, 1–100 gems,
  1–10 other treasures, chosen by the Referee without invented dice.
- Ordinary dwarves receive one gem on 1 at d6. Goblin lair multipliers change
  quantity; dwarf and troll item multipliers change valuation. New value plans
  use compact slot ranges; legacy `campaignValueMultipliers` arrays still work.
- Artifact availability comes only from `artifactAdapter` / `rng.artifacts`.
  Reserve during generation, share one reservation across the UI transaction,
  and roll back failed actions. Destroyed/unavailable unique instances stay
  occupied. Two Cups have separate physical IDs. No WeakSet identity or
  register-by-traversal reconstruction from encounter history.
- Actual loss/departure/return uses campaign population changes, not initial
  generation correction. Preserve rooms, tunnels, Rune facts and treasure.
- Bilateral detection uses two `detection.independentChecks` through
  `input.detection.checks`; each has its own observers and passive-search −2.
  Tengu and goblin reinforcement counts have public completion controls;
  completing them preserves arrival/gathering facts. Additional groups append.
- Rendering, restoration, serialization, themes, tab changes and valuation
  consume no gameplay RNG. Explicit generation/continuation creates the roll
  source; invalid treasure input cannot mutate data or consume RNG.
- Lemma MCP was unavailable; committed documentation is the durable handoff.
  Do not claim memories were updated.

## Map gotchas

- UI text is Russian; generated settlement and castle names use the Russian
  two-part toponym generator (adjective + noun); encounter names follow the Russian 3.3.16 nomenclature.
- **Hex scale is a deliberate house rule: 10 km edge-to-edge**, not the
  book's 5 miles. `PSIU316.navigation.withinHex` rolls d6 sixths of the 10 km hex from the
  chosen edge and 6 means the opposite edge (10 km); this is correct and must
  not be "fixed" to `6 = 0`. The map tab's «Добавить» checkbox
  «Определить внутри гекса» uses the same rule. The UI and Markdown export
  state `1 гекс = 10 км`.
- The map tab is a paper/pastel drawing: warm paper, ink outlines, vector
  terrain symbols (trees, hill arcs, peaks, swamp, canyon, waves), no emoji.
  Settlement type and fortification are separate vector glyphs; a castle/keep/
  wall badge no longer replaces the settlement icon. The legend is generated
  from the same glyph functions and sits under the map at full width.
- Map size is 5×5 minimum and default, up to 50×50. The canvas is a viewport
  with zoom (about 20–600 %), pan, and fit; `view = {zoom, panX, panY}` and
  `mapPointFromEvent` convert screen to map coordinates. Click, draw, and drag
  all use map coordinates.
- The map has two layers: 5×5 parent 10-km hexes and a continuous grid of
  1/6-parent (≈1.67 km) hexes (904 cells for the default 5×5; 88 100 for
  50×50). Parent boundaries are smooth regular hexes drawn over the fine grid;
  a fine cell belongs to the parent whose centre contains it, so a parent gets
  about 34–38 cells (36–38 is typical), not exactly 37. Fine cells inherit the
  parent terrain.
- Detail mode (default for 5×5) draws the fine grid, one small terrain symbol
  per fine cell, thick parent boundaries and global `q.r` numbers (for the
  selected parent, or for all cells when the zoom makes them readable). Parent
  mode draws parent fills/symbols/numbers. Fine symbols are hidden when a cell
  is under ~12 px; the fine view starts at zoom 0.8.
- Manual subhex terrain is an annotation, not generation: the brush overrides a
  fine cell's fill/symbol or erases back to the parent terrain. It does not
  change parent terrain, population, settlements or encounter rules. Overrides
  are keyed by `q.r` and listed separately in the Markdown export.
- Objects live on fine cells (`q`, `r`, plus optional `ox`/`oy` free offset
  inside the cell); parent objects aggregate all of them. Detail-mode drags snap
  to fine-cell centres unless Shift is held. «Добавить» places at the selected
  fine cell; with «Определить внутри гекса» checked it rolls edge + sixths of
  the 10 km hex and snaps to the nearest fine cell; 6 sixths remains the
  opposite edge (10 km).
- Map state v4 (`dadMapStateV4`) stores parent terrain, objects with `q`/`r`
  and `km`, painted subhex overrides, lines and detail/snap flags. A v3 state
  migrates once (`miles` × 10/6 → `km`, q/r and overrides preserved); a v2
  state also moves each object to the nearest fine cell. PNG export uses fine
  mode in detail mode for maps up to 20×20 (the 5×5 default) and parent mode
  otherwise; fine numbers appear only for the selected parent. Markdown includes
  all positions and painted cells.
- `generateSettlement` returns `type` (`farm`/`hamlet`/`village`/`city`/
  `cityLarge`) and `fort`, not an emoji. The roll log uses the population text
  and a `[замок]`/`[твердыня]`/`[стена]` suffix; do not restore `settlement.icon`.
- `DaD.md` lines ~310–1007 hold the map pipeline: STEP 1 physiographics (biome
  d6, terrain d10, elevation d12), STEP 2 population (settlement table d6).
  The STEP 3 encounter pipeline in `DaD.md` is no longer used by the tool.
- Non-rulebook presentation features (not in `DaD.md`, don't treat as rules):
  the Russian two-part settlement-name generator (cities + castles), the manual
  river/road drawing tools, the hex numbering scheme (`%02d%02d` column+row),
  the continuous fine grid, manual subhex terrain, object drag-and-drop, and
  the PNG/MD/JSON export buttons.
- Settlement ranges (e.g. "4–40 hamlets") are sub-rolled to concrete numbers
  via dice (4–40 → 4d10, 20–80 farmsteads → 2d4×10, 2–10 villages → 2d5,
  10–60 farmsteads → 1d6×10, city populations → 1dN×1000), mirroring the lair
  size convention. "Keep" is rendered as "Твердыня" — a short tower/fortified
  structure housing town militia, armory and jail (`DaD.md:484`), distinct from
  "Замок" — a castle with retainers.
- Terrain generation must NOT invent biome rules beyond the book. Arctic
  (biome 6) has no STEP 2 population rule in `DaD.md`, so it is left
  unpopulated. The Ocean variant of biome 1 has no separate sea table in the
  book — it reuses the Arid d10 terrain (Hills / Hills and Canyons / Open
  Country / Deep Canyon) with islands on a water roll of 1; non-island hexes
  are drawn as water with wave strokes, islands as pastel land blobs.
- Elevated hexes are filled with the elevation-tier pastel
  (hills/mountains/tall mountains/grand peaks); the peak/hill glyphs are ink
  outlines, not solid fills. Settlements are placed on a fine cell using the
  edge + d6-sixths procedure rather than always at the parent center.
- Roads run from settlements of 500+ people and from trade or industry sites.
  Rivers have a source and a mouth.

## No build / how to verify

Run the four required commands from README. Current baseline: 548 normative
checks (the original 525 plus 23 II.6c), 34 adapter checks, 33 public UI and
37 campaign browser workflows. Retain the independent book-transcribed
fixtures. `fixtures/campaign-ii6b.json` is a synthetic compatibility snapshot
created using the original II.6b API; never regenerate it from new code.

Browser runners support `PLAYWRIGHT_PATH` / `CHROMIUM_PATH`; SKIP is not pass.
Validate all five script bodies with `new Function`. Run `git diff --check`.
For map changes, compare seeded DaD results and exercise fine geometry,
line tools, object movement, V2/V3/V4, PNG/Markdown/JSON and 50×50 maps.
Final coverage, actual environment and performance observations are in
`docs/RELEASE_REPORT_3.3.16.md` and `docs/TEST_REPORT.md`.

## OCR gotchas — grep/parse carefully

The `DaD.md` text was extracted from a PDF and breaks naive `grep`, regex, and
heading parsing:

- Curly/smart quotes and dashes are used throughout (‘ ’ ― ‖), not ASCII.
- Bare page-number lines (`1`…`98`) and `---` page separators are interleaved
  in the body — strip them before parsing.
- Logical headings are split across multiple lines/`###` markers, e.g.
  `### CHANCE ### OF ### ADVENTURE ### WHEN` followed by `### RESTING`.
- Heading levels are inconsistent (mixed `##` and `###`), not a clean tree.
- OCR misspellings: `Apendix` (Appendix IV), `PHYSIOGRAHICS`, `Effects 0f Lost
  Limbs` (zero instead of letter o).
- Tables are flattened to plain text (e.g. character-sheet fields, Appendix X
  combat-matrix steps).

## Licensing

Derivative works distributed for free must carry the "Unofficial unlicensed
product designed for use with Dragons at Dawn…" statement; commercial
derivatives require Southerwood Publishing approval (see `DaD.md` lines 23–40).
Preserve the Dragons at Dawn statement in the Markdown export. The CoZ
«Детали гекса» procedure is implemented as a referee placement aid only; no
CoZ text is embedded in the HTML.
