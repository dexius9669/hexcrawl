#!/usr/bin/env node
// Нормативные тесты II.5: путешествие, ориентирование, встречи,
// обнаружение, внезапность, реакция, расположение, подкрепления, погоня.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const F = require('./encounter-procedures.js');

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

const rng = (faces) => P.createRollSource(faces || []);
const used = (r) => r.used();
const near = (a, b, eps) => Math.abs(a - b) <= (eps === undefined ? 1e-9 : eps);
const sumParts = (parts) => parts.reduce((s, p) => s + p.count, 0);

// ---------- ПУТЕШЕСТВИЕ ----------

test('путешествие: все семь способов и скорости из книги', () => {
  assert.strictEqual(P.travel.methods.length, 7);
  for (const m of F.travel.methods) {
    assert.strictEqual(P.travel.method(m.id).speed, m.speed, m.id);
    const plan = P.travel.planDay({ method: m.id, terrain: 'open', distance: 1 });
    assert.strictEqual(plan.effectiveSpeed, m.speed, m.id);
  }
});

test('путешествие: походный день 12/8/4', () => {
  assert.deepStrictEqual(P.travel.day, Object.assign({}, F.travel.day, { note: P.travel.day.note }));
  assert.strictEqual(P.travel.day.travelHours, 12);
  assert.strictEqual(P.travel.day.sleepHours, 8);
  assert.strictEqual(P.travel.day.campHours, 4);
});

test('путешествие: пони в труднопроходимой местности — 1,5 гекса', () => {
  const plan = P.travel.planDay({ method: 'pony', terrain: 'difficult' });
  assert.strictEqual(plan.status, 'complete');
  assert.strictEqual(plan.effectiveSpeed, 1.5);
  assert.strictEqual(plan.travelled, 1.5);
});

test('путешествие: пони с активным поиском в труднопроходимой — 0,75', () => {
  const plan = P.travel.planDay({ method: 'pony', terrain: 'difficult', activity: 'search' });
  assert.strictEqual(plan.effectiveSpeed, 0.75);
  assert.strictEqual(plan.travelled, 0.75);
});

test('путешествие: пригодная дорога возвращает пони 3 гекса', () => {
  const plan = P.travel.planDay({ method: 'pony', terrain: 'difficult', road: true });
  assert.strictEqual(plan.effectiveSpeed, 3);
  assert.strictEqual(plan.travelled, 3);
  assert.strictEqual(plan.segments[0].roadRemoved, true);
});

test('путешествие: непригодная дорога не снимает ограничение', () => {
  const plan = P.travel.planDay({ method: 'pony', terrain: 'difficult', road: 'unsuitable' });
  assert.strictEqual(plan.effectiveSpeed, 1.5);
});

test('путешествие: дорога не меняет класс встречи', () => {
  assert.strictEqual(P.travel.encounterClass('mountains'), 'difficult');
  assert.strictEqual(P.travel.planDay({ method: 'pony', terrain: 'mountains', road: true }).segments[0].encounterClass, 'difficult');
});

test('путешествие: обременение — половина скорости', () => {
  const plan = P.travel.planDay({ method: 'horse', terrain: 'open', encumbrance: 'encumbered' });
  assert.strictEqual(plan.restrictions.factor, 0.5);
  assert.strictEqual(plan.travelled, 2);
});

test('путешествие: перегрузка — четверть скорости', () => {
  const plan = P.travel.planDay({ method: 'horse', terrain: 'open', load: 'overloaded' });
  assert.strictEqual(plan.restrictions.factor, 0.25);
  assert.strictEqual(plan.travelled, 1);
});

test('путешествие: обременение и утомление не перемножаются', () => {
  const plan = P.travel.planDay({ method: 'horse', terrain: 'open', encumbrance: 'encumbered', condition: 'fatigued' });
  assert.strictEqual(plan.restrictions.factor, 0.5);
});

test('путешествие: перегрузка и изнурение дают четверть, не шестнадцатую', () => {
  const plan = P.travel.planDay({ method: 'horse', terrain: 'open', load: 'overloaded', condition: 'exhausted' });
  assert.strictEqual(plan.restrictions.factor, 0.25);
});

test('путешествие: смешанные открытые и трудные гексы', () => {
  const plan = P.travel.planDay({
    method: 'horse',
    segments: [{ terrain: 'open', distance: 2 }, { terrain: 'difficult', distance: 1 }]
  });
  assert.strictEqual(plan.status, 'complete');
  assert.strictEqual(plan.travelled, 3);
  assert.strictEqual(plan.dayFractionUsed, 1);
});

test('путешествие: дробный переход сохраняется', () => {
  const plan = P.travel.planDay({ method: 'pony', terrain: 'difficult', distance: 2, dayFraction: 0.75 });
  assert.strictEqual(plan.status, 'partial');
  assert.strictEqual(plan.travelled, 1.125);
  assert.strictEqual(plan.pending.remainingHexes, 0.875);
});

test('путешествие: остаток переходит на следующий день', () => {
  const first = P.travel.planDay({ method: 'pony', terrain: 'difficult', distance: 2, dayFraction: 0.75 });
  const second = P.travel.planDay({ method: 'pony', carry: first.pending });
  assert.strictEqual(second.status, 'complete');
  assert.strictEqual(second.travelled, 0.875);
});

test('путешествие: незавершённый маршрут продолжает и следующие сегменты', () => {
  const first = P.travel.planDay({
    method: 'pony', dayFraction: 0.5,
    segments: [{ terrain: 'difficult', distance: 1 }, { terrain: 'open', distance: 1 }]
  });
  assert.strictEqual(first.status, 'partial');
  const second = P.travel.continueDay(first, { method: 'pony' });
  assert.strictEqual(second.status, 'complete');
  assert.ok(second.travelled > 0);
});

test('путешествие: допустимая доля дня и остаток', () => {
  const plan = P.travel.planDay({ method: 'foot', terrain: 'open', distance: 2, spentFraction: 0.25 });
  assert.strictEqual(plan.dayFraction, 0.75);
  assert.strictEqual(plan.travelled, 1.5);
});

test('путешествие: смена способа и активности внутри дня', () => {
  const plan = P.travel.planDay({
    method: 'foot',
    segments: [
      { terrain: 'open', distance: 1 },
      { method: 'horse', terrain: 'open', distance: 1 },
      { terrain: 'open', distance: 1, activity: 'search' }
    ]
  });
  assert.strictEqual(plan.segments[0].speed, 2);
  assert.strictEqual(plan.segments[1].speed, 4);
  assert.strictEqual(plan.segments[2].speed, 1);
});

test('путешествие: загнанные лошади дают 6 гексов', () => {
  const plan = P.travel.planDay({ method: 'horse', driven: true, terrain: 'open' });
  assert.strictEqual(plan.segments[0].baseSpeed, 6);
  assert.strictEqual(plan.travelled, 6);
});

