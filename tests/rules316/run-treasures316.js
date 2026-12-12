#!/usr/bin/env node
// Нормативные тесты II.3a: сокровища Приложения III.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const FIX = require('./treasure-tables.js');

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
const T = P.treasures;
const H = P.hoards;
const rng = (faces) => P.createRollSource(faces);
const many = (n) => Array(n).fill(1);

function bareHoard(bronze, silver, gold) {
  return {
    coins: { bronze, silver, gold },
    slots: { magic: 0, gems: 0, jewelry: 0, books: 0, other: 0 },
    items: { magic: [], gems: [], jewelry: [], books: [], other: [] }
  };
}

function parseCell(text) {
  return T.cache.parse(text);
}

function expectedCoins(col, row) {
  const parsed = parseCell(FIX.cache[row - 1][col - 1]);
  const product = (col === 6 ? 0 : col) * (row === 6 ? 0 : row);
  const out = { bronze: 0, silver: 0, gold: 0 };
  parsed.coins.forEach(c => {
    out[c.metal] += product * (c.metal === 'gold' ? 1 : 30) * c.multiplier;
  });
  return out;
}

const d3face = (n) => n * 2 - 1;

function facesForSum(sum) {
  for (let a = 1; a <= 6; a++) {
    const b = sum - a;
    if (b >= 1 && b <= 6) return [a, b];
  }
  throw new Error('нет пары для ' + sum);
}

// ---------- тайники ----------

test('тайники: все 36 ячеек совпадают с книгой', () => {
  for (let row = 1; row <= 6; row++) {
    for (let col = 1; col <= 6; col++) {
      const c = T.cache.cell(col, row);
      assert.strictEqual(c.text, FIX.cache[row - 1][col - 1], col + '/' + row);
      assert.deepStrictEqual(c.coins, expectedCoins(col, row), col + '/' + row);
    }
  }
});

test('тайники: нулевые монеты не отменяют прочую добычу', () => {
  const magic = T.cache.cell(1, 6);
  assert.deepStrictEqual(magic.coins, { bronze: 0, silver: 0, gold: 0 });
  assert.strictEqual(magic.parsed.magic, true);
  const extra = T.cache.cell(6, 5);
  assert.deepStrictEqual(extra.coins, { bronze: 0, silver: 0, gold: 0 });
  assert.strictEqual(extra.parsed.extra, 2);
  const gems = T.cache.cell(5, 4);
  assert.strictEqual(gems.coins.silver, 600);
  assert.strictEqual(gems.parsed.gems, true);
});

test('тайники: вложенное «Ещё» становится разграбленным', () => {
  const cache = T.cache.roll({}, rng([6, 5, 6, 6, 6, 6]));
  assert.strictEqual(cache.col, 6);
  assert.strictEqual(cache.row, 5);
  assert.strictEqual(cache.children.length, 2);
  cache.children.forEach(child => {
    assert.strictEqual(child.depth, 1);
    assert.strictEqual(child.status, 'looted');
    assert.strictEqual(child.children.length, 0);
  });
});

