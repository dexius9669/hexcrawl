#!/usr/bin/env node
// Нормативные тесты II.4c: логова, население, охрана, узоры и добыча.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const F = require('./lair-tables.js');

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

let P;
try {
  P = loadEngine();
} catch (err) {
  console.error('Не удалось загрузить PSIU316:', err.message);
  process.exit(1);
}

const L = P.lairs;
const M = L.magic;
const rng = (faces) => P.createRollSource(faces || []);
const repeat = (n, value) => Array(n).fill(value === undefined ? 1 : value);
const sum = (arr) => arr.reduce((s, x) => s + x, 0);

function roles(list) {
  return list.map((r) => ({
    key: r.key, label: r.label || r.key, count: r.count,
    creatureId: r.creatureId || null, category: r.category || 'rankAndFile',
    includedInTotal: r.includedInTotal === undefined ? true : r.includedInTotal
  }));
}

function goblinParts(unarmored, armored, bugbears, king) {
  const out = [
    { key: 'unarmored', label: 'Гоблины без доспехов', count: unarmored, creatureId: 'goblin', category: 'rankAndFile', armor: 'none' },
    { key: 'armored', label: 'Гоблины в кожаных доспехах', count: armored, creatureId: 'goblin', category: 'rankAndFile', armor: 'leather' },
    { key: 'bugbears', label: 'Багбиры', count: bugbears, creatureId: 'bugbear', category: 'subordinates' }
  ];
  if (king !== undefined) out.push({ key: 'king', label: 'Гоблинский король', count: king, creatureId: 'goblin', category: 'separate', includedInTotal: false });
  return out;
}

function dwarfParts(dwarves, masters, lords, king) {
  const out = [{ key: 'dwarves', label: 'Дварфы', count: dwarves, creatureId: 'dwarf', category: 'rankAndFile' }];
  if (masters) out.push({ key: 'rune-masters', label: 'Мастера рун', count: masters, creatureId: 'dwarf', category: 'magi' });
  if (lords) out.push({ key: 'rune-lords', label: 'Владыки рун', count: lords, creatureId: 'dwarf', category: 'leaders' });
  if (king) out.push({ key: 'king', label: 'Король дварфов', count: king, creatureId: 'dwarf', category: 'leaders' });
  return out;
}

function trollParts(trolls, lords, king, ogres, trau) {
  const out = [{ key: 'trolls', label: 'Рядовые тролли', count: trolls, creatureId: 'troll', category: 'rankAndFile' }];
  if (lords) out.push({ key: 'troll-lords', label: 'Владыки', count: lords, creatureId: 'troll-lord', category: 'leaders' });
  if (king) out.push({ key: 'troll-king', label: 'Король', count: king, creatureId: 'troll-king', category: 'leaders' });
  if (ogres) out.push({ key: 'ogres', label: 'Огры', count: ogres, creatureId: 'ogre', category: 'subordinates' });
  if (trau) out.push({ key: 'trau', label: 'Трау', count: trau, creatureId: 'trau', category: 'subordinates' });
  return out;
}

function finishWith(id, opts, faces) {
  const r = rng(faces);
  const st = L.start(id, Object.assign({ mode: 'prepare' }, opts || {}), r);
  return { state: st, lair: L.finish(st, {}, r), rng: r };
}

function trap() {
  return { exists: true, mechanical: true, description: 'механическая яма', resetable: true };
}

if (!L) {
  console.error('PSIU316.lairs отсутствует');
  process.exit(1);
}

// ---------- покрытие и обнаружение ----------

test('покрытие: 114 статей и пять видов поддержки логова', () => {
  const cov = L.coverage();
  assert.strictEqual(cov.length, 114);
  const kinds = new Set(cov.map((c) => c.support));
  for (const kind of ['explicit', 'described', 'referee', 'none', 'not-applicable']) {
    assert.ok(kinds.has(kind), kind);
  }
  for (const id of Object.keys(F.SUPPORT)) {
    assert.strictEqual(L.article(id).support, F.SUPPORT[id], id);
  }
});

test('покрытие: варианты и роли не считаются самостоятельным логовом', () => {
  assert.strictEqual(L.article('troll-lord').support, 'not-applicable');
  assert.strictEqual(L.article('unicorn-goat').support, 'not-applicable');
  assert.strictEqual(L.article('human-hunter').support, 'not-applicable');
  assert.strictEqual(L.article('sphinx-beast').support, 'described');
  assert.strictEqual(L.article('nymph-nereid').support, 'described');
});

test('обнаружение: гоблины и свартальвы — 1–2 (к6), тролли — 1 (к6)', () => {
  for (const id of ['goblin', 'dark-elf']) {
    assert.strictEqual(L.discovery(id, { mode: 'encounter', roll: 1 }).status, 'in-lair', id);
    assert.strictEqual(L.discovery(id, { mode: 'encounter', roll: 2 }).status, 'in-lair', id);
    assert.strictEqual(L.discovery(id, { mode: 'encounter', roll: 3 }).status, 'outside', id);
  }
  assert.strictEqual(L.discovery('troll', { mode: 'encounter', roll: 1 }).status, 'in-lair');
  assert.strictEqual(L.discovery('troll', { mode: 'encounter', roll: 2 }).status, 'outside');
});

