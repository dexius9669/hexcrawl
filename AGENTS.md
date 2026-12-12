# AGENTS.md

## What this repo is

No build, test, lint, typecheck, or git hooks. Files:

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
  The public UI still runs the legacy 2.0 engine until the migration is
  integrated (II.1–II.5 are in the inert core; UI integration is II.6); do not
  describe mixed output as 3.3.16.
- The encounter tab includes a compact travel block for random directions and getting lost.
- Do not derive encounter rules from `DaD.md`, and do not derive map rules from
  either ПсИУ book. The old "all rules from DaD.md" instruction is obsolete.

## Миграция 3.3.16 (в работе)

- Ветка миграции — `migration/psiu-3.3.16`, создана от визуальной ветки
  `refactor/iteration-01-visual-system` (`af1ebae`). Визуальная итерация I
  уже слита в `main` через merge `a60cdec`; сама миграция в `main` не слита,
  публичный интерфейс продолжает работать на старом движке 2.0.
- Новое нормативное ядро — отдельный блок
  `<script id="psiu316-rules">` перед основным скриптом. Он объявляет
  `var PSIU316` и **не подключён** к вкладкам. Не вызывайте его из публичных
  обработчиков, пока интеграция II.6 не готова; не удаляйте старый движок
  раньше времени.
- `PSIU316` содержит: `table`/`cell` (121 ячейка 3.3.16), `registry`
  (114 записей Приложения I), `resolveCell`/`rollEncounter` (контекст и
  равновероятный выбор), `population` (`fixed`/`dice`/`range`/`unknown`/
  `complex`), `createRollSource` (к6, к3, 2к6, 1–10 по книге),
  `formulas` (85 формул Приложения II с режимами и множителями),
  `humans` (карточка человека, солдаты, разбойники, мирные жители,
  Заклинатель, «Что при человеке», карточки групп),
  `treasures` (тайники, монеты, камни, украшения, прочие сокровища,
  мечи, доспехи, амулеты, талисманы, артефакты, продажа и Нагрузка),
  `hoards` (общий клад, интересы, джинн/анаким/ифрит/нага/гуль),
  `dragons` (возраст/величина, облик, характер, магия, дыхание, логово,
  потомство, клад), `bestiary` (матрица 114 статей и частные процедуры
  II.4a), `fae` (20 Песен и 20 Рун, народные репертуары, составы отрядов,
  население, свет/железо/отношения, постоянные и охранные Руны),
  `lairs` (114 классификаций, обнаружение, население и распределение
  охраны, пещерные комплексы, заряженные узоры, добыча),
  `travel` (7 способов, дроби, ограничения, дороги, загнанные лошади),
  `navigation` (потеря пути и направления), `detection` (пороги, поправки,
  эквиваленты), `encounters` (ежедневная проверка, выбор статьи, генерация,
  действия, расположение, внезапность, реакция, единый процесс),
  `reinforcements` и `pursuit`.
- Правила миграции: диапазон численности — ориентир Рефери, а не бросок;
  отсутствие числа — решение Рефери; `THREAT2`/`RANGE2_DICE` не входят в
  новую цепочку; известная местная встреча приоритетнее случайной; ночные
  варианты требуют явного `time:'night'`; недостающий контекст возвращает
  `needs-context`, а не угадывается. Смешанный состав отряда — целочисленный
  выбор Рефери в допустимом промежутке, не случайное распределение.
  Конкретные формулы Заклинателя не выбираются случайно: генератор отдаёт
  отфильтрованные списки кандидатов. Составы народов фэйри используют
  `fae.parties.start` (броски) и `fae.parties.finish` (решения Рефери без
  повторных бросков); один и тот же список частей служит встречам и
  населению логова II.4c. Логово не создаёт второе население или второй
  сбор добычи, если они уже пришли из встречи.
- Документы: `docs/RULES_MAPPING_3.3.16.md` (статус по областям),
  `docs/MIGRATION_REPORT.md`, `docs/RULES_QUESTIONS.md`,
  `docs/FORMULAS_3.3.16.md` (каталог 85 формул),
  `docs/TEST_REPORT.md` (разделы II.1–II.5),
  `docs/BESTIARY_MAPPING_3.3.16.md`, `docs/FAE_MAGIC_3.3.16.md`,
  `docs/LAIRS_3.3.16.md`, `docs/ENCOUNTERS_3.3.16.md`
  (путешествие, процесс встречи, пауза/продолжение, обнаружение,
  подкрепления и погоня).
  Нормативные тесты: `node tests/rules316/run-all.js` — 36 проверок II.1,
  45 II.2, 45 II.3a, 23 II.3b, 46 II.4a, 96 II.4b, 74 II.4c и 151 II.5,
  всего 516 (каталог формул, 7×11 составов, оружие/доспехи/щиты, мирные
  жители, «Что при человеке», Заклинатель, тайники, сокровища, артефакты,
  общий клад, вирмы, матрица 114 статей, частные процедуры бестиария,
  40 Песен и Рун, народы фэйри и составы, логова и распределение охраны,
  путешествие, обнаружение, подкрепления и погоня).
- Реестр 3.3.16 и матрица II.4a покрывают основные характеристики всех 114
  статей; II.4b добавляет народы фэйри, их магию и составы; II.4c —
  логова, распределение охраны, заряженные узоры и добычу. Не выдавайте
  `stats-ready` или `procedures-ready` за полную реализацию статьи.
