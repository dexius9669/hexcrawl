#!/usr/bin/env node
// Нормативные тесты итерации II.2 (ПсИУ 3.3.16): люди, отряды, Заклинатель,
// каталог 85 формул и «Что при человеке».
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const FIX = require('./human-tables.js');
const CATALOG = require('./formulas-catalog.json');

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
const H = P.humans;
const F = P.formulas;
const rng = (faces) => P.createRollSource(faces);

function facesForSum(sum) {
  for (let a = 1; a <= 6; a++) {
    const b = sum - a;
    if (b >= 1 && b <= 6) return [a, b];
  }
  throw new Error('нет пары для ' + sum);
}

function band(bands, value) {
  for (const b of bands) if (value >= b[0] && value <= b[1]) return b[2];
  return null;
}

// ---------- каталог 85 формул ----------

test('каталог: 85 формул, группы 28/23/17/17', () => {
  assert.strictEqual(F.all.length, 85);
  assert.deepStrictEqual(F.counts, FIX.formulaGroups);
  assert.strictEqual(F.all.filter(x => x.group === 'common').length, 28);
  assert.strictEqual(F.all.filter(x => x.group === 'special').length, 23);
  assert.strictEqual(F.all.filter(x => x.group === 'light').length, 17);
  assert.strictEqual(F.all.filter(x => x.group === 'dark').length, 17);
});