test('обнаружение: все пороги 2к6 из книги', () => {
  const cases = [
    ['ogre', 11, 12], ['ghoul', 4, 5], ['djinn', 4, 5], ['ifrit', 7, 8],
    ['naga', 11, 12], ['rakshasa', 11, 12], ['lycanthrope', 11, 12],
    ['griffin', 7, 8], ['tengu', 4, 5]
  ];
  for (const [id, min, max] of cases) {
    const opts = { mode: 'encounter', roll: min };
    if (id === 'ghoul') opts.terrain = 'desert';
    if (id === 'djinn') opts.terrain = 'forest';
    if (id === 'ifrit') opts.terrain = 'desert';
    if (id === 'naga') opts.shore = true;
    if (id === 'griffin') opts.terrain = 'forest';
    assert.strictEqual(L.discovery(id, opts).status, 'in-lair', id + ' min');
    assert.strictEqual(L.discovery(id, Object.assign({}, opts, { roll: min - 1 < 2 ? 12 : min - 1 })).status, 'outside', id + ' outside');
    assert.strictEqual(L.discovery(id, Object.assign({}, opts, { roll: max })).status, 'in-lair', id + ' max');
  }
});

test('обнаружение: эльфийский замок — 2/12 без Заклинателя и 8+ с ним', () => {
  assert.strictEqual(L.discovery('elf', { mode: 'entrance', roll: 2, spellcaster: false }).status, 'entrance-found');
  assert.strictEqual(L.discovery('elf', { mode: 'entrance', roll: 12, spellcaster: false }).status, 'entrance-found');
  assert.strictEqual(L.discovery('elf', { mode: 'entrance', roll: 7, spellcaster: false }).status, 'not-found');
  assert.strictEqual(L.discovery('elf', { mode: 'entrance', roll: 8, spellcaster: true }).status, 'entrance-found');
  assert.strictEqual(L.discovery('elf', { mode: 'entrance', roll: 7, spellcaster: true }).status, 'not-found');
});

test('обнаружение: вход дварфов — 1 (к6) при неизвестном положении', () => {
  assert.strictEqual(L.discovery('dwarf', { mode: 'entrance', roll: 1 }).status, 'entrance-found');
  assert.strictEqual(L.discovery('dwarf', { mode: 'entrance', roll: 2 }).status, 'not-found');
  assert.strictEqual(L.discovery('dwarf', { mode: 'entrance', roll: 6, positionKnown: true }).status, 'known');
});

test('обнаружение: подготовка и посещение не бросают кости', () => {
  const r = rng([]);
  const prep = L.discovery('goblin', { mode: 'prepare' }, r);
  const visit = L.discovery('goblin', { mode: 'visit' }, r);
  assert.strictEqual(prep.status, 'prepared');
  assert.strictEqual(prep.rng, false);
  assert.strictEqual(visit.status, 'known');
  assert.strictEqual(visit.rng, false);
  assert.strictEqual(r.used(), 0);
});

test('обнаружение: нет старых 50 %/15 % и угаданного места', () => {
  assert.strictEqual(L.discovery('goblin', { mode: 'encounter', roll: 4 }).status, 'outside');
  assert.strictEqual(L.discovery('dragon', { mode: 'encounter' }).status, 'referee');
  assert.strictEqual(L.discovery('wolf', { mode: 'encounter' }).status, 'not-applicable');
});

// ---------- население и сохранение ----------

test('население: известный отряд не вызывает RNG', () => {
  const r = rng([]);
  const info = L.populationFor('goblin', { population: { parts: goblinParts(72, 18, 15, 1) } }, r);
  assert.strictEqual(info.status, 'ready');
  assert.strictEqual(info.population.total, 105);
  assert.strictEqual(info.population.allTotal, 106);
  assert.strictEqual(info.population.separateTotal, 1);
  assert.strictEqual(r.used(), 0);
});

test('население: сохранение после нескольких распределений', () => {
  const pop = L.population.known(roles([{ key: 'goblins', count: 90 }]));
  const one = L.population.allocate(pop, [{ id: 'main', roleKey: 'goblins', count: 30 }]);
  const two = L.population.allocate(one.population, [{ id: 'throne', roleKey: 'goblins', count: 20 }]);
  assert.strictEqual(two.population.conservation.total, 90);
  assert.strictEqual(two.population.conservation.assigned, 50);
  assert.strictEqual(two.population.conservation.unassigned, 40);
  assert.strictEqual(two.population.conservation.ok, true);
});

test('население: отсутствующие входят в сохранение', () => {
  let pop = L.population.known(roles([{ key: 'goblins', count: 90 }]));
  pop = L.population.markAbsent(pop, [{ roleKey: 'goblins', count: 10 }]);
  const alloc = L.population.allocate(pop, [{ id: 'main', roleKey: 'goblins', count: 30 }]);
  assert.strictEqual(alloc.population.conservation.assigned, 30);
  assert.strictEqual(alloc.population.conservation.absent, 10);
  assert.strictEqual(alloc.population.conservation.unassigned, 50);
  assert.strictEqual(alloc.population.conservation.ok, true);
});

test('население: недостаток охраны отмечается, а не создаётся', () => {
  const pop = L.population.known(roles([{ key: 'dwarves', count: 10 }]));
  const alloc = L.population.allocate(pop, [{ id: 'main', roleKey: 'dwarves', count: 30 }]);
  assert.strictEqual(alloc.population.total, 10);
  assert.strictEqual(alloc.allocations[0].count, 10);
  assert.strictEqual(alloc.shortages[0].shortfall, 20);
});

test('население: дробные и отрицательные значения отклоняются', () => {
  assert.throws(() => L.population.known([{ key: 'x', count: 1.5 }]), /целым/);
  assert.throws(() => L.population.known([{ key: 'x', count: -1 }]), /неотрицательным/);
});

// ---------- комплекс гоблинов ----------

