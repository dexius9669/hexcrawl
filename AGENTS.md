# AGENTS.md

## What this repo is

No build, test, lint, typecheck, or git hooks. Files:

- `DaD.md` — full OCR'd text of *"Dragons at Dawn: Supplement I — Twilight"*
  (Daniel Hugh Boggs, 2011), ~7,555 lines. Source of truth **for map and
  settlement generation only** (see "Rule sources" below).
- `DaD_Hexcrawl.html` — a single-file, dependency-free generator (open directly
  in a browser). Five tabs: "Броски по таблице" (single-hex roll log),
  "Генератор карты" (map), "Генератор встреч" (wilderness encounters and a
  compact travel block for direction / getting lost), "Логова", "Сокровища".
- `index.html` — redirect to `DaD_Hexcrawl.html`. The book references both the
  redirect and the HTML file name directly; keep both paths working.
- `progress.md` — status log; record durable state there.

## Rule sources — two, by purpose

- **Map and settlements** ("Броски по таблице", "Генератор карты"):
  `DaD.md` is authoritative; never invent biome or settlement rules beyond it.
  Hex-internal placement is a separate presentation aid: the CoZ section
  «Детали гекса» (`CoZ_книга.md` lines 831–873, source outside this repo)
  supplies the edge + d6-sixths procedure; the continuous 1/6-grid (≈1.7 km
  fine hexes) is a presentation aid. It does not
  add terrain or population rules.
- **Travel, encounters and treasure** ("Генератор встреч"): the book
  *«Поиски Славы и Удачи» 2.0* — Appendix II (inhabitants and encounter tables,
  pp. 38–63), Appendix IV (treasure, pp. 118–124), "Исследование Дикой
  Местности" (pp. 35–36), threat table (p. 27). The source ODT lives **outside**
  this repo, in the book working folder
  `Документы/DnD_Materials/Рулбуки/seekingfamenfortune/Поиски Славы и Удачи_2.0.odt`;
  do not commit the book or its exports here. The migration plan
  «Гекскроул — анализ перехода на правила 2.0.md» (same folder) holds the
  control examples and acceptance criteria.
- The encounter tab includes a compact travel block for random directions and getting lost.
- Do not derive encounter rules from `DaD.md`, and do not derive map rules from
  the 2.0 book. The old "all rules from DaD.md" instruction is obsolete.

## Where the encounter rules live in the HTML

Hardcoded JS data tables (names Russian, matching the 2.0 book):

- `ENC2_COLS` / `ENC2_TABLES` — 11 terrain columns × sums 2–12 (121 cells,
  weights 1,2,3,4,5,6,5,4,3,2,1 of 36). Cell kinds: `one`, `pair` (d6 1–3/4–6),
  `d6` (stated ranges), `cond` (referee choice), `sub`
  (conditional replacement on d6 4–6).
- `BESTIARY2` — per-article cards: wounds, attacks, morale, threat tier
  (`wt`), number rules (`num`), lair text, treasure basis (`tr`). Rules prose
  is not stored: the card shows generated facts only.
  `ENC2_ALIAS` maps cell names
  to articles/variants. `THREAT2` — general threat table (p. 27) fallback.
  `RANGE2_DICE` — author's clean-dice map for article ranges; `d3_2`,
  `rollDiceExpr2`, `fmtRoll2` — dice helpers (d3 = ceil(d6/2)).
- `HUMAN2`, `RETINUE2_CALLING`, `RETINUE2_SCALE` — human parties (pp. 57–59).
- `DRAGON2_AGES` and friends — dragon generation (pp. 39–40); `genDragon2` is
  the single calculation shared by table hits and the manual "Создать дракона"
  entry.
- `TRAVEL2` / `PASS2` — daily movement and encounter thresholds (pp. 35–36).
- Treasure (Appendix IV): `CACHE2` (6×6 cache table), `GEM2_TYPES`,
  `THING2_TABLE` / `THING2_BASE` / `BARREL2`, `MAGIC2_CATS`, `INCOME2`,
  `BUYERS2`.

Flow: `enc2Run` → `resolveCell2` → `inhabitantInfo2` → `enc2Finalize`
(`numPrefill2`, immediate "Численность" step) → `enc2Continue` (`leaders2`,
treasure basis, `ledger2`).
Pure calculation functions (`parseCache2`, `cacheCoins2`, `rollCache2`,
`rollGem2`, `rollThing2`, `rollDragonHoard2`, `skolaHoard2`, `humanMoney2`,
`humanMagic2`, `saleBronze2`, `ledger2`, `genDragon2`, `travelSpeed2`) are kept
separate from rendering so they can be tested with forced dice.

## Encounter gotchas (2.0)

- The merged cell "Побережье / Реки и озёра, 7" must stay identical in both
  columns; an empty river result is a bug.
