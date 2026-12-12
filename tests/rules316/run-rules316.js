#!/usr/bin/env node
// Нормативные тесты итерации II.1 (ПсИУ 3.3.16).
// Запуск: node tests/rules316/run-rules316.js
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const FIXTURE = require('./encounter-matrix.js');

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
  if (!match) throw new Error('В DaD_Hexcrawl.html нет блока <script id="psiu316-rules">');
  const factory = new Function(match[1] + '\nreturn PSIU316;');
  return factory();
}

// ---------- matrix comparison ----------

function normOption(o) {
  const out = { name: o.name };
  if (o.when) out.when = Object.assign({}, o.when);
  return out;
}

function normOptions(list) {
  return list.map(normOption);
}

function normCell(cell) {
  if (!cell) return null;
  if (cell.kind === 'water') {
    return { kind: 'water', river: normOptions(cell.river), lake: normOptions(cell.lake) };
  }
  if (cell.kind === 'd6') {
    return {
      kind: 'd6',
      bands: cell.bands.map(b => ({ min: b.min, max: b.max, options: normOptions(b.options) }))
    };
  }
  const out = { kind: cell.kind, options: normOptions(cell.options) };
  if (cell.replacement) {
    out.replacement = {
      on: cell.replacement.on,
      min: cell.replacement.min,
      max: cell.replacement.max,
      options: normOptions(cell.replacement.options)
    };
  }
  return out;
}

function allCells(matrix) {
  const out = [];
  matrix.columns.forEach(col => {
    for (let sum = 2; sum <= 12; sum++) out.push({ column: col, sum, cell: matrix.cells[col][sum] });
  });
  return out;
}

const PSIU = loadEngine();
const rngFactory = PSIU.createRollSource;
const pop = PSIU.population;

// ---------- tests ----------

test('движок объявляет редакцию 3.3.16', () => {
  assert.strictEqual(PSIU.VERSION, '3.3.16');
  assert.strictEqual(PSIU.REVISION, '11.12.2026');
});

test('все 11 столбцов совпадают с фикстурой', () => {
  assert.strictEqual(PSIU.columns.length, 11);
  assert.deepStrictEqual(PSIU.columns.map(c => c.id), FIXTURE.columns);
});

test('все 121 ячейка совпадают с независимой матрицей', () => {
  const cells = allCells(FIXTURE);
  assert.strictEqual(cells.length, 121);
  cells.forEach(({ column, sum, cell }) => {
    const actual = PSIU.cell(column, sum);
    assert.ok(actual, 'нет ячейки ' + column + ' ' + sum);
    assert.deepStrictEqual(normCell(actual), normCell(cell), 'ячейка ' + column + ' ' + sum);
  });
});

test('реестр не содержит старых групп 2.0', () => {
  const old = ['Повстанцы', 'Свита', 'Налётчики', 'Скитальцы', 'Морские разбойники'];
  PSIU.registryList.forEach(c => assert.ok(old.indexOf(c.name) < 0, 'старая группа: ' + c.name));
  allCells(FIXTURE).forEach(({ column, sum }) => {
    const cell = PSIU.cell(column, sum);
    const options = cell.kind === 'water' ? cell.river.concat(cell.lake)
      : cell.kind === 'd6' ? [].concat.apply([], cell.bands.map(b => b.options))
      : cell.options;
    options.forEach(o => assert.ok(old.indexOf(o.name) < 0, 'старая группа в ' + column + ' ' + sum + ': ' + o.name));
  });
});

test('людские ветви ссылаются на статьи 3.3.16 «Человек/Солдаты/Разбойники/Мирные жители/Заклинатель»', () => {
  const allowed = ['human', 'human-soldiers', 'human-bandits', 'human-peasants', 'human-spellcaster',
    'human-hunter', 'human-woodcutter', 'human-shepherd', 'human-drover', 'human-guide',
    'human-caravan', 'human-fishermen', 'human-ferryman'];
  const humanIds = PSIU.registryList.filter(c => c.group === 'Люди').map(c => c.id);
  humanIds.forEach(id => assert.ok(allowed.indexOf(id) >= 0, 'лишняя людская статья: ' + id));
  assert.ok(PSIU.creature('human-soldiers'));
  assert.ok(PSIU.creature('human-bandits'));
  assert.ok(PSIU.creature('human-peasants'));
  assert.ok(PSIU.creature('human-spellcaster'));
});