- Логова II.4c не строят геометрическую карту подземелья. Уровни,
  помещения, входы и вместимость — структурное описание; точные размеры,
  распределение боковых входов по уровням и приоритет нехватки стражи
  остаются решениями Рефери. Гоблинский король по-прежнему вне `total`
  (`includedInTotal: false`); не переносите его в общую сумму без
  авторского ответа.
- `lairs.magic` учитывает назначенную стоимость заряженных узоров и
  постоянных фокусов, но не накопленное Напряжение. Срабатывание
  освобождает стоимость; возобновление даёт 1 Напряжение и занимает
  полную назначенную стоимость. Владыка троллей может возобновлять
  Ловушки и Мираж своего логова, но не создавать новые Руны без знания.
- II.5 (ветка `migration/psiu-3.3.16`): `travel` — 7 способов, дробные
  гексы, дорога снимает только ограничение движения и не меняет класс
  встречи; `navigation` — потеря 1–2/1–3, пять иных направлений, тайное
  `referee.actualDirection`; `detection` — порог по скрывающимся, поправка
  по ищущим, натуральные 12 успешны, итог не обрезается; `encounters` —
  единое сериализуемое состояние, `start`/`advance`/`correct`, таблица
  3.3.16 с `resolveCell` resume; `reinforcements` — общий механизм и
  дварфы/тэнгу/гоблины/эльфы/резервы логова; `pursuit` — события, одна
  проверка после потери из виду, 10 минут, укрытия.
- Инварианты II.5: завершённые броски не повторяются; чтение и `correct`
  не потребляют RNG; неверный ввод не портит состояние; `needs-context`
  сохраняет 2к6 и внутренние к6; население не бросается дважды; логово
  получает `parts` встречи; необязательная добыча — только по запросу.
  Вечер не считается ночью сам по себе. Точные границы утра/дня/вечера
  книгой не заданы — используется `periodTerrain` или сегмент маршрута.
- II.6 (не начата) — только интеграция с UI, картой и сохранением. Не
  вызывайте `PSIU316.encounters` из публичных обработчиков до неё.

## Where the encounter rules live in the HTML

Legacy 2.0 engine (public until integration):

- `ENC2_COLS` / `ENC2_TABLES` — 11 terrain columns × sums 2–12 (121 cells,
  weights 1,2,3,4,5,6,5,4,3,2,1 of 36). Cell kinds: `one`, `pair` (d6 1–3/4–6),
  `d6` (stated ranges), `cond` (referee choice), `sub`
  (conditional replacement on d6 4–6). The 3.3.16 replacement lives in
  `PSIU316.table`; do not edit the legacy table to "fix" 3.3.16 values.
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

The 3.3.16 foundation has committed normative test runners (no build step):

`node tests/rules316/run-all.js`

`run-rules316.js` extracts `<script id="psiu316-rules">` from
`DaD_Hexcrawl.html`, compares all 121 encounter cells against
`tests/rules316/encounter-matrix.js`, and checks context selection, population
models, dice sources and the creature registry. `run-humans316.js` checks the
85-formula catalog, soldier composition/weapons/armor/shields, civilians,
«Что при человеке» and the spellcaster. `run-lairs316.js` checks the 114
lair classifications, population conservation, cave complexes, guard Rune
capacity/recharge, treasure reuse and JSON resume. `run-encounters316.js`
checks the seven travel methods, fractional movement, navigation, all three
encounter probability classes, resumable table context, activity, detection
brackets, surprise/reaction, placement, reinforcements, pursuit and the
end-to-end workflows. The fixtures are transcribed from the book; regenerate
them only from the book, never from the application data.

No other test suite; the rest of the JS is inline in `DaD_Hexcrawl.html`.
Sanity-check syntax by extracting each `<script>` body and running
`new Function(js)` under Node:
`node -e 'const h=require("fs").readFileSync("DaD_Hexcrawl.html","utf8");[...h.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].forEach(x=>new Function(x[1]));console.log("JS OK")'`

For logic checks, run the extracted script in a Node `vm` context with a stub
`document`/canvas, then override the global `roll(n)` with a queue of forced
faces; the pure treasure/dragon/travel functions can also be enumerated
exhaustively (the legacy 2.0 averages: 104.514 bronze, 123.426 silver,
1.493 gold, 0.697 gems, 0.066 things, 0.033 magic per original cache roll with
one level of additional caches). Keep ad-hoc test scripts out of the repo; the
`tests/rules316/` fixture and runner are the exception, because they are the
normative acceptance artifact.

For the map, `bootMap()` can be called in the same stub context to exercise
generation, fine-grid geometry, drag helpers, JSON round-trip and exports. Compare
`genTerrain`/`generateSettlement` against the previous revision with the same
forced `roll` queue to prove the generation rules did not change; use
Playwright/Firefox screenshots for the canvas itself (5×5, detail grid, zoom,
drag, book placement, ocean/arctic, mobile).

Browser verification (used in iteration I, results in `docs/TEST_REPORT.md`):

- Chromium from `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`
  with Playwright installed in `fame-fortune_charsheet/node_modules`.
- Open `file:///…/DaD_Hexcrawl.html`, collect `pageerror`/`console.error`.
- Seeded parity: set an LCG over `Math.random`, call the pure functions in the
  old (`git show main:DaD_Hexcrawl.html`) and new file, compare JSON.
- Screenshots for `docs/screenshots/` are 1440×1000; the matrix checks
  320/390/768/1024/1440/1920 px in both themes, comparing
  `scrollWidth` with `innerWidth`.
- A system Firefox headless screenshot is a rendering smoke test only; it does
  not collect console errors.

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