test('гоблины: 90 гоблинов — 54 м тоннелей, три помещения и тронный зал', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 10
  }, repeat(20));
  assert.strictEqual(lair.structure.tunnelLengthM, 54);
  assert.strictEqual(lair.structure.chambers, 3);
  assert.strictEqual(lair.structure.elements.length, 4);
  assert.strictEqual(lair.structure.throneRoom.separate, true);
});

test('гоблины: 18 гоблинов в доспехах и 15 багбиров, король отдельно', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 10
  }, repeat(20));
  assert.strictEqual(lair.population.byRole.armored, 18);
  assert.strictEqual(lair.population.byRole.bugbears, 15);
  assert.strictEqual(lair.population.byRole.king, 1);
  const king = lair.population.roles.filter((r) => r.key === 'king')[0];
  assert.strictEqual(king.includedInTotal, false);
  assert.strictEqual(lair.population.conservation.separate.total, 1);
});

test('гоблины: лагерь и обычная пещера отличаются от комплекса', () => {
  for (const type of ['camp', 'cave']) {
    const { lair } = finishWith('goblin', {
      populationNumber: 90, lairType: type, sideEntrances: [], mainGuard: 10
    }, repeat(20));
    assert.strictEqual(lair.structure.type.id, type);
    assert.strictEqual(lair.structure.tunnelLengthM, undefined);
    assert.strictEqual(lair.structure.guards.length, 0);
    assert.strictEqual(lair.population.total, 105);
  }
});

test('гоблины: сумма наибольших стен не превышает тоннели', () => {
  const ok = L.structure.validateWalls([{ longestWallM: 12 }, { longestWallM: 12 }, { longestWallM: 10 }, { longestWallM: 10 }], 54);
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.wallSumM, 44);
  const bad = L.structure.validateWalls([12, 12, 12, 20], 54);
  assert.strictEqual(bad.ok, false);
  const missing = L.structure.validateWalls([12, {}], 54);
  assert.strictEqual(missing.ok, null);
  assert.deepStrictEqual(missing.missing, [1]);
});

test('входы: 4–5 — расселина, иначе проложенный ход', () => {
  const fissure = finishWith('goblin', {
    populationNumber: 90, sideEntrances: ['fissure'], mainGuard: 10
  }, repeat(20)).lair;
  assert.strictEqual(fissure.structure.entrances.sides[0].type, 'fissure');
  const built = finishWith('goblin', {
    populationNumber: 90, sideEntrances: ['constructed'], mainGuard: 10,
    decisions: { 'sideGuard:side-1': 5 }
  }, repeat(20)).lair;
  assert.strictEqual(built.structure.entrances.sides[0].type, 'constructed');
});

test('входы: случайные боковые входы дают все ветви', () => {
  const r = rng([6, 2, 2, 3, 3, 4, 5].concat(repeat(30)));
  const st = L.start('goblin', {
    populationNumber: 90, mainGuard: 10,
    decisions: { 'sideGuard:side-1': 2, 'sideGuard:side-2': 2, 'sideGuard:side-3': 2 }
  }, r);
  assert.deepStrictEqual(st.entrances.sides.map((s) => s.type), ['fissure', 'constructed', 'constructed']);
});

test('охрана: главный вход — каждый десятый в доспехе, боковой — без доспехов', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: ['constructed', 'fissure'], mainGuard: 20,
    decisions: { 'sideGuard:side-1': 5 }
  }, repeat(20));
  const guards = lair.structure.guards;
  assert.strictEqual(guards.filter((g) => g.id === 'goblin-main-armored')[0].count, 2);
  assert.strictEqual(guards.filter((g) => g.id === 'goblin-main-guard')[0].count, 18);
  assert.strictEqual(guards.filter((g) => g.id === 'side-1-guard')[0].count, 5);
  assert.strictEqual(lair.population.conservation.assigned, 25);
  assert.strictEqual(lair.population.conservation.ok, true);
});

test('охрана: недостаток гоблинов не создаёт новых', () => {
  // Книжный максимум главной стражи — 100. Прежние 200 обходили
  // валидацию prefills (II7-010-R01). Нехватка остаётся при допустимых 100:
  // требуется 90 без доспехов и 10 в доспехах, доступны 72 и 18.
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 100
  }, repeat(20));
  assert.strictEqual(lair.population.conservation.assigned, 82);
  assert.strictEqual(lair.structure.guardShortages[0].shortfall, 18);
  assert.strictEqual(lair.structure.guards.find(g => g.id === 'goblin-main-guard').count, 72);
  assert.strictEqual(lair.structure.guards.find(g => g.id === 'goblin-main-armored').count, 10);
  assert.strictEqual(lair.population.total, 105);
  assert.strictEqual(lair.population.conservation.ok, true);
});

// ---------- комплекс дварфов ----------

test('дварфы: границы уровней 100/101 и 200/201', () => {
  for (const [count, levels] of [[100, 1], [101, 2], [200, 2], [201, 3]]) {
    const { lair } = finishWith('dwarf', {
      population: { parts: dwarfParts(count) }, sideEntrances: [], mainRunes: 0, chambersPerLevel: 21
    }, repeat(400));
    assert.strictEqual(lair.structure.levelCount, levels, String(count));
    assert.strictEqual(lair.population.conservation.ok, true, String(count));
  }
});