test('ни одна статья не использует старую таблицу угрозы как вид численности', () => {
  const walk = model => {
    if (!model) return;
    assert.notStrictEqual(model.kind, 'threat', 'таблица угрозы в ' + JSON.stringify(model));
    ['lairNumber'].forEach(k => { if (model[k]) walk(model[k]); });
  };
  PSIU.registryList.forEach(c => {
    walk(c.number);
    walk(c.lairNumber);
  });
});

test('базовая карточка: ранения, атаки, Мораль и скорость структурированы', () => {
  PSIU.registryList.forEach(c => {
    assert.ok(c.id && c.name && c.source, 'нет идентификатора/имени/источника: ' + c.id);
    assert.ok(c.source.indexOf('Приложение I.') === 0, 'источник не Приложение I: ' + c.source);
    assert.ok(['fixed', 'range', 'text'].indexOf(c.wounds.kind) >= 0, 'ранения: ' + c.id);
    assert.ok(c.attacks && typeof c.attacks === 'object', 'атаки: ' + c.id);
    assert.ok(c.morale.kind === 'none' || typeof c.morale.value === 'number', 'Мораль: ' + c.id);
    assert.ok(c.speed && typeof c.speed === 'object', 'скорость: ' + c.id);
  });
});

test('ключевые статьи 3.3.16 имеют новые показатели', () => {
  const at = (id, field) => PSIU.creature(id)[field];
  assert.deepStrictEqual(at('anakim', 'wounds'), { kind: 'fixed', value: 15 });
  assert.deepStrictEqual(at('bugbear', 'wounds'), { kind: 'fixed', value: 4 });
  assert.deepStrictEqual(at('goblin', 'wounds'), { kind: 'range', min: 1, max: 2 });
  assert.deepStrictEqual(at('ogre', 'wounds'), { kind: 'fixed', value: 9 });
  assert.deepStrictEqual(at('trau', 'wounds'), { kind: 'fixed', value: 12 });
  assert.deepStrictEqual(at('troll', 'wounds'), { kind: 'fixed', value: 6 });
  assert.deepStrictEqual(at('bugbear', 'wounds').value, 4);
  assert.deepStrictEqual(at('troll-lord', 'wounds').value, 4);
  assert.deepStrictEqual(at('troll-king', 'wounds').value, 6);
  assert.deepStrictEqual(at('centaur', 'wounds').value, 6);
  assert.deepStrictEqual(at('griffin', 'wounds').value, 6);
  assert.deepStrictEqual(at('hippogriff', 'wounds').value, 5);
  assert.deepStrictEqual(at('lion', 'wounds').value, 4);
  assert.deepStrictEqual(at('bear', 'wounds').value, 6);
  assert.deepStrictEqual(at('mule', 'wounds').value, 5);
  assert.deepStrictEqual(at('chimera', 'wounds').value, 8);
  assert.deepStrictEqual(at('lycanthrope-bear', 'wounds').value, 6);
});

test('статья «Гоблин» на болоте 6 сохраняется без ночного условия', () => {
  const cell = PSIU.cell('swamp', 6);
  assert.strictEqual(cell.options.length, 1);
  assert.strictEqual(cell.options[0].id, 'goblin');
  assert.strictEqual(cell.options[0].when, undefined);
  const res = PSIU.resolveCell('swamp', 6, { time: 'day' }, rngFactory([]));
  assert.strictEqual(res.status, 'resolved');
  assert.strictEqual(res.selected, 'goblin');
});

test('ночная ячейка лесистых холмов 10: днём только тэнгу, ночью выбор из двух', () => {
  let rng = rngFactory([]);
  const day = PSIU.resolveCell('woodedHills', 10, { time: 'day' }, rng);
  assert.strictEqual(day.status, 'resolved');
  assert.strictEqual(day.selected, 'tengu');
  assert.strictEqual(rng.used(), 0);

  rng = rngFactory([4]);
  const night = PSIU.resolveCell('woodedHills', 10, { time: 'night' }, rng);
  assert.strictEqual(night.status, 'resolved');
  assert.strictEqual(night.selected, 'goblin');
  assert.strictEqual(rng.used(), 1);
});

test('без времени суток ночная ячейка требует уточнения и не бросает', () => {
  const rng = rngFactory([]);
  const res = PSIU.resolveCell('woodedHills', 10, {}, rng);
  assert.strictEqual(res.status, 'needs-context');
  assert.deepStrictEqual(res.needs, ['time']);
  assert.strictEqual(rng.used(), 0);
});

