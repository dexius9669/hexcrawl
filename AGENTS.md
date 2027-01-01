# AGENTS.md

## What this repo is

No build, test, lint, typecheck, or git hooks. Files:

- `F&F_Hexcrawl.html` — a single-file, dependency-free generator (open directly
  in a browser). The tab bar is: «Гекс» (single-hex generation and history),
  «Карта» (map), «Встречи» (wilderness, settlements and their outskirts,
  plus collapsed travel tools), «Логова», «Сокровища». Internal tab ids remain `roll`, `map`,
  `encounter`, `lair`, `treasure`.
- `index.html` and the legacy `DaD_Hexcrawl.html` redirect to `F&F_Hexcrawl.html`.
  Keep direct links and bookmarks working.
- `progress.md` — status log; record durable state there.
- `README.md` — short public description of the app and the visual system.
- `docs/` — `VISUAL_AUDIT.md`, `DESIGN_SYSTEM.md`,
  `VISUAL_REDESIGN_REPORT.md`, `TEST_REPORT.md`,
  `FUTURE_RULES_MIGRATION.md`, `screenshots/` (before/after, Chromium 1440).

## Visual system (desktop, 10.4–10.8)

Use `docs/DESIGN_SYSTEM.md`. Reference: `fame-fortune_charsheet` at
`e6d267e`, especially `src/main.tsx` and the final book rules in
`src/ui/style.css`. Keep the generator standalone.

- **Colors.** Use the sheet's `--desk`, `--paper`, `--paper-2/3`, `--ink`,
  `--ink-2/3`, `--rule`, `--rule-light/strong`, `--control-border`.
  Reserve semantic colors for states. Primary buttons invert ink and paper.
  Use square corners, 40 px fields, 40/44 px buttons, 2 px focus outlines
  and dashed borders for disabled controls.
- **Themes.** Read `psiu:fame-fortune:theme` in the head before CSS.
  Default to `dark`. Only the text button `#themeToggle` saves a change.
  Keep `data-theme`, color scheme, theme-color and canvas synchronized.
- **Fonts.** Seven embedded WOFF2 subsets with SIL OFL 1.1 in the header.
  Noto Serif 400, 700 and 400 italic (Cyrillic and Latin) and Noto Sans
  Runic 400 for ᚠ. Game text including `.rline`, values, lists and table
  data is 18 px at 1.56. Use 13–15 px for auxiliary labels. Keep tabular
  numerals, 22 px section headings and long prose at most 842 px wide.
- **Shell.** Four text tabs use up to 1132 px. The map uses the full width.
  Keep the five tabs on one desktop row with a bold 2 px underline on
  the active tab. Preserve ArrowLeft/Right, Home/End, focus and skip link.
  `showTab()` controls `.active`, `aria-selected`, `tabindex`, `hidden`,
  `data-screen` and canvas resize. Keep the brand link local.
- **Components.** Use `button.action`, `button`/`.tool-btn`, `.text-button`,
  `.btn-clear`/`.danger`, `.controls` and `.check`. Keep native details and
  summary markers, `.facts`, `.enc-step`, `.enc-cache` and old history HTML.
- **Map colors.** Use the active paper and ink for canvas background, name
  labels and PNG scale. Keep terrain fills and vector glyphs recognizable
  across themes. Numbers use dark ink with a light outline on pastel
  terrain. Wait for embedded fonts before exporting and keep the fine
  grid clear of the footer. Theme changes only redraw the current view.
- **Map canvas.** `.canvas-container` has an explicit height;
  `onMapShown()` waits for `requestAnimationFrame` before `resizeCanvas()`,
  because the shell width changes between tabs. Do not add a width transition
  to `.app-shell`: it made the canvas keep an intermediate width.
- **Line tools.** `mapFeatures[].points` are `[x, y]` pairs (drawing,
  `distToSeg`, hit-testing all read pairs). `eraseFeatureAt` takes the same
  pair form. This was broken before iteration I; do not reintroduce objects
  in `points`.

## Development principle

Automate table rolls. The referee handles decisions, adjustments, consequences
and game state. Preserve the simple interface, update one section at a time
and agree on substantial UI changes with the author first.

## Rule sources by purpose

- **Map and settlement generation** ("Броски по таблице", "Генератор карты"):
  *Dragons at Dawn: Supplement I — Twilight* (Daniel Hugh Boggs, 2011).
  References to `DaD.md` below refer to an external OCR copy absent from
  this tree. Keep biome and settlement rules tied to that source.
  Hex-internal placement is a separate presentation aid: the CoZ section
  «Детали гекса» (`CoZ_книга.md` lines 831–873, source outside this repo)
  supplies the edge + d6-sixths procedure; the continuous 1/6-grid (≈1.7 km
  fine hexes) is a presentation aid. It does not
  add terrain or population rules.
