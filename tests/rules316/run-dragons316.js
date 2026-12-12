#!/usr/bin/env node
// Нормативные тесты II.3b: вирмы.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');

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
const D = P.dragons;
const rng = (faces) => P.createRollSource(faces);

function known(overrides) {
  return Object.assign({
    ageStep: 20,
    sizeCategory: 'ordinary',
    sex: 'male',
    int: 10,
    appearance: { head: 'Змеиная', scales: 'Красная', features: ['Крылья'], wings: true },
    egoism: 7,
    greed: 6,
    traits: ['Трусливый', 'Кровожадный', 'Болтливый'],
    interests: [],
    hasMagicInterest: false
  }, overrides || {});
}

function facesForSum(sum) {
  for (let a = 1; a <= 6; a++) {
    const b = sum - a;
    if (b >= 1 && b <= 6) return [a, b];
  }
  throw new Error('нет пары для ' + sum);
}

// ---------- возраст и величина ----------

test('возраст: 12 комбинаций категорий и величин', () => {
  const ages = [
    { step: 5, id: 'young', attacks: 1 },
    { step: 15, id: 'adult', attacks: 2 },
    { step: 30, id: 'ancient', attacks: 3 }
  ];
  const sizes = ['small', 'ordinary', 'large', 'great'];
  for (const age of ages) {
    for (const size of sizes) {
      const d = D.create(known({ ageStep: age.step, sizeCategory: size }), rng([]));
      assert.strictEqual(d.ageCategory, age.id, age.id + '/' + size);
      assert.strictEqual(d.sizeCategory, size);
      assert.strictEqual(d.attacks, age.attacks);
      assert.strictEqual(d.wounds, D.wounds[age.id][size]);
      assert.strictEqual(d.speed.ground.walk, D.speeds[age.id][size][0]);
      assert.strictEqual(d.speed.fly.walk, D.speeds[age.id][size][1]);
      assert.strictEqual(d.actualSize, D.sizes.filter(s => s.id === size)[0].indicator * age.step);
      assert.strictEqual(d.rolls.length, 0);
    }
  }
});

test('возраст: ступень не разыгрывается, диапазон возвращается Рефери', () => {
  const out = D.create({}, rng([1, 1]));
  assert.strictEqual(out.status, 'needs-age-step');
  assert.strictEqual(out.ageCategory, 'young');
  assert.deepStrictEqual(out.ageStepRange, [1, 9]);
  assert.strictEqual(out.needsAgeStep, true);
});

test('возраст: ступень выше 34 не создаёт новую категорию', () => {
  const d = D.create(known({ ageStep: 35 }), rng([]));
  assert.strictEqual(d.ageCategory, 'ancient');
  assert.strictEqual(d.beyondTable, true);
  assert.ok(d.issues.some(i => i.code === 'above-34'));
  assert.strictEqual(d.wounds, 11);
});

test('самец и самка одной ступени: показатель, величина и дыхание', () => {
  const male = D.create(known({ ageStep: 20, sex: 'male' }), rng([]));
  const female = D.create(known({ ageStep: 20, sex: 'female' }), rng([]));
  assert.strictEqual(male.sizeIndicator, 15);
  assert.strictEqual(female.sizeIndicator, 18);
  assert.strictEqual(male.actualSize, 300);
  assert.strictEqual(female.actualSize, 360);
  assert.strictEqual(male.wounds, female.wounds);
  assert.strictEqual(male.breath.strength, 30);
  assert.strictEqual(female.breath.strength, 36);
  assert.strictEqual(male.breath.instantDeath, '2–5');
  assert.strictEqual(female.breath.instantDeath, '2–6');
  assert.strictEqual(male.breath.rangeMeters, 85);
});

test('дыхание: дальность и сила по ступени и величине', () => {
  const d = D.create(known({ ageStep: 1, sizeCategory: 'small', sex: 'male' }), rng([]));
  assert.strictEqual(d.actualSize, 10);
  assert.strictEqual(d.breath.strength, 1);
  assert.strictEqual(d.breath.rangeMeters, 30);
  assert.strictEqual(d.breath.instantDeath, '2');
  assert.strictEqual(d.breath.cooldownRounds, 3);
});

test('облик: два независимых 1–10 и признаки 2к6', () => {
  const d = D.create({
    ageStep: 20,
    sizeCategory: 'ordinary',
    sex: 'male',
    int: 10,
    egoism: 7,
    greed: 6,
    traits: ['Трусливый', 'Кровожадный', 'Болтливый'],
    interests: []
  }, rng([1, 1, 5, 4, 3, 3]));
  assert.strictEqual(d.appearance.headRoll, 1);
  assert.strictEqual(d.appearance.scalesRoll, 10);
  assert.strictEqual(d.appearance.featuresRoll, 6);
  assert.strictEqual(d.appearance.wings, true);
  assert.strictEqual(d.appearance.scales, 'Красная в броневых щитках');
  assert.strictEqual(d.scaleArmor, 5);
});

