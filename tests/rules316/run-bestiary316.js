#!/usr/bin/env node
// Нормативные тесты II.4a: матрица Приложения I и частные процедуры.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const FIX = require('./bestiary-matrix.js');

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.log('FAIL ' + name + '\n     ' + (err && err.message ? err.message : err));
  }
}

function loadEngine() {
  const html = fs.readFileSync(HTML, 'utf8');
  const match = html.match(/<script id="psiu316-rules">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('нет блока psiu316-rules');
  return new Function(match[1] + '\nreturn PSIU316;')();
}

const P = loadEngine();
const B = P.bestiary;
const rng = (faces) => P.createRollSource(faces);
const many = (n) => Array(n).fill(1);

function nums(text) {
  if (!text) return [];
  const out = [];
  const re = /-?\d+(?:[.,]\d+)?/g;
  text = String(text).replace(/−/g, '-');
  let m;
  while ((m = re.exec(String(text)))) out.push(Number(m[0].replace(',', '.')));
  return out;
}

function normMorale(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    value = String(value).replace(/−/g, '-');
    if (/не проверя/i.test(value)) return 'none';
    const n = nums(value);
    return n.length ? n[0] : value;
  }
  return value;
}

function engineMorale(record) {
  const m = record.stats.morale;
  return m.kind === 'none' ? 'none' : m.value;
}

function engineWounds(record) {
  const w = record.stats.wounds;
  if (w.kind === 'fixed') return String(w.value);
  if (w.kind === 'range') return w.min + '–' + w.max;
  return w.text || '';
}

function engineAttacks(record) {
  const a = record.stats.attacks;
  const parts = [];
  if (a.min !== null && a.min !== undefined) {
    if (a.max !== null && a.max !== undefined && a.max !== a.min) parts.push(a.min + '–' + a.max);
    else parts.push(String(a.min));
  }
  if (a.text) parts.push(a.text);
  return parts.join(' ');
}

function speedPair(record, mode) {
  const s = record.stats.speed[mode];
  return s ? [s.walk, s.run] : null;
}

// ---------- матрица ----------

test('матрица: все 114 записей Приложения I', () => {
  assert.strictEqual(B.all.length, 114);
  assert.strictEqual(new Set(B.all.map(r => r.id)).size, 114);
  for (const f of FIX) {
    const r = B.get(f.id);
    assert.strictEqual(r.name, f.name, f.id + ' name');
    assert.strictEqual(r.group, f.group, f.id + ' group');
    assert.ok(r.source.toLowerCase().indexOf('приложение i. ' + f.group.toLowerCase()) === 0, f.id + ' source');
  }
});

test('матрица: ранения всех статей совпадают с книгой', () => {
  for (const f of FIX) {
    const got = nums(engineWounds(B.get(f.id)));
    const exp = nums(f.wounds);
    assert.deepStrictEqual(got, exp, f.id + ': ' + engineWounds(B.get(f.id)) + ' != ' + f.wounds);
  }
});

test('матрица: атаки всех статей совпадают с книгой', () => {
  for (const f of FIX) {
    const got = nums(engineAttacks(B.get(f.id)));
    const exp = nums(f.attacks);
    assert.deepStrictEqual(got, exp, f.id + ': ' + engineAttacks(B.get(f.id)) + ' != ' + f.attacks);
  }
});

test('матрица: Мораль всех статей, включая «не проверяет»', () => {
  for (const f of FIX) {
    assert.strictEqual(normMorale(engineMorale(B.get(f.id))), normMorale(f.morale), f.id);
  }
});

test('матрица: модели численности контрольных статей', () => {
  for (const f of FIX) {
    if (f.number === null) continue;
    assert.strictEqual(B.get(f.id).stats.number.kind, f.number, f.id);
  }
});