- **Wilderness encounter tables and creature cards** — «Поиски Славы и Удачи» 3.3.24 XIX,
  Appendix I. The 11 terrain columns and the 86 creature profiles have migrated.
  Keep free names and optional counts. A generated dragon represents one wyrm.
  Use the encounter's actual composition when selecting statistics.
- **Creature numbers and nonhuman parties** — 3.3.24 XIX, Appendix I,
  «Таблицы случайных встреч в Дикой Местности» and the individual articles.
  Verify the title page. Use only explicit counts, dice and ranges. Leave
  missing numbers to the referee, even in singular prose. Never infer a
  count from wounds. Only the initial encounter is covered here.
- **Dragon profiles, lairs, pairing and hoards** — «Поиски Славы и Удачи» 3.3.24 XIX,
  Appendix I, «Драконы» → «Дракон (Вирм)», including «Возраст и величина»,
  «Облик», «Интересы», «Любовь», «Потомство», «Логово» and «Клад».
  Use Appendix III for individual finds. Verify the edition on the title page.
- **Human encounters** — «Поиски Славы и Удачи» 3.3.24 XIX, Appendix I,
  «Люди». Use the five articles, direct civilian names, wilderness occupations
  and «Воинский отряд» (city).
- **City and village encounters** — 3.3.24 XIX, «Исследование Поселений»
  and «Встречи» for reaction. Use Appendix I for «Воинский отряд»
  (the city row), «Заклинатель» and creature cards. Settlement generation
  on the map does not determine which districts are available.
- **Settlement outskirts** — 3.3.24 XIX, «Окрестности поселений» and
  «Исследование Дикой Местности» → «Ход». Keep the author's road ruling
  below. Use Appendix I for wilderness encounters and «Разбойники».
- **Personal property** — 3.3.24 XIX, Appendix III, «Что при человеке»,
  and Appendix I, «Люди» and «Заклинатель». Both tabs use `INCOME2` for
  one person. Roll 2d6 once for unknown standing. A custom income changes
  only the amount. Convert silver to whole bronze before multiplying by
  paid days. In `humanMoney2` all amounts are bronze. For carried cash,
  floor the product of monthly income and the roll divided by 30.
  In combined mode show total property, travel cash and the balance at
  home. Only carried cash enters ledger coins. Keep household property
  outside load and sale. Skip known items and the caster party’s repeat
  check even if all its 9+ rolls failed. Use a direct category roll on
  success and preserve artifact availability for detailed items.
- **Goblin and svartalf lairs** — «Поиски Славы и Удачи» 3.3.24 XIX,
  Appendix I, «Гоблин», «Багбир», «Чёрный эльф (свартальв)» and
  «Пещерные комплексы фэйри». Both tabs use the same population roll.
  Count the goblin king separately from the d6×30 goblins. Use caves
  in the mountains and underground. Elsewhere the referee chooses camp or cave.
- **Dwarf complexes** — «Поиски Славы и Удачи» 3.3.24 XIX, Appendix I,
  «Дварф» and «Пещерные комплексы фэйри». Guards (8–9) reveal the main
  entrance. Otherwise check once for an unknown entrance (1 on d6).
  Both tabs roll a tribe. Count the encountered guard once, as one of
  the tribe’s squads and part of the main post. Include the throne room
  in the upper level’s 21–30 rooms.
- **Troll complexes** — «Поиски Славы и Удачи» 3.3.24 XIX, Appendix I,
  «Тролль» and «Пещерные комплексы фэйри». Both tabs use `rollTrollRaid2`
  (1+d12 lords for the royal army). Count levels before assigning guards.
  Keep each tab’s remaining trolls and common hall visits in its own
  complex. Restore `room.visit` on redraw, including empty halls.
- **Dwarf and troll guard runes** — 3.3.24 XIX, Appendix I, «Пещерные
  комплексы фэйри» and «Тролль», Appendix II, «Независимость и пределы
  изготовления» and «Охранные узоры». The referee assigns keepers and
  targets and tracks charges.
- **Creature lair cards and linked encounters** — «Поиски Славы и Удачи»
  3.3.24 XIX, Appendix I, individual articles. The 20 choices cover places
  and the highland roc encounter. Keep hippogriffs, sphinxes, aitvaras and
  undines in encounters only. Skip discovery for a known place. Check mines
  only in the mountains and give a conditional hint without terrain.
  Use `rollCompanions2` per dryad or nymph and `rollRukh2` for both tabs.
  Preserve each chick’s sex, size and wounds. A lone adult has no discovered
  nest. Keep the roc option short in «Обитатели» to avoid horizontal
  scrolling in mobile WebKit. Give the full terrain condition on both
  standalone cards. Only patrols get tengu reinforcements. Use one
  multiplier for the captive ifrit’s wounds, tension limit and hoard.