test('каталог совпадает с независимой фикстурой', () => {
  const actual = F.all.map(x => ({ id: x.id, name: x.name, group: x.group, modes: x.modes }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const expected = CATALOG.map(x => ({ id: x.id, name: x.name, group: x.group, modes: x.modes }))
    .sort((a, b) => a.id.localeCompare(b.id));
  assert.deepStrictEqual(actual, expected);
});

test('каталог: точные названия и режимы Бодрости и Телепатии', () => {
  assert.strictEqual(F.byId['common-vigor'].name, 'Бодрость');
  assert.deepStrictEqual(F.byId['common-vigor'].modes, [
    { cost: 2, prep: 1, save: '6+' },
    { cost: 4, prep: 2, save: '7+' },
    { cost: 6, prep: 5, save: '8+' }
  ]);
  assert.strictEqual(F.byId['common-telepathy'].name, 'Телепатия / мысленные удары');
  assert.deepStrictEqual(F.byId['common-telepathy'].modes, [
    { cost: 3, prep: 1, save: '7+' },
    { cost: 9, prep: 10, save: '9+' }
  ]);
  assert.strictEqual(F.byId['dark-necromancy'].name, 'Некромантия');
  assert.strictEqual(F.byId['dark-necromancy'].group, 'dark');
});

test('каталог: уникальные id и корректные режимы', () => {
  const seen = new Set();
  F.all.forEach(x => {
    assert.ok(!seen.has(x.id), 'повтор ' + x.id);
    seen.add(x.id);
    assert.ok(x.name && x.group && Array.isArray(x.modes) && x.modes.length > 0, x.id);
    x.modes.forEach(m => {
      assert.ok(Number.isInteger(m.cost) && m.cost > 0, x.id + ' cost');
      assert.ok(Number.isInteger(m.prep) && m.prep > 0, x.id + ' prep');
      assert.ok(/^\d+\+$/.test(m.save), x.id + ' save');
    });
  });
});

test('каталог: три начальные Общие формулы имеют режим не выше 3', () => {
  const candidates = F.initialCommonCandidates();
  assert.strictEqual(candidates.length, 16);
  candidates.forEach(x => {
    assert.strictEqual(x.group, 'common');
    assert.ok(x.modes.some(m => m.cost <= 3), x.id);
  });
  const valid = F.validateInitialCommon(['common-create-fruit', 'common-create-water', 'common-gambling'], 3, 'undefined', null);
  assert.strictEqual(valid.valid, true, JSON.stringify(valid.issues));
  const over = F.validateInitialCommon(['common-create-fruit', 'common-create-water', 'common-hide-treasure'], 3, 'undefined', null);
  assert.strictEqual(over.valid, false);
  assert.ok(over.issues.some(i => i.code === 'cost-over-3'));
  const dup = F.validateInitialCommon(['common-create-fruit', 'common-create-fruit', 'common-gambling'], 3, 'undefined', null);
  assert.strictEqual(dup.valid, false);
  assert.ok(dup.issues.some(i => i.code === 'duplicate'));
});

test('формулы: множители принадлежности и недоступность', () => {
  const common = F.byId['common-create-fruit'];
  const special = F.byId['special-carefree'];
  const light = F.byId['light-radiance'];
  const dark = F.byId['dark-audacity'];

  assert.deepStrictEqual(F.modesFor(common, 'undefined', null, 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[1, 1, true]]);
  assert.deepStrictEqual(F.modesFor(special, 'undefined', null, 3).map(m => m.available), [false]);
  assert.deepStrictEqual(F.modesFor(light, 'light', 'light', 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[1, 2, true]]);
  assert.deepStrictEqual(F.modesFor(special, 'light', 'light', 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[2, 4, false]]);
  assert.deepStrictEqual(F.modesFor(dark, 'light', 'light', 3).map(m => m.available), [false]);
  assert.deepStrictEqual(F.modesFor(light, 'independent', 'light', 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[2, 4, false]]);
  assert.deepStrictEqual(F.modesFor(special, 'independent', 'light', 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[1, 2, true]]);
  assert.deepStrictEqual(F.modesFor(dark, 'independent', 'light', 3).map(m => m.available), [false]);
  assert.deepStrictEqual(F.modesFor(dark, 'dark', 'dark', 3).map(m => [m.multiplier, m.effectiveCost, m.available]), [[1, 3, true]]);
});

// ---------- состав, оружие, доспехи, щиты ----------

test('таблицы людей совпадают с независимой фикстурой', () => {
  assert.deepStrictEqual(H.tables.composition, FIX.composition);
  assert.deepStrictEqual(H.tables.weapons, FIX.weapons);
  assert.deepStrictEqual(H.tables.missile, FIX.missile);
  assert.deepStrictEqual(H.tables.armor, FIX.armor);
  assert.deepStrictEqual(H.tables.shields, FIX.shields);
  assert.deepStrictEqual(H.tables.civilians, FIX.civilians);
  assert.deepStrictEqual(H.tables.humanStatus, FIX.humanStatus);
});

test('состав: 7 строк × 11 сумм, части равны целому', () => {
  for (const terrain of FIX.compositionTerrain) {
    const row = FIX.composition[terrain];
    for (let sum = 2; sum <= 12; sum++) {
      const [a, b] = facesForSum(sum);
      const r = H.rollComposition(terrain, 100, rng([a, b]));
      if (row.cavalry.some(rg => sum >= rg[0] && sum <= rg[1])) {
        assert.strictEqual(r.status, 'resolved', terrain + ' ' + sum);
        assert.strictEqual(r.kind, 'cavalry');
        assert.strictEqual(r.cavalry, 100);
        assert.strictEqual(r.infantry, 0);
      } else if (row.infantry.some(rg => sum >= rg[0] && sum <= rg[1])) {
        assert.strictEqual(r.status, 'resolved', terrain + ' ' + sum);
        assert.strictEqual(r.kind, 'infantry');
        assert.strictEqual(r.cavalry, 0);
        assert.strictEqual(r.infantry, 100);
      } else {
        assert.ok(row.mixed.some(rg => sum >= rg[0] && sum <= rg[1]), terrain + ' ' + sum);
        assert.strictEqual(r.status, 'needs-composition-choice', terrain + ' ' + sum);
        assert.strictEqual(r.kind, 'mixed');
        assert.deepStrictEqual(r.allowedInfantry, [row.share[0], row.share[1]], terrain + ' ' + sum);
      }
      assert.strictEqual((r.cavalry || 0) + (r.infantry || 0), r.status === 'resolved' ? 100 : 0, terrain + ' ' + sum);
    }
  }
});

test('смешанный состав: целые границы и решение Рефери', () => {
  const impossible = H.rollComposition('open', 4, rng([3, 3]));
  assert.strictEqual(impossible.kind, 'mixed');
  assert.strictEqual(impossible.status, 'referee');
  assert.deepStrictEqual(impossible.allowedInfantry, [1, 0]);

  const five = H.rollComposition('open', 5, rng([3, 3]));
  assert.strictEqual(five.status, 'needs-composition-choice');
  assert.deepStrictEqual(five.allowedInfantry, [1, 1]);
  const chosen = H.setComposition(five, 1);
  assert.strictEqual(chosen.status, 'resolved');
  assert.strictEqual(chosen.cavalry, 4);
  assert.strictEqual(chosen.infantry, 1);
  assert.strictEqual(chosen.cavalry + chosen.infantry, 5);
  const invalid = H.setComposition(five, 2);
  assert.strictEqual(invalid.status, 'invalid-choice');

  const city = H.rollComposition('city', 4, rng([1, 3]));
  assert.deepStrictEqual(city.allowedInfantry, [2, 3]);
  assert.strictEqual(H.setComposition(city, 2).status, 'resolved');
  assert.strictEqual(H.setComposition(city, 4).status, 'invalid-choice');
});

test('оружие: 3 столбца × 11 сумм', () => {
  for (let sum = 2; sum <= 12; sum++) {
    assert.strictEqual(H.weaponFor('cavalry', 'open', sum), band(FIX.weapons.cavalryPlain, sum), 'cavalry open ' + sum);
    assert.strictEqual(H.weaponFor('cavalry', 'desert', sum), band(FIX.weapons.cavalryPlain, sum), 'cavalry desert ' + sum);
    assert.strictEqual(H.weaponFor('cavalry', 'swamp', sum), band(FIX.weapons.cavalry, sum), 'cavalry swamp ' + sum);
    assert.strictEqual(H.weaponFor('infantry', 'open', sum), band(FIX.weapons.infantry, sum), 'infantry ' + sum);
  }
});

test('оружие: вид метательного оружия по к6 и замены в пустыне/болоте/на воде', () => {
  assert.strictEqual(band(FIX.missile, 1), 'shortBow');
  assert.strictEqual(band(FIX.missile, 2), 'shortBow');
  assert.strictEqual(band(FIX.missile, 3), 'crossbow');
  assert.strictEqual(band(FIX.missile, 5), 'crossbow');
  assert.strictEqual(band(FIX.missile, 6), 'longBow');

  assert.strictEqual(H.applyWeaponRestrictions('longBow', 'infantry', 'desert', {}).weapon, 'shortBow');
  assert.strictEqual(H.applyWeaponRestrictions('longSpear', 'infantry', 'swamp', {}).weapon, 'spear');
  assert.strictEqual(H.applyWeaponRestrictions('spear', 'cavalry', 'mountains', { water: true }).weapon, 'sword');
  assert.strictEqual(H.applyWeaponRestrictions('spear', 'cavalry', 'open', {}).weapon, 'spear');
  assert.strictEqual(H.applyWeaponRestrictions('longBow', 'infantry', 'open', {}).weapon, 'longBow');
});

test('оружие: отдельные броски конницы и пехоты, замены до доспеха', () => {
  const group = { status: 'resolved', total: 4, cavalry: 2, infantry: 2, terrain: 'open', context: {} };
  let r = H.rollWeapons(group, 'open', {}, rng([5, 6, 1, 1, 6]));
  assert.strictEqual(r.cavalry.weapon, 'bow');
  assert.strictEqual(r.infantry.weapon, 'longBow');
  assert.strictEqual(r.infantry.missile.die, 6);

  r = H.rollWeapons(group, 'swamp', {}, rng([5, 6, 1, 1, 6]));
  assert.strictEqual(r.cavalry.weapon, 'sword');
  assert.strictEqual(r.cavalry.changed, true);
  assert.strictEqual(r.infantry.weapon, 'shortBow');
  assert.strictEqual(r.infantry.changed, true);

  r = H.rollWeapons(group, 'mountains', { water: true }, rng([5, 6, 1, 1, 1]));
  assert.strictEqual(r.cavalry.weapon, 'sword');
  assert.strictEqual(r.infantry.weapon, 'shortBow');
});

test('доспехи: 7 строк × 11 сумм', () => {
  const rows = ['horseArchers', 'cavalrySwords', 'cavalrySpears', 'footShooters', 'footSwords', 'footSpears', 'footLongSpears'];
  for (const row of rows) {
    for (let sum = 2; sum <= 12; sum++) {
      assert.strictEqual(H.armorForRow(row, sum), band(FIX.armor[row], sum), row + ' ' + sum);
    }
  }
});

test('доспехи: строка определяется итоговым оружием', () => {
  assert.strictEqual(H.armorRowFor('cavalry', 'bow'), 'horseArchers');
  assert.strictEqual(H.armorRowFor('cavalry', 'sword'), 'cavalrySwords');
  assert.strictEqual(H.armorRowFor('cavalry', 'spear'), 'cavalrySpears');
  assert.strictEqual(H.armorRowFor('infantry', 'shortBow'), 'footShooters');
  assert.strictEqual(H.armorRowFor('infantry', 'crossbow'), 'footShooters');
  assert.strictEqual(H.armorRowFor('infantry', 'longBow'), 'footShooters');
  assert.strictEqual(H.armorRowFor('infantry', 'sword'), 'footSwords');
  assert.strictEqual(H.armorRowFor('infantry', 'spear'), 'footSpears');
  assert.strictEqual(H.armorRowFor('infantry', 'longSpear'), 'footLongSpears');
});

test('щиты: пороги по доспеху и исключения стрелков/пикинёров', () => {
  const weapons = {
    cavalry: { count: 2, weapon: 'sword' },
    infantry: { count: 2, weapon: 'sword' }
  };
  let r = H.rollShields(weapons, { cavalry: { armor: 'light' }, infantry: { armor: 'light' } }, rng([4, 6, 3, 5]));
  assert.strictEqual(r.cavalry.shields, true);
  assert.strictEqual(r.infantry.shields, true);

  r = H.rollShields(weapons, { cavalry: { armor: 'light' }, infantry: { armor: 'light' } }, rng([4, 5, 3, 4]));
  assert.strictEqual(r.cavalry.shields, false);
  assert.strictEqual(r.infantry.shields, false);

  const shooters = { cavalry: { count: 1, weapon: 'bow' }, infantry: { count: 1, weapon: 'longBow' } };
  r = H.rollShields(shooters, { cavalry: { armor: 'light' }, infantry: { armor: 'light' } }, rng([]));
  assert.strictEqual(r.cavalry.status, 'none');
  assert.strictEqual(r.infantry.status, 'none');

  const pikes = { cavalry: null, infantry: { count: 1, weapon: 'longSpear' } };
  r = H.rollShields(pikes, { infantry: { armor: 'superheavy' } }, rng([]));
  assert.strictEqual(r.infantry.status, 'none');

  r = H.rollShields({ cavalry: null, infantry: { count: 1, weapon: 'sword' } }, { infantry: { armor: 'superheavy' } }, rng([]));
  assert.strictEqual(r.infantry.status, 'always');
  assert.strictEqual(r.infantry.shields, true);

  r = H.rollShields({ cavalry: { count: 1, weapon: 'spear' }, infantry: null }, { cavalry: { armor: 'superheavy' } }, rng([1, 5]));
  assert.strictEqual(r.cavalry.shields, true);
});

// ---------- отряды ----------

test('численность солдат: границы 2–5 / 6–10 / 11–12', () => {
  const cases = [[2, 4, 4], [5, 6, 6], [6, 4, 40], [10, 6, 60], [11, 2, 200], [12, 6, 600]];
  for (const [sum, die, expected] of cases) {
    const [a, b] = facesForSum(sum);
    const r = H.rollSoldierTotal(rng([a, b, die]));
    assert.strictEqual(r.total, expected, 'sum ' + sum);
    assert.strictEqual(r.countDie, die);
  }
});

test('отряд: смешанный состав требует выбора, сумма не меняется', () => {
  const [a, b] = facesForSum(3);
  const [c, d] = facesForSum(6);
  const g = H.createGroup({ terrain: 'open', kind: 'soldiers' }, rng([a, b, 5, c, d]));
  assert.strictEqual(g.total, 5);
  assert.strictEqual(g.status, 'needs-composition-choice');
  assert.deepStrictEqual(g.allowedInfantry, [1, 1]);
  assert.strictEqual(g.weapons, undefined);

  const chosen = H.setComposition(g, 1);
  assert.strictEqual(chosen.status, 'resolved');
  assert.strictEqual(chosen.cavalry + chosen.infantry, 5);
  const equipped = H.equipGroup(chosen, rng([4, 6, 3, 3, 2, 6, 3, 6, 2, 5]));
  assert.strictEqual(equipped.total, 5);
  assert.strictEqual(equipped.weapons.cavalry.count, 4);
  assert.strictEqual(equipped.weapons.infantry.count, 1);
});

test('отряд: смена состава сбрасывает зависимые результаты, но не численность', () => {
  const [a, b] = facesForSum(10);
  const [c, d] = facesForSum(4);
  const g = H.createGroup({ total: 10, terrain: 'city' }, rng([c, d]));
  assert.strictEqual(g.status, 'needs-composition-choice');
  const first = H.setComposition(g, 6);
  const eq = H.equipGroup(first, rng([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]));
  assert.ok(eq.weapons);
  const changed = H.setComposition(eq, 7);
  assert.strictEqual(changed.status, 'resolved');
  assert.strictEqual(changed.total, 10);
  assert.strictEqual(changed.cavalry + changed.infantry, 10);
  assert.strictEqual(changed.weapons, null);
  assert.strictEqual(changed.armor, null);
  assert.strictEqual(changed.shields, null);
  assert.strictEqual(changed.equipmentStale, true);
  assert.deepStrictEqual(changed.compositionDice, g.compositionDice);
  assert.ok(changed.rolls.every(r => r.kind === 'soldier-total' || r.kind === 'composition'));
});

test('отряд: охрана не бросает новую общую численность', () => {
  const [a, b] = facesForSum(7);
  const g = H.createGroup({ total: 4, terrain: 'open', kind: 'guard' }, rng([a, b]));
  assert.strictEqual(g.total, 4);
  assert.strictEqual(g.totalRoll, null);
  assert.strictEqual(g.unitKind, 'guard');
  assert.strictEqual(g.kind, 'cavalry');
});

test('отряд: разбойники используют те же правила состава', () => {
  const [a, b] = facesForSum(10);
  const g = H.createGroup({ total: 8, terrain: 'forest', kind: 'bandits' }, rng([a, b]));
  assert.strictEqual(g.unitKind, 'bandits');
  assert.strictEqual(g.total, 8);
  assert.strictEqual(g.kind, 'cavalry');
});

test('отряд: карточка содержит состав, оружие, доспех, щиты и участников', () => {
  const [a, b] = facesForSum(7);
  const [c, d] = facesForSum(5);
  const [e, f] = facesForSum(8);
  const [g, h] = facesForSum(9);
  const group = H.createGroup({ total: 4, terrain: 'open' }, rng([a, b]));
  const eq = H.equipGroup(group, rng([c, d, e, f, g, h]));
  const card = H.groupCard(eq);
  assert.strictEqual(card.type, 'military');
  assert.strictEqual(card.articleId, 'human-soldiers');
  assert.strictEqual(card.total, 4);
  assert.strictEqual(card.immediateParticipants, 4);
  assert.strictEqual(card.composition.leadersIncluded, true);
  assert.ok(card.weapons.cavalry);
  assert.ok(card.armor.cavalry);
  assert.ok(card.shields.cavalry);
});

test('отряд: все 7×11 составов доводятся до оружия, доспеха и щитов', () => {
  for (const terrain of FIX.compositionTerrain) {
    for (let sum = 2; sum <= 12; sum++) {
      const [a, b] = facesForSum(sum);
      let group = H.rollComposition(terrain, 100, rng([a, b]));
      if (group.status === 'needs-composition-choice') {
        group = H.setComposition(group, group.allowedInfantry[0]);
      }
      assert.strictEqual(group.status, 'resolved', terrain + ' ' + sum);
      const equipped = H.equipGroup(group, rng(Array(40).fill(1)));
      assert.strictEqual(equipped.total, 100);
      assert.strictEqual(equipped.cavalry + equipped.infantry, 100);
      assert.ok(equipped.weapons.cavalry || equipped.weapons.infantry);
      assert.ok(equipped.armor.cavalry || equipped.armor.infantry);
      assert.ok(equipped.shields.cavalry || equipped.shields.infantry);
      assert.ok(['foot', 'boats'].indexOf(equipped.transport.mode) >= 0);
      if (equipped.transport.mode === 'boats') assert.strictEqual(equipped.transport.appliesTo, 'infantry');
    }
  }
});

test("транспорт: вода — суда, болото — лодки на 1–2 (к6)", () => {
  let r = H.rollTransport({ infantry: 5 }, "swamp", {}, rng([1]));
  assert.strictEqual(r.mode, "boats");
  assert.strictEqual(r.appliesTo, "infantry");
  assert.strictEqual(r.roll, 1);

  r = H.rollTransport({ infantry: 5 }, "swamp", {}, rng([4]));
  assert.strictEqual(r.mode, "foot");

  r = H.rollTransport({ infantry: 5 }, "swamp", { water: true }, rng([]));
  assert.strictEqual(r.mode, "boats");
  assert.strictEqual(r.appliesTo, "all");

  r = H.rollTransport({ infantry: 5 }, "swamp", { boatsAllowed: false }, rng([]));
  assert.strictEqual(r.mode, "foot");

  r = H.rollTransport({ infantry: 0 }, "swamp", {}, rng([]));
  assert.strictEqual(r.mode, "foot");
});

// ---------- мирные жители ----------

test('человек: карточка 3 ранения, 1 атака, Мораль 0, 12/24 м', () => {
  const card = H.humanCard({ occupation: 'Охотник', intentions: 'неизвестны' });
  assert.strictEqual(card.type, 'human');
  assert.strictEqual(card.articleId, 'human');
  assert.strictEqual(card.wounds, 3);
  assert.deepStrictEqual(card.attacks, { min: 1, max: 1, text: 'по оружию' });
  assert.strictEqual(card.morale, 0);
  assert.deepStrictEqual(card.speed, { ground: { walk: 12, run: 24 } });
  assert.strictEqual(card.occupation, 'Охотник');
  assert.strictEqual(card.training, 'решение Рефери');
  assert.strictEqual(card.property.status, 'use-human-property');
  assert.ok(/неизвестных/.test(card.reaction));
  const known = H.humanCard({ intentions: 'дружелюбны' });
  assert.strictEqual(known.reaction, null);
});

test('мирные жители: 2к6 — купцы/обоз/крестьяне', () => {
  const cases = [[2, 'merchants'], [5, 'merchants'], [6, 'caravan'], [7, 'caravan'], [8, 'peasants'], [12, 'peasants']];
  for (const [sum, kind] of cases) {
    const [a, b] = facesForSum(sum);
    const r = H.rollCivilians({ terrain: 'open' }, rng([a, b].concat(Array(30).fill(1))));
    assert.strictEqual(r.kind, kind, 'sum ' + sum);
  }
});

test('купцы: к6 купцов, к6 охраны, отдельное торговое имущество', () => {
  const [a, b] = facesForSum(7);
  const r = H.rollCivilians({ kind: 'merchants', terrain: 'open' }, rng([3, 4, 2, 4, 6, a, b, 2, 3, 2, 6, 3, 6]));
  assert.strictEqual(r.articleId, 'human-peasants');
  assert.strictEqual(r.merchants, 3);
  assert.strictEqual(r.guards, 4);
  assert.deepStrictEqual(r.tradePropertyGoldPerMerchant.map(x => x.gold), [20, 40, 60]);
  assert.strictEqual(r.tradePropertyGoldTotal, 120);
  assert.strictEqual(r.guardGroup.total, 4);
  assert.strictEqual(r.guardGroup.totalRoll, null);
  assert.strictEqual(r.guardGroup.status, 'resolved');
  assert.strictEqual(r.guardGroup.weapons.cavalry.weapon, 'sword');
  assert.strictEqual(r.guardGroup.armor.cavalry.armor, 'medium');
  assert.strictEqual(r.guardGroup.shields.cavalry.shields, true);
  assert.strictEqual(r.personalProperty.status, 'use-human-property');
  assert.strictEqual(r.money.status, 'not-generated');
});

test('обоз: к6 повозок, к6×10 охраны, к6×100 груза; общая таблица не перебрасывается', () => {
  const [a, b] = facesForSum(7);
  const r = H.rollCivilians({ kind: 'caravan', terrain: 'open' }, rng([3, 4, 5, a, b, 2, 3, 2, 6, 3, 6]));
  assert.strictEqual(r.tableRoll, null);
  assert.strictEqual(r.articleId, 'human-caravan');
  assert.strictEqual(r.wagons, 3);
  assert.strictEqual(r.guards, 40);
  assert.strictEqual(r.cargo.gold, 500);
  assert.strictEqual(r.tradePropertyGoldTotal, 500);
  assert.strictEqual(r.guardGroup.total, 40);
  assert.strictEqual(r.guardGroup.totalRoll, null);
  assert.strictEqual(r.guardGroup.status, 'resolved');
});

test('крестьяне: к6×10, обычное вооружение, без отряда охраны', () => {
  const [a, b] = facesForSum(10);
  const r = H.rollCivilians({ terrain: 'open' }, rng([a, b, 4]));
  assert.strictEqual(r.kind, 'peasants');
  assert.strictEqual(r.peasants, 40);
  assert.strictEqual(r.guards, 0);
  assert.strictEqual(r.guardGroup, undefined);
  assert.ok(/Ножи/.test(r.weapons));
});

test('явно выбранный обоз из пустыни не перебрасывает общую таблицу', () => {
  const [a, b] = facesForSum(7);
  const queue = [3, 4, 5, a, b, 2, 3, 2, 6, 3, 6];
  const r = H.rollCivilians({ kind: 'caravan', terrain: 'desert' }, rng(queue));
  assert.strictEqual(r.tableRoll, null);
  assert.strictEqual(r.kind, 'caravan');
  assert.strictEqual(r.wagons, 3);
});

test('охрана обоза: смешанный состав сначала требует выбора, затем снаряжается', () => {
  const civ = H.rollCivilians({ kind: 'merchants', terrain: 'open' }, rng([3, 5, 2, 4, 6, 3, 3]));
  assert.strictEqual(civ.merchants, 3);
  assert.strictEqual(civ.guards, 5);
  assert.strictEqual(civ.status, 'needs-composition-choice');
  assert.deepStrictEqual(civ.guardGroup.allowedInfantry, [1, 1]);

  const resolved = H.resolveCivilianGuards(civ, 1, rng([2, 3, 3, 3, 2, 6, 3, 6, 3, 6, 2, 5]));
  assert.strictEqual(resolved.status, 'resolved');
  assert.strictEqual(resolved.guardGroup.status, 'resolved');
  assert.strictEqual(resolved.guardGroup.total, 5);
  assert.strictEqual(resolved.guardGroup.cavalry + resolved.guardGroup.infantry, 5);
  assert.ok(resolved.guardGroup.weapons);
  assert.ok(resolved.guardGroup.armor);
  assert.ok(resolved.guardGroup.shields);
});

// ---------- «Что при человеке» ----------

test('положение: границы 2–5 / 6–8 / 9–11 / 12', () => {
  const cases = [[2, 'poor'], [5, 'poor'], [6, 'common'], [8, 'common'], [9, 'wellOff'], [11, 'wellOff'], [12, 'noble']];
  for (const [sum, id] of cases) {
    const [a, b] = facesForSum(sum);
    assert.strictEqual(H.rollHumanStatus(rng([a, b])).status, id, 'sum ' + sum);
  }
});

test('доход: месячный и дневной в бронзе с округлением вниз', () => {
  const cases = [['poor', 6, 20], ['common', 18, 60], ['wellOff', 60, 200], ['noble', 300, 1000]];
  for (const [status, monthlySilver, dailyBronze] of cases) {
    const r = H.humanProperty({ status, circumstance: 'native', magicPlausible: false }, rng([1]));
    assert.strictEqual(r.monthlyIncomeSilver, monthlySilver);
    assert.strictEqual(r.dailyIncomeBronze, dailyBronze);
    assert.strictEqual(r.propertyValueBronze, dailyBronze * 1);
    assert.strictEqual(r.coins.status, 'included-in-property');
  }
});

test('имущество дома: месячный доход × к6', () => {
  const r = H.humanProperty({ status: 'common', circumstance: 'home', magicPlausible: false }, rng([3]));
  assert.strictEqual(r.propertyValueBronze, 1800 * 3);
  assert.strictEqual(r.propertyIncludesMoney, true);
});

test('имущество в дальнем путешествии: дневной доход × 2к6', () => {
  const r = H.humanProperty({ status: 'common', circumstance: 'far', magicPlausible: false }, rng([4, 3]));
  assert.strictEqual(r.propertyValueBronze, 60 * 7);
});

test('имущество в родных местах: дневной доход × к6', () => {
  const r = H.humanProperty({ status: 'common', circumstance: 'native', magicPlausible: false }, rng([4]));
  assert.strictEqual(r.propertyValueBronze, 60 * 4);
});

test('магический предмет при человеке: один отдельный бросок по положению', () => {
  const poor = H.humanProperty({ status: 'poor', circumstance: 'home', magicPlausible: true }, rng([3, 6, 6]));
  assert.strictEqual(poor.propertyValueBronze, 1800);
  assert.strictEqual(poor.magicItem.status, 'present');
  assert.strictEqual(poor.magicItem.check, 12);
  assert.strictEqual(poor.magicItem.category, 'pending');
  assert.strictEqual(poor.magicItem.generator, 'II.3');

  const fail = H.humanProperty({ status: 'poor', circumstance: 'home', magicPlausible: true }, rng([3, 5, 6]));
  assert.strictEqual(fail.magicItem.status, 'none');

  const unknown = H.humanProperty({ status: 'poor', circumstance: 'home' }, rng([3]));
  assert.strictEqual(unknown.magicItem.status, 'needs-decision');
});

test('известное имущество имеет приоритет и не вызывает RNG', () => {
  const rng0 = rng([]);
  const r = H.humanProperty({ known: { valueBronze: 1234, magicItems: [{ category: 'amulet' }] }, circumstance: 'home' }, rng0);
  assert.strictEqual(r.source, 'known');
  assert.strictEqual(r.propertyValueBronze, 1234);
  assert.strictEqual(r.magicItems.length, 1);
  assert.strictEqual(rng0.used(), 0);
});

test('найденные деньги вычитаются из домашнего имущества', () => {
  const r = H.humanProperty({ status: 'common', circumstance: 'home', magicPlausible: false, foundCoinsBronze: 400 }, rng([3]));
  assert.strictEqual(r.propertyValueBronze, 5400);
  assert.strictEqual(r.deductedFromProperty, 400);
  assert.strictEqual(r.remainingPropertyBronze, 5000);

  const far = H.humanProperty({ status: 'common', circumstance: 'far', magicPlausible: false, foundCoinsBronze: 400 }, rng([4, 3]));
  assert.strictEqual(far.remainingPropertyBronze, undefined);
  assert.ok(/домашнему/.test(far.deductionNote));
});

// ---------- Заклинатель ----------

test('Заклинатель: Ум, ПН и контрольный пример 11/8/7', () => {
  const r = H.rollSpellcaster({}, rng([
    4,          // Ум 11, начальный ПН 4
    4, 4,       // ПН 8 → 4 + 18 = 22
    3, 4,       // формулы 7 → 10 дополнительных
    1,          // путь Света
    4, 4,       // верховая езда 8+
    5,          // к3 = 3 спутника
    3, 6, 3,    // предмет Заклинателя: 9+, талисман
    2, 3,       // спутник 1: 5 — нет
    4, 6, 1,    // спутник 2: 10 — амулет
    6, 6, 6     // спутник 3: 12 — артефакт
  ]));
  assert.strictEqual(r.articleId, 'human-spellcaster');
  assert.strictEqual(r.int, 11);
  assert.strictEqual(r.pn, 22);
  assert.strictEqual(r.extraFormulas, 10);
  assert.strictEqual(r.path, 'light');
  assert.deepStrictEqual([r.allocation.own.count, r.allocation.common.count, r.allocation.foreign.count], [5, 3, 2]);
  assert.strictEqual(r.allocation.own.group, 'light');
  assert.strictEqual(r.allocation.foreign.group, 'special');
  assert.strictEqual(r.initialCommon.candidates.length, 16);
  assert.strictEqual(r.riding, true);
  assert.strictEqual(r.companions, 3);
  assert.strictEqual(r.magicItems.self.category, 'talisman');
  assert.strictEqual(r.magicItems.companions.length, 3);
  assert.strictEqual(r.magicItems.companions[0].status, 'none');
  assert.strictEqual(r.magicItems.companions[1].category, 'amulet');
  assert.strictEqual(r.magicItems.companions[2].category, 'artifact');
  assert.strictEqual(r.requiresRefereeSelection, true);
  assert.strictEqual(r.status, 'needs-formula-selection');
});

test('Заклинатель: без дополнительных формул путь не определён', () => {
  const r = H.rollSpellcaster({}, rng([
    4, 1, 1, 1, 1, 4, 4, 5, 2, 3, 3, 4, 1, 6, 6, 6, 6
  ]));
  assert.strictEqual(r.extraFormulas, 0);
  assert.strictEqual(r.path, 'undefined');
  assert.strictEqual(r.pathRoll, null);
  assert.deepStrictEqual([r.allocation.own.count, r.allocation.common.count, r.allocation.foreign.count], [0, 0, 0]);
  assert.strictEqual(r.candidates.own.length, 0);
  assert.strictEqual(r.candidates.foreign.length, 0);
  assert.strictEqual(r.status, 'needs-formula-selection');
});

test('Заклинатель: независимый путь и выбранная чужая традиция', () => {
  const r = H.rollSpellcaster({}, rng([
    4, 4, 4, 3, 4, 3, 4, 4, 4, 5, 2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(r.path, 'independent');
  assert.strictEqual(r.tradition, 'dark');
  assert.strictEqual(r.allocation.own.group, 'special');
  assert.strictEqual(r.allocation.foreign.group, 'dark');
  assert.strictEqual(r.traditionRoll, 4);
});

test('Заклинатель: не хватает допустимых формул — явная нехватка, не подмена', () => {
  const r = H.rollSpellcaster({}, rng([
    1, 1, 1, 6, 6, 1, 4, 4, 5,
    2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(r.int, 10);
  assert.strictEqual(r.pn, 3);
  assert.strictEqual(r.extraFormulas, 20);
  assert.ok(r.issues.some(i => i.code === 'own-shortage'));
  assert.ok(r.issues.some(i => i.code === 'foreign-shortage'));
  assert.strictEqual(r.status, 'needs-referee');
});

test('Заклинатель: начальные Общие формулы проверяются, а не выбираются случайно', () => {
  const r = H.rollSpellcaster({ initialCommon: ['common-create-fruit', 'common-create-water', 'common-gambling'] }, rng([
    4, 4, 4, 3, 4, 1, 4, 4, 5, 2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(r.initialCommon.validation.valid, true);
  assert.strictEqual(r.requiresRefereeSelection, true);
  assert.ok(!Object.prototype.hasOwnProperty.call(r, 'selectedFormulas'));
  assert.ok(r.rolls.length >= 5);

  const bad = H.rollSpellcaster({ initialCommon: ['common-create-fruit', 'common-create-water', 'common-hide-treasure'] }, rng([
    4, 4, 4, 3, 4, 1, 4, 4, 5, 2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(bad.initialCommon.validation.valid, false);
  assert.ok(bad.issues.some(i => i.code === 'initial-common'));
  assert.strictEqual(bad.status, 'needs-referee');
});

test('магический предмет: порог 9, типы 1–2/3–5/6, без лишнего броска', () => {
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 4]), true).status, 'none');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 1]), true).status, 'present');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 1]), true).category, 'amulet');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 2]), true).category, 'amulet');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 3]), true).category, 'talisman');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 5]), true).category, 'talisman');
  assert.strictEqual(H.rollMagicItem('x', 9, rng([4, 5, 6]), true).category, 'artifact');
  const noType = H.rollMagicItem('x', 9, rng([4, 5]), false);
  assert.strictEqual(noType.category, 'pending');
  assert.strictEqual(noType.typeRoll, undefined);
});

test('Заклинатель: верховая езда 8+ и к3 спутников', () => {
  const low = H.rollSpellcaster({}, rng([
    4, 4, 4, 1, 1, 3, 4, 2, 2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(low.riding, false);
  assert.strictEqual(low.companions, 1);

  const high = H.rollSpellcaster({}, rng([
    4, 4, 4, 1, 1, 4, 4, 5, 2, 3, 2, 3, 2, 3, 2, 3
  ]));
  assert.strictEqual(high.riding, true);
  assert.strictEqual(high.companions, 3);
});

// ---------- итог ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
  process.exit(1);
}