test('путешествие: смерть загнанной лошади на 1–2', () => {
  const r = rng([1, 2, 3]);
  const result = P.travel.drivenHorses({ horses: 3 }, r);
  assert.strictEqual(result.deaths, 2);
  assert.strictEqual(result.survivors, 1);
  assert.strictEqual(result.unsuitableForRiding, true);
  assert.strictEqual(used(r), 3);
});

test('путешествие: выжившая загнанная лошадь непригодна для езды', () => {
  const result = P.travel.drivenHorses({ horses: 2 }, rng([3, 4]));
  assert.strictEqual(result.deaths, 0);
  assert.strictEqual(result.unsuitableForRiding, true);
});

test('путешествие: перегруженный транспорт не начинает переход', () => {
  const check = P.travel.vehicleCheck({ method: 'cart', capacity: 60, load: 61 });
  assert.strictEqual(check.status, 'overloaded');
  const plan = P.travel.planDay({ method: 'cart', capacity: 60, load: 61, terrain: 'open' });
  assert.strictEqual(plan.status, 'invalid');
  assert.strictEqual(plan.rng, false);
});

test('путешествие: транспорт в пределах вместимости', () => {
  assert.strictEqual(P.travel.vehicleCheck({ method: 'wagon', capacity: 120, load: 120 }).status, 'ok');
});

test('путешествие: непроходимая местность — решение Рефери', () => {
  const plan = P.travel.planDay({ method: 'foot', impassable: true });
  assert.strictEqual(plan.status, 'referee');
  assert.strictEqual(plan.reason, 'impassable');
});

test('путешествие: скорость отряда по самому медленному', () => {
  assert.strictEqual(P.travel.partySpeed({ speeds: [4, 2, 3] }), 2);
  assert.strictEqual(P.travel.partySpeed({ baseSpeed: 5, speeds: [4] }), 5);
});

test('путешествие: коэффициенты активности', () => {
  for (const id of Object.keys(F.travel.activities)) {
    assert.strictEqual(P.travel.activity(id).factor, F.travel.activities[id], id);
  }
});

// ---------- ОРИЕНТИРОВАНИЕ ----------

test('ориентирование: обычная местность — потеря на 1–2', () => {
  assert.strictEqual(P.navigation.check({ intended: 'north', terrain: 'forest' }, rng([2, 1])).lost, true);
  assert.strictEqual(P.navigation.check({ intended: 'north', terrain: 'forest' }, rng([3])).lost, false);
});

test('ориентирование: пустыня — потеря на 1–3', () => {
  assert.strictEqual(P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([3, 1])).lost, true);
  assert.strictEqual(P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([4])).lost, false);
});

test('ориентирование: болото — потеря на 1–3', () => {
  assert.strictEqual(P.navigation.check({ intended: 'north', terrain: 'swamp' }, rng([3, 1])).lost, true);
});

test('ориентирование: дорога, река, знакомая местность и ориентир отменяют бросок', () => {
  for (const key of ['road', 'river', 'familiar', 'landmarks']) {
    const r = rng([]);
    const result = P.navigation.check({ intended: 'north', [key]: true }, r);
    assert.strictEqual(result.status, 'exempt', key);
    assert.strictEqual(used(r), 0, key);
  }
});

test('ориентирование: ошибка никогда не указывает на задуманное направление', () => {
  for (let face = 1; face <= 5; face++) {
    const result = P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([1, face]));
    assert.strictEqual(result.status, 'lost');
    assert.notStrictEqual(result.actualDirection.id, 'north');
  }
});

test('ориентирование: пять возможных ошибочных направлений', () => {
  const seen = new Set();
  for (let face = 1; face <= 5; face++) {
    seen.add(P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([1, face])).actualDirection.id);
  }
  assert.strictEqual(seen.size, 5);
  assert.ok(!seen.has('north'));
});

test('ориентирование: неверное направление сохраняется без нового броска', () => {
  const first = P.navigation.check({ intended: 'south', terrain: 'desert' }, rng([1, 2]));
  const r = rng([]);
  const repeated = P.navigation.check({ intended: 'south', terrain: 'desert', mistake: first.referee }, r);
  assert.strictEqual(repeated.status, 'lost');
  assert.strictEqual(repeated.actualDirection.id, first.actualDirection.id);
  assert.strictEqual(used(r), 0);
});

test('ориентирование: игрокам не раскрывается точное направление ошибки', () => {
  const result = P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([1, 3]));
  const player = JSON.stringify(result.player);
  assert.ok(player.indexOf(result.actualDirection.name) < 0);
  assert.ok(player.indexOf('Северо-Восток') < 0);
});

test('ориентирование: обнаружение ошибки не раскрывает местоположение', () => {
  const first = P.navigation.check({ intended: 'north', terrain: 'desert' }, rng([1, 1]));
  const discovered = P.navigation.discover(first);
  assert.strictEqual(discovered.status, 'discovered');
  assert.strictEqual(discovered.discovered, true);
  assert.ok(JSON.stringify(discovered.player).indexOf(first.actualDirection.name) < 0);
});

test('ориентирование: порядок шести направлений сохранён', () => {
  assert.deepStrictEqual(P.navigation.directions.map((d) => d.name), F.navigation.directions);
});

test('ориентирование: случайное направление — одна из шести сторон', () => {
  for (let face = 1; face <= 6; face++) {
    assert.strictEqual(P.navigation.randomDirection(rng([face])).index, face - 1);
  }
});

test('ориентирование: размещение внутри гекса и 6 = противоположный край', () => {
  const six = P.navigation.withinHex(rng([1, 6]));
  assert.strictEqual(six.sixths, 6);
  assert.strictEqual(six.km, 10);
  assert.strictEqual(six.oppositeEdge, true);
  const one = P.navigation.withinHex(rng([1, 1]));
  assert.ok(near(one.km, 10 / 6));
});

// ---------- ЕЖЕДНЕВНАЯ ВСТРЕЧА ----------

test('встреча: границы времени встречи', () => {
  for (const period of Object.keys(F.encounters.time)) {
    for (const face of F.encounters.time[period]) {
      assert.strictEqual(P.encounters.timePeriod(face), period, face);
    }
  }
});

test('встреча: открытая местность — только 6', () => {
  assert.strictEqual(P.encounters.probabilityFor('open').faces.join(','), '6');
  assert.strictEqual(P.encounters.check('open', { encounterRoll: 5 }, rng([])).encounter, false);
  assert.strictEqual(P.encounters.check('open', { encounterRoll: 6 }, rng([])).encounter, true);
});

test('встреча: пересечённая местность — 5–6', () => {
  assert.strictEqual(P.encounters.check('forest', { encounterRoll: 4 }, rng([])).encounter, false);
  assert.strictEqual(P.encounters.check('forest', { encounterRoll: 5 }, rng([])).encounter, true);
});