- **Party and lair treasure** — 3.3.24 XIX, Appendix I, «Багбир»,
  «Гоблин», «Дварф», «Тролль», «Фея», «Эльф», and Appendix III for
  individual finds. Use the encounter’s `party` basis even when the
  bestiary says `referee`. Keep the first valid result for the same
  selection. An unknown composition must allow a later correction.
  - Field bugbears replace unarmoured goblins. In a lair use both
    existing goblin groups, excluding bugbears and the king. Double
    bronze, royal gold and jewelry counts once before rolling each piece.
  - Save dwarf field loot on the party without creating a complex.
    A request for the whole tribe's loot uses the existing complex or
    creates it once if the lair has not been opened yet. Reuse that
    tribe when showing the lair. Only the encountered guard counts
    toward the tribe, already included as its first squad. Keep personal
    gear outside the table.
  - Use the original troll population, independent of hall visits.
    Keep the king’s personal share separate from other residents and
    the single lair treasury. Add lair awards to carried wealth.
    Show the residents, king and treasury separately. Pass all parts to
    one combined ledger for appraisal and load. Only the encounter offers sale.
  - Fairies above rank 6 get a gem with −2 on the price die (minimum 1).
    The referee sets the base number of castle rolls.
- **Creature loot** — 3.3.24 XIX, Appendix I articles, «Добыча с чудовищ»
  and Appendix III. Inline cards never roll loot. Preserve the encounter’s
  cache count, roc gems (including zero), flock and location. Reuse the
  displayed result for the same selection. Start a new encounter or create
  a new standalone lair for a fresh roll. Standalone cards keep their own
  finds. Use the same parts for cache details and ledger.
  Check each ogre and trau separately. Roll d10 × 10 bronze per werebeast
  in its lair only. Check a minotaur’s cache only for «В логове».
  Roll one pipe per known satyr even without a grove cache. A corrected
  dryad or nymph count can make companion numbers unknown. Centaur guests
  are independent. Use null for an unpriced pipe. Value the whole flock
  once at 300 bronze per sheep, outside coins. Appraise a single removed
  hide or the article’s special parts only on request. Material notes
  never generate loot or consume a «П» roll.
- **Caches, gems, ordinary items and magical finds** — «Поиски Славы и Удачи»
  3.3.24 XIX, Appendix III, «Что лежит в логове», «Монеты, камни и продажа»,
  «Прочие сокровища» and «Волшебные находки». Use «Оружие» for weapon prices.
- **«П», natural materials and artifact availability** — 3.3.24 XIX,
  Appendix III, «Магические предметы», «Природные магические материалы»
  and «Артефакты кампании». Use `rollMagicFind2` once per «П» in every
  cache and for «Случайный магический предмет». On 11–12 skip the category
  die and roll d3 for the column, then 2d6 for the row. Direct awards
  (including people and wyrms) keep their own procedure. Pass the category
  roller unchanged to child caches.
  Count one material find regardless of dose count. Preserve its amount
  and awakening state in the ledger, outside loose gems and sale appraisal.
  Keep category-only rolls short. When rolling a named artifact, share
  remaining copies across the batch, including child caches. Read the form
  afresh for each generation. Always roll column then row, even if all
  entries are unavailable. Show a named trace without an item, price, load
  or spirit roll. Custom relic forms and item effects are separate.
- **Magic item properties** — 3.3.24 XIX, Appendix III, «Как читать свойства»,
  «Мечи», «Доспехи и щиты», «Амулеты и талисманы» and «Готовый перечень».
  Keep effects on the existing cards. The referee handles saves, vows,
  resource use and ongoing effects. Character inheritance is out of scope.
  Keep all 13 gifts and the found sword’s separate first reaction on d6.
  For restriction 9 at Б = 0 reroll only the restriction with its modifier.
  For 11 roll the target before any random allegiance, then ignore a conflict
  with the final allegiance. Even М = 0 allows defense against special
  penetration unless the hit is critical. Use the better М, never the sum.
- **Sword and statue actions (10.8)** — 3.3.24 XIX, Appendix III,
  «Мечи» and «Волшебные находки». Keep the original objects through
  grouping. Pass the same local `finds` array through each render,
  including child caches. `data-find` only locates a button in that
  view. `findResults2` keys the latest answer by object identity. Rebind
  saved encounter views on return because the troll treasury can appear
  with or without the king. Never key by name, price or position.
  - Only explicit requests call `rollSwordOwner2` or `rollStatueEffect2`.
    Update just the button and its adjacent result. A new carrier, changed
    circumstances or another victim replaces that one answer. Never
    reroll on redraw or on opening a group. Changing the procedure keeps
    the current result until submission. Keep standalone procedures.
  - A family blade recognizes its heir immediately and retains its will
    and restriction. No inheritance generator. Keep restrictions, miss
    consequences, duration and gift conditions visible. Fold the dispute
    rules only. Show steel as one carried item with the primary weapon
    exception and two nonferrous swords as one item. Keep ledger math.
  - A category-only sword has a reaction but gets no property rolls.
    Preserve the special rules of the Blood Sword artifact. Only the
    enchanted two-handed sword among anakim weapons gets a reaction.
    Ordinary sculptures and unaffiliated statues have no action. Use
    `statueSide`, never the wording of a note. Leave saves to the referee.