test('дварфы: тронный зал, 12 мастеров и 60 дварфов ограничены населением', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(100, 6, 1, 1) }, sideEntrances: [], mainRunes: 0, chambersPerLevel: 21
  }, repeat(400));
  const mainMasters = lair.structure.guards.filter((g) => g.id === 'dwarf-main-masters')[0];
  const mainGuard = lair.structure.guards.filter((g) => g.id === 'dwarf-main-guard')[0];
  const throneMasters = lair.structure.guards.filter((g) => g.id === 'dwarf-throne-masters')[0] || { count: 0, requested: 12 };
  const throneGuard = lair.structure.guards.filter((g) => g.id === 'dwarf-throne-guard')[0];
  assert.strictEqual(mainMasters.count, 6);
  assert.strictEqual(mainGuard.count, 30);
  assert.strictEqual(throneMasters.count, 0);
  assert.strictEqual(throneMasters.requested, 12);
  assert.strictEqual(throneGuard.count, 60);
  assert.ok(lair.structure.guardShortages.some((s) => s.id === 'dwarf-throne-masters'));
});

test('дварфы: уровни, помещения и вместимость', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(201) }, sideEntrances: [], mainRunes: 0, chambersPerLevel: 25
  }, repeat(400));
  assert.strictEqual(lair.structure.levelCount, 3);
  assert.strictEqual(lair.structure.levels[0].role, 'upper');
  assert.strictEqual(lair.structure.levels[1].role, 'lower');
  assert.deepStrictEqual(lair.structure.chamberCapacity, [1, 10]);
  assert.strictEqual(lair.structure.throneRoom.dimensions.minWidthM, 30);
  assert.strictEqual(lair.structure.throneRoom.dimensions.minLengthM, 60);
});

test('дварфы: проложенный боковой вход — отряд стражи и Руна', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(100, 20, 1, 0) }, sideEntrances: ['constructed'], mainRunes: 0,
    chambersPerLevel: 21, decisions: { 'sideGuardMasters:side-1': 2 }
  }, repeat(400));
  const sideMasters = lair.structure.guards.filter((g) => g.id === 'side-1-masters')[0];
  const sideGuard = lair.structure.guards.filter((g) => g.id === 'side-1-guard')[0];
  assert.strictEqual(sideMasters.count, 2);
  assert.strictEqual(sideGuard.count, 10);
  assert.ok(lair.magic.planned.some((p) => p.entranceId === 'side-1'));
});

test('дварфы: расселина защищена Руной Ловушек', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(100, 4, 1, 0) }, sideEntrances: ['fissure'], mainRunes: 0,
    chambersPerLevel: 21
  }, repeat(400));
  assert.strictEqual(lair.magic.planned.filter((p) => p.placement === 'fissure')[0].id, 'rune-traps');
  assert.strictEqual(lair.magic.patterns[0].status, 'incomplete');
  assert.strictEqual(lair.magic.patterns[0].code, 'missing-mechanical-trap');
});

// ---------- комплекс троллей ----------

test('тролли: границы уровней 300/301 и 600/601', () => {
  for (const [count, levels] of [[300, 1], [301, 2], [600, 2], [601, 3]]) {
    const { lair } = finishWith('troll', {
      population: { parts: trollParts(count, 0) }, sideEntrances: [], mainRunes: 0, mainTrolls: 21, mainLords: 1
    }, repeat(100));
    assert.strictEqual(lair.structure.levelCount, levels, String(count));
    assert.strictEqual(lair.population.conservation.ok, true, String(count));
  }
});

test('тролли: крупное логово — десять владык и двести рядовых, без короля', () => {
  const { lair } = finishWith('troll', {
    largeLair: true, sideEntrances: [], mainRunes: 0, mainTrolls: 21
  }, repeat(200));
  assert.strictEqual(lair.population.byRole.trolls, 200);
  assert.strictEqual(lair.population.byRole['troll-lords'], 10);
  assert.strictEqual(lair.population.byRole['troll-king'], undefined);
  assert.strictEqual(lair.population.byRole.trau, 2);
});

test('тролли: главный вход — к6 владык и 21–30 троллей', () => {
  const { lair } = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: [], mainRunes: 0,
    mainTrolls: 25, mainLords: 3
  }, repeat(100));
  assert.strictEqual(lair.structure.guards.filter((g) => g.id === 'troll-main-lords')[0].count, 3);
  assert.strictEqual(lair.structure.guards.filter((g) => g.id === 'troll-main-guard')[0].count, 25);
});

test('тролли: боковой вход 1–4 — владыка и к6 троллей', () => {
  const { lair } = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: ['constructed'], mainRunes: 0,
    mainTrolls: 21, mainLords: 1
  }, [1, 1, 3, 4].concat(repeat(100)));
  assert.ok(lair.structure.guards.some((g) => g.id === 'side-1-lord'));
  assert.strictEqual(lair.structure.guards.filter((g) => g.id === 'side-1-guard')[0].count, 4);
});

test('тролли: боковой вход 5–6 — два огра', () => {
  const { lair } = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: ['constructed'], mainRunes: 0,
    mainTrolls: 21, mainLords: 1
  }, [1, 1, 5, 1].concat(repeat(100)));
  assert.ok(lair.structure.guards.some((g) => g.id === 'side-1-ogres'));
  assert.strictEqual(lair.structure.guards.filter((g) => g.id === 'side-1-ogres')[0].count, 2);
});

test('тролли: общий клад охраняет король, иначе владыки', () => {
  const withKing = finishWith('troll', {
    population: { parts: trollParts(100, 4, 1, 3, 2) }, sideEntrances: [], mainRunes: 0,
    mainTrolls: 21, mainLords: 1
  }, repeat(100)).lair;
  assert.strictEqual(withKing.structure.hoardGuard.roleKey, 'troll-king');
  const withoutKing = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: [], mainRunes: 0,
    mainTrolls: 21, mainLords: 1
  }, repeat(100)).lair;
  assert.strictEqual(withoutKing.structure.hoardGuard.roleKey, 'troll-lords');
});