test('реки/озёра 3 выбирают результат по типу водоёма без лишнего броска', () => {
  let rng = rngFactory([]);
  const river = PSIU.resolveCell('rivers', 3, { water: 'river' }, rng);
  assert.strictEqual(river.status, 'resolved');
  assert.strictEqual(river.selected, 'nymph-naiad');
  assert.strictEqual(rng.used(), 0);

  const lake = PSIU.resolveCell('rivers', 3, { water: 'lake' }, rngFactory([]));
  assert.strictEqual(lake.selected, 'stymphalian-bird');

  const unknown = PSIU.resolveCell('rivers', 3, {}, rngFactory([]));
  assert.strictEqual(unknown.status, 'needs-context');
  assert.deepStrictEqual(unknown.needs, ['water']);
});

test('пустыня 9: без оазиса только ифрит, у оазиса — выбор', () => {
  let rng = rngFactory([]);
  const noOasis = PSIU.resolveCell('desert', 9, { oasis: false }, rng);
  assert.strictEqual(noOasis.status, 'resolved');
  assert.strictEqual(noOasis.selected, 'ifrit');
  assert.strictEqual(rng.used(), 0);

  rng = rngFactory([1]);
  const oasis = PSIU.resolveCell('desert', 9, { oasis: true }, rng);
  assert.strictEqual(oasis.status, 'resolved');
  assert.strictEqual(oasis.selected, 'djinn');
  assert.strictEqual(rng.used(), 1);
});

test('чащоба 11: тропа включает замену на 4–6 (к6), без тропы — ликантроп', () => {
  let rng = rngFactory([]);
  const noTrail = PSIU.resolveCell('thickets', 11, { trail: false }, rng);
  assert.strictEqual(noTrail.status, 'resolved');
  assert.strictEqual(noTrail.selected, 'lycanthrope-bear');
  assert.strictEqual(rng.used(), 0);

  rng = rngFactory([5]);
  const replaced = PSIU.resolveCell('thickets', 11, { trail: true }, rng);
  assert.strictEqual(replaced.status, 'resolved');
  assert.strictEqual(replaced.selected, 'human-bandits');
  assert.strictEqual(rng.used(), 1);

  rng = rngFactory([3]);
  const kept = PSIU.resolveCell('thickets', 11, { trail: true }, rng);
  assert.strictEqual(kept.status, 'resolved');
  assert.strictEqual(kept.selected, 'lycanthrope-bear');
  assert.deepStrictEqual(kept.replacement, null);
});

test('болото 9: гать включает замену на 4–6 (к6)', () => {
  const rng = rngFactory([4]);
  const res = PSIU.resolveCell('swamp', 9, { ford: true }, rng);
  assert.strictEqual(res.selected, 'human-bandits');
  assert.strictEqual(rng.used(), 1);
});

test('реки 2: гидра только в логове у берега, иначе дракон', () => {
  let rng = rngFactory([]);
  const dry = PSIU.resolveCell('rivers', 2, { lair: false }, rng);
  assert.strictEqual(dry.selected, 'dragon');
  assert.strictEqual(rng.used(), 0);

  rng = rngFactory([1]);
  const lair = PSIU.resolveCell('rivers', 2, { lair: true }, rng);
  assert.strictEqual(lair.selected, 'hydra');
  assert.strictEqual(rng.used(), 1);
});

test('гидра возможна только в логове и вне логова не подменяется', () => {
  assert.strictEqual(PSIU.creature('hydra').requiresLair, true);
  assert.strictEqual(PSIU.resolveCell('jungle', 2, { lair: false }, rngFactory([])).status, 'no-valid');
  assert.strictEqual(PSIU.resolveCell('jungle', 2, { lair: true }, rngFactory([])).selected, 'hydra');
  const unknown = PSIU.resolveCell('jungle', 2, {}, rngFactory([]));
  assert.strictEqual(unknown.status, 'needs-context');
  assert.deepStrictEqual(unknown.needs, ['lair']);
});

test('джунгли 6: гадюка только у воды', () => {
  const dry = PSIU.resolveCell('jungle', 6, { water: 'none' }, rngFactory([]));
  assert.strictEqual(dry.status, 'resolved');
  assert.strictEqual(dry.selected, 'python');

  const wet = PSIU.resolveCell('jungle', 6, { water: 'river' }, rngFactory([4]));
  assert.strictEqual(wet.status, 'resolved');
  assert.strictEqual(wet.selected, 'viper');
});

test('к6-ячейка леса 5 не подменяет специальный бросок', () => {
  const rng = rngFactory([2, 4]);
  const res = PSIU.resolveCell('forest', 5, { time: 'day' }, rng);
  assert.strictEqual(res.status, 'resolved');
  assert.strictEqual(res.selected, 'human-woodcutter');
  assert.strictEqual(rng.used(), 2);
  assert.deepStrictEqual(res.rolls[0], { kind: 'd6', face: 2, purpose: 'ячейка' });
});