- **Noble elf and anakim gear** — Appendix I, «Эльф» and «Анаким».
  Use `rollSword2({ nonferrous: true })` and body armor for each prince and
  master. Roll gear once with the elf party, including outside a castle.
  Keep the original swords and armor in `rollElfEquipment2` for redraws.
  Inline castles reuse the encounter display. Standalone castles roll
  their own gear. The referee chooses the master's two extra items. Check anakim
  weapon and armor enchantments separately. Keep gear out of cache rolls
  and the ledger.
- **Books, documents and maps** — 3.3.24 XIX, Appendix III, «Книги и рукописи»,
  «Карты» and «Документы». Column 6 of `THING2_TABLE` gives a document on
  row 2 and a book on row 3. Use `rollBook2` for each designated book and
  `rollThing2` for each other treasure, even if that also produces a book.
  Pass both sets through the same item grouping and appraisal exactly once.
- **Jewelry** — 3.3.24 XIX, Appendix III, «Украшения», «Прочие сокровища»
  and «Монеты, камни и продажа», Appendix I, «Гоблин», «Дварф», «Тролль».
  Roll each piece once with `rollJewelry2` after determining the count.
  Apply the article multiplier to the whole piece including its stones.
  Keep flawed stones visible. Never count mounted stones as loose gems.
  Load depends on size. Keep sale controls out of «Логова».
- **Load, appraisal and sale** — 3.3.24 XIX, «Нагрузка», Appendix III,
  «Монеты, камни и продажа», «Местные рынки», «Прочие сокровища» and
  «Украшения». For sale examples see «Оценщик» and Appendix VI,
  «Торговля и промыслы». The referee determines the buyer, which goods
  can be sold and the local price of each batch.
- **Getting lost** — 3.3.24 XIX, «Исследование Дикой Местности» → «Ход».
  At the start of the day in unfamiliar terrain, roll a secret d6.
  The party gets lost on 1–2, or 1–3 in deserts and swamps. The referee
  skips the check on roads and rivers, in familiar terrain or with clear
  landmarks. Require a course before rolling. On failure choose uniformly
  among the five other directions. Keep random direction, getting lost and
  the road checkbox independent.
- **Movement** — 3.3.24 XIX, «Исследование Дикой Местности» →
  «Передвижение», «Ход» and «Дневные переходы судов». Use `TRAVEL2` for
  both the selector and land speeds. Foot and elephant 2, pony or mule 3,
  horse or camel 4, cart 3 hexes per day. Halve without rounding in
  difficult terrain. A cart needs a passable road in mountains and clear
  passage in woods. Always allow the daily encounter check, even in camp.
  For water show the six vessels and the final current adjustment (+1
  downstream, −1 upstream). Leave the voyage to the referee.

## Where the encounter rules live in the HTML

Hardcoded JS data tables (Russian names):

- `ENC2_TABLES` — 11 terrain columns × sums 2–12 (121 cells,
  weights 1,2,3,4,5,6,5,4,3,2,1 of 36). Cell kinds: `one`, `pair` (d6 1–3/4–6),
  `triple` (d6 1–2/3–4/5–6), `d6` (stated ranges), `cond` (referee choice), `sub`
  (conditional replacement on d6 4–6). Time limits apply to the last option.
  Redistribute its probability equally over the available options.
- `DISTRICTS2` — 12 shared city and village columns, day/night thresholds
  and seven rows per column. `townRun2` checks 2d6 once, with both +1
  modifiers allowed in either poor district. Only on success can a
  threatening party cancel the encounter (1–3 on d6). Use fresh 2d6
  for the cell. Keep this branch separate from `ENC2_TABLES`.
- `townResolve2` handles the selected result only. Resolve alternatives
  one group at a time. Offer the daytime result as a manual exception
  at night. Never add weights for tavern visitors. Even at night a
  village gang becomes a gathering, festival or ceremony without a count.
  Local guards get d6. Traders, peasants and patrols have no given count.
  A horse or mule is single. Keep both sides of a fight on the original
  roll. Number edits and redraws must preserve extra rolls.
- `townExtra2` rolls only on request. Keep pickpockets within the new
  beggars. The referee chooses the recruiter type and reaction modifier.
  Use «В родных местах» by default for personal property. An unknown
  group size does not block the roll for one person. Do not assign a
  lair or treasure to a local event.