test('матрица: скорость различает землю, полёт, плавание и бесплотность', () => {
  assert.deepStrictEqual(speedPair(B.get('human'), 'ground'), [12, 24]);
  assert.deepStrictEqual(speedPair(B.get('elf-horse'), 'ground'), [48, 96]);
  assert.deepStrictEqual(speedPair(B.get('roc'), 'fly'), [120, 240]);
  assert.deepStrictEqual(speedPair(B.get('sea-serpent'), 'swim'), [30, 60]);
  assert.deepStrictEqual(speedPair(B.get('astral-corpse'), 'incorporeal'), [12, 24]);
  assert.deepStrictEqual(speedPair(B.get('will-o-wisp'), 'hover'), [12, 24]);
  assert.deepStrictEqual(speedPair(B.get('dragon'), 'ground'), null);
});

test('матрица: неизвестное, неприменимое и ноль различаются', () => {
  const wisp = B.get('will-o-wisp');
  assert.strictEqual(wisp.traits.lairTreasure.length, 0);
  assert.strictEqual(wisp.traits.affiliation, 'neutral');
  assert.strictEqual(wisp.stats.morale.value, -2);

  const hamadryad = B.get('hamadryad');
  assert.strictEqual(hamadryad.stats.morale.kind, 'none');
  assert.strictEqual(hamadryad.stats.wounds.kind, 'text');

  const human = B.get('human');
  assert.strictEqual(human.stats.morale.value, 0);
  assert.notStrictEqual(human.stats.morale.kind, 'none');
});

test('матрица: у каждой записи есть явный список неизвестных полей', () => {
  for (const r of B.all) {
    for (const key of B.traitKeys) assert.ok(Object.prototype.hasOwnProperty.call(r.traits, key), r.id + ' ' + key);
    assert.ok(Array.isArray(r.traits.unknown), r.id);
    for (const key of r.traits.unknown) assert.strictEqual(r.traits[key], null, r.id + ' ' + key);
  }
});

test('матрица: принадлежность ключевых статей', () => {
  assert.strictEqual(B.get('anakim').traits.affiliation, 'dark');
  assert.strictEqual(B.get('unicorn').traits.affiliation, 'light');
  assert.strictEqual(B.get('roc').traits.affiliation, 'light');
  assert.strictEqual(B.get('goblin').traits.affiliation, 'neutral');
  assert.strictEqual(B.get('human').traits.affiliation, 'varies');
  assert.strictEqual(B.get('sea-serpent').traits.affiliation, 'varies');
});

test('матрица: известные данные не вызывают RNG', () => {
  const r = rng([]);
  const record = B.resolve('anakim', { known: { int: 10 } });
  assert.strictEqual(record.id, 'anakim');
  assert.strictEqual(r.remaining(), 0);
});

// ---------- анаким ----------

test('анаким: Ум 2к6, магия при 10+, ПН 18 и кандидаты Тьмы', () => {
  const low = B.anakim({ int: 9, weaponRoll: 5, armorRoll: 5, griffins: 2 }, rng([]));
  assert.strictEqual(low.magicAccess, false);
  assert.strictEqual(low.pn, 18);
  assert.strictEqual(low.spells.status, 'none');

  const high = B.anakim({ int: 10, weaponRoll: 9, armorRoll: 7, griffins: 2 }, rng([]));
  assert.strictEqual(high.magicAccess, true);
  assert.strictEqual(high.spells.status, 'referee');
  assert.strictEqual(high.spells.candidates.length, 17);
  assert.strictEqual(high.weaponEnchanted, true);
  assert.strictEqual(high.armorEnchanted, true);
  assert.strictEqual(high.weaponThreshold, 9);
  assert.strictEqual(high.armorThreshold, 7);
});

test('анаким: пороги зачарования обычного и магического', () => {
  const normalLow = B.anakim({ int: 9, weaponRoll: 10, armorRoll: 9, griffins: 1 }, rng([]));
  assert.strictEqual(normalLow.weaponEnchanted, false);
  assert.strictEqual(normalLow.armorEnchanted, false);
  const normalHigh = B.anakim({ int: 9, weaponRoll: 11, armorRoll: 10, griffins: 1 }, rng([]));
  assert.strictEqual(normalHigh.weaponEnchanted, true);
  assert.strictEqual(normalHigh.armorEnchanted, true);
});