test('«Определить встречу» бросает 2к6 один раз и не повторяет бросок при выборе одного варианта', () => {
  const rng = rngFactory([3, 3]);
  const res = PSIU.rollEncounter('forest', { time: 'day' }, rng);
  assert.strictEqual(res.sum, 6);
  assert.strictEqual(res.selected, 'boar');
  assert.strictEqual(rng.used(), 2);
});

test('известная местная встреча имеет приоритет и не вызывает RNG', () => {
  const rng = rngFactory([]);
  const res = PSIU.resolveCell('forest', 6, {}, rng, { id: 'wolf' });
  assert.strictEqual(res.status, 'known');
  assert.strictEqual(res.selected, 'wolf');
  assert.strictEqual(rng.used(), 0);

  const direct = PSIU.rollEncounter(null, { known: { id: 'wolf' } }, rngFactory([]));
  assert.strictEqual(direct.status, 'known');
  assert.strictEqual(direct.selected, 'wolf');
  assert.strictEqual(direct.sum, null);
});

test('если допустимых вариантов нет — признаки присутствия, без переброса таблицы', () => {
  const rng = rngFactory([]);
  const res = PSIU.resolveCell('rivers', 3, { water: 'none' }, rng);
  assert.strictEqual(res.status, 'no-valid');
  assert.strictEqual(rng.used(), 0);
});

test('равновероятный выбор: 2 варианта — по три грани, 4 варианта — с перебросом 5–6', () => {
  const two = PSIU.createRollSource([1, 3, 4, 6]);
  assert.strictEqual(PSIU.chooseUniform(['a', 'b'], two), 'a');
  assert.strictEqual(PSIU.chooseUniform(['a', 'b'], two), 'a');
  assert.strictEqual(PSIU.chooseUniform(['a', 'b'], two), 'b');
  assert.strictEqual(PSIU.chooseUniform(['a', 'b'], two), 'b');

  const four = PSIU.createRollSource([5, 2]);
  assert.strictEqual(PSIU.chooseUniform(['a', 'b', 'c', 'd'], four), 'b');
  assert.strictEqual(four.used(), 2);
});

test('к3 = ceil(к6/2) на всех гранях', () => {
  for (let face = 1; face <= 6; face++) {
    const rng = rngFactory([face]);
    assert.strictEqual(rng.d3('тест'), Math.ceil(face / 2));
  }
});

test('равномерное 1–10 по книге: переброс шестёрки и вторая к6', () => {
  assert.strictEqual(PSIU.createRollSource([1, 1]).uniform1to10('тест'), 1);
  assert.strictEqual(PSIU.createRollSource([5, 4]).uniform1to10('тест'), 10);
  assert.strictEqual(PSIU.createRollSource([6, 2, 3]).uniform1to10('тест'), 2);
  assert.strictEqual(PSIU.createRollSource([3, 4]).uniform1to10('тест'), 8);
  assert.strictEqual(PSIU.createRollSource([6, 6, 1, 2]).uniform1to10('тест'), 1);
});

test('источник бросков отвергает недопустимую грань и сообщает об исчерпании', () => {
  assert.throws(() => PSIU.createRollSource([7]).d6('тест'), /Некорректная грань/);
  assert.throws(() => PSIU.createRollSource([]).d6('тест'), /исчерпан/);
  const left = PSIU.createRollSource([2, 3]);
  left.d6('a');
  assert.throws(() => left.assertExhausted(), /Остались/);
  const done = PSIU.createRollSource([2]);
  done.d6('a');
  done.assertExhausted();
});

test('численность: 2–20 волков — ориентир, RNG не вызывается', () => {
  const rng = rngFactory([]);
  assert.throws(() => pop.roll(PSIU.creature('wolf').number, {}, rng), err => err instanceof PSIU.RefereeDecision);
  assert.strictEqual(rng.used(), 0);
  assert.ok(/ориентир/i.test(pop.describe(PSIU.creature('wolf').number)));
});

test('численность: коза/овца без числа требует решение Рефери, а не таблицу угрозы', () => {
  const rng = rngFactory([]);
  assert.throws(() => pop.roll(PSIU.creature('goat-sheep').number, {}, rng), err => err instanceof PSIU.RefereeDecision);
  assert.strictEqual(rng.used(), 0);
  assert.strictEqual(PSIU.creature('goat-sheep').number.kind, 'unknown');
});

