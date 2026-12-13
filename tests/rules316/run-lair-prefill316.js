#!/usr/bin/env node
// II7-010-R01: заранее заполненное решение не отменяет его ограничения.
// Источник: ПсИУ 3.3.16 (11.12.2026), Приложение I, «Огр».
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync(path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const script = html.match(/<script id="psiu316-rules">([\s\S]*?)<\/script>/)[1];
const P = new Function(script + '\nreturn PSIU316;')();
const L = P.lairs;
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + '\n     ' + error.message); }
}
const rng = () => P.createRollSource(Array(1000).fill(1));

function preserveFacts(state) {
  state.id = 'prefilled-lair';
  state.history = [{ id: 'existing-event' }];
  state.structure = { kind: 'known', guards: [{ id: 'existing-guard', count: 1 }] };
  state.treasure = { status: 'resolved', final: true, entries: [
    { id: 'existing-item', instanceId: 'existing-artifact', disposition: 'collected' }
  ] };
}
function rejectUnchanged(state, decisions, r, id) {
  const saved = L.serialize(state), log = r.log();
  const result = L.finish(state, decisions, r);
  assert.strictEqual(result.status, 'invalid');
  assert.ok(result.issues.some(e => e.id === id && e.code === 'decision-out-of-range'));
  assert.strictEqual(L.serialize(state), saved);
  assert.deepStrictEqual(r.log(), log);
}
function assertOgreSpecs(state) {
  // Числа переписаны из книги, а не получены проверяемой функцией.
  for (const [id, min, max] of [['ogres', 11, 20], ['ogreFemales', 1, 10]]) {
    const spec = state.decisions.find(d => d.id === id);
    assert.ok(spec, 'missing specification: ' + id);
    assert.strictEqual(spec.min, min);
    assert.strictEqual(spec.max, max);
  }
}

test('R01: ogres=15 prefill rejects replacement 30/females=4 atomically', () => {
  const r = rng(), state = L.start('ogre', { decisions: { ogres: 15 } }, r);
  preserveFacts(state);
  rejectUnchanged(state, { ogres: 30, ogreFemales: 4 }, r, 'ogres');
  const done = L.finish(state, { ogreFemales: 4 }, r);
  assert.strictEqual(done.status, 'ready');
  assert.strictEqual(done.values.ogres, 15);
  assert.strictEqual(done.id, 'prefilled-lair');
  assert.strictEqual(done.treasure.entries[0].instanceId, 'existing-artifact');
  assert.strictEqual(done.treasure.entries[0].disposition, 'collected');
  assert.deepStrictEqual(done.history, [{ id: 'existing-event' }]);
});

test('R01: females=4 prefill rejects replacement 11/ogres=15 atomically', () => {
  const r = rng(), state = L.start('ogre', { decisions: { ogreFemales: 4 } }, r);
  preserveFacts(state);
  rejectUnchanged(state, { ogres: 15, ogreFemales: 11 }, r, 'ogreFemales');
  assert.strictEqual(L.finish(state, { ogres: 15 }, r).status, 'ready');
  assert.strictEqual(state.values.ogreFemales, 4);
});

for (const [id, bad] of [
  ['ogres', [30, 10, 21, -1, 15.5, '15', null, NaN, Infinity]],
  ['ogreFemales', [0, 11, -1, 4.5, '4', null, NaN, Infinity]]
]) for (const value of bad) test('R01: invalid initial prefill ' + id + '=' + String(value) + ' cannot be accepted', () => {
  const r = rng(), decisions = { ogres: 15, ogreFemales: 4 };
  decisions[id] = value;
  assert.throws(() => L.start('ogre', { decisions }, r), e =>
    e.code === 'invalid-decisions' && e.issues.some(i => i.id === id && i.code === 'decision-out-of-range'));
  assert.strictEqual(r.used(), 0);
  assert.throws(() => L.create('ogre', { decisions }, r));
  assert.strictEqual(r.used(), 0);
});

for (const [ogres, ogreFemales] of [[11, 1], [20, 10], [15, 4]]) {
  test('R01: valid initial prefill ' + ogres + '/' + ogreFemales + ' retains both specifications', () => {
    const r = rng(), state = L.start('ogre', { decisions: { ogres, ogreFemales } }, r);
    assertOgreSpecs(state);
    assert.strictEqual(L.finish(state, {}, r).status, 'ready');
    assert.strictEqual(state.values.ogres, ogres);
    assert.strictEqual(state.values.ogreFemales, ogreFemales);
    // Сумма ролей намеренно не проверяется: II7-018 остаётся открытой.
  });
}