test('анаким: грифоны вне замка и в замке, пленницы и клад', () => {
  const wild = B.anakim({ int: 9, weaponRoll: 5, armorRoll: 5, griffins: 3 }, rng([]));
  assert.strictEqual(wild.griffins, 3);
  assert.strictEqual(wild.captives, 0);
  const castle = B.anakim({ int: 9, weaponRoll: 5, armorRoll: 5, location: 'castle', griffins: 7, captives: 4 }, rng([]));
  assert.strictEqual(castle.griffins, 7);
  assert.strictEqual(castle.captives, 4);
  const h = B.anakim({ int: 9, weaponRoll: 5, armorRoll: 5, griffins: 2, withHoard: true }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(h.hoard.counts.silver, 40000);
});

// ---------- джинн ----------

test('джинн: принадлежность, невидимость, Чары и ПН', () => {
  for (const [face, expected] of [[1, 'light'], [3, 'neutral'], [5, 'dark']]) {
    const d = B.djinn({ invisible: true }, rng([face]));
    assert.strictEqual(d.affiliation, expected);
  }
  const invisible = B.djinn({ affiliation: 'neutral' }, rng([1]));
  assert.strictEqual(invisible.innate.invisibility, true);
  const visible = B.djinn({ affiliation: 'neutral' }, rng([4]));
  assert.strictEqual(visible.innate.invisibility, false);
  assert.strictEqual(invisible.pn, 20);
  assert.deepStrictEqual(invisible.spells.map(s => s.id), ['special-wind', 'special-inspiration', 'special-shapeshift']);
  assert.strictEqual(invisible.innate.tension, 0);
});

test('джинн: повелитель — 9 ранений, 4 атаки, ПН 40', () => {
  const lord = B.djinn({ affiliation: 'neutral', invisible: false, lord: true }, rng([]));
  assert.strictEqual(lord.wounds, 9);
  assert.strictEqual(lord.attacks, 4);
  assert.strictEqual(lord.pn, 40);
  assert.strictEqual(lord.lair, null);
});

// ---------- ифрит ----------

test('ифрит: заточение умножает ранения, ПН и сокровища одним множителем', () => {
  const free = B.ifrit({ trapped: false }, rng([]));
  assert.strictEqual(free.wounds, 9);
  assert.strictEqual(free.pn, 40);
  assert.strictEqual(free.multiplier, 1);

  const trapped = B.ifrit({ trapped: true, trapMultiplier: 3, withHoard: true }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(trapped.multiplier, 3);
  assert.strictEqual(trapped.wounds, 27);
  assert.strictEqual(trapped.pn, 120);
  assert.strictEqual(trapped.hoard.counts.silver, 3000);
  assert.strictEqual(trapped.innate.invisibility, false);
});

test('ифрит: проверка заточения 8+ и один бросок множителя', () => {
  const notTrapped = B.ifrit({}, rng([1, 3]));
  assert.strictEqual(notTrapped.trapped, false);
  assert.strictEqual(notTrapped.multiplier, 1);
  const trapped = B.ifrit({}, rng([4, 4, 2]));
  assert.strictEqual(trapped.trapped, true);
  assert.strictEqual(trapped.multiplier, 2);
  assert.strictEqual(trapped.wounds, 18);
  assert.strictEqual(trapped.pn, 80);
});

// ---------- нага ----------

test('нага: дозы яда и самоцвет от полного предела', () => {
  const n = B.naga({ side: 'neutral', palace: false, currentWounds: 1 }, rng([]));
  assert.strictEqual(n.poisonDoses, 3);
  assert.strictEqual(n.gem.valueSilver, 5000);
  assert.strictEqual(n.gem.valueBronze, 500000);
  assert.strictEqual(n.currentWounds, 1);
});

test('нага: сторона и подводный дворец', () => {
  assert.strictEqual(B.naga({ side: 'neutral', palace: false }, rng([])).side, 'neutral');
  assert.strictEqual(B.naga({}, rng([5, 11, 12, 3])).side, 'light');
  const palace = B.naga({ shore: true, palace: true, palaceNaga: 2 }, rng(many(200)));
  assert.strictEqual(palace.palace, true);
  assert.strictEqual(palace.palaceHoard.length, 2);
});

// ---------- гидра ----------

test('гидра: девять голов, центральная на 2 ранения, обычные на 1', () => {
  const h = B.hydra.create({});
  assert.strictEqual(h.headCount, 9);
  assert.strictEqual(h.heads[0].central, true);
  assert.strictEqual(h.heads[0].maxWounds, 2);
  assert.strictEqual(h.heads[1].maxWounds, 1);
  assert.strictEqual(h.heads.filter(x => x.central).length, 1);
});

test('гидра: таблица атакующих голов', () => {
  assert.deepStrictEqual(B.hydra.attack(3), { heads: 3, attackBonus: 1, wounds: 1 });
  assert.deepStrictEqual(B.hydra.attack(6), { heads: 6, attackBonus: 2, wounds: 2 });
  assert.deepStrictEqual(B.hydra.attack(16), { heads: 16, attackBonus: 5, wounds: 3 });
  assert.deepStrictEqual(B.hydra.attack(26), { heads: 26, attackBonus: 8, wounds: 4 });
});

test('гидра: отсечение, рост и прижигание', () => {
  const h = B.hydra.create({});
  const severed = B.hydra.sever(h, 1);
  assert.strictEqual(severed.status, 'mortal-severed');
  assert.strictEqual(severed.regrows, 2);
  assert.strictEqual(B.hydra.teeth(h), 10);
  assert.strictEqual(B.hydra.cauterize(h, 1, 6).status, 'cauterized');
  assert.strictEqual(h.heads[1].regrowsAt, null);
  assert.strictEqual(B.hydra.cauterize(h, 1, 6).status, 'already-attempted');
  const central = B.hydra.sever(B.hydra.create({}), 0);
  assert.strictEqual(central.status, 'central-severed');
  assert.strictEqual(central.newHydraDays, 30);
});

// ---------- рух ----------

test('рух: точная таблица ранений по стадии и полу', () => {
  const expected = {
    10: [2, 2], 20: [3, 4], 30: [5, 6], 40: [6, 7], 50: [8, 9],
    60: [9, 11], 70: [10, 12], 80: [12, 14], 90: [13, 16], 100: [15, 18]
  };
  for (const size of Object.keys(expected)) {
    assert.strictEqual(B.roc.wounds('adult', 'female', Number(size)), expected[size][0], size + ' female');
    assert.strictEqual(B.roc.wounds('adult', 'male', Number(size)), expected[size][1], size + ' male');
  }
  assert.strictEqual(B.roc.wounds('egg', 'female', 100), 0);
});

test('рух: все результаты таблицы встречи', () => {
  const one = B.roc.encounter({ terrain: 'mountains', sex: 'female' }, rng([1, 1]));
  assert.strictEqual(one.roll, 2);
  assert.strictEqual(one.adults.length, 1);
  assert.strictEqual(one.eggs.length, 0);

  const eggs = B.roc.encounter({ terrain: 'mountains', eggs: 2 }, rng([4, 4]));
  assert.strictEqual(eggs.roll, 8);
  assert.strictEqual(eggs.adults.length, 2);
  assert.strictEqual(eggs.eggs.length, 2);
  assert.ok(eggs.eggs.every(e => e.combatant === false));
  assert.strictEqual(eggs.combatants.length, 2);

  const newborns = B.roc.encounter({ terrain: 'mountains', newborns: 2 }, rng([5, 5, 1, 1, 2, 2]));
  assert.strictEqual(newborns.roll, 10);
  assert.strictEqual(newborns.chicks.length, 2);
  assert.ok(newborns.chicks.every(c => c.stage === 'newborn' && !c.canFly));

  const fledged = B.roc.encounter({ terrain: 'mountains', fledged: 2 }, rng([5, 6, 1, 1, 2, 2]));
  assert.strictEqual(fledged.roll, 11);
  assert.strictEqual(fledged.chicks.length, 2);
  assert.ok(fledged.chicks.every(c => c.stage === 'fledged' && !c.canFly));

  const grown = B.roc.encounter({ terrain: 'mountains', grown: 2 }, rng([6, 6, 1, 1, 2, 2]));
  assert.strictEqual(grown.roll, 12);
  assert.strictEqual(grown.chicks.length, 2);
  assert.ok(grown.chicks.every(c => c.stage === 'grown' && c.canFly));
});

test('рух: первый полёт — отдельное событие', () => {
  assert.strictEqual(B.roc.firstFlight({ stage: 'newborn' }, rng([])).status, 'not-applicable');
  const no = B.roc.firstFlight({ stage: 'grown' }, rng([5, 5]));
  assert.strictEqual(no.roll, 10);
  assert.strictEqual(no.firstFlight, false);
  const yes = B.roc.firstFlight({ stage: 'grown' }, rng([5, 6]));
  assert.strictEqual(yes.roll, 11);
  assert.strictEqual(yes.firstFlight, true);
  assert.strictEqual(B.roc.firstFlight({ stage: 'grown', alreadyFlown: true }, rng([])).status, 'already-flown');
});

test('рух: сокровища гнезда', () => {
  assert.strictEqual(B.roc.nestTreasure(rng([1, 1])).count, 0);
  assert.strictEqual(B.roc.nestTreasure(rng([3, 3, 3].concat(many(10)))).count, 3);
  assert.strictEqual(B.roc.nestTreasure(rng([4, 5, 1, 2].concat(many(10)))).count, 3);
  const big = B.roc.nestTreasure(rng([4, 5, 1, 4].concat(many(80))));
  assert.strictEqual(big.count, 5);
});

// ---------- грифон ----------

test('грифон: к3, гнездо 7–8 удваивает число, сокровища через тайники', () => {
  const noNest = B.griffin({ number: 3, terrain: 'forest', nest: false, attackOthers: false }, rng([]));
  assert.strictEqual(noNest.number, 3);
  assert.strictEqual(noNest.inNest, false);
  const nest = B.griffin({ number: 3, terrain: 'forest', nest: true, withTreasure: true }, rng([2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(nest.number, 6);
  assert.strictEqual(nest.treasureRolls, 2);
  assert.strictEqual(nest.treasure.length, 2);
  assert.strictEqual(nest.attackOthers, true);
});

test('грифон: всегда нападает на конный отряд', () => {
  const mounted = B.griffin({ number: 1, terrain: 'plain', nest: false, mounted: true }, rng([]));
  assert.strictEqual(mounted.attackMounted, true);
  assert.strictEqual(mounted.attackOthers, true);
});

// ---------- тэнгу ----------

test('тэнгу: принадлежность, дозор, город', () => {
  assert.strictEqual(B.tengu.encounter({}, rng([1])).affiliation, 'light');
  assert.strictEqual(B.tengu.encounter({}, rng([2])).affiliation, 'neutral');
  assert.strictEqual(B.tengu.encounter({}, rng([6])).affiliation, 'dark');
  const city = B.tengu.city({ roll: 4, population: 100 }, rng([]));
  assert.strictEqual(city.inCity, true);
  assert.strictEqual(city.population, 100);
  assert.strictEqual(B.tengu.city({ roll: 3 }, rng([])).inCity, false);
});

test('тэнгу: подкрепления каждые 3 минуты и из известного населения', () => {
  const out = B.tengu.reinforcements({ groups: 2, sizes: [11, 20], cityPopulation: 25 }, rng([]));
  assert.strictEqual(out.totalGroups, 2);
  assert.strictEqual(out.groups[0].arrivalMinutes, 3);
  assert.strictEqual(out.groups[1].arrivalMinutes, 6);
  assert.strictEqual(out.groups[0].actual, 11);
  assert.strictEqual(out.groups[1].actual, 14);
  assert.strictEqual(out.shortfall, 6);
  assert.strictEqual(out.remainingCityPopulation, 0);
  const unknown = B.tengu.reinforcements({ groups: 1 }, rng([]));
  assert.strictEqual(unknown.groups[0].size.status, 'referee');
});

// ---------- блуждающий огонёк ----------

test('блуждающий огонёк: зловредность и благожелательность', () => {
  for (let roll = 1; roll <= 4; roll++) assert.strictEqual(B.willOWisp.disposition({ roll }, rng([])).disposition, 'malevolent');
  for (let roll = 5; roll <= 6; roll++) assert.strictEqual(B.willOWisp.disposition({ roll }, rng([])).disposition, 'benevolent');
});

test('блуждающий огонёк: зов, два спасброска и четыре минуты', () => {
  const charm = B.willOWisp.charm({ humans: 2, saves: [7, 6], secondSaves: [8, 5] }, rng([1, 2]));
  assert.strictEqual(charm.saves[0].success, true);
  assert.strictEqual(charm.saves[0].follows, false);
  assert.strictEqual(charm.saves[1].success, false);
  assert.strictEqual(charm.saves[1].follows, true);
  assert.strictEqual(charm.saves[1].rescuedBySecond, false);
  assert.strictEqual(charm.rescueWindowMinutes, 4);
  assert.strictEqual(B.get('will-o-wisp').traits.lairTreasure.length, 0);
});

// ---------- морской змей ----------

test('морской змей: величина в море и отсутствие переброса известного вида', () => {
  for (const [face, size] of [[1, 'small'], [3, 'common'], [5, 'giant']]) {
    assert.strictEqual(B.seaSerpent({ marine: true, affiliation: 'neutral' }, rng([face])).size, size);
  }
  const known = B.seaSerpent({ encounterResult: 'sea-serpent-small', affiliation: 'neutral' }, rng([]));
  assert.strictEqual(known.size, 'small');
  assert.strictEqual(known.wounds.min, 5);
  assert.strictEqual(known.wounds.max, 6);
  assert.strictEqual(known.biteSave, 9);
  assert.strictEqual(known.length.status, 'referee');
});

// ---------- ликантроп ----------

test('ликантроп: известный облик не перевыбирается', () => {
  const unknown = B.lycanthrope.resolve({}, rng([]));
  assert.strictEqual(unknown.status, 'needs-form');
  const wolf = B.lycanthrope.resolve({ form: 'wolf' }, rng([]));
  assert.strictEqual(wolf.form, 'wolf');
  assert.deepStrictEqual(wolf.wounds, { min: 1, max: 2 });
  assert.strictEqual(wolf.ordinaryWeaponDamage, 'half');
  assert.strictEqual(wolf.amuletSave, 8);
  assert.strictEqual(B.lycanthrope.amulet(8).retreats, true);
  assert.strictEqual(B.lycanthrope.amulet(9).stops, true);
});

// ---------- единорог ----------

test('единорог: по умолчанию конеподобный, орикс не перевыбирается', () => {
  const def = B.unicorn({}, rng([]));
  assert.strictEqual(def.variant, 'horse');
  assert.strictEqual(def.wounds, 5);
  const oryx = B.unicorn({ variant: 'oryx' }, rng([]));
  assert.strictEqual(oryx.variant, 'oryx');
  assert.strictEqual(oryx.wounds, 3);
  assert.strictEqual(oryx.attacks, '1 (рог)');
});

// ---------- огр, трау, подменыш ----------

test('огр: вне логова и в логове', () => {
  const wild = B.ogre({ location: 'wild' }, rng([1, 1]));
  assert.strictEqual(wild.number.status, 'referee');
  assert.deepStrictEqual([wild.number.min, wild.number.max], [1, 4]);
  const lair = B.ogre({ location: 'lair', number: 15, females: 5, treasureRoll: 12 }, rng([]));
  assert.strictEqual(lair.number, 15);
  assert.strictEqual(lair.females, 5);
  assert.strictEqual(lair.money.min, 1);
});

test('трау: двое взрослых и детёныш', () => {
  const t = B.trau({ count: 3, treasureRoll: 11 }, rng([]));
  assert.strictEqual(t.group.length, 3);
  assert.strictEqual(t.group[0].wounds, 12);
  assert.strictEqual(t.group[2].wounds, 9);
  assert.strictEqual(t.treasure.kind, 'gems');
});

test('подменыш: ежемесячное нападение и разоблачение', () => {
  const a = B.changeling({ monthlyRoll: 11, exposureRoll: 9 }, rng([]));
  assert.strictEqual(a.attacksThisMonth, true);
  assert.strictEqual(a.exposed, true);
  assert.strictEqual(a.armedAttackBonus, 2);
  const b = B.changeling({ monthlyRoll: 10, exposureRoll: 8 }, rng([]));
  assert.strictEqual(b.attacksThisMonth, false);
  assert.strictEqual(b.exposed, false);
});

// ---------- вампир, василиск, сфинкс, химера ----------

test('вампир: очарование, отпугивание и облики', () => {
  assert.strictEqual(B.vampire.charm(9).charmed, true);
  assert.strictEqual(B.vampire.charm(10).charmed, false);
  assert.strictEqual(B.vampire.repel('silver', 5).retreats, true);
  assert.strictEqual(B.vampire.repel('cross', 7).retreats, false);
  assert.strictEqual(B.vampire.form('mist').speed.ground[0], 3);
  assert.deepStrictEqual(B.vampire.form('owl').speed.fly, [24, 48]);
});

test('василиск: прикосновение 13+', () => {
  assert.strictEqual(B.basilisk.touch(12).saved, false);
  assert.strictEqual(B.basilisk.touch(13).saved, true);
});

test('сфинкс: пол, звериная голова и загадка', () => {
  assert.strictEqual(B.sphinx.headSex(2).sex, 'male');
  assert.strictEqual(B.sphinx.headSex(3).sex, 'female');
  assert.strictEqual(B.sphinx.beastHead(3).head, 'ram');
  assert.strictEqual(B.sphinx.beastHead(4).head, 'hawk');
  assert.strictEqual(B.sphinx.riddle({ int: 9, roll: 9 }).solved, true);
  assert.strictEqual(B.sphinx.riddle({ int: 9, roll: 10 }).solved, false);
  assert.strictEqual(B.sphinx.riddle({ int: 9, roll: 11, spellcaster: true }).solved, true);
});

test('химера: выдох козлиной головы', () => {
  assert.strictEqual(B.chimera.breath(3).breathes, true);
  assert.strictEqual(B.chimera.breath(4).breathes, false);
  assert.strictEqual(B.chimera.breath(1).cooldownRounds, 2);
});

test('дети гидры: структура и условия гибели', () => {
  const s = B.hydraSpawn(3);
  assert.strictEqual(s.count, 3);
  assert.strictEqual(s.skeletons[0].wounds, 2);
  assert.ok(s.destruction.indexOf('гибель создателя') >= 0);
});

test('стихийные духи: стоимости призыва и множители', () => {
  assert.strictEqual(B.elemental.info('salamander').cost, 5);
  assert.strictEqual(B.elemental.info('thunderbird').cost, 10);
  assert.strictEqual(B.elemental.summonMultiplier('light', 'fire').multiplier, 1);
  assert.strictEqual(B.elemental.summonMultiplier('light', 'water').multiplier, 4);
  assert.strictEqual(B.elemental.summonMultiplier('neutral', 'earth').multiplier, 2);
  assert.strictEqual(B.elemental.summonMultiplier('neutral', 'astral').multiplier, 1);
});

test('айтварас: дневная и месячная служба', () => {
  const a = B.aitvaras(rng([6, 4, 1, 1, 2]));
  assert.strictEqual(a.dailySilver, 6);
  assert.strictEqual(a.monthly.kind, 'gem');
  assert.strictEqual(a.monthly.count, 2);
  const b = B.aitvaras(rng([1, 1, 2]));
  assert.strictEqual(b.monthly, null);
});

test('леший: четыре облика', () => {
  assert.strictEqual(B.leshy('child-or-human').attacks, 2);
  assert.strictEqual(B.leshy('ogre').attacks, 4);
  assert.strictEqual(B.leshy('cyclops').attacks, 8);
  assert.strictEqual(B.leshy('tall-tree').attacks, 12);
});

// ---------- итог ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
  process.exit(1);
}