// ---------- свартальвы ----------

test('свартальвы: гоблинская архитектура без гоблинского населения и магии', () => {
  const { lair } = finishWith('dark-elf', {
    populationNumber: 90, sideEntrances: []
  }, repeat(20));
  assert.strictEqual(lair.structure.kind, 'dark-elf-cave-complex');
  assert.strictEqual(lair.structure.tunnelLengthM, 54);
  assert.strictEqual(lair.structure.chambers, 3);
  assert.strictEqual(lair.population.byRole.chain, 9);
  assert.strictEqual(lair.population.byRole.leather, 81);
  assert.strictEqual(lair.population.byRole.king, undefined);
  assert.strictEqual(lair.population.roles.some((r) => r.creatureId === 'bugbear'), false);
  assert.strictEqual(lair.structure.guards.length, 0);
  assert.strictEqual(lair.magic.status, 'none');
});

// ---------- охранные Руны ----------

test('Руны: все ветви таблиц дварфов и троллей', () => {
  for (const people of ['dwarf', 'troll']) {
    for (let total = 2; total <= 12; total++) {
      const expected = F.GUARD_RUNES[people][total];
      if (typeof expected === 'string') {
        assert.strictEqual(M.guardTable(people, total).id, expected, people + ' ' + total);
      } else {
        for (let branch = 1; branch <= 6; branch++) {
          assert.strictEqual(M.guardTable(people, total, branch).id, expected[branch], people + ' ' + total + '/' + branch);
        }
      }
    }
  }
});

test('Руны: Рефери может выбрать Руну вместо броска', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(100, 0, 0, 1) }, sideEntrances: [], chambersPerLevel: 21,
    mainRunes: ['rune-paralysis']
  }, repeat(400));
  const pattern = lair.magic.patterns.filter((p) => p.placement === 'main')[0];
  assert.strictEqual(pattern.runeId, 'rune-paralysis');
  assert.strictEqual(pattern.status, 'charged');
  assert.strictEqual(pattern.selected, true);
});

test('Руны: двери 4–5 и перекрёстки 8+', () => {
  assert.strictEqual(M.doorCheck(3).rune, false);
  assert.strictEqual(M.doorCheck(4).rune, true);
  assert.strictEqual(M.doorCheck(5).rune, true);
  assert.strictEqual(M.doorCheck(6).rune, false);
  assert.strictEqual(M.intersectionCheck(7).rune, false);
  assert.strictEqual(M.intersectionCheck(8).rune, true);
  assert.strictEqual(M.intersectionCheck(12).rune, true);
});

test('Руны: четыре узора стоимостью 3 помещаются в предел 12, пятый — нет', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  for (let i = 0; i < 4; i++) {
    const p = M.createPattern({ id: 'p' + i, runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
    assert.strictEqual(M.attach(master, p).status, 'attached');
    assert.strictEqual(M.capacity(master).available, 9 - i * 3);
  }
  const fifth = M.createPattern({ id: 'p5', runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  assert.strictEqual(M.attach(master, fifth).status, 'no-capacity');
  assert.strictEqual(M.capacity(master).available, 0);
});

test('Руны: постоянный фокус уменьшает доступную ёмкость', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-mirage'], permanentMastery: true });
  assert.strictEqual(M.addFocus(master, { runeId: 'rune-mirage', cost: 3 }).status, 'active');
  assert.strictEqual(M.capacity(master).available, 9);
});

test('Руны: снижение предела не уничтожает существующие узоры', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  const p = M.createPattern({ id: 'p', runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  const attached = M.attach(master, p);
  const before = attached.pattern.status;
  M.setLimit(master, 2);
  assert.strictEqual(master.patterns.length, 1);
  assert.strictEqual(master.patterns[0].status, before);
  assert.ok(M.capacity(master).available < 0);
});

test('Руны: срабатывание освобождает занятую стоимость', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  const p = M.createPattern({ id: 'p', runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  const attached = M.attach(master, p).pattern;
  assert.strictEqual(M.capacity(master).available, 9);
  const activated = M.activate(master, attached);
  assert.strictEqual(activated.status, 'spent');
  assert.strictEqual(activated.released, 3);
  assert.strictEqual(M.capacity(master).available, 12);
});

test('Руны: возобновление — 1 Напряжение и полная назначенная стоимость', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  const p = M.createPattern({ id: 'p', runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  const spent = M.activate(master, M.attach(master, p).pattern).pattern;
  const recharged = M.recharge(master, spent);
  assert.strictEqual(recharged.status, 'recharged');
  assert.strictEqual(recharged.tensionAdded, 1);
  assert.strictEqual(recharged.master.tension, 1);
  assert.strictEqual(recharged.occupiedCost, 3);
  assert.strictEqual(M.capacity(master).available, 9);
});

test('Руны: возобновление другим хранителем переносит занятую стоимость', () => {
  const one = M.createMaster({ id: 'one', limit: 12, knownRunes: ['rune-traps'] });
  const two = M.createMaster({ id: 'two', limit: 12, knownRunes: [] });
  const p = M.createPattern({ id: 'p', runeId: 'rune-traps', master: one, trap: trap(), trigger: 'шаг' });
  const spent = M.activate(one, M.attach(one, p).pattern).pattern;
  const recharged = M.recharge(two, spent, { authorized: true });
  assert.strictEqual(recharged.status, 'recharged');
  assert.strictEqual(recharged.pattern.occupiedBy, 'two');
  assert.strictEqual(two.patterns.length, 1);
  assert.strictEqual(M.capacity(two).available, 9);
});

test('Руны: неизвестная Руна не создаётся', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: [] });
  const p = M.createPattern({ id: 'p', runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  assert.strictEqual(p.status, 'incomplete');
  assert.strictEqual(p.code, 'unknown-rune');
});

test('Руны: обученный хранитель возобновляет без знания формулы', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: [] });
  const p = M.createPattern({
    id: 'p', runeId: 'rune-traps', master: M.createMaster({ id: 'creator', limit: 12, knownRunes: ['rune-traps'] }),
    trap: trap(), trigger: 'шаг', authorizedMaintainers: ['m']
  });
  const spent = Object.assign({}, p, { status: 'spent' });
  assert.strictEqual(M.recharge(master, spent).status, 'recharged');
});

test('Руны: владыка троллей возобновляет Ловушки и Мираж своего логова', () => {
  const lord = M.createMaster({ id: 'lord', limit: 18, people: 'troll', role: 'lord', knownRunes: [] });
  for (const runeId of ['rune-traps', 'rune-mirage']) {
    const p = {
      id: 'p-' + runeId, runeId: runeId, status: 'spent', cost: 3, lairOwned: true,
      authorizedMaintainers: [], trap: runeId === 'rune-traps' ? trap() : null, history: []
    };
    assert.strictEqual(M.recharge(lord, p).status, 'recharged', runeId);
  }
});

test('Руны: владыка троллей не создаёт новую Руну без знания', () => {
  const lord = M.createMaster({ id: 'lord', limit: 18, people: 'troll', role: 'lord', knownRunes: [] });
  assert.strictEqual(M.createPattern({ runeId: 'rune-mirage', master: lord, trigger: 'шаг' }).code, 'unknown-rune');
});

test('Руна Ловушек: без механизма узел незавершён', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  const p = M.createPattern({ runeId: 'rune-traps', master: master, trigger: 'шаг' });
  assert.strictEqual(p.status, 'incomplete');
  assert.strictEqual(p.code, 'missing-mechanical-trap');
});