test('численность: к3 грифонов — один к6, гнездо удваивает', () => {
  let rng = rngFactory([4]);
  let res = pop.roll(PSIU.creature('griffin').number, {}, rng);
  assert.strictEqual(res.total, 2);
  assert.strictEqual(rng.used(), 1);

  rng = rngFactory([4]);
  res = pop.roll(PSIU.creature('griffin').number, { nest: true }, rng);
  assert.strictEqual(res.total, 4);
  assert.strictEqual(rng.used(), 1);
});

test('численность: гоблины 5к6 и логово к6×30', () => {
  let rng = rngFactory([1, 2, 3, 4, 5]);
  assert.strictEqual(pop.roll(PSIU.creature('goblin').number, {}, rng).total, 15);
  rng = rngFactory([5]);
  assert.strictEqual(pop.roll(PSIU.creature('goblin').lairNumber, {}, rng).total, 150);
});

test('численность: медведь 1–3→1, 4→2, 5→3, 6→4', () => {
  [1, 1, 1, 2, 3, 4].forEach((expected, index) => {
    const rng = rngFactory([index + 1]);
    assert.strictEqual(pop.roll(PSIU.creature('bear').number, {}, rng).total, expected);
  });
});

test('численность: фиксированная гидра не вызывает RNG, сложный состав людей — решение Рефери', () => {
  let rng = rngFactory([]);
  assert.strictEqual(pop.roll(PSIU.creature('hydra').number, {}, rng).total, 1);
  assert.strictEqual(rng.used(), 0);

  rng = rngFactory([]);
  assert.throws(() => pop.roll(PSIU.creature('human-soldiers').number, {}, rng), err => err instanceof PSIU.RefereeDecision);
  assert.strictEqual(rng.used(), 0);
});

test('диапазоны статьи не превращаются в скрытый бросок', () => {
  const ids = ['dark-elf', 'lycanthrope', 'horse', 'boar', 'hippocamp', 'mule', 'monkey'];
  ids.forEach(id => {
    const model = PSIU.creature(id).number;
    assert.ok(model.kind === 'range' || model.kind === 'complex', id + ' должен быть ориентиром/составом');
  });
});

test('все статьи реестра имеют уникальный идентификатор и источник', () => {
  const seen = {};
  PSIU.registryList.forEach(c => {
    assert.ok(!seen[c.id], 'повтор: ' + c.id);
    seen[c.id] = true;
  });
  assert.ok(PSIU.registryList.length >= 75, 'слишком короткий реестр: ' + PSIU.registryList.length);
});

test('контрольные статьи Приложения I присутствуют', () => {
  const required = ['dragon', 'anakim', 'astral-corpse', 'alv', 'bugbear', 'goblin', 'dwarf',
    'ogre', 'changeling', 'trau', 'troll', 'troll-horse', 'tengu', 'fairy', 'dark-elf', 'elf',
    'al', 'ghoul', 'djinn', 'ifrit', 'naga', 'rakshasa', 'tigbanua', 'hamadryad', 'dryad',
    'unicorn', 'centaur', 'leshy', 'minotaur', 'nymph', 'satyr', 'cyclops', 'aspidochelone',
    'vampire', 'basilisk', 'hydra', 'hippogriff', 'griffin', 'hydra-spawn', 'ceryneian-hind',
    'lycanthrope', 'sea-serpent', 'nemean-lion', 'roc', 'stymphalian-bird', 'sphinx', 'chimera',
    'aitvaras', 'salamander', 'magma-lizard', 'sylph', 'thunderbird', 'undine', 'kin-mymidon',
    'gnome', 'son-of-gaia', 'etetraum', 'astral-well', 'wolf', 'viper', 'hippocamp', 'boar',
    'goat-sheep', 'lion', 'horse', 'bear', 'mule', 'monkey', 'pegasus', 'python', 'tiger',
    'aurochs', 'human', 'human-soldiers', 'human-bandits', 'human-peasants', 'human-spellcaster'];
  required.forEach(id => assert.ok(PSIU.creature(id), 'нет статьи ' + id));
});

test('старые названия не проникают в новые данные', () => {
  const text = JSON.stringify(PSIU.registryList) + JSON.stringify(PSIU.table);
  ['Повстанцы', 'Свита', 'Налётчики', 'Скитальцы', 'Морские разбойники', 'threatTier', 'RANGE2_DICE'].forEach(bad => {
    assert.ok(text.indexOf(bad) < 0, 'найдено старое: ' + bad);
  });
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
  process.exit(1);
}