test('встреча: труднопроходимая местность — 4–6', () => {
  assert.strictEqual(P.encounters.check('mountains', { encounterRoll: 3 }, rng([])).encounter, false);
  assert.strictEqual(P.encounters.check('mountains', { encounterRoll: 4 }, rng([])).encounter, true);
});

test('встреча: неудачная проверка не бросает таблицу существ', () => {
  const r = rng([1, 4]);
  const result = P.encounters.dailyCheck({ terrain: 'open' }, r);
  assert.strictEqual(result.status, 'no-encounter');
  assert.strictEqual(used(r), 2);
});

test('встреча: стоянка не отменяет ежедневную проверку', () => {
  const result = P.encounters.dailyCheck({ terrain: 'open', stationary: true, timeRoll: 1, encounterRoll: 6 });
  assert.strictEqual(result.status, 'encounter');
});

test('встреча: столбец таблицы задаёт местность, если она не указана', () => {
  const result = P.encounters.dailyCheck({ column: 'forest', timeRoll: 1, encounterRoll: 5 });
  assert.strictEqual(result.terrain, 'forest');
  assert.strictEqual(result.status, 'encounter');
});

test('встреча: смешанный маршрут определяет местность по времени', () => {
  const result = P.encounters.dailyCheck({
    timeRoll: 3,
    encounterRoll: 4,
    periodTerrain: { morning: 'open', day: 'mountains', evening: 'open' }
  });
  assert.strictEqual(result.terrain, 'mountains');
  assert.strictEqual(result.status, 'encounter');
});

test('встреча: вечер и ночь не считаются ночью автоматически', () => {
  const result = P.encounters.dailyCheck({
    timeRoll: 5,
    encounterRoll: 6,
    periodTerrain: { evening: 'open', night: 'swamp' }
  });
  assert.strictEqual(result.status, 'needs-context');
  assert.deepStrictEqual(result.needs, ['night']);
});

test('встреча: известная местная встреча не отменяет ежедневную проверку', () => {
  const state = P.encounters.run({
    mode: 'prepared', prepared: { articleId: 'wolf' }, total: 4, terrain: 'open',
    timeRoll: 1, encounterRoll: 5, activity: 'marching'
  }, rng([]));
  assert.strictEqual(state.status, 'no-encounter');
});

test('встреча: подготовленная встреча имеет приоритет над таблицей', () => {
  const r = rng([]);
  const state = P.encounters.run({
    mode: 'prepared', prepared: { articleId: 'wolf' }, total: 4, terrain: 'open',
    timeRoll: 1, encounterRoll: 6, activity: 'marching'
  }, r);
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.articleId, 'wolf');
  assert.strictEqual(state.table, null);
  assert.strictEqual(used(r), 0);
});

test('встреча: ручная встреча без столбца и карты', () => {
  const state = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching' }, rng([]));
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.generation.articleId, 'wolf');
});

test('встреча: контекст приостанавливает выбор без переброса 2к6', () => {
  const state = P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  });
  const paused = P.encounters.advance(state, null, rng([]));
  assert.strictEqual(paused.status, 'needs-context');
  assert.deepStrictEqual(paused.pending.needs, ['time']);
  assert.deepStrictEqual(paused.table.dice, [5, 5]);
  const resumed = P.encounters.advance(paused, { context: { time: 'night' } }, rng([2, 1, 1, 1, 1, 1, 2, 1]));
  assert.strictEqual(resumed.articleId, 'goblin');
  assert.deepStrictEqual(resumed.table.dice, [5, 5]);
});

test('встреча: повторное продолжение не перебрасывает таблицу', () => {
  const state = P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  });
  const paused = P.encounters.advance(state, null, rng([]));
  const r = rng([2, 1, 1, 1, 1, 1, 2, 1]);
  const first = P.encounters.advance(paused, { context: { time: 'night' } }, r);
  assert.deepStrictEqual(first.table.dice, [5, 5]);
  assert.strictEqual(first.status, 'completed');
});

test('встреча: нет допустимого варианта — признаки присутствия без переброса', () => {
  const state = P.encounters.run({
    mode: 'daily', terrain: 'rivers', column: 'rivers', context: { water: 'none' },
    timeRoll: 3, encounterRoll: 6, tableDice: [1, 2], activity: 'marching'
  }, rng([]));
  assert.strictEqual(state.status, 'signs');
  assert.strictEqual(state.terminal.reason, 'no-valid');
});

test('встреча: явная местная встреча заменяет пустой результат', () => {
  const state = P.encounters.run({
    mode: 'daily', terrain: 'rivers', column: 'rivers', context: { water: 'none' },
    timeRoll: 3, encounterRoll: 6, tableDice: [1, 2], localEncounter: 'wolf', total: 4,
    activity: 'marching'
  }, rng([]));
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.articleId, 'wolf');
});

test('встреча: вариант сохраняется при генерации', () => {
  const result = P.encounters.generate('lycanthrope-wolf', { total: 2 }, rng([]));
  assert.strictEqual(result.status, 'resolved');
  assert.strictEqual(result.articleId, 'lycanthrope-wolf');
  assert.strictEqual(result.result.form, 'wolf');
});

test('встреча: все результаты действий 2–12', () => {
  for (let n = 2; n <= 12; n++) {
    assert.strictEqual(P.encounters.activity({ sum: n }).activity.id, F.encounters.activity[n], String(n));
  }
});

test('встреча: известное действие не бросает', () => {
  const r = rng([]);
  const result = P.encounters.activity({ known: 'marching' }, r);
  assert.strictEqual(result.activity.id, 'marching');
  assert.strictEqual(used(r), 0);
});

test('встреча: контекст после внутренней к6 ячейки не перебрасывает её', () => {
  const r = rng([1]);
  const result = P.resolveCell('forest', 5, { time: 'day' }, r, null, { cellRoll: 1 });
  assert.strictEqual(result.status, 'resolved');
  assert.strictEqual(result.rolls[0].face, 1);
  assert.strictEqual(used(r), 1);
});

test('встреча: сохранённая к6 замены не перебрасывается', () => {
  const r = rng([]);
  const result = P.resolveCell('thickets', 11, { trail: true }, r, null, { replacementRoll: 4 });
  assert.strictEqual(result.status, 'resolved');
  assert.strictEqual(result.rolls[0].face, 4);
  assert.strictEqual(result.selected, 'human-bandits');
  assert.strictEqual(used(r), 0);
});

// ---------- ОБНАРУЖЕНИЕ ----------

test('обнаружение: все восемь границ численности', () => {
  for (const bracket of F.detection.brackets) {
    for (const size of [bracket.min, bracket.max]) {
      if (!isFinite(size)) continue;
      const row = P.detection.bracket(size);
      assert.strictEqual(row.threshold, bracket.threshold, String(size));
      assert.strictEqual(row.modifier, bracket.modifier, String(size));
    }
  }
});