test('тайники: «Ещё 3» порождает три тайника', () => {
  const cache = T.cache.roll({}, rng([6, 6, 1, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(cache.children.length, 3);
  cache.children.forEach(child => assert.strictEqual(child.depth, 1));
});

test('тайники: самоцветный тайник даёт 2к6 камней', () => {
  const cache = T.cache.roll({}, rng([5, 4, 2, 3].concat(Array(20).fill(1))));
  assert.strictEqual(cache.gems.count, 5);
  assert.strictEqual(cache.gems.items.length, 5);
});

test('тайники: «П» вызывает магическую находку, «Т» — вещь', () => {
  const magic = T.cache.roll({}, rng([1, 6, 4, 1, 1]));
  assert.strictEqual(magic.magic.kind, 'amulet');
  const thing = T.cache.roll({}, rng([6, 4].concat(many(30))));
  assert.ok(thing.thing && thing.thing.name);
});

// ---------- монеты, камни, продажа ----------

test('монеты: Нагрузка 0/199/200/201 и общий счёт металлов', () => {
  assert.strictEqual(T.coins.load(0), 0);
  assert.strictEqual(T.coins.load(199), 1);
  assert.strictEqual(T.coins.load(200), 1);
  assert.strictEqual(T.coins.load(201), 2);
  assert.strictEqual(T.coins.load(199 + 1), 1);
  assert.strictEqual(T.coins.load(100 + 100 + 1), 2);
});

test('монеты: Нагрузка 199/200/201 по общему числу разных металлов', () => {
  assert.strictEqual(H.totals(bareHoard(99, 100, 0)).coinLoad, 1);
  assert.strictEqual(H.totals(bareHoard(100, 99, 0)).coinLoad, 1);
  assert.strictEqual(H.totals(bareHoard(100, 100, 0)).coinLoad, 1);
  assert.strictEqual(H.totals(bareHoard(101, 100, 0)).coinLoad, 2);
  assert.strictEqual(H.totals(bareHoard(0, 199, 0)).coinLoad, 1);
  assert.strictEqual(H.totals(bareHoard(0, 0, 201)).coinLoad, 2);
  assert.strictEqual(H.totals(bareHoard(100, 100, 200)).coinLoad, 2);
});

test('самоцветы: Нагрузка 11/12/13 и изъян', () => {
  assert.strictEqual(T.gems.load(11), 1);
  assert.strictEqual(T.gems.load(12), 1);
  assert.strictEqual(T.gems.load(13), 2);

  const flawed = T.gems.roll(rng([1, 1]));
  assert.strictEqual(flawed.name, 'Рубин');
  assert.strictEqual(flawed.valueSilver, 0);
  assert.strictEqual(flawed.flawed, true);

  const ruby = T.gems.roll(rng([1, 6]));
  assert.strictEqual(ruby.valueSilver, 500);
  const emerald = T.gems.roll(rng([4, 6]));
  assert.strictEqual(emerald.valueSilver, 1000);
  const diamond = T.gems.roll(rng([6, 6]));
  assert.strictEqual(diamond.valueSilver, 2500);
});

test('продажа: ½, ¾ и полная цена с округлением вниз', () => {
  assert.strictEqual(T.coins.sale(101, 'settlement'), 50);
  assert.strictEqual(T.coins.sale(101, 'merchant'), 75);
  assert.strictEqual(T.coins.sale(101, 'customer'), 101);
  assert.strictEqual(T.coins.sale(1, 'settlement'), 0);
});

// ---------- украшения ----------

test('украшения: все шесть видов и множители', () => {
  for (let type = 1; type <= 6; type++) {
    const j = T.jewelry.roll(rng([type, 1, 6, 1]));
    assert.strictEqual(j.name, FIX.jewelry[type - 1]);
    assert.strictEqual(j.multiplier, FIX.jewelryMultipliers[type - 1]);
    assert.strictEqual(j.gems.count, 0);
  }
});

test('украшения: базовые камни прибавляются к цене', () => {
  const j = T.jewelry.roll(rng([1, 1, 6, 4, 1, 6]));
  assert.strictEqual(j.gems.count, 1);
  assert.strictEqual(j.valueBronze, 100 + 500 * 100);
  const many = T.jewelry.roll(rng([6, 1, 6, 6, 5, 1, 1, 2, 2, 3, 3]));
  assert.strictEqual(many.gems.count, 3);
});

// ---------- прочие сокровища ----------

test('прочие сокровища: все 18 ячеек', () => {
  for (let row = 1; row <= 3; row++) {
    for (let col = 1; col <= 6; col++) {
      const thing = T.things.roll(rng([col, d3face(row)].concat(many(60))));
      assert.strictEqual(thing.name, FIX.things[row - 1][col - 1], col + '/' + row);
    }
  }
});

test('бочонки: все 11 результатов 2к6', () => {
  const expected = {
    2: 'Духи', 3: 'Амбра', 4: 'Пряности', 5: 'Соль', 6: 'Соль',
    7: 'Вино', 8: 'Вино', 9: 'Эль', 10: 'Медь', 11: 'Железо', 12: 'Духи'
  };
  for (let sum = 2; sum <= 12; sum++) {
    const [a, b] = facesForSum(sum);
    const barrel = T.things.barrel(rng([a, b].concat(many(10))));
    assert.strictEqual(barrel.content, expected[sum], sum);
    assert.strictEqual(barrel.load, 2);
    assert.strictEqual(barrel.loadKnown, true);
  }
});

test('мебель требует двух носильщиков', () => {
  const furniture = T.things.roll(rng([3, 4].concat(many(40))));
  assert.strictEqual(furniture.name, 'Мебель');
  assert.strictEqual(furniture.requiresTwoBearers, true);
  assert.ok(/двух носильщиков/.test(furniture.note));
});

test('украшенное оружие: ½ базовой цены + цена оружия', () => {
  const item = T.things.roll(rng([4, 1, 1, 6, 1]));
  assert.strictEqual(item.name, 'Оружие');
  assert.strictEqual(item.weapon, 'dagger');
  assert.strictEqual(item.valueBronze, 250);
  assert.strictEqual(item.load, 0.5);
});

test('волшебные находки: гобелен, картина и статуя', () => {
  const tapestry = T.things.roll(rng([1, 1, 6, 6, 6, 6]));
  assert.ok(tapestry.special);
  assert.strictEqual(tapestry.special.name, 'Волшебный гобелен');

  const painting = T.things.roll(rng([2, d3face(2), 6, 6, 6, 6, 6]));
  assert.ok(painting.special);
  assert.strictEqual(painting.special.name, 'Картина-проход');

  const statue = T.things.roll(rng([1, d3face(2), 6, 6, 6, 5, 6, 1]));
  assert.ok(statue.special);
  assert.strictEqual(statue.special.deity, false);
  assert.strictEqual(statue.special.affiliation, 'light');
});

// ---------- мечи и доспехи ----------

test('мечи: Б, Интеллект, металл, дар и запрет', () => {
  const low = T.magic.sword({}, rng([1, 2, 1, 1, 3, 1, 2, 2]));
  assert.strictEqual(low.b, 0);
  assert.strictEqual(low.int, 1);
  assert.strictEqual(low.metal, 'nonferrous');
  assert.strictEqual(low.gift, null);
  assert.strictEqual(low.relation.status, 'not-generated');

  const high = T.magic.sword({}, rng([6, 6, 6, 6, 6, 6, 1, 1, 3, 3]));
  assert.strictEqual(high.b, 3);
  assert.strictEqual(high.int, 5);
  assert.strictEqual(high.metal, 'steel');
  assert.strictEqual(high.gift.id, 'indestructible');
  assert.strictEqual(high.affiliation, 'neutral');
  assert.strictEqual(high.banApplicable, false);
});

test('мечи: все дары таблицы, включая 9/10 и 11/12', () => {
  const cases = [
    { faces: [1, 2, 1, 1, 3, 1, 1, 1], gift: null },
    { faces: [1, 2, 1, 1, 4, 1, 1, 1, 1], gift: 'indestructible' },
    { faces: [1, 2, 1, 1, 4, 4, 5, 1, 1, 1], gift: 'death' },
    { faces: [1, 2, 1, 1, 4, 4, 5, 4, 1, 1], gift: 'spell' },
    { faces: [1, 2, 1, 1, 4, 4, 6, 1, 1, 1], gift: 'lifesaver' },
    { faces: [1, 2, 1, 1, 4, 4, 6, 4, 1, 1], gift: 'dispel' },
    { faces: [1, 2, 1, 1, 4, 5, 6, 1, 1], gift: 'resurrection' },
    { faces: [1, 2, 1, 1, 4, 6, 6, 1, 1], gift: 'soulreaver' }
  ];
  for (const c of cases) {
    const sword = T.magic.sword({}, rng(c.faces.concat(many(20))));
    if (c.gift === null) assert.strictEqual(sword.gift, null);
    else assert.strictEqual(sword.gift.id, c.gift);
  }
});

test('мечи: все значения Б, Интеллекта и запрета', () => {
  for (let bRoll = 1; bRoll <= 6; bRoll++) {
    const faces = bRoll === 6 ? [6, 3, 2, 1, 1, 3, 1, 1, 1] : [bRoll, 2, 1, 1, 3, 1, 1, 1];
    const sword = T.magic.sword({}, rng(faces));
    assert.strictEqual(sword.b, bRoll <= 3 ? 0 : (bRoll <= 5 ? 1 : 2));
  }
  const top = T.magic.sword({}, rng([6, 6, 2, 1, 1, 3, 1, 1, 1]));
  assert.strictEqual(top.b, 3);

  const expectedInt = { 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 2, 9: 2, 10: 3, 11: 4, 12: 5 };
  for (let sum = 2; sum <= 12; sum++) {
    const [a, b] = facesForSum(sum);
    const sword = T.magic.sword({}, rng([1, a, b, 1, 3, 1, 1, 1]));
    assert.strictEqual(sword.int, expectedInt[sum], 'int ' + sum);
  }

  const banTexts = {
    2: 'Нет', 6: 'Нет', 7: 'Меч не выходит из ножен против приверженцев своей стороны',
    9: 'При попытке ударить союзника, друга или приверженца своей стороны меч обращает Б против владельца',
    10: 'Не ранит драконов при нечётном броске к6, фэйри — при чётном',
    11: 'Б действует только против Света на 1–3 (к6), только против Тьмы на 4–6',
    12: 'Б действует только против разумных существ'
  };
  for (const sum of Object.keys(banTexts).map(Number)) {
    const [a, b] = facesForSum(sum);
    const sword = T.magic.sword({}, rng([1, 2, 1, 1, 3, 1, a, b]));
    assert.strictEqual(sword.ban, banTexts[sum], 'ban ' + sum);
  }

  const half = T.magic.sword({}, rng([1, 2, 1, 1, 3, 1, 1, 1]));
  assert.strictEqual(half.load.status, 'half');
  const steel = T.magic.sword({}, rng([1, 2, 1, 3, 3, 1, 1, 1]));
  assert.strictEqual(steel.load.value, 1);
  assert.deepStrictEqual(steel.name, { status: 'referee' });
  assert.deepStrictEqual(steel.formerOwner, { status: 'referee' });
  assert.deepStrictEqual(steel.purpose, { status: 'referee' });
  assert.strictEqual(steel.relation.status, 'not-generated');
});

test('мечи: отношение к носителю — отдельный бросок', () => {
  for (let roll = 1; roll <= 6; roll++) {
    const claim = T.magic.swordClaim({ name: 'Тест' }, rng([roll]));
    assert.strictEqual(claim.roll, roll);
    assert.ok(claim.relation);
  }
});

test('доспехи: все виды, М и М=0', () => {
  const names = {
    1: 'Щит', 2: 'Щит', 3: 'Кольчужный хауберк', 4: 'Кольчужный хауберк',
    5: 'Полный кольчужный доспех', 6: 'Усиленный кольчужный доспех'
  };
  for (let itemRoll = 1; itemRoll <= 6; itemRoll++) {
    for (let sum = 7; sum <= 12; sum++) {
      const [a, b] = facesForSum(sum);
      const armor = T.magic.armor(rng([itemRoll, a, b]));
      assert.strictEqual(armor.name, names[itemRoll], itemRoll);
      assert.strictEqual(armor.enchanted, true);
      assert.ok(armor.m >= 0 && armor.m <= 3);
      assert.ok(armor.load.value >= 1);
    }
  }
  const zero = T.magic.armor(rng([1, 1, 1]));
  assert.strictEqual(zero.m, 0);
  assert.strictEqual(zero.enchanted, true);
});

// ---------- амулеты и талисманы ----------

test('амулеты: все 18 ячеек и замена Лотоса/Топаза', () => {
  for (let row = 1; row <= 3; row++) {
    for (let col = 1; col <= 6; col++) {
      const expected = FIX.amulets[row - 1][col - 1];
      const faces = [row, col];
      if (expected === 'Лотос' || expected === 'Топаз') faces.push(1);
      const amulet = T.magic.amulet(rng([d3face(row), col].concat(faces.slice(2))));
      assert.strictEqual(amulet.name, expected);
      assert.ok(amulet.effect);
    }
  }
  assert.strictEqual(T.magic.amulet(rng([5, 5, 2])).name, 'Распятие');
  assert.strictEqual(T.magic.amulet(rng([5, 6, 2])).name, 'Чеснок');
});

test('талисманы: все 18 ячеек', () => {
  for (let row = 1; row <= 3; row++) {
    for (let col = 1; col <= 6; col++) {
      const talisman = T.magic.talisman(rng([d3face(row), col]));
      assert.strictEqual(talisman.name, FIX.talismans[row - 1][col - 1]);
      assert.ok(talisman.effect);
    }
  }
});

// ---------- артефакты ----------

test('артефакты: все 36 форм', () => {
  for (let row = 1; row <= 6; row++) {
    for (let col = 1; col <= 6; col++) {
      const options = FIX.artifactForms[row - 1][col - 1];
      const faces = [col, row];
      if (options.length > 1) faces.push(1);
      let f = T.magic.artifactForm(rng(faces));
      assert.strictEqual(f.form, options[0]);
      if (options.length > 1) {
        f = T.magic.artifactForm(rng([col, row, 4]));
        assert.strictEqual(f.form, options[1]);
      }
    }
  }
});

test('артефакты: все 36 ячеек перечня, уникальность и Кубок', () => {
  for (let row = 1; row <= 6; row++) {
    for (let col = 1; col <= 6; col++) {
      const id = FIX.artifactList[row - 1][col - 1];
      const a = T.magic.artifactList(rng([col, row]));
      assert.strictEqual(a.id, id);
      assert.ok(a.info.name);
      assert.strictEqual(a.info.unique, FIX.uniqueArtifacts.indexOf(id) >= 0, id);
    }
  }
  assert.strictEqual(T.magic.artifacts['19'].copies, 2);
});

test('артефакты: недоступная уникальная реликвия не перебрасывается', () => {
  const state = { '02': { status: 'owned', trace: 'Меч Крови у короля Тьмы' } };
  const unavailable = T.magic.artifact({ id: '02', state }, rng([]));
  assert.strictEqual(unavailable.status, 'unavailable');
  assert.strictEqual(unavailable.trace, 'Меч Крови у короля Тьмы');

  const cup1 = T.magic.artifact({ id: '19', state: { '19': { copies: 1 } }, form: 'Кубок' }, rng([]));
  assert.strictEqual(cup1.status, 'present');
  const cup2 = T.magic.artifact({ id: '19', state: { '19': { copies: 2 } }, form: 'Кубок' }, rng([]));
  assert.strictEqual(cup2.status, 'unavailable');

  const present = T.magic.artifact({ id: '01', state: {}, form: 'Доспех' }, rng([]));
  assert.strictEqual(present.status, 'present');
  assert.ok(present.effects.length > 0);
});

test('артефакты: форма готовой реликвии берётся из перечня, без броска', () => {
  const forms = {
    '01': 'Доспех', '02': 'Меч', '03': 'Лук', '04': 'Топор', '05': 'Кинжал', '06': 'Трезубец',
    '07': 'Стрела', '08': 'Плащ', '09': 'Лук', '10': 'Вода', '11': 'Рог', '12': 'Рог',
    '13': 'Молот', '14': 'Молот', '15': 'Топор', '16': 'Топор', '17': 'Ковёр', '18': 'Котёл',
    '19': 'Кубок', '20': 'Вино', '21': 'Шлем', '22': 'Жезл', '23': 'Скипетр', '24': 'Камень-сердце'
  };
  for (const id of Object.keys(forms)) {
    const artifact = T.magic.artifact({ id, state: {} }, rng([]));
    assert.strictEqual(artifact.status, 'present', id);
    assert.strictEqual(artifact.form, forms[id], id);
    assert.strictEqual(artifact.formRoll, null, id);
  }
  const random = rng([1, 1]);
  const rolled = T.magic.artifact({}, random);
  assert.strictEqual(rolled.id, '01');
  assert.strictEqual(rolled.form, 'Доспех');
  assert.strictEqual(random.remaining(), 0);
});

test('артефакты: состояние «занят» закрывает реликвию даже при copies: 0', () => {
  const state = { '02': { status: 'owned', copies: 0, trace: 'Меч Крови у короля Тьмы' } };
  const out = T.magic.artifact({ id: '02', state }, rng([]));
  assert.strictEqual(out.status, 'unavailable');
  assert.strictEqual(out.trace, 'Меч Крови у короля Тьмы');
});

test('артефакты: у каждой готовой реликвии есть форма и описание', () => {
  for (const id of Object.keys(T.magic.artifacts)) {
    const info = T.magic.artifacts[id];
    assert.ok(info.name, id);
    assert.ok(info.form, id);
    assert.ok(Array.isArray(info.effects) && info.effects.length > 0, id);
  }
});

test('магические предметы: общие таблицы силы и защиты', () => {
  assert.strictEqual(T.magic.rules.force.length, 3);
  assert.deepStrictEqual(T.magic.rules.force.map(f => [f.cost, f.save, f.protectionMod]), [[6, '8+', 0], [9, '9+', -1], [13, '10+', -2]]);
  assert.strictEqual(T.magic.rules.protection.length, 5);
  assert.ok(/М=0/.test(T.magic.rules.specialPenetration));
});

test('магическая находка: категории «П» и pending', () => {
  const category = { 1: 'sword', 2: 'sword', 3: 'armor', 4: 'amulet', 5: 'talisman', 6: 'artifact' };
  for (let roll = 1; roll <= 6; roll++) {
    const item = T.magic.rollFind({}, rng([roll].concat(many(80))));
    if (roll <= 2) assert.strictEqual(item.kind, 'sword');
    if (roll === 3) assert.strictEqual(item.kind, 'armor');
    if (roll === 4) assert.strictEqual(item.kind, 'amulet');
    if (roll === 5) assert.strictEqual(item.kind, 'talisman');
    if (roll === 6) assert.strictEqual(item.status, 'present');
    assert.ok(category[roll]);
  }
  const pending = T.magic.generate('pending', {}, rng([]));
  assert.strictEqual(pending.status, 'needs-decision');
});

// ---------- клад ----------

test('клад: основная ступень без вирма и интерес Любви', () => {
  const base = H.dragon({ ageStep: 1 }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(base.counts.silver, 1000);
  assert.strictEqual(base.counts.bronze, 2000);
  assert.strictEqual(base.counts.gems, 1);
  assert.strictEqual(base.counts.jewelry, 1);
  assert.strictEqual(base.counts.other, 1);

  const love = H.dragon({ ageStep: 20, interests: ['love'] }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(love.counts.silver, 40000);
  assert.strictEqual(love.counts.bronze, 80000);
  assert.strictEqual(love.counts.gems, 60);
  assert.strictEqual(love.counts.jewelry, 20);
  assert.strictEqual(love.counts.other, 40);
});

test('клад: повелитель джиннов — утроенный максимум', () => {
  const lord = H.djinn({ lord: true }, rng([]));
  assert.strictEqual(lord.counts.silver, 18000);
  assert.strictEqual(lord.counts.bronze, 30000);
  assert.strictEqual(lord.counts.magic, 3);
  assert.strictEqual(lord.counts.gems, 9);
  assert.strictEqual(lord.counts.jewelry, 18);
  assert.strictEqual(lord.counts.books, 3);
  assert.strictEqual(lord.counts.other, 30);
});

test('клад: ифрит умножает клад джинна на к6 заточения', () => {
  const h = H.ifrit({ trapped: true, trapMultiplier: 3 }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(h.counts.silver, 3000);
  assert.strictEqual(h.counts.bronze, 6000);
  assert.strictEqual(h.counts.gems, 3);
  assert.strictEqual(h.counts.jewelry, 3);
  assert.strictEqual(h.counts.other, 3);
});

test('клад: анаким — ступень 20 и Любовь', () => {
  const h = H.anakim({}, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(h.ageStep, 20);
  assert.deepStrictEqual(h.interests, ['love']);
  assert.strictEqual(h.counts.silver, 40000);
});

test('интересы: повтор 6/8 — один интерес, 2/12 перебрасываются', () => {
  const interests = H.interests(rng([1, 1, 3, 3, 4, 4, 1, 2]));
  assert.deepStrictEqual(interests, ['magic', 'food']);
  const three = H.interests(rng([6, 6, 1, 2, 1, 3, 1, 4]));
  assert.strictEqual(three.length, 3);
  assert.strictEqual(new Set(three).size, 3);
});

test('клад: раскрытие предмета кэшируется', () => {
  const h = H.dragon({ ageStep: 1, maximum: true }, rng([]));
  const first = H.expandItem(h, 'gems', 0, rng([1, 6]));
  const again = H.expandItem(h, 'gems', 0, rng([]));
  assert.strictEqual(first, again);
  assert.strictEqual(first.valueSilver, 500);
});

test('клад: большой клад раскрывается выборочно', () => {
  const h = H.dragon({ ageStep: 20, maximum: true }, rng([]));
  const out = H.expand(h, rng([]), { limit: 10 });
  assert.strictEqual(out.status, 'needs-selective-expansion');
  assert.ok(out.total > 10);
});

test('клад: итоги, Нагрузка и продажа', () => {
  const h = H.dragon({ ageStep: 1 }, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  H.expand(h, rng(many(200)), { force: true });
  const totals = H.totals(h, { buyer: 'merchant' });
  assert.strictEqual(totals.coinCount, 3000);
  assert.strictEqual(totals.coinLoad, 15);
  assert.strictEqual(totals.gemLoad, 1);
  assert.ok(totals.load >= 16);
  assert.ok(totals.ordinaryValueBronze > 0);
  assert.ok(totals.saleValueBronze !== null);
});

test('нага: самоцвет 1000 серебряных за ранение', () => {
  assert.strictEqual(H.nagaGem(5).valueSilver, 5000);
  assert.strictEqual(H.nagaGem(5).valueBronze, 500000);
});

test('II.2 → II.3a: категория магического предмета используется без нового броска', () => {
  const found = P.humans.rollMagicItem('x', 9, rng([4, 5, 3]), true);
  assert.strictEqual(found.status, 'present');
  assert.strictEqual(found.category, 'talisman');
  const item = T.magic.fromHuman(found, {}, rng([3, 1]));
  assert.strictEqual(item.kind, 'talisman');
  assert.strictEqual(item.name, 'Луна');

  const pending = P.humans.humanProperty({ status: 'poor', circumstance: 'home', magicPlausible: true }, rng([3, 6, 6]));
  assert.strictEqual(pending.magicItem.category, 'pending');
  const decision = T.magic.fromHuman(pending.magicItem, {}, rng([]));
  assert.strictEqual(decision.status, 'needs-decision');
});

test('известный магический предмет добавляется к имуществу без переброса', () => {
  const property = P.humans.humanProperty({ known: { valueBronze: 1234, magicItems: [] }, circumstance: 'home' }, rng([]));
  const item = { kind: 'amulet', name: 'Распятие' };
  const out = P.humans.attachMagicItem(property, item);
  assert.strictEqual(out.propertyValueBronze, 1234);
  assert.strictEqual(out.magicItems.length, 1);
  assert.strictEqual(out.magicItems[0].name, 'Распятие');
});

test('предметы различают известные и неизвестные свойства', () => {
  const sword = T.magic.sword({}, rng([1, 2, 1, 1, 3, 1, 1, 1]));
  assert.ok(sword.properties.known.indexOf('Б') >= 0);
  assert.ok(sword.properties.unknown.indexOf('имя') >= 0);
  const amulet = T.magic.amulet(rng([1, 1]));
  assert.ok(amulet.properties.known.indexOf('свойство') >= 0);
  assert.ok(amulet.properties.unknown.indexOf('цена') >= 0);
  const cauldron = T.magic.artifacts['18'];
  assert.strictEqual(cauldron.load.value, 80);
  assert.strictEqual(cauldron.value.valueBronze, 10000000);
});

test('клад: неизвестная стоимость магического предмета не превращается в деньги', () => {
  const h = H.dragon({ ageStep: 1, maximum: true }, rng([]));
  H.expandItem(h, 'magic', 0, rng([4, 1, 1]));
  const totals = H.totals(h, { buyer: 'merchant' });
  assert.ok(totals.unknownValueItems >= 1);
  assert.strictEqual(totals.saleValueBronze, null);
  assert.ok(/не является наличными/.test(totals.note));
});

// ---------- наследство и статуя (II.6a) ----------

test('наследство: 8+ даёт право, 7 зависит от удвоенного возраста', () => {
  const yes = T.magic.inheritance.check({ age: 24 }, rng([4, 4]));
  assert.strictEqual(yes.status, 'inherits');
  assert.strictEqual(yes.doubledAge, 48);
  const no = T.magic.inheritance.check({ age: 22 }, rng([3, 4, 2]));
  assert.strictEqual(no.sum, 7);
  assert.strictEqual(no.doubledAge, 44);
  assert.strictEqual(no.threshold, 1);
  assert.strictEqual(no.inherits, false);
});

test('наследство: семейный меч признаёт наследника без отдельного броска', () => {
  const loot = T.magic.inheritance.loot({}, rng(Array(20).fill(1)));
  assert.strictEqual(loot.sum, 2);
  assert.strictEqual(loot.items.length, 1);
  assert.strictEqual(loot.items[0].kind, 'sword');
  assert.strictEqual(loot.items[0].relation.status, 'known');
});

test('статуя: к6 даёт оглушение, ранение, паралич, смерть или смену принадлежности', () => {
  const stun = T.magic.statueEffect({ roll: 1 }, rng([4]));
  assert.strictEqual(stun.stunRounds, 2);
  assert.strictEqual(stun.wound, false);
  const four = T.magic.statueEffect({ roll: 4 }, rng([1, 6]));
  assert.strictEqual(four.wound, true);
  assert.strictEqual(four.paralysisRounds, 3);
  const six = T.magic.statueEffect({ roll: 6 }, rng([]));
  assert.strictEqual(six.affiliationChange, true);
});

test('артефакт помечает вид и уважает недоступность', () => {
  const present = T.magic.artifact({ id: '02', state: {} }, rng([]));
  assert.strictEqual(present.kind, 'artifact');
  assert.strictEqual(present.status, 'present');
  const unavailable = T.magic.artifact({ id: '02', state: { '02': { status: 'owned', copies: 1 } } }, rng([]));
  assert.strictEqual(unavailable.kind, 'artifact');
  assert.strictEqual(unavailable.status, 'unavailable');
});

test('деньги: разбор и обратный пересчёт остаются в движке', () => {
  assert.deepStrictEqual(T.coins.breakdown(202000), { gold: 20, silver: 20, bronze: 0 });
  assert.strictEqual(T.coins.value({ bronze: 30, silver: 2, gold: 1 }), 10230);
  assert.strictEqual(T.coins.fromSilver(2.5), 250);
});

// ---------- итог ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
  process.exit(1);
}