- In outskirts mode keep the actual terrain in `enc2State.col`. Use the
  same daily check and time die as in the wilderness. On 5–6 let the
  referee clarify evening or night before `outskirtsTable2` rolls 2d6.
  On 8+ (6+ at night) use `wildernessEncounter2`. Otherwise call
  `townEncounter2` directly, skipping district checks, bonuses and
  deterrence. Both branches roll fresh 2d6 for the encounter.
- The four `encOuterPlace` options map fields, road, dwelling and cemetery
  to settlement columns. The road column is independent of the travel
  checkbox. After night substitutions replace criminals with bandits
  (actual terrain) or poachers (count unspecified), and gangs with 2d6
  workers. Leave guards and the activity of a crowd to the referee.
- `BESTIARY2` — per-article cards: wounds, attacks, morale, speed per round.
  `num` sets a fixed count, a roll, a range, manual input or a special
  procedure (`party` → `articleEncounter2`). Use `nv` for variant overrides
  and `ENC2_ALIAS` for names. Keep encounter `lair` flags, `lairContext`
  and the wyrm’s lair type separate from treasure. Keep habitat notes on
  the relevant cards. Use `SVARTALF_LAIR2` for both lair views, including light, armor
  and local ambush limits.
  `RANGE2_DICE` — author's clean-dice map for article ranges; `d3_2`,
  `rollDiceExpr2` — dice helpers (d3 = ceil(d6/2)).
- Use `encounterNames2` for both «Свой вариант» and the town species input.
  Normalize whitespace, case and е/ё with `nameKey2`. Resolve ambiguous
  names before rolling. Keep the table's specific forms and distinguish
  ordinary animals from lycanthropes. Preserve `HUMAN2`, `HUMAN_JOBS2`,
  «Человек (занятие)» and unknown names. Escape user text on every screen. Keep the seven
  retired party names manual, including «Свита» and «Скитальцы». Preserve
  personal property. Only article-specific lairs have procedures.
- `humanEncounter2` rolls the party once. `rollTroops2` and `troopGear2` serve
  soldiers, bandits and guards. Reroll only mixed composition for a lone
  fighter. Roll one ratio for all full tens. Ask for terrain only when missing.
  Wooded hills, thickets and jungle use forest. Hills, shore and water use
  the other row. On water keep troop types, apply replacements and show ships.
- `rollCaster2` checks the caster and each armed warrior separately. Show
  formula groups before referee substitutions. Skip the wealth-based magic
  check for this group only. Personal property covers one person. Keep goods,
  cargo and article items outside the ledger.
- `genDragon2` rolls one dragon for both encounters and «Создать дракона».
  Accept «Дракон (вурм)» as an input alias and show «Дракон (вирм)».
  «Дракон (вирм)» uses the full 2d6 size table, including great on 11–12.
  «Дракон (великий вирм)» fixes only the size. Sex modifies the size factor
  only. Wounds and speed use the original age row and size column.
- `dragonCard2` starts with an empty age-step selection. The referee picks
  a step from the rolled age band. `enc2DragonStep` updates only the derived
  values via `dragonStepStats2` and the pairing text via `dragonPairHtml2`.
  Never reroll or rebuild the encounter, lair, visit, pair or treasure
  when the step changes. Keep the selection on continue.
- Roll the lair type once per wyrm. An encounter does not reveal its location.
  Keep the annual `pairDays` roll for «Любовь» in any interest slot. Show it
  for females only at steps 10–29, with a 25–29 caveat for an ancient female
  before selection. The referee decides whether the pair is present. Check
  an unknown host only on request and preserve the visit (including minutes
  until return) for that wyrm.
- Keep both foreleg descriptions on 8 and 12. Only the manual wingless alias
  restricts features to sums 2–5. Pick one trait per roll and reroll exact
  duplicates. Add all three modifiers to egoism and greed for alignment.
  Mind gates spell use at 10. The magic interest affects recovery and the
  daily limit even when it is the second or third interest.
- `PASS2` / `TERRAIN_PASS2` — passability and daily encounter thresholds.
- Treasure: `CACHE2` (6×6 cache table), `GEM2_TYPES`, `THING2_TABLE`,
  `THING2_BASE`, `THING2_WEAPONS`, `BARREL2`, `MAGIC2_CATS`, `INCOME2`, `BUYERS2`.
  `rollBasePrice2` returns bronze (2d6, extra d6 on 12). Tusks, barrels,
  books and documents skip this roll. Decorated weapons add half the base to the weapon price
  (d3 for dagger, one-handed sword or battle axe at 2, 7 or 3 silver).
  Keep the item's `magicNote` for both the card and the ledger. Check the
  ordinary price in silver before sale. An unaffiliated statue affects
  nobody. Use `rollStatueEffect2` only on request after a failed save.