test('обнаружение: скрывающийся определяет порог, ищущий — поправку', () => {
  const result = P.detection.check({
    hiding: { size: 20 }, searching: { size: 40 }, terrain: 'forest', dice: [4, 4]
  });
  assert.strictEqual(result.threshold, 8);
  assert.strictEqual(result.searchingBracket.modifier, 2);
  assert.strictEqual(result.total, 8);
  assert.strictEqual(result.detected, true);
});

test('обнаружение: контрольный пример 2к6 против 8+', () => {
  const result = P.detection.check({
    hiding: { size: 20 }, searching: { size: 40 }, terrain: 'forest', dice: [3, 4]
  });
  assert.strictEqual(result.threshold, 8);
  assert.strictEqual(result.modifier, 0);
  assert.strictEqual(result.detected, false);
});

test('обнаружение: конь — 3, повозка — 15, воздушный разведчик — 1000', () => {
  assert.strictEqual(P.detection.effectiveSize({ horses: 1 }), 3);
  assert.strictEqual(P.detection.effectiveSize({ wagons: 1 }), 15);
  assert.strictEqual(P.detection.effectiveSize({ airborne: 1 }, { forSearch: true }), 1000);
  assert.strictEqual(P.detection.effectiveSize({ airborne: 1 }, { forSearch: false }), 1);
});

test('обнаружение: всадник не считается дважды', () => {
  assert.strictEqual(P.detection.effectiveSize({ horses: 2 }), 6);
});

test('обнаружение: прямая эффективная численность', () => {
  assert.strictEqual(P.detection.effectiveSize({ effective: 77 }), 77);
  assert.strictEqual(P.detection.effectiveSize({ size: 16 }), 16);
});

test('обнаружение: независимые группы проверяются отдельно', () => {
  const r = rng([1, 1, 6, 6]);
  const results = P.detection.independentChecks([
    { id: 'a', hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open' },
    { id: 'b', hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open' }
  ], r);
  assert.strictEqual(results.length, 2);
  assert.strictEqual(results[0].detected, false);
  assert.strictEqual(results[1].detected, true);
  assert.strictEqual(used(r), 4);
});

test('обнаружение: поправки местности', () => {
  assert.strictEqual(P.detection.terrainModifier('open').modifier, 0);
  assert.strictEqual(P.detection.terrainModifier('mountains').modifier, -1);
  assert.strictEqual(P.detection.terrainModifier('forest').modifier, -2);
  assert.strictEqual(P.detection.terrainModifier('swamp').modifier, -3);
  assert.strictEqual(P.detection.terrainModifier('city').modifier, -3);
});

test('обнаружение: отсутствие активного поиска — минус 2', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', activeSearch: false, dice: [6, 6]
  });
  assert.strictEqual(result.modifiers.noActiveSearch, -2);
});

test('обнаружение: хорошо различимые следы — плюс 2', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', tracks: true, dice: [4, 4]
  });
  assert.strictEqual(result.modifiers.tracks, 2);
});

test('обнаружение: Егерь при поиске +1 только в знакомой среде', () => {
  const withFamiliar = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'forest',
    rangerSearch: true, rangerFamiliar: true, dice: [4, 4]
  });
  assert.strictEqual(withFamiliar.modifiers.rangerSearch, 1);
  const without = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'forest',
    rangerSearch: true, rangerFamiliar: false, dice: [4, 4]
  });
  assert.strictEqual(without.modifiers.rangerSearch, 0);
});

test('обнаружение: Егерь при уклонении — минус 1', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'forest',
    rangerEvasion: true, rangerFamiliar: true, dice: [4, 4]
  });
  assert.strictEqual(result.modifiers.rangerEvasion, -1);
});

test('обнаружение: явная поправка Рефери', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', override: -2, dice: [4, 4]
  });
  assert.strictEqual(result.modifiers.override, -2);
});

test('обнаружение: натуральные 12 успешны при неблагоприятных поправках', () => {
  const result = P.detection.check({
    hiding: { size: 5 }, searching: { size: 1 }, terrain: 'forest', dice: [6, 6]
  });
  assert.strictEqual(result.threshold, 10);
  assert.strictEqual(result.total, 9);
  assert.strictEqual(result.detected, true);
  assert.strictEqual(result.naturalTwelve, true);
});

test('обнаружение: натуральные 1,1 не отменяют успех автоматически', () => {
  const result = P.detection.check({
    hiding: { size: 5 }, searching: { size: 1001 }, terrain: 'open', override: 4, dice: [1, 1]
  });
  assert.strictEqual(result.total, 12);
  assert.strictEqual(result.detected, true);
});

test('обнаружение: очевидное обнаружение без RNG', () => {
  const r = rng([]);
  const result = P.detection.check({ hiding: { size: 10 }, searching: { size: 10 }, automatic: true }, r);
  assert.strictEqual(result.status, 'automatic');
  assert.strictEqual(used(r), 0);
});

test('обнаружение: очевидное обнаружение не требует численностей', () => {
  const r = rng([]);
  const result = P.detection.check({ automatic: true }, r);
  assert.strictEqual(result.status, 'automatic');
  assert.strictEqual(used(r), 0);
});

test('обнаружение: неспособные наблюдатели не дают поправку большой группы', () => {
  const result = P.detection.check({
    hiding: { size: 20 }, searching: { size: 40, observers: 5 }, terrain: 'open', dice: [3, 3]
  });
  assert.strictEqual(result.searchingBracket.modifier, -1);
  assert.strictEqual(result.threshold, 8);
});

test('обнаружение: невозможное обнаружение без RNG', () => {
  const r = rng([]);
  const result = P.detection.check({ hiding: { size: 10 }, searching: { size: 10 }, impossible: true }, r);
  assert.strictEqual(result.status, 'impossible');
  assert.strictEqual(used(r), 0);
});

test('обнаружение: контролируемый проход обнаруживает автоматически', () => {
  const result = P.detection.check({ hiding: { size: 10 }, searching: { size: 10 }, controlledPassage: true });
  assert.strictEqual(result.status, 'automatic');
  assert.strictEqual(result.reason, 'controlled-passage');
});

test('обнаружение: обход наблюдателей контролируемого прохода требует проверки', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, controlledPassage: true, bypassObservers: true, dice: [3, 3]
  });
  assert.strictEqual(result.check, true);
  assert.strictEqual(result.status, 'not-detected');
});

test('обнаружение: нулевые наблюдатели — без RNG', () => {
  const r = rng([]);
  const result = P.detection.check({ hiding: { size: 20 }, searching: { observers: 0 } }, r);
  assert.strictEqual(result.status, 'not-detected');
  assert.strictEqual(result.reason, 'no-observers');
  assert.strictEqual(used(r), 0);
});

test('обнаружение: обе стороны скрываются — отдельные проверки', () => {
  const r = rng([1, 1, 6, 6]);
  const results = P.detection.independentChecks([
    { id: 'party', hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open' },
    { id: 'goblins', hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open' }
  ], r);
  assert.strictEqual(results[0].detected, false);
  assert.strictEqual(results[1].detected, true);
});

test('обнаружение: успех по умолчанию даёт признаки присутствия', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', dice: [5, 5]
  });
  assert.strictEqual(result.status, 'signs');
  assert.strictEqual(result.reveal, 'signs');
});