test('Руна Ловушек: сброс механизма не восстанавливает маскировку', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-traps'] });
  const p = M.createPattern({ runeId: 'rune-traps', master: master, trap: trap(), trigger: 'шаг' });
  const spent = M.activate(master, M.attach(master, p).pattern).pattern;
  const reset = M.resetTrap(spent);
  assert.strictEqual(reset.status, 'spent');
  assert.strictEqual(reset.trap.resets, 1);
  assert.ok(/не восстанавливает/.test(reset.note));
});

test('благоприятная Руна без защитников остаётся незавершённой', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-might'] });
  const p = M.createPattern({ runeId: 'rune-might', master: master, trigger: 'нападение' });
  assert.strictEqual(p.status, 'incomplete');
  assert.strictEqual(p.code, 'missing-defenders');
});

test('благоприятная Руна с защитниками и условием создаётся', () => {
  const master = M.createMaster({ id: 'm', limit: 12, knownRunes: ['rune-might'] });
  const p = M.createPattern({ runeId: 'rune-might', master: master, defenders: ['дварфы'], trigger: 'нападение' });
  assert.strictEqual(p.status, 'charged');
});

// ---------- добыча ----------

test('гоблины: количество сокровищ в логове удваивается', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 10
  }, repeat(20));
  assert.strictEqual(lair.treasure.multiplier, 2);
  assert.strictEqual(lair.treasure.entries.every((e) => e.multiplier === 2), true);
  assert.strictEqual(lair.treasure.entries.filter((e) => e.id === 'goblin-king')[0].carried, true);
});

test('дварфы: множители относятся к стоимости предметов', () => {
  const { lair } = finishWith('dwarf', {
    population: { parts: dwarfParts(100, 4, 1, 1) }, sideEntrances: [], mainRunes: 0, chambersPerLevel: 21
  }, repeat(400));
  assert.strictEqual(lair.treasure.valueMultipliersApplyTo, 'items');
  assert.strictEqual(lair.treasure.entries.filter((e) => e.id === 'dwarf-dwarf-king')[0].stored, true);
});

test('тролли: походная, дополнительная и общинная добыча разделены', () => {
  const { lair } = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: [], mainRunes: 0, mainTrolls: 21, mainLords: 1
  }, repeat(100));
  assert.strictEqual(lair.treasure.communal.status, 'needs-decision');
  assert.deepStrictEqual(lair.treasure.communal.ranges, { gold: [100, 600], gems: [1, 100], things: [1, 10] });
  assert.strictEqual(lair.treasure.entries.filter((e) => e.id === 'troll-lords')[0].category, 'additional');
  assert.strictEqual(lair.treasure.entries.filter((e) => e.id === 'troll-lords')[0].carriedBy, 'rank-troll');
});

test('тролли: известный общий клад разрешается без новых бросков', () => {
  const { lair, rng: r } = finishWith('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: [], mainRunes: 0, mainTrolls: 21, mainLords: 1,
    communalTreasure: { gold: 300, gems: 5, things: 2 }
  }, repeat(100));
  assert.strictEqual(lair.treasure.communal.status, 'resolved');
  assert.strictEqual(lair.treasure.communal.hoard.coins.gold, 300);
  assert.strictEqual(lair.treasure.communal.hoard.slots.gems, 5);
  assert.strictEqual(lair.treasure.communal.hoard.slots.other, 2);
});