Wilderness flow: `enc2Run` → `wildernessEncounter2` → `resolveCell2` → `enc2Finalize`
(`numPrefill2`, immediate count). `enc2ShowLair` and `enc2Continue`
(treasure basis, `ledger2`) are separate requests.
Pure calculation functions (`parseCache2`, `cacheCoins2`, `rollCache2`,
`rollGem2`, `rollJewelry2`, `rollThing2`, `rollDragonHoard2`, `humanMoney2`,
`humanMagic2`, `saleBronze2`, `ledger2`, `genDragon2`, `travelSpeed2`) are kept
separate from rendering so they can be tested with forced dice.

## Encounter gotchas

- The merged cell "Побережье / Реки и озёра, 7" must stay identical in both
  columns; an empty river result is a bug.
- Single-face d6 ranges are written `[n, n]`, not `[n]`.
- Keep the time, name, local setting and count in `encHeading` and the
  composition in `encParty` throughout the encounter. Omit time for manual
  entries. On a miss show only «Встречи нет». Never print a roll log.
  Compare active inputs with `encounterConditions2` to mark previous results.
  Use stored terrain, district, time and participants for pending choices.
- Only a time choice in `enc2Pick` changes the time. For desert 9 (djinn)
  and rivers 11 (small serpent) ask about the oasis/settlement or large
  lake before generating the party. A negative answer selects the ifrit
  or bear lycanthrope respectively. Keep the original choice die.
- Use `encounterCount2` for counts (1–9999). Show guards for «Обоз» and
  total people for «Купцы». Show the herd's calves by size, wounds and
  speed. Up to and including 50% is half speed. Keep independent facts in `hint`.
  Store dependent results in `composition` as text or a function of the
  corrected count. Recalculate only unambiguous splits, hide ambiguous
  ones and restore the original on return. Never reroll on correction.
- For thickets 11 and swamp 9 roll the substitution die once. On 4–6
  resolve the place through `pending` before rolling the party. On 1–3
  take the original result directly. Never start a second party on redraw.
- Human counts use `footCount2`. Count only guards for a convoy. Keep
  each requested terrain's troop composition and gear on the current
  party (`byTerrain`). Returning to that terrain costs no rolls.
- Article ranges are suggestions. Keep the author's dice conventions
  where the article gives a range. Use 2d20×10 for 20–400, d20×10 for
  10–200, d6×10 for 10–60, 3d10 for 3–30, 2d10 for 2–20, 2d6 for 2–12,
  dN for 1–N and 1+d12 for 2–13 troll lords. Use d3 = ceil(d6/2)
  everywhere, including thing tables and dragon-hoard gems. Show the
  result and source without individual dice. Cargo mules have no stated number.
- Field goblins use 5d6. Save the 8+ replacement check even below ten.
  Dwarves use watch on 7, guard on 8–9 and host on 10–11. For troll
  raids and the royal army check one allied caster per group. Include the
  king once when selected. Keep the lair branch of `rollTrollRaid2` separate.
  Elf specialists are included. Tengu reinforcements are separate from
  the patrol. The referee handles timing, pursuit and local forces.
- Use «Группа призраков» and «Рух (высокое плато)» as manual variants.
  Count live birds only. Use largest remainders in article order for boars
  and monkeys. Roll companions per nymph or dryad, separately from the
  main count. Ask about a castle only for nereids among nymphs.
  The asrai castle depends on the original 12, never an edited number.
- An explicit oryx result fixes that form. Swamp 6 is always goblins.
- Both tabs use `lairOverviewHtml2` for complexes and `lairCardHtml2` for
  ordinary lairs. Show the total before its breakdown. Use the encounter's
  count and composition once, except for the separate dwarf tribe. Preserve
  the dwarf squads and host. The encountered guard is the first squad,
  already included in the main post. Display the actual post, even if empty.
  Guests, captives and approaching reinforcements stay outside the total.
- Keep all levels initially closed. An entrance button targets the existing
  room code within its own tab. Code N.0 is a navigation label for the
  junction, never an extra room. Only trolls enter through 1.1. Preserve
  capacities, entrance and door runes, junctions and links to adjacent levels.
  `room.captives` and `room.visit` are data. A zero visit is final. Inspecting
  a hall debits only the remaining reserve. Keep the original population.
- Never print generation logs or derive game facts from formatted text.
  `rollMinotaurSearch2` returns `found` and `parts`. In encounters only
  «Обыскать логово» runs the search. Opening a reference for a cyclops,
  trau or minotaur neither discovers a lair nor rolls for treasure.
  Keep roc care, elf equipment and satyr pipes with their original owners.
- Move the existing `encRegular` node to the population when showing a lair
  and back before hiding or replacing it. Keep the result below its button.
  Never roll additional inline loot. Use the original parts for grouped
  details and the combined troll ledger. Group by type and article multiplier.
  In «Логова», compare the active people, nymph variant and applicable troll
  options to the last submitted selection. Keep the previous result and
  handlers until submission, including when removing the warning.