test('обнаружение: прямое обнаружение по запросу', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', dice: [5, 5], direct: true
  });
  assert.strictEqual(result.status, 'detected');
  assert.strictEqual(result.reveal, 'direct');
});

test('обнаружение: провал позволяет уклониться', () => {
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, terrain: 'open', dice: [1, 1]
  });
  assert.strictEqual(result.status, 'not-detected');
  assert.strictEqual(result.evasion, 'possible');
});

test('обнаружение: повторный поиск в тот же день без изменений запрещён', () => {
  const previous = { key: 'pass', day: 1, checks: 1 };
  const r = rng([]);
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, searchState: previous, searchKey: 'pass', day: 1
  }, r);
  assert.strictEqual(result.status, 'duplicate');
  assert.strictEqual(used(r), 0);
});

test('обнаружение: новые сведения разрешают повторную проверку', () => {
  const previous = { key: 'pass', day: 1, checks: 1 };
  const result = P.detection.check({
    hiding: { size: 10 }, searching: { size: 10 }, searchState: previous,
    searchKey: 'pass', day: 1, change: true, dice: [5, 5]
  });
  assert.strictEqual(result.status, 'signs');
  assert.strictEqual(result.searchState.checks, 2);
});

// ---------- ВНЕЗАПНОСТЬ И РЕАКЦИЯ ----------

test('внезапность: 1–2 означает внезапность', () => {
  assert.strictEqual(P.encounters.surprise({ sides: [{ id: 'a' }] }, rng([2])).sides[0].surprised, true);
  assert.strictEqual(P.encounters.surprise({ sides: [{ id: 'a' }] }, rng([3])).sides[0].surprised, false);
});

test('внезапность: стороны проверяются отдельно', () => {
  const result = P.encounters.surprise({ sides: [{ id: 'a' }, { id: 'b' }] }, rng([1, 6]));
  assert.strictEqual(result.sides[0].surprised, true);
  assert.strictEqual(result.sides[1].surprised, false);
});

test('внезапность: возможна взаимная', () => {
  const result = P.encounters.surprise({ sides: [{ id: 'a' }, { id: 'b' }] }, rng([1, 2]));
  assert.strictEqual(result.mutual, true);
});

test('внезапность: известные исходы не бросаются', () => {
  const r = rng([]);
  const result = P.encounters.surprise({ sides: [{ id: 'a', surprised: true }, { id: 'b', surprised: false }] }, r);
  assert.strictEqual(result.sides[0].surprised, true);
  assert.strictEqual(result.sides[1].surprised, false);
  assert.strictEqual(used(r), 0);
});

test('внезапность: индивидуальная замена Рефери', () => {
  const result = P.encounters.surprise({ sides: [{ id: 'a', override: true }] }, rng([]));
  assert.strictEqual(result.sides[0].source, 'override');
});

test('реакция: все границы', () => {
  const cases = [[2, 'worst'], [3, 'negative'], [5, 'negative'], [6, 'ambiguous'], [8, 'ambiguous'], [9, 'positive'], [11, 'positive'], [12, 'best']];
  for (const [sum, id] of cases) {
    assert.strictEqual(P.encounters.reaction({ sum }, rng([])).reaction.id, id, String(sum));
  }
});

test('реакция: результаты вне 2–12 не обрезаются', () => {
  assert.strictEqual(P.encounters.reaction({ sum: 2, modifier: -7 }, rng([])).reaction.id, 'worst');
  assert.strictEqual(P.encounters.reaction({ sum: 12, modifier: 8 }, rng([])).reaction.id, 'best');
});

test('реакция: ситуативная поправка', () => {
  const result = P.encounters.reaction({ sum: 8, modifier: 3 }, rng([]));
  assert.strictEqual(result.total, 11);
  assert.strictEqual(result.reaction.id, 'positive');
});

test('реакция: известные намерения отменяют бросок', () => {
  const r = rng([]);
  const result = P.encounters.reaction({ intentionsKnown: true }, r);
  assert.strictEqual(result.status, 'not-required');
  assert.strictEqual(used(r), 0);
});

test('реакция: известный результат не бросается', () => {
  const r = rng([]);
  const result = P.encounters.reaction({ known: 'positive' }, r);
  assert.strictEqual(result.status, 'known');
  assert.strictEqual(result.reaction.id, 'positive');
  assert.strictEqual(used(r), 0);
});

test('реакция: отношения народов фэйри определяют результат', () => {
  const r = rng([]);
  const result = P.encounters.reaction({ peoples: ['elf', 'troll'] }, r);
  assert.strictEqual(result.status, 'determined');
  assert.strictEqual(result.reaction.id, 'worst');
  assert.strictEqual(used(r), 0);
});

test('реакция: худшая реакция не объявляет бой автоматически', () => {
  const result = P.encounters.reaction({ sum: 2 }, rng([]));
  assert.ok(result.note.indexOf('не означает автоматического начала боя') >= 0);
});

// ---------- РАСПОЛОЖЕНИЕ ----------

test('расположение: один участник — одна группа', () => {
  const result = P.encounters.place({ activity: 'searching', total: 1 });
  assert.strictEqual(result.groups.length, 1);
  assert.strictEqual(result.groups[0].total, 1);
});

test('расположение: два участника — две группы', () => {
  const result = P.encounters.place({ activity: 'searching', total: 2 });
  assert.strictEqual(result.groups.length, 2);
  assert.strictEqual(sumParts(result.groups.flatMap((g) => g.parts)), 2);
});

test('расположение: три участника — три группы', () => {
  const result = P.encounters.place({ activity: 'searching', total: 3 });
  assert.strictEqual(result.groups.length, 3);
});

test('расположение: десять участников — 4/3/3', () => {
  const result = P.encounters.place({ activity: 'foraging', total: 10 });
  assert.deepStrictEqual(result.groups.map((g) => g.total), [4, 3, 3]);
  assert.strictEqual(result.conservation.total, 10);
});

test('расположение: роли и население сохраняются', () => {
  const parts = [
    { key: 'warriors', label: 'Воины', count: 7, category: 'rankAndFile' },
    { key: 'leader', label: 'Вождь', count: 1, category: 'leaders' }
  ];
  const result = P.encounters.place({ activity: 'searching', total: 8, parts });
  assert.strictEqual(sumParts(result.groups.flatMap((g) => g.parts)), 8);
  for (const role of result.conservation.roles) assert.strictEqual(role.ok, true, role.key);
});

test('расположение: известное расположение не пересобирается', () => {
  const known = { formation: 'column', note: 'известно' };
  const result = P.encounters.place({ activity: 'marching', total: 5, knownPlacement: known });
  assert.strictEqual(result.status, 'known');
  assert.deepStrictEqual(result.placement, known);
});