test('джинн: пещера — отдельные к3 джиннов и к3 клада', () => {
  const { lair } = finishWith('djinn', { lairKind: 'cave' }, [3, 5].concat(repeat(200)));
  assert.strictEqual(lair.population.byRole.djinns, 2);
  assert.strictEqual(lair.treasure.entries.length, 3);
});

test('джинн: замок — 1–10 джиннов, повелитель и к6 постоянных Чар', () => {
  const { lair, state } = finishWith('djinn', {
    lairKind: 'castle', ordinaryDjinn: 3, permanentSpells: 4
  }, repeat(300));
  assert.strictEqual(lair.population.byRole.djinns, 3);
  assert.strictEqual(lair.population.byRole['djinn-lord'], 1);
  assert.strictEqual(state.popInfo.spells.length, 4);
  assert.ok(state.popInfo.spells.every((s) => s.name === 'Ветер' || s.name === 'Вдохновение'));
  assert.strictEqual(lair.treasure.entries.length, 4);
});

test('ифрит: заточение одним множителем меняет ранения, ПН и клад', () => {
  const { lair } = finishWith('ifrit', { trapped: true, trapMultiplier: 4 }, repeat(300));
  const ifrit = lair.population.roles[0];
  assert.strictEqual(ifrit.wounds, 36);
  assert.strictEqual(ifrit.pn, 160);
  assert.strictEqual(lair.treasure.entries[0].hoard.countMultiplier, 4);
});

test('нага: самоцветы во лбу отдельно от кладов', () => {
  const { lair } = finishWith('naga', {}, [1, 1, 1, 1, 1, 1].concat(repeat(300)));
  const gems = lair.treasure.entries.filter((e) => e.id === 'naga-gems')[0];
  const hoards = lair.treasure.entries.filter((e) => e.id.indexOf('naga-hoard') === 0);
  assert.strictEqual(gems.category, 'individual');
  assert.strictEqual(gems.gems.length, 1);
  assert.strictEqual(hoards.length, 1);
  assert.strictEqual(gems.gems[0].valueSilver, 5000);
});

test('кентавр: население, спутники и один бросок сокровищ', () => {
  const { lair } = finishWith('centaur', {}, repeat(300));
  assert.ok(lair.population.byRole.men >= 1);
  assert.ok(lair.population.byRole.women >= 2);
  assert.ok(lair.population.byRole.children >= 1);
  assert.strictEqual(lair.treasure.entries.filter((e) => e.category === 'stored').length, 1);
});

test('грифон: гнездо удваивает число и даёт к6 бросков сокровищ', () => {
  const { lair } = finishWith('griffin', { number: 3, nest: true, terrain: 'forest' }, [2].concat(repeat(300)));
  assert.strictEqual(lair.population.byRole.griffins, 6);
  assert.strictEqual(lair.treasure.rolls, 2);
  assert.strictEqual(lair.treasure.entries.length, 2);
});

test('рух: взрослые, яйца и сокровища сохраняются', () => {
  const { lair } = finishWith('roc', {}, [4, 4, 2].concat(repeat(300)));
  assert.strictEqual(lair.population.total, 3);
  assert.strictEqual(lair.population.roles.filter((r) => r.key.indexOf('roc-egg') === 0).length, 1);
  assert.strictEqual(lair.structure.roc.eggs.length, 1);
  assert.strictEqual(lair.treasure.entries[0].nest.roll, 2);
});

test('гидра: одно существо, а не девять монстров', () => {
  const { lair } = finishWith('hydra', {}, []);
  assert.strictEqual(lair.population.total, 1);
  assert.strictEqual(lair.population.roles[0].heads, 9);
});

test('эльфийский замок: известное число бросков казны принимается', () => {
  const { lair } = finishWith('elf', { castlePopulation: 50, treasuryRolls: 2 }, repeat(100));
  assert.strictEqual(lair.treasure.status, 'resolved');
  assert.strictEqual(lair.treasure.entries.length, 2);
  assert.strictEqual(lair.treasure.multiplier, 1);
});

test('замок фей: казна — вдвое больше бросков', () => {
  const { lair } = finishWith('fairy', { castlePopulation: 30, treasuryRolls: 2 }, repeat(100));
  assert.strictEqual(lair.treasure.entries.length, 4);
  assert.strictEqual(lair.treasure.multiplier, 2);
});

test('эльфийский замок: без числа бросков добыча не выдумывается', () => {
  const { lair } = finishWith('elf', { castlePopulation: 50 }, repeat(100));
  assert.strictEqual(lair.treasure.status, 'needs-decision');
  assert.strictEqual(lair.treasure.entries.length, 0);
  assert.ok(lair.unresolved.some((u) => u.code === 'treasure-unresolved'));
});

test('уникальные артефакты не дублируются', () => {
  const first = P.treasures.magic.artifact({ id: '22' });
  assert.strictEqual(first.status, 'present');
  const again = P.treasures.magic.artifact({ id: '22', state: { '22': { copies: 1 } } });
  assert.strictEqual(again.status, 'unavailable');
});

test('большой клад раскрывается выборочно, а не тысячами предметов', () => {
  const hoard = L.treasure.fromCounts({ gems: 300, other: 100 });
  const expanded = P.hoards.expand(hoard, rng(repeat(2000)), { limit: 20 });
  assert.strictEqual(expanded.status, 'needs-selective-expansion');
});

// ---------- состояние ----------

test('состояние: известное население не вызывает RNG', () => {
  const r = rng([]);
  const info = L.populationFor('ogre', { population: roles([{ key: 'ogres', count: 12 }, { key: 'ogresses', count: 4 }]) }, r);
  assert.strictEqual(info.status, 'ready');
  assert.strictEqual(r.used(), 0);
});