- Reuse the same inline lair until
  the inhabitant or encounter changes. Refresh it on count or king edits
  without rerolling. Recalculate unambiguous counts, hide incompatible
  details and plans, and restore them on return to the original count.
  Before the first calculation use unambiguous corrections for the
  selected group. Later count edits do not recalculate its treasure.
  Show the count used for the displayed loot while it differs. Distinguish
  the dwarf tribe from the field party and the troll king from residents.
- Offer only the matching action. Keep overrides in «Назначить добычу вручную».
  The dragon visit belongs to its lair, the hoard to its age step. Display
  each result immediately after its controls. Preserve the existing view
  when returning to a saved basis. Only a tribe request needs to generate
  a dwarf complex for treasure before opening it.
- In `enc2Continue` validate applicable fields before any rolls. Require
  a count only for dependent requests. A blank count permits viewing a
  lair, appraising a hide or rolling one person's property. Require
  integers for supplied counts, caches (1–10), carried
  anakim gems (1–10) and silver (10–100). Preserve fractional monthly
  income. Report errors at the field and
  leave the previous result intact.
- `st.loot` holds one result per basis of this encounter only. Keep the
  original parts before grouping, the single `ledger2` calculation and
  the rendered result together. Reuse its view, buyer, sale proceeds and
  expanded groups. When resizing the same batch, retain the buyer and
  compute proceeds from the new appraisal. Never persist encounter data.
  A new encounter starts empty. A prompt for missing composition or
  age step must allow a later calculation.
- Both wyrm entry points allow visits before step selection. On the first
  hoard request with a selected step, roll all seven categories independently.
  Use `dragonAppearanceRoll2` twice for bronze and other treasures. Add each
  distinct interest before multiplying by the step. Store the basis and all
  rolled items on that wyrm. Label the displayed step. Only another request
  changes the displayed hoard. Extend each sample as needed and take a prefix
  at lower steps. Keep direct magic to one category die per item.
  «Ско’ла» remains an ordinary manual name.
- A djinn hoard is a fresh step-one basis without interests. Roll cave
  residents and hoard count separately on d3. In castles count one per
  ordinary djinn plus the lord’s maximum quantities ×3, with normal items.
  Use a single basis for the ifrit multiplier and one shared hoard per
  ghoul or rakshasa lair. Roll d6 bronze per ghoul everywhere. Each naga
  has one separately appraised 5,000-silver stone and, in the palace, one
  hoard. The anakim castle replaces carried cash and gems with a step-20
  «Любовь» hoard. Reuse the encounter’s location answer.
  For nagas only check for a palace on a quiet lake or bay shore
  (11–12 on 2d6, then d6 residents). Use the encounter's `lair` flag
  for both the card and the hoards. Do not offer a second palace toggle.
- Repeating a request or returning from another basis never rerolls the
  same property. Use «Другой человек» for a new person and «Новый бросок»
  for manual caches, manual djinn hoards and carried anakim gems.
  Keep article hoards with their encounter. A cash correction preserves
  gems. For gems and caches use a prefix and extend only as needed.
  Keep satyr pipes independent of the number of caches.
- Cache: the first d6 is the **column**, the second the **row**; a six counts
  as zero **for coins only**; silver and bronze multiply the product by 30;
  "2Б"/"2С" double their metal. "Ещё 2"/"Ещё 3" spawn independent child caches;
  a repeated "Ещё" in a child means a looted cache; at most three additional
  caches per original roll. Keep both letters of mixed cells and the child
  history visible. Zero coins do not cancel non-coin results.
- Use `partsHtml2` and `contentsHtml2` to show the original finds by
  source. Keep a single list per source and one `lootTotalHtml2` for the
  whole batch. Never render a second inventory from ledger groups.
  Show ghoul coins separately from the common hoard. Match each naga’s
  forehead gem and palace hoard by number. Do not lose the owners of
  pipes, sheep, hides, royal jewelry or the djinn lord’s hoard.
  Keep empty and looted child caches in their original positions.
  Use stable `data-loot-group` keys within each view to retain expanded
  groups when a batch changes size. Do not roll on opening details.
- Use `humanParts2` on both tabs. Display the actual number of carried
  bronze coins. When the personal item is known, suppress both artifact
  controls and skip the check. Home values never enter the carried batch.
- Keep a known zero price distinct from a missing appraisal. Count
  unpriced things, magic items (one per material find) and unpriced
  article valuables. A named trace is not a find. Keep load explanations
  even with no known numeric part. Use the same ledger for loose gems
  and a handful. Start «Продажа» closed on eligible positive totals.