test('расположение: «занял позиции» не означает логово', () => {
  const result = P.encounters.place({ activity: 'positioned', total: 5 });
  assert.strictEqual(result.formation, 'concentrated');
  assert.ok(!result.lair);
});

test('расположение: засада и укрытие скрыты', () => {
  assert.strictEqual(P.encounters.place({ activity: 'ambush', total: 5 }).concealed, true);
  assert.strictEqual(P.encounters.place({ activity: 'hiding', total: 5 }).concealed, true);
});

test('расположение: марш — колонна', () => {
  const result = P.encounters.place({ activity: 'marching', total: 10 });
  assert.strictEqual(result.formation, 'column');
});

// ---------- ПОДКРЕПЛЕНИЯ ----------

test('подкрепления: задержка к6 минут после уведомления', () => {
  const r = rng([4, 2]);
  const result = P.reinforcements.resolve({ groups: [{ id: 'a', count: 5 }] }, r);
  assert.strictEqual(result.groups[0].arrivalMinutes, 4);
  assert.strictEqual(result.groups[0].directionRoll, 2);
});

test('подкрепления: без уведомления не прибывают и не бросают', () => {
  const r = rng([]);
  const result = P.reinforcements.resolve({ notified: false, groups: [{ id: 'a', count: 5 }] }, r);
  assert.strictEqual(result.groups[0].status, 'unaware');
  assert.strictEqual(used(r), 0);
});

test('подкрепления: известное время и направление не перебрасываются', () => {
  const r = rng([]);
  const result = P.reinforcements.resolve({
    groups: [{ id: 'a', count: 5, arrivalMinutes: 7, direction: 'north' }]
  }, r);
  assert.strictEqual(result.groups[0].arrivalMinutes, 7);
  assert.strictEqual(result.groups[0].direction.id, 'north');
  assert.strictEqual(used(r), 0);
});

test('подкрепления: известное расстояние и скорость дают время', () => {
  const result = P.reinforcements.resolve({
    groups: [{ id: 'a', count: 5, distanceMeters: 120, speedMetersPerMinute: 40, direction: 'north' }]
  }, rng([]));
  assert.strictEqual(result.groups[0].arrivalMinutes, 3);
  assert.strictEqual(result.groups[0].arrivalSource, 'distance');
});

test('подкрепления: группа может ждать другую', () => {
  const result = P.reinforcements.resolve({
    groups: [
      { id: 'a', count: 5, arrivalMinutes: 6, direction: 'north' },
      { id: 'b', count: 5, arrivalMinutes: 2, direction: 'south', waitsFor: 'a' }
    ]
  }, rng([]));
  assert.strictEqual(result.groups[1].arrivalMinutes, 6);
  assert.strictEqual(result.groups[1].waitedForArrival, true);
});

test('подкрепления: непроходимая группа не прибывает', () => {
  const r = rng([]);
  const result = P.reinforcements.resolve({ groups: [{ id: 'a', count: 5, passable: false }] }, r);
  assert.strictEqual(result.groups[0].status, 'blocked');
  assert.strictEqual(used(r), 0);
});

test('подкрепления: дварфы — отдельное подкрепление', () => {
  const r = rng([1, 1, 1]);
  const result = P.reinforcements.dwarf({ called: true }, r);
  assert.strictEqual(result.status, 'reinforcement');
  assert.strictEqual(result.kind, 'army');
  assert.strictEqual(result.arrivalMinutes, 10);
  assert.strictEqual(used(r), 3);
});

test('подкрепления: тэнгу прибывают каждые три минуты', () => {
  const result = P.reinforcements.tengu({ groups: 3, sizes: [11, 12, 13], cityPopulation: 100 }, rng([]));
  assert.deepStrictEqual(result.groups.map((g) => g.arrivalMinutes), [3, 6, 9]);
});

test('подкрепления: тэнгу не заменяются общим к6 минут', () => {
  const result = P.reinforcements.tengu({ groups: 2, sizes: [11, 12] }, rng([]));
  assert.strictEqual(result.groups[1].arrivalMinutes - result.groups[0].arrivalMinutes, 3);
});

test('подкрепления: сбор гоблинов измеряется днями', () => {
  const r = rng([1, 3]);
  const result = P.reinforcements.goblin({ total: 5, opponents: 10 }, r);
  assert.strictEqual(result.status, 'gathering');
  assert.strictEqual(result.gatheringDays, 2);
  assert.strictEqual(result.tacticalTiming, false);
  assert.strictEqual(used(r), 2);
});

test('подкрепления: гоблины при 3:2 нападают сразу', () => {
  const result = P.reinforcements.goblin({ total: 30, opponents: 20 }, rng([]));
  assert.strictEqual(result.status, 'immediate-attack');
});

test('подкрепления: без сил противника сбор гоблинов не разыгрывается', () => {
  const r = rng([]);
  const result = P.reinforcements.goblin({ total: 30 }, r);
  assert.strictEqual(result.status, 'needs-context');
  assert.strictEqual(used(r), 0);
});

test('подкрепления: эльфийский отряд выделяет силы без потерь численности', () => {
  const party = {
    kind: 'noble-raiders', total: 20, rankAndFile: 18,
    parts: [
      { key: 'rank', label: 'Эльфы', count: 18, category: 'rankAndFile', creatureId: 'elf' },
      { key: 'noble-hunting-mages', label: 'Маги', count: 2, category: 'magi', creatureId: 'elf', magic: { caste: 'elf-noble-hunt-mage' } }
    ]
  };
  const result = P.reinforcements.elf(party, { travelers: 2 });
  assert.strictEqual(result.invariant, true);
});

test('подкрепления: резерв логова не создаёт вторую популяцию', () => {
  const lair = P.encounters.prepareLair({
    articleId: 'goblin',
    generation: P.encounters.generate('goblin', { total: 90, location: 'lair', fae: { population: 90, bugbears: 15 } }, rng([])),
    decisions: {}
  }, { mainGuard: 20, sideEntrances: [] }, rng([]));
  const reserves = P.reinforcements.lairReserves(lair, {});
  const expected = lair.population.unassigned
    .filter((u) => u.includedInTotal !== false)
    .reduce((s, u) => s + u.count, 0);
  assert.strictEqual(reserves.total, expected);
});

// ---------- ПОГОНЯ И УКРЫТИЯ ----------








test('укрытия: частичное, значительное и почти полное', () => {
  assert.strictEqual(P.pursuit.cover('partial').attackModifier, -1);
  assert.strictEqual(P.pursuit.cover('significant').attackModifier, -2);
  assert.strictEqual(P.pursuit.cover('almost-full').attackModifier, -3);
});

test('укрытия: полное делает атаку невозможной', () => {
  const result = P.pursuit.cover('full');
  assert.strictEqual(result.attackImpossible, true);
  assert.strictEqual(result.status, 'impossible');
});