test('состояние: известная добыча не вызывает RNG и не меняется', () => {
  const known = { status: 'known', entries: [{ id: 'known-loot', category: 'stored', coins: { gold: 7 } }] };
  const r = rng([]);
  const st = L.start('goblin', {
    mode: 'prepare', population: { parts: goblinParts(72, 18, 15, 1) },
    sideEntrances: [], mainGuard: 10, treasure: known
  }, r);
  const lair = L.finish(st, {}, r);
  assert.strictEqual(r.used(), 0);
  assert.strictEqual(lair.treasure.status, 'known');
  assert.strictEqual(lair.treasure.entries[0].id, 'known-loot');
});

test('состояние: продолжение после решения не повторяет броски', () => {
  const r = rng(repeat(5000));
  const st = L.start('dwarf', { mode: 'prepare', sideEntrances: [], mainRunes: 0 }, r);
  assert.ok(st.decisions.some((d) => d.id === 'chambersPerLevel'));
  const pending = L.finish(st, {}, r);
  assert.strictEqual(pending.status, 'needs-decision');
  const usedBefore = r.used();
  const lair = L.finish(st, { chambersPerLevel: 21 }, r);
  assert.strictEqual(lair.status, 'ready');
  const usedAfter = r.used();
  assert.ok(usedAfter > usedBefore);
  const again = L.finish(st, { chambersPerLevel: 21 }, r);
  assert.strictEqual(again.status, 'ready');
  assert.strictEqual(r.used(), usedAfter);
});

test('состояние: встреча и логово ссылаются на одних обитателей', () => {
  const r = rng(repeat(200));
  const party = P.fae.populations.goblin({ population: 90 }, r);
  const enc = { people: 'goblin', kind: 'lair', parts: party.parts, total: party.total };
  const st = L.fromEncounter(enc, { articleId: 'goblin', sideEntrances: [], mainGuard: 10 });
  assert.strictEqual(st.population.total, party.total);
  assert.strictEqual(st.generated.population, false);
  const lair = L.finish(st, {}, rng([]));
  assert.strictEqual(lair.treasure.status, 'not-created');
  assert.strictEqual(lair.population.roles.filter((x) => x.key === 'king').length, 1);
});

test('состояние: исправление численности сохраняет факты; удаление помещений требует согласования', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 10
  }, repeat(20));
  const before = JSON.stringify(lair);
  const corrected = L.correctPopulation(lair, { unarmored: 42, armored: 10 });
  assert.strictEqual(corrected.status, 'conflict');
  assert.ok(corrected.conflicts.some(c => c.field === 'structure.chambers'));
  assert.strictEqual(JSON.stringify(lair), before);
  assert.strictEqual(JSON.stringify(corrected.lair), before);
  const safe = L.correctPopulation(lair, { unarmored: 75 });
  assert.strictEqual(safe.status, 'updated');
  assert.strictEqual(safe.lair.structure.tunnelLengthM, 55.8);
  assert.strictEqual(safe.lair.structure.chambers, 3);
  assert.deepStrictEqual(safe.lair.structure.elements, lair.structure.elements);
  assert.deepStrictEqual(safe.lair.population.assigned, lair.population.assigned);
  assert.deepStrictEqual(safe.lair.magic, lair.magic);
  assert.deepStrictEqual(safe.lair.treasure, lair.treasure);
});

test('состояние: JSON сохраняет решения и структуру', () => {
  const { lair } = finishWith('goblin', {
    populationNumber: 90, sideEntrances: [], mainGuard: 10
  }, repeat(20));
  const json = L.serialize(lair);
  const back = L.deserialize(json);
  assert.strictEqual(back.status, 'ready');
  assert.strictEqual(back.structure.tunnelLengthM, 54);
  assert.strictEqual(back.population.total, lair.population.total);
  assert.strictEqual(back.values.mainGuard, 10);
  assert.strictEqual(JSON.stringify(back), json);
});

test('состояние: повторная сборка не перебрасывает известные факты', () => {
  const r = rng(repeat(1000));
  const st = L.start('troll', {
    population: { parts: trollParts(100, 4, 0, 3, 2) }, sideEntrances: [], mainRunes: 0,
    mainTrolls: 21, mainLords: 1
  }, r);
  const first = L.finish(st, { communalTreasure: { gold: 100, gems: 1, things: 1 } }, r);
  const used = r.used();
  const second = L.finish(st, { communalTreasure: { gold: 100, gems: 1, things: 1 } }, r);
  assert.strictEqual(second.status, 'ready');
  assert.strictEqual(r.used(), used);
  assert.strictEqual(JSON.stringify(first.treasure), JSON.stringify(second.treasure));
});

test('состояние: уровень бокового входа задаётся Рефери без броска', () => {
  const state = L.create('dwarf', { decisions: { chambersPerLevel: 21 } }, rng(repeat(1000, 3)));
  assert.strictEqual(state.status, 'ready');
  const side = state.structure.sideEntranceLevels[0];
  assert.ok(side);
  L.setSideEntranceLevel(state, side.sideId, 1);
  assert.strictEqual(state.structure.sideEntranceLevels[0].level, 1);
  L.setSideEntranceLevel(state, side.sideId, null);
  assert.strictEqual(state.structure.sideEntranceLevels[0].level.status, 'referee');
});

// ---------- сводка ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  for (const f of failures) {
    console.log('\n--- ' + f.name + ' ---');
    console.log(f.err && f.err.stack ? f.err.stack : f.err);
  }
  process.exit(1);
}
