# Hexcrawl
Процесс поставки: .sdlc/AGENTS.md
Open index.html or DaD_Hexcrawl.html directly. No build, server or runtime dependencies.
The page loads js/psiu316-rules.js as a classic script: keep js/ next to the HTML;
ES modules are forbidden (file:// CORS).
Use ai/<id>-hexcrawl for changes (SDLC v4; see .sdlc/AGENTS.md).
Keep the XVIII source outside the tree. Never write
legacy map or campaign keys. Only map and theme persist. Preserve the II.6b fixture.
Keep RNG out of rendering and storage. Validate script syntax and git diff --check.

Run both checks from the repository root. The logic runner also checks syntax.
- `node tests/rules316/run-all.js`
- `node tests/ui.js` with Playwright and Chromium (PLAYWRIGHT_PATH, CHROMIUM_PATH).

Retain the six task tabs and offline entry points. Keep the 3.3.22 XVIII
procedures separate from Dragons at Dawn map tables. Use an explicit Referee
choice for missing rules. Keep the legacy recovery and archive instructions
in README.md. Preserve fonts, notices and the battle_terrain_gen attribution.
Do not add campaign tracking, a calendar, a server or a build step.

## Visual system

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
- **Shell.** `.app-shell[data-screen="…"]` sets the working width: `roll` /
  `encounter` / `lair` / `treasure` = 1132 px, `path` = 832 px, `map` = full width.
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

## Map gotchas

- UI text is Russian; generated settlement and castle names use the Russian
  two-part toponym generator (adjective + noun); encounter names follow the Russian XVIII nomenclature.
- **Hex scale is 10 km edge-to-edge**. `PSIU316.navigation.withinHex` rolls d6 sixths of the 10 km hex from the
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
- Map state v4 (`psiu:map:XVIII`) stores parent terrain, objects with `q`/`r`
  and `km`, painted subhex overrides, lines and detail/snap flags. A v3 state
  migrates once (`miles` × 10/6 → `km`, q/r and overrides preserved); a v2
  state also moves each object to the nearest fine cell. PNG export uses fine
  mode in detail mode for maps up to 20×20 (the 5×5 default) and parent mode
  otherwise; fine numbers appear only for the selected parent. Markdown includes
  all positions and painted cells.
- `generateSettlement` returns `type` (`farm`/`hamlet`/`village`/`city`/
  `cityLarge`) and `fort`, not an emoji. The roll log uses the population text
  and a `[замок]`/`[твердыня]`/`[стена]` suffix; do not restore `settlement.icon`.
- Keep the Dragons at Dawn physiography and population tables for hexes.
  The Referee draws roads, bridges, fords, trails and navigation limits.
  The 1 km battlefield has its own grid and marks. Do not mix it with map cells.
- Settlement ranges (e.g. "4–40 hamlets") are sub-rolled to concrete numbers
  via dice (4–40 → 4d10, 20–80 farmsteads → 2d4×10, 2–10 villages → 2d5,
  10–60 farmsteads → 1d6×10, city populations → 1dN×1000), mirroring the lair
  size convention. "Keep" is rendered as "Твердыня" — a short tower/fortified
  structure housing town militia, armory and jail, distinct from
  "Замок" — a castle with retainers.
- Terrain generation must NOT invent biome rules beyond the book. Arctic
  (biome 6) has no STEP 2 population rule, so it is left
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

## Licensing

Derivative works distributed for free must carry the "Unofficial unlicensed
product designed for use with Dragons at Dawn…" statement; commercial
derivatives require Southerwood Publishing approval.
Preserve the Dragons at Dawn statement in the Markdown export. The CoZ
«Детали гекса» procedure is implemented as a referee placement aid only; no
CoZ text is embedded in the HTML.