test('укрытия: несколько препятствий не складываются', () => {
  const result = P.pursuit.cover(['partial', 'significant']);
  assert.strictEqual(result.attackModifier, -2);
  assert.strictEqual(result.multiple, true);
});

test('укрытия: зрительное укрытие отделено от физического', () => {
  const result = P.pursuit.cover([{ cover: 'partial' }, { visual: 'significant' }]);
  assert.strictEqual(result.attackModifier, -1);
  assert.strictEqual(result.visualConcealment.id, 'significant');
});

// ---------- ЕДИНЫЙ ПРОЦЕСС ----------

test('процесс: ручная встреча с известным действием не потребляет RNG', () => {
  const r = rng([]);
  const state = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching' }, r);
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(used(r), 0);
});

test('процесс: успешное уклонение не запускает внезапность и реакцию', () => {
  const state = P.encounters.run({
    mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding',
    detection: { hiding: { size: 20 }, searching: { size: 40 }, terrain: 'forest', dice: [1, 1] }
  }, rng([]));
  assert.strictEqual(state.status, 'avoided');
  assert.strictEqual(state.surprise, null);
  assert.strictEqual(state.reaction, null);
});

test('процесс: прямое обнаружение и реакция', () => {
  const state = P.encounters.run({
    mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching',
    detection: { hiding: { size: 4 }, searching: { size: 40 }, terrain: 'open', dice: [5, 5], direct: true },
    confrontation: true,
    surprise: { sides: [{ id: 'party', surprised: false }, { id: 'wolves', surprised: true }] },
    reaction: { known: 'negative' }
  }, rng([]));
  assert.strictEqual(state.status, 'direct');
  assert.strictEqual(state.detection.status, 'detected');
  assert.strictEqual(state.surprise.sides[1].surprised, true);
  assert.strictEqual(state.reaction.reaction.id, 'negative');
});

test('процесс: сериализация и продолжение приостановленной встречи', () => {
  const state = P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  });
  const paused = P.encounters.advance(state, null, rng([]));
  const json = P.encounters.serialize(paused);
  const restored = P.encounters.deserialize(json);
  assert.deepStrictEqual(restored.table.dice, [5, 5]);
  const resumed = P.encounters.advance(restored, { context: { time: 'night' } }, rng([2, 1, 1, 1, 1, 1, 2, 1]));
  assert.strictEqual(resumed.status, 'completed');
  assert.strictEqual(resumed.articleId, 'goblin');
});

test('процесс: read-only операции не потребляют RNG', () => {
  const completed = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching' }, rng([]));
  const r = rng([]);
  P.encounters.serialize(completed);
  P.encounters.deserialize(P.encounters.serialize(completed));
  const again = P.encounters.advance(completed, null, r);
  assert.strictEqual(again.status, 'completed');
  assert.strictEqual(used(r), 0);
});

test('процесс: неверная поправка не потребляет RNG и не портит состояние', () => {
  const paused = P.encounters.advance(P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  }), null, rng([]));
  const r = rng([]);
  assert.throws(() => P.encounters.advance(paused, { context: { time: 'неверное' } }, r));
  assert.strictEqual(used(r), 0);
  assert.strictEqual(paused.status, 'needs-context');
});

test('процесс: поправка отменяет только зависимые результаты', () => {
  const completed = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching' }, rng([]));
  const generation = completed.generation;
  const corrected = P.encounters.correct(completed, { activity: 'foraging' });
  assert.deepStrictEqual(corrected.generation, generation);
  assert.strictEqual(corrected.status, 'started');
  assert.strictEqual(corrected.stage, 'placement');
});

test('процесс: поправка контекста сохраняет броски таблицы', () => {
  const paused = P.encounters.advance(P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  }), null, rng([]));
  const corrected = P.encounters.correct(paused, { context: { time: 'night' } });
  assert.deepStrictEqual(corrected.table.dice, [5, 5]);
  assert.strictEqual(corrected.stage, 'table');
  const resumed = P.encounters.advance(corrected, null, rng([2, 1, 1, 1, 1, 1, 2, 1]));
  assert.strictEqual(resumed.articleId, 'goblin');
});

// ---------- СКВОЗНЫЕ СЦЕНАРИИ ----------

test('сценарий: людская военная встреча', () => {
  const r = rng(Array(12).fill(1));
  const state = P.encounters.run({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 3, encounterRoll: 6, tableDice: [3, 3], total: 10, activity: 'marching'
  }, r);
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.articleId, 'human-soldiers');
  assert.strictEqual(state.generation.total, 10);
  assert.strictEqual(state.generation.group.status, 'resolved');
});

test('сценарий: встреча с неразрешённым контекстом', () => {
  const paused = P.encounters.advance(P.encounters.start({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills',
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  }), null, rng([]));
  assert.strictEqual(paused.status, 'needs-context');
  const resumed = P.encounters.advance(paused, { context: { time: 'night' } }, rng([2, 1, 1, 1, 1, 1, 2, 1]));
  assert.strictEqual(resumed.articleId, 'goblin');
});

test('сценарий: ночная встреча с гоблинами', () => {
  const state = P.encounters.run({
    mode: 'daily', terrain: 'woodedHills', column: 'woodedHills', context: { time: 'night' },
    timeRoll: 5, encounterRoll: 6, tableDice: [5, 5], activity: 'marching'
  }, rng([2, 1, 1, 1, 1, 1, 2, 1]));
  assert.strictEqual(state.articleId, 'goblin');
  assert.strictEqual(state.generation.kind, 'fae');
  assert.ok(state.generation.total > 0);
});

test('сценарий: гоблины собирают силы, а не получают тактическое подкрепление', () => {
  const result = P.reinforcements.goblin({ total: 6, opponents: 12 }, rng([1, 1]));
  assert.strictEqual(result.status, 'gathering');
  assert.strictEqual(result.army.status, 'referee');
});

test('сценарий: дозор дварфов вызывает подкрепление', () => {
  const patrol = P.encounters.generate('dwarf', { kind: 'watch' }, rng([3, 4]));
  const ready = P.encounters.resumeGeneration(patrol.partial, { rankAndFile: 15 }, rng([]));
  assert.strictEqual(ready.total, 16);
  const reinforcement = P.reinforcements.dwarf({ called: true }, rng([1, 1, 1]));
  assert.strictEqual(reinforcement.kind, 'army');
  assert.strictEqual(reinforcement.arrivalMinutes, 10);
});

test('сценарий: встреча с тэнгу и их подкреплениями', () => {
  const encounter = P.encounters.generate('tengu', { total: 8, affiliation: 'neutral' }, rng([]));
  assert.strictEqual(encounter.status, 'resolved');
  const reinforcement = P.reinforcements.tengu({ groups: 2, sizes: [11, 20] }, rng([]));
  assert.strictEqual(reinforcement.groups[0].arrivalMinutes, 3);
  assert.strictEqual(reinforcement.groups[1].arrivalMinutes, 6);
});