test('облик: бескрылый вирм не получает полёт', () => {
  const d = D.create(known({
    appearance: { head: 'Слоновья', scales: 'Зелёная', features: ['Панцирь на брюхе', 'Передние лапы тигра'], wings: false }
  }), rng([]));
  assert.strictEqual(d.appearance.wings, false);
  assert.strictEqual(d.speed.fly, null);
  assert.strictEqual(d.scaleArmor, 4);
});

test('«великий вирм» задаёт категорию без броска величины', () => {
  const d = D.createForEncounter('dragon-great', known({ sizeCategory: undefined }), rng([]));
  assert.strictEqual(d.sizeCategory, 'great');
  assert.strictEqual(d.sizeIndicator, 30);
  assert.strictEqual(d.greatFrom, 'table-result');
  assert.ok(d.issues.some(i => i.code === 'great-ambiguous'));
});

// ---------- характер и принадлежность ----------

test('принадлежность: четыре пограничных значения −1/0/1/2', () => {
  const light = D.create(known({ egoism: 7, greed: 6, traits: ['Храбрый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(light.affiliationSum, -1);
  assert.strictEqual(light.affiliation, 'light');

  const zero = D.create(known({ egoism: 7, greed: 6, traits: ['Трусливый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(zero.affiliationSum, 0);
  assert.strictEqual(zero.affiliation, 'neutral');

  const one = D.create(known({ egoism: 7, greed: 8, traits: ['Трусливый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(one.affiliationSum, 1);
  assert.strictEqual(one.affiliation, 'neutral');

  const two = D.create(known({ egoism: 7, greed: 8, traits: ['Обжора', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(two.affiliationSum, 2);
  assert.strictEqual(two.affiliation, 'dark');
});

test('черты: три различные, повтор перебрасывается', () => {
  const d = D.create(known({ traits: ['Храбрый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(new Set(d.traits.map(t => t.name)).size, 3);

  const rolled = D.create({
    ageStep: 20, sizeCategory: 'ordinary', sex: 'male', int: 10,
    egoism: 7, greed: 6, interests: [], appearance: { head: 'Змеиная', scales: 'Красная', features: ['Крылья'], wings: true }
  }, rng([2, 2, 3, 3, 1, 1, 4, 4, 1, 2]));
  assert.strictEqual(new Set(rolled.traits.map(t => t.name)).size, 3);
});

// ---------- магия ----------

test('магия: Ум 9 не даёт доступа, Ум 10 даёт', () => {
  const low = D.create(known({ int: 9 }), rng([]));
  assert.strictEqual(low.magic.magicAccess, false);
  assert.strictEqual(low.magic.spells.length, 0);
  assert.strictEqual(low.magic.reserve, 300);
  assert.strictEqual(low.magic.pn, 15);

  const high = D.create(known({ int: 10 }), rng([]));
  assert.strictEqual(high.magic.magicAccess, true);
  assert.strictEqual(high.magic.spells.length, 23);
  assert.ok(high.magic.spells.every(f => f.id.indexOf('common-') !== 0));
});

test('магия: три каталога принадлежности 17/23/17', () => {
  const light = D.create(known({ traits: ['Храбрый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(light.affiliation, 'light');
  assert.strictEqual(light.magic.spells.length, 17);
  assert.ok(light.magic.spells.every(f => f.id.indexOf('light-') === 0));

  const neutral = D.create(known({ traits: ['Трусливый', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(neutral.affiliation, 'neutral');
  assert.strictEqual(neutral.magic.spells.length, 23);
  assert.ok(neutral.magic.spells.every(f => f.id.indexOf('special-') === 0));

  const dark = D.create(known({ greed: 8, traits: ['Обжора', 'Кровожадный', 'Болтливый'] }), rng([]));
  assert.strictEqual(dark.affiliation, 'dark');
  assert.strictEqual(dark.magic.spells.length, 17);
  assert.ok(dark.magic.spells.every(f => f.id.indexOf('dark-') === 0));
});

test('магия: запас, ПН и восстановление с интересом и без', () => {
  const plain = D.create(known({ ageStep: 20, hasMagicInterest: false }), rng([]));
  assert.strictEqual(plain.magic.reserve, 300);
  assert.strictEqual(plain.magic.pn, 15);
  assert.strictEqual(plain.magic.reserveRecoveryDays, 30);
  assert.strictEqual(plain.magic.tension, 0);

  const interested = D.create(known({ ageStep: 20, interests: ['magic'], hasMagicInterest: true }), rng([]));
  assert.strictEqual(interested.magic.reserve, 300);
  assert.strictEqual(interested.magic.pn, 60);
  assert.strictEqual(interested.magic.reserveRecoveryDays, 14);
});

test('магия: защита не зависит от доступа', () => {
  const low = D.create(known({ ageStep: 5, int: 9 }), rng([]));
  assert.strictEqual(low.magicSaveBonus, 1);
  const high = D.create(known({ ageStep: 30, int: 10 }), rng([]));
  assert.strictEqual(high.magicSaveBonus, 3);
});

// ---------- логово и потомство ----------

test('логово: все 11 результатов 2к6', () => {
  const expected = { 2: 'cave', 3: 'cave', 4: 'cave', 5: 'cave', 6: 'cave', 7: 'cave', 8: 'cave', 9: 'nest', 10: 'volcano', 11: 'ruins', 12: 'ruins' };
  for (let sum = 2; sum <= 12; sum++) {
    const [a, b] = facesForSum(sum);
    const lair = D.lair({}, rng([a, b]));
    assert.strictEqual(lair.kind, expected[sum], sum);
  }
});

test('логово: известное состояние не бросает RNG', () => {
  const out = D.lairState({ knownState: 'asleep' }, rng([]));
  assert.strictEqual(out.state, 'asleep');
  assert.strictEqual(out.source, 'known');
  const absent = D.lairState({ knownState: 'absent', returnsInMinutes: 4 }, rng([]));
  assert.strictEqual(absent.returnsInMinutes, 4);
});

test('логово: неизвестное состояние и минуты возвращения', () => {
  const absent = D.lairState({}, rng([1, 1, 4]));
  assert.strictEqual(absent.state, 'absent');
  assert.strictEqual(absent.returnsInMinutes, 4);
  const asleep = D.lairState({}, rng([2, 2]));
  assert.strictEqual(asleep.state, 'asleep');
  const awake = D.lairState({}, rng([5, 5]));
  assert.strictEqual(awake.state, 'awake');
});

test('потомство: ежегодная проверка только по запросу', () => {
  const notInterested = D.pairing({ hasLoveInterest: false }, rng([]));
  assert.strictEqual(notInterested.status, 'not-interested');

  const pair = D.pairing({ hasLoveInterest: true, female: true, ageStep: 20 }, rng([1, 1, 1, 1, 1]));
  assert.strictEqual(pair.status, 'pair');
  assert.ok(pair.durationDays >= 1 && pair.durationDays <= 50);

  const noPair = D.pairing({ hasLoveInterest: true, female: true, ageStep: 20 }, rng([1, 3]));
  assert.strictEqual(noPair.status, 'no-pair');
});

test('потомство: крайние сроки пары 1 и 50 дней', () => {
  assert.strictEqual(D.pairingDuration(rng([1, 1, 1])), 1);
  assert.strictEqual(D.pairingDuration(rng([5, 5, 4])), 50);
});

test('потомство: яйца и сроки созревания', () => {
  const eggs = D.eggs({ female: true, ageStep: 20 }, rng([3, 1, 4, 2, 2]));
  assert.strictEqual(eggs.status, 'eggs');
  assert.strictEqual(eggs.count, 3);
  assert.strictEqual(eggs.eggs.filter(e => e.fertilized).length, 2);
  assert.strictEqual(eggs.eggs.filter(e => !e.fertilized).length, 1);
  assert.strictEqual(eggs.eggs[1].crumbleYears !== null, true);
  const notFertile = D.eggs({ female: false, ageStep: 20 }, rng([]));
  assert.strictEqual(notFertile.status, 'not-fertile');
});

// ---------- клад ----------

test('клад: несколько интересов складываются', () => {
  const h = P.hoards.dragon({ ageStep: 1, interests: ['magic', 'love'], maximum: true }, rng([]));
  assert.strictEqual(h.counts.silver, 7000);
  assert.strictEqual(h.counts.bronze, 12000);
  assert.strictEqual(h.counts.magic, 3);
  assert.strictEqual(h.counts.gems, 6);
  assert.strictEqual(h.counts.jewelry, 8);
  assert.strictEqual(h.counts.books, 3);
  assert.strictEqual(h.counts.other, 11);
});

test('клад: клад вирма использует его ступень и интересы', () => {
  const dragon = D.create(known({ ageStep: 20, interests: ['love'], hasMagicInterest: false }), rng([]));
  const h = D.hoard(dragon, {}, rng([1, 2, 1, 1, 1, 1, 1, 1, 1]));
  assert.strictEqual(h.ageStep, 20);
  assert.deepStrictEqual(h.interests, ['love']);
  assert.strictEqual(h.counts.silver, 40000);
});

test('клад: интересы 6/8 — один и тот же «Магия»', () => {
  assert.strictEqual(P.hoards.interestInfo.magic.name, 'Магия');
  const interests = P.hoards.interests(rng([1, 1, 3, 3, 4, 4, 1, 2]));
  assert.deepStrictEqual(interests, ['magic', 'food']);
});

// ---------- итог ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
  process.exit(1);
}