- Single-face d6 ranges are written `[n, n]`, not `[n]`.
- Encounter count is computed and shown **immediately** by "Определить
  встречу" (a "Численность" step with its source); the step-2 field remains for
  referee correction (marked; leaders and treasure use the corrected value).
  After a successful "Определить логово и добычу" the step-1 copy is removed, so
  the log states the number once. Two outcomes: (1) the article states a
  number explicitly (fixed, article dice, or an article range) → take it from
  the article; (2) no explicit number → the threat table (p. 27), wilderness
  column, by the article's wounds. Narrative-singular prose is NOT an explicit number:
  crocodile, gorgon, leshy, cyclops, anakim, baku, etc. use the
  threat table. Keep 1 only for explicit solitary clauses ("бродит один",
  "встречаются поодиночке", …); hydra 1, ghoul 1 outside lair / 20–120 in lair,
  nereid 1, spring nymphs d3, cargo mule threat. Conditional outcomes (trau
  1/2/3, svartalf ambush 4 per traveller) stay referee
  choice/input. Human parties are unchanged (choice by situation / retinue
  scale). The separate "2d6 sum → threat" table on p. 27 is a **dungeon**
  template, not wilderness.
- Author-mandated clean dice for ranges (`RANGE2_DICE`): 20–400 = 2d20×10,
  10–200 = 1d20×10, 10–60 = d6×10, 3–30 = 3d10, 2–20 = 2d10, 2–12 = 2d6,
  1–20 = d20, 1–10 = d10, 1–6 = d6, 1–4 = d4; d3 = ceil(d6/2) everywhere
  (`d3_2()`), including the thing-table row and dragon-hoard gems. The dice are
  the rolling mechanism, not the output: the encounter tab shows the result and
  its source (article, range, table), never the faces.
- Dwarves, trolls, faeries and elves use their own 2d6 party tables. An explicit
  oryx or wingless lindwurm result fixes that form; swamp 6 is always goblins.
- Inline lairs take the population from the encounter and must not repeat the
  "Броски населения и спутников" block or roll their own treasure check (dryad,
  nymph, sphinx); the encounter's "Добыча" step is the single treasure source.
  The "Логова" tab keeps the full roll log. Correcting the number does not
  recompute dependent composition yet.
- Imported AiF bestiary prices use the silver standard: AiF gold amounts are
  expressed in silver, AiF silver amounts in bronze. Creature hoards and their
  ledger entries use the same units. Keep the book’s Appendix IV cache as written.
- Dragons: one age roll (2d6) drives wounds, attacks, cone and hoard multiplier
  (×1/×3/×6). Sko'la has fixed stats and a fixed hoard; Gorynych's head count is
  a referee input; lun/lindwurm follow their article clauses. Never roll a
  random variety on top of a named creature. The lair visit state (returns /
  sleeps / awake) is rolled only on demand, not at preparation.
- Cache: the first d6 is the **column**, the second the **row**; a six counts
  as zero **for coins only**; silver and bronze multiply the product by 30;
  "2Б"/"2С" double their metal. "Ещё 2"/"Ещё 3" spawn independent child caches;
  a repeated "Ещё" in a child means a looted cache; at most three additional
  caches per original roll. Keep both letters of mixed cells and the child
  history visible. Zero coins do not cancel non-coin results.
- Ledger: whole bronze (1 gold = 100 silver = 10 000 bronze); appraisal of
  items is separate from coins; unpriced items show a count and a note. Sale
  (½ / ¾ / full) floors to whole bronze; changing the buyer or re-expanding
  results must not reroll the treasure.
- City and open ocean have no Appendix II column — the encounter is entered
  manually. For an ambiguous hex (canyon, open water, forest density) the
  referee picks the inhabitant column and the day's passability; the tab works
  without a map. A road removes movement slowdown only, not the encounter
  threshold.
- The old procedures (discovery/evasion percentages, surprise, presence
  40–60%, letter treasures A–I, personal pocket change, `LAIR_TYPES`,
  `RESTING`) were removed from the encounter tab by the migration plan, which
  defers them to separate consideration. Do not restore them without a new
  task.

## Map gotchas

- UI text is Russian; generated settlement and castle names use the Russian
  two-part toponym generator (adjective + noun); encounter names are Russian
  (2.0 book).
- **Hex scale is a deliberate house rule: 10 km edge-to-edge**, not the
  book's 5 miles. `lairPlaceHandler` rolls 1d6 sixths of the 10 km hex from the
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

No test suite; the JS is inline in `DaD_Hexcrawl.html`. Sanity-check by extracting the
`<script>` body and running `new Function(js)` under Node (optionally with a
stub DOM), e.g.:
`node -e 'const h=require("fs").readFileSync("DaD_Hexcrawl.html","utf8");new Function(h.match(/<script>([\s\S]*?)<\/script>/)[1]);'`

For logic checks, run the extracted script in a Node `vm` context with a stub
`document`/canvas, then override the global `roll(n)` with a queue of forced
faces; the pure treasure/dragon/travel functions can also be enumerated
exhaustively (the migration plan's averages: 104.514 bronze, 123.426 silver,
1.493 gold, 0.697 gems, 0.066 things, 0.033 magic per original cache roll with
one level of additional caches). Keep such test scripts out of the repo.

For the map, `bootMap()` can be called in the same stub context to exercise
generation, fine-grid geometry, drag helpers, JSON round-trip and exports. Compare
`genTerrain`/`generateSettlement` against the previous revision with the same
forced `roll` queue to prove the generation rules did not change; use
Playwright/Firefox screenshots for the canvas itself (5×5, detail grid, zoom,
drag, book placement, ocean/arctic, mobile).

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