test('сценарий: вирм требует решения о возрастной ступени', () => {
  const options = {
    sizeCategory: 'great', sex: 'male', int: 10,
    appearance: { head: 'Змеиная', scales: 'Красная', features: ['Крылья'], wings: true, headRoll: 1, scalesRoll: 1, featuresRoll: 6 },
    egoism: 7, greed: 7, traits: ['Открытый', 'Храбрый', 'Добрый'], interests: ['magic']
  };
  const first = P.encounters.generate('dragon', options, rng([3, 4]));
  assert.strictEqual(first.status, 'needs-decision');
  const resumed = P.encounters.resumeGeneration(first.partial, { ageStep: 15 }, rng([]));
  assert.strictEqual(resumed.status, 'resolved');
  assert.strictEqual(resumed.dragon.ageCategory, 'adult');
  assert.strictEqual(resumed.dragon.ageStep, 15);
});

test('сценарий: встреча внутри существующего логова не создаёт вторую популяцию', () => {
  const generation = P.encounters.generate('goblin', {
    total: 90, location: 'lair', fae: { population: 90, bugbears: 15 }
  }, rng([]));
  const lair = P.encounters.prepareLair({ articleId: 'goblin', generation, decisions: {} }, {
    mainGuard: 20, sideEntrances: []
  }, rng([]));
  assert.strictEqual(lair.status, 'ready');
  assert.strictEqual(lair.population.total, generation.total);
});

test('сценарий: успешное уклонение без боя', () => {
  const state = P.encounters.run({
    mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding',
    detection: { hiding: { size: 20 }, searching: { size: 40 }, terrain: 'forest', dice: [1, 1] }
  }, rng([]));
  assert.strictEqual(state.status, 'avoided');
  assert.strictEqual(state.contact, null);
});


test('сценарий: необязательное логово и добыча без дублирования', () => {
  const state = P.encounters.run({
    mode: 'manual', articleId: 'goblin', location: 'lair',
    fae: { population: 90, bugbears: 15 }, activity: 'positioned',
    lair: { mainGuard: 20, sideEntrances: [] }, treasure: true
  }, rng(Array(100).fill(1)));
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.lair.status, 'ready');
  assert.strictEqual(state.lair.population.total, state.generation.total);
  assert.ok(state.treasure);
  assert.strictEqual(state.treasure.status, 'from-lair');
  assert.strictEqual(state.lair.treasure.status, 'aggregate');
});

test('процесс: обычная статья с бросаемой численностью не теряет namespace населения', () => {
  const state = P.encounters.run({
    mode: 'manual', articleId: 'bear', activity: 'marching'
  }, rng([1]));
  assert.strictEqual(state.status, 'completed');
  assert.strictEqual(state.generation.kind, 'ordinary');
  assert.strictEqual(state.generation.total, 1);
  assert.strictEqual(state.generation.parts[0].count, 1);
});

test('таблица: ночной вариант не выбирается днём и доступен ночью', () => {
  const day = P.resolveCell('woodedHills', 10, { time: 'day' }, rng([1]));
  assert.strictEqual(day.status, 'resolved');
  assert.deepStrictEqual(day.candidates, ['tengu', 'goblin']);
  assert.strictEqual(day.selected, 'tengu');
  const night = P.resolveCell('woodedHills', 10, { time: 'night' }, rng([1]));
  assert.deepStrictEqual(night.candidates, ['tengu', 'goblin', 'rotting-hound']);
  assert.ok(night.selected === 'tengu' || night.selected === 'goblin');
});

test('таблица: resume с null-полями не считается уже выпавшей гранью', () => {
  const result = P.resolveCell('thickets', 11, { trail: true }, rng([1]), null, {
    dice: [5, 6], cellRoll: null, replacementRoll: null
  });
  assert.strictEqual(result.status, 'resolved');
  assert.ok(result.selected);
});

// ---------- ИТОГ ----------

// Обнаружение с двух сторон и подкрепления.
{
const empty = () => P.createRollSource([]);
test('both parties hiding perform separate directional checks with passive observation', () => {
  const enc = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding', detection: { checks: [
    { id: 'party-detects-opponent', hiding: 4, searching: 4, activeSearch: false, direct: true, dice: [6, 6] },
    { id: 'opponent-detects-party', hiding: 4, searching: 4, activeSearch: false, dice: [1, 1] }
  ] } }, empty());
  assert.strictEqual(enc.detection.checks.length, 2); assert.strictEqual(enc.detection.checks[0].modifiers.noActiveSearch, -2);
  assert.strictEqual(enc.detection.checks[0].status, 'detected'); assert.strictEqual(enc.detection.checks[1].status, 'not-detected');
  assert.strictEqual(enc.contact.status, 'direct');
});
test('bilateral signs and successful evasion retain generated party and completed rolls', () => {
  for (const dice of [[1,1], [6,6]]) {
    const enc = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding', detection: { checks: [
      { hiding: 4, searching: 4, dice }, { hiding: 4, searching: 4, dice: [1,1] }
    ] } }, empty());
    assert.strictEqual(enc.status, dice[0] === 1 ? 'avoided' : 'signs');
    assert.strictEqual(enc.generation.total, 4); assert.strictEqual(enc.surprise, null);
    assert.strictEqual(P.encounters.deserialize(P.encounters.serialize(enc)).status, enc.status);
  }
});
test('tengu reinforcement decisions preserve the group roll and known city population',()=>{
  const r=P.reinforcements.tengu({groups:2,cityPopulation:15},empty());const before=JSON.stringify(r);
  assert.throws(()=>P.reinforcements.complete(r,{sizes:[10,20]}));assert.strictEqual(JSON.stringify(r),before);
  const out=P.reinforcements.complete(r,{sizes:[11,20]});assert.strictEqual(out.totalGroups,2);assert.strictEqual(out.groups[0].actual,11);assert.strictEqual(out.groups[1].actual,4);assert.strictEqual(out.groups[1].arrivalMinutes,6);assert.strictEqual(out.shortfall,16);
});
test('goblin gathered army quantity completes without repeating shadowing or days',()=>{
  const r=P.reinforcements.goblin({total:10,opponents:10,shadowRoll:1,gatheringDays:2},empty());
  const out=P.reinforcements.complete(r,{total:1000});assert.strictEqual(out.army.total,1000);assert.strictEqual(out.shadowRoll,1);assert.strictEqual(out.gatheringDays,2);
  assert.throws(()=>P.reinforcements.complete(r,{total:2001}));assert.strictEqual(r.army.status,'referee');
});
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  console.error('\nПровалы:');
  for (const f of failures) {
    console.error(' - ' + f.name + ': ' + (f.err && f.err.stack ? f.err.stack.split('\n').slice(0, 3).join('\n   ') : f.err));
  }
  process.exit(1);
}