- In `ledger2` combine all original and child caches, hoards and individual
  finds before rounding. Count one load unit per 200 coins of any metal
  and one per 12 loose gems, including flawed ones. Round each count up.
  Use coin counts regardless of denomination. Exclude mounted stones, large
  stones and materials from loose gems. Add item load once, even without
  a price. Books take one unit. Documents depend on volume and jewelry on
  size. Add each identified normal-sized suit of magic armor once, even
  in child caches (hauberk 2, full mail 3, reinforced mail 4). Leave a
  shield’s type and category-only loads to the referee. A trace adds no load.
- Keep coins whole (1 gold = 100 silver = 10 000 bronze) and separate
  from appraisal. A flawed gem has a known zero value. Preserve unpriced
  finds and exclude referenced hoards and conditional premiums. Offer
  sale only for positive appraisal at ordinary prices. Keep half-bronze
  amounts through grouping. Use `saleBronze2` to floor once after applying
  the buyer’s share to the entire batch (½ / ¾ / full after delivery).
  A merchant or craftsperson can buy outside a city. For a local price,
  enter the adjusted appraisal in bronze before the buyer’s share in
  «Выручка от продажи». Require a nonnegative amount and allow any
  fraction (`step="any"`). Changing buyers or opening details never rolls dice.
- Use «Свой вариант» for open ocean and any manual encounter. The referee
  selects the terrain for ambiguous hexes. The tab works without a map.
- A road changes difficult terrain to broken terrain for both movement
  and encounters (`encPassFor2`). It removes the slowdown and lowers the
  chance of an encounter from 4–6 to 5–6 on d6. Open terrain still needs
  a 6. This is the author's explicit ruling.
- The old procedures (discovery/evasion percentages, surprise, presence
  40–60%, letter treasures A–I, personal pocket change, `LAIR_TYPES`,
  `RESTING`) were removed from the encounter tab by the migration plan, which
  defers them to separate consideration. Do not restore them without a new
  task.

## Map gotchas

- UI text is Russian; generated settlement and castle names use the Russian
  two-part toponym generator (adjective + noun); encounter names are Russian
  (XIX for the terrain tables).
- **Hex scale** is 10 km edge-to-edge. In «Логова», `lairPlaceHandler`
  rolls an edge and d6 sixths from it (one sixth ≈ 1.7 km). Six means the
  opposite edge, 10 km. Only update `lairPlaceResult`. Preserve the lair,
  its loot and both travel results. The map tab's «Добавить» checkbox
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
- Detail mode («Суб-гексы», off on map tab entry and new maps) draws the fine grid, one small terrain symbol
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
  mode when detail is on and width × height is at most 400 parent hexes.
  Otherwise it uses parent mode. Only the selected parent shows fine numbers.
  Markdown includes all positions and painted cells. For maps from XVIII, use JSON import.
  The app does not read `psiu:map:XVIII` or preserve `poi` numbers.
- For both import and restore, `prepareMapState` builds the complete map
  and fine grid before `applyMapState` replaces anything. Require one
  parent per in-bounds coordinate. Reject invalid terrain, objects, lines
  and overrides without changing the controls, selection or saved map.
  Keep v2–v4 readable. Save an accepted import once as v4.
- On each `input` in the object name or note, update the model, mark
  the object and hex as edited and call `scheduleSave()`. Keep the city
  population text in sync even when clearing the name. On name `change`,
  refresh labels and canvas without replacing the editor or the object
  list. Tab must move directly from the name to the note.
- If the saved map is unreadable, keep the temporary map out of storage
  until the referee generates or imports a replacement. On write failure
  keep the map available for JSON export and show a separate warning.
  Only flush pending or failed saves on unload.
- Preserve `dadHexHistory` (HTML entries) and `dadHexCounter`. Keep unsaved
  rolls in memory and retry with the next roll. Never overwrite unreadable
  history with an empty list. A failed clear must leave the display intact.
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
  10–60 farmsteads → 1d6×10, city populations → 1dN×1000).
  "Keep" is rendered as "Твердыня" — a short tower/fortified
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

Iteration 11 covers desktop only. Check affected scenarios at 1366×768 and
1920×1080 with 1280×720 and 2560×1440 as boundaries. Leave mobile layout
and testing outside this iteration.

No test suite; the JS is inline in `F&F_Hexcrawl.html`. Sanity-check by extracting each
`<script>` body and running `new Function(js)` under Node:
`node -e 'const h=require("fs").readFileSync("F&F_Hexcrawl.html","utf8");[...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach(x=>new Function(x[1]));console.log("JS OK")'`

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

Browser verification (used in iteration I, results in `docs/TEST_REPORT.md`):

- Chromium from `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`
  with Playwright installed in `fame-fortune_charsheet/node_modules`.
- Open `file:///…/F&F_Hexcrawl.html`, collect `pageerror`/`console.error`.
- Seeded parity: set an LCG over `Math.random`, call the pure functions in the
  old (`git show a60cdec:DaD_Hexcrawl.html`) and new file, compare JSON.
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