for (const id of ['ogres', 'ogreFemales']) test('R01: save/reopen with prefilled ' + id + ' retains constraints and continuation', () => {
  const r = rng(), value = id === 'ogres' ? 15 : 4;
  const state = L.start('ogre', { decisions: { [id]: value } }, r);
  assert.strictEqual(L.finish(state, {}, r).status, 'needs-decision');
  const saved = L.serialize(state), restored = L.deserialize(saved);
  assert.strictEqual(L.serialize(restored), saved);
  rejectUnchanged(restored, { ogres: id === 'ogres' ? 30 : 15, ogreFemales: id === 'ogres' ? 4 : 11 }, r, id);
  assertOgreSpecs(restored);
  const missing = id === 'ogres' ? { ogreFemales: 4 } : { ogres: 15 };
  assert.strictEqual(L.finish(restored, missing, r).status, 'ready');
  assert.strictEqual(restored.values[id], value);
});

test('R01: valid replacement within retained bounds remains possible before completion', () => {
  const r = rng(), state = L.start('ogre', { decisions: { ogres: 15 } }, r);
  assert.strictEqual(L.finish(state, { ogres: 20 }, r).status, 'needs-decision');
  assert.strictEqual(state.values.ogres, 20);
  assert.strictEqual(L.finish(state, { ogreFemales: 10 }, r).status, 'ready');
  assertOgreSpecs(state);
});

test('R01: a completed prefilled lair locks valid generation replacements', () => {
  const r = rng(), state = L.create('ogre', { decisions: { ogres: 15, ogreFemales: 4 } }, r);
  const saved = L.serialize(state), log = r.log();
  assert.strictEqual(L.finish(state, { ogres: 16 }, r).status, 'locked');
  assert.strictEqual(L.serialize(state), saved);
  assert.deepStrictEqual(r.log(), log);
});

test('R01: actual known population outside initial bounds has no generation decision', () => {
  const r = rng();
  const state = L.start('ogre', {
    population: [{ key: 'ogres', label: 'Известные огры после потерь', creatureId: 'ogre', count: 1 }],
    treasure: { status: 'known', entries: [] }
  }, r);
  assert.strictEqual(L.finish(state, {}, r).status, 'ready');
  assert.strictEqual(state.population.total, 1);
  assert.strictEqual(state.decisions.some(d => d.id === 'ogres'), false);
  assert.strictEqual(r.used(), 0);
});

test('R01: explicit population correction is not a new bounded generation', () => {
  const r = rng(), initial = L.create('ogre', { decisions: { ogres: 15, ogreFemales: 4 } }, r);
  const before = L.serialize(initial), log = r.log();
  const corrected = L.correctPopulation(initial, { ogres: 1, ogresses: 0 });
  assert.strictEqual(corrected.status, 'updated');
  assert.strictEqual(L.finish(corrected.lair, {}, r).status, 'ready');
  assert.strictEqual(corrected.lair.population.total, 1);
  assert.strictEqual(L.serialize(initial), before);
  assert.deepStrictEqual(r.log(), log);
});

test('R01: directly prefilled guard value also retains its existing specification', () => {
  const r = rng(), state = L.start('goblin', {
    population: [{ key: 'unarmored', creatureId: 'goblin', count: 50 }],
    sideEntrances: [], mainGuard: 10, treasure: { status: 'known', entries: [] }
  }, r);
  rejectUnchanged(state, { mainGuard: 101 }, r, 'mainGuard');
  const spec = state.decisions.find(d => d.id === 'mainGuard');
  assert.strictEqual(spec.min, 10);
  assert.strictEqual(spec.max, 100);
});

test('R01: initial guard prefill 200 is rejected, not a way to bypass 10–100', () => {
  const r = rng();
  assert.throws(() => L.start('goblin', {
    population: [{ key: 'unarmored', creatureId: 'goblin', count: 90 }],
    sideEntrances: [], mainGuard: 200
  }, r), e => e.code === 'invalid-decisions' && e.issues.some(i => i.id === 'mainGuard'));
  assert.strictEqual(r.used(), 0);
});

test('R01: an existing values key alone does not authorize an unsupported submission', () => {
  const r = rng(), state = L.start('ogre', {}, r);
  state.values.unsupported = 7;
  const before = L.serialize(state), log = r.log();
  const result = L.finish(state, { unsupported: 8, ogres: 15, ogreFemales: 4 }, r);
  assert.strictEqual(result.status, 'invalid');
  assert.ok(result.issues.some(i => i.id === 'unsupported' && i.code === 'unknown-decision'));
  assert.strictEqual(L.serialize(state), before);
  assert.deepStrictEqual(r.log(), log);
});

console.log('\nII7-010-R01: ' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
