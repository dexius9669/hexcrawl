#!/usr/bin/env node
// II.7.1a: независимые случаи из книги 3.3.16 (11.12.2026).
// Границы численности и сохранение известных решений.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const html = fs.readFileSync(path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const script = html.match(/<script id="psiu316-rules">([\s\S]*?)<\/script>/)[1];
const P = new Function(script + '\nreturn PSIU316;')();
const E = P.encounters;
const L = P.lairs;
let passed = 0, failed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + '\n     ' + error.message); }
};
const rng = () => P.createRollSource(Array(3000).fill(1));

// Сохранённые независимые компоненты: отклонённый ввод не должен их затронуть.
function pendingOgre() {
  const r = rng();
  const state = L.start('ogre', {}, r);
  state.id = 'lair-kept';
  state.history = [{ id: 'history-kept', event: 'prepared' }];
  state.structure = { kind: 'known', guards: [{ id: 'post-kept', count: 1 }] };
  state.treasure = {
    status: 'resolved', final: true,
    entries: [{ id: 'item-kept', instanceId: 'artifact-kept', disposition: 'collected' }]
  };
  return { state, r };
}

for (const value of [30, 10, 21, 0, -1, 15.5, '15', '', null, false, NaN, Infinity]) {
  test('010: rejected ogres=' + String(value) + ' is atomic; valid continuation still works', () => {
    const { state, r } = pendingOgre();
    const before = L.serialize(state), history = r.log();
    const invalid = L.finish(state, { ogres: value, ogreFemales: 4 }, r);
    assert.strictEqual(invalid.status, 'invalid');
    assert.ok(invalid.issues.some(e => e.id === 'ogres' && e.code === 'decision-out-of-range'));
    assert.strictEqual(L.serialize(state), before);
    assert.deepStrictEqual(r.log(), history);
    const done = L.finish(state, { ogres: 15, ogreFemales: 4 }, r);
    assert.strictEqual(done.status, 'ready');
    assert.strictEqual(done.id, 'lair-kept');
    assert.strictEqual(done.treasure.entries[0].instanceId, 'artifact-kept');
    assert.strictEqual(done.treasure.entries[0].disposition, 'collected');
    assert.deepStrictEqual(done.history, [{ id: 'history-kept', event: 'prepared' }]);
    // Не утверждаем исправление суммы полов: II7-018 вне этого задания.
  });
}

test('010: unknown submission fields are structured errors, not accepted values', () => {
  for (const extra of [{ typo: 7 }, { treasuryRolls: 2 }, { state: {} }, JSON.parse('{"__proto__":{"bad":1}}')]) {
    const { state, r } = pendingOgre();
    const before = L.serialize(state), log = r.log();
    const result = L.finish(state, Object.assign(Object.create(null), { ogres: 15, ogreFemales: 4 }, extra), r);
    assert.strictEqual(result.status, 'invalid');
    assert.ok(result.issues.some(e => e.code === 'unknown-decision'));
    assert.strictEqual(L.serialize(state), before);
    assert.deepStrictEqual(r.log(), log);
  }
});

for (const value of [-1, 0, 11, 4.5, '4', NaN]) {
  test('010: invalid female quantity ' + String(value) + ' does not accept a partial batch', () => {
    const { state, r } = pendingOgre();
    const before = L.serialize(state), log = r.log();
    assert.strictEqual(L.finish(state, { ogres: 15, ogreFemales: value }, r).status, 'invalid');
    assert.strictEqual(L.serialize(state), before);
    assert.deepStrictEqual(r.log(), log);
  });
}

test('010: invalid plus missing is invalid without accepting the bad value', () => {
  const { state, r } = pendingOgre();
  const before = L.serialize(state);
  const result = L.finish(state, { ogres: 30 }, r);
  assert.strictEqual(result.status, 'invalid');
  assert.ok(result.missing.some(d => d.id === 'ogreFemales'));
  assert.strictEqual(L.serialize(state), before);
  assert.strictEqual(r.used(), 0);
});

test('010: rejected input on a completed lair preserves assignments and all components', () => {
  const { state, r } = pendingOgre();
  L.finish(state, { ogres: 15, ogreFemales: 4 }, r);
  state.population.assigned.push({ id: 'allocation-kept', roleKey: 'ogres', count: 1 });
  state.population.absent.push({ id: 'absence-kept', roleKey: 'ogres', count: 1 });
  const before = L.serialize(state), log = r.log();
  const result = L.finish(state, { unsupported: 1 }, r);
  assert.strictEqual(result.status, 'invalid');
  assert.strictEqual(L.serialize(state), before);
  assert.deepStrictEqual(r.log(), log);
  assert.strictEqual(L.finish(state, { ogres: 30 }, r).status, 'invalid');
  assert.strictEqual(L.serialize(state), before);
  assert.deepStrictEqual(r.log(), log);
});

test('010: invalid submission shape is a structured error without mutation', () => {
  for (const submission of [null, 7, 'ogres', []]) {
    const { state, r } = pendingOgre();
    const before = L.serialize(state);
    const invalid = L.finish(state, submission, r);
    assert.strictEqual(invalid.status, 'invalid');
    assert.ok(invalid.issues.some(e => e.code === 'invalid-decisions'));
    assert.strictEqual(L.serialize(state), before);
    assert.strictEqual(r.used(), 0);
  }
});

test('010: a valid partial batch can be saved and completed after invalid input', () => {
  const { state, r } = pendingOgre();
  assert.strictEqual(L.finish(state, { ogres: 15 }, r).status, 'needs-decision');
  const saved = L.serialize(state);
  const restored = L.deserialize(saved);
  assert.strictEqual(L.finish(restored, { ogreFemales: -1 }, r).status, 'invalid');
  assert.strictEqual(L.serialize(restored), saved);
  assert.strictEqual(r.used(), 0);
  assert.strictEqual(L.finish(restored, { ogreFemales: 4 }, r).status, 'ready');
  assert.strictEqual(restored.values.ogres, 15);
});

test('067: ogre special-total keeps treasure presence and properties', () => {
  const r = P.createRollSource([6, 5]);
  const pending = E.generate('ogre', {}, r);
  assert.strictEqual(pending.status, 'needs-decision');
  assert.strictEqual(pending.result.treasureRoll, 11);
  assert.deepStrictEqual(pending.result.money, { status: 'referee', min: 1, max: 10, note: 'бронзовые монеты' });
  const original = JSON.stringify(pending);
  const done = E.resumeGeneration(JSON.parse(JSON.stringify(pending.partial)), { total: 4 }, r);
  assert.strictEqual(done.status, 'resolved');
  assert.strictEqual(done.kind, 'special');
  assert.deepStrictEqual(done.result, pending.result);
  assert.strictEqual(JSON.stringify(pending), original);
  assert.strictEqual(r.used(), 2);
});

test('067: pending encounter serialization keeps earlier rolls, IDs and special result', () => {
  const r = P.createRollSource([6, 5]);
  const pending = E.run({ mode: 'manual', articleId: 'ogre', skipActivity: true }, r);
  pending.id = 'encounter-kept';
  pending.history = [{ id: 'event-kept' }];
  assert.strictEqual(pending.generation.result.treasureRoll, 11);
  assert.deepStrictEqual(pending.rolls.map(x => x.face), [6, 5]);
  const saved = E.serialize(pending);
  const restored = E.deserialize(saved);
  const noRolls = P.createRollSource([]);
  const done = E.advance(restored, { decisions: { total: 3 } }, noRolls);
  assert.strictEqual(done.id, 'encounter-kept');
  assert.deepStrictEqual(done.history.slice(0, pending.history.length), pending.history);
  assert.deepStrictEqual(done.generation.result, pending.generation.result);
  assert.deepStrictEqual(done.rolls, pending.rolls);
  assert.strictEqual(noRolls.used(), 0);
  assert.strictEqual(E.serialize(pending), saved);
});

test('067: recorded special-generation rolls survive the population continuation', () => {
  const r = P.createRollSource([6, 5]);
  const pending = E.generate('ogre', {}, r);
  const partial = JSON.parse(JSON.stringify(pending.partial));
  partial.rolls = [{ sides: 6, face: 6, purpose: '2к6 добычи огра' }, { sides: 6, face: 5, purpose: '2к6 добычи огра' }];
  const done = E.resumeGeneration(partial, { total: 2 }, P.createRollSource([]));
  assert.deepStrictEqual(done.rolls, partial.rolls);
});

test('067: variant-total retains the known lycanthrope form and its properties', () => {
  const r = P.createRollSource([]);
  const pending = E.generate('lycanthrope-wolf', {}, r);
  assert.strictEqual(pending.status, 'needs-decision');
  const partial = JSON.parse(JSON.stringify(pending.partial));
  const done = E.resumeGeneration(partial, { total: 2 }, r);
  assert.strictEqual(done.kind, 'variant');
  assert.deepStrictEqual(done.result, pending.result);
  assert.strictEqual(done.result.form, 'wolf');
  assert.strictEqual(r.used(), 0);
});

test('067: ordinary and unbounded total continuations remain ordinary counts', () => {
  const r = P.createRollSource([]);
  const wolf = E.generate('wolf', {}, r);
  assert.strictEqual(E.resumeGeneration(wolf.partial, { total: 4 }, r).total, 4);
  const human = E.generate('human-hunter', {}, r);
  assert.strictEqual(E.resumeGeneration(human.partial, { total: 27 }, r).total, 27);
  assert.strictEqual(r.used(), 0);
});

// Числа переписаны из статей, а не получены через проверяемый bounds-helper.
const contexts = [
  { name: 'ogre outside', id: 'ogre', opts: {}, min: 1, max: 4, bad: [0, 5, 999] },
  { name: 'ogre lair', id: 'ogre', opts: { location: 'lair' }, min: 11, max: 20, bad: [10, 21, 30] },
  { name: 'boar encounter', id: 'boar', opts: {}, min: 2, max: 20, bad: [1, 21] },
  { name: 'wolf encounter', id: 'wolf', opts: {}, min: 2, max: 20, bad: [1, 21] },
  { name: 'tengu patrol', id: 'tengu', opts: {}, min: 1, max: 10, bad: [0, 11] }
];
for (const c of contexts) {
  test('068: ' + c.name + ' pending carries the normative bounds', () => {
    const pending = E.generate(c.id, c.opts, rng());
    const spec = pending.needs.find(d => d.id === 'total');
    assert.strictEqual(spec.min, c.min);
    assert.strictEqual(spec.max, c.max);
  });
  test('068: ' + c.name + ' accepts both new-generation and resumed boundaries', () => {
    for (const n of [c.min, c.max]) {
      assert.strictEqual(E.generate(c.id, Object.assign({}, c.opts, { total: n }), rng()).total, n);
      const r = rng(), pending = E.generate(c.id, c.opts, r);
      const used = r.used();
      assert.strictEqual(E.resumeGeneration(pending.partial, { total: n }, r).total, n);
      assert.strictEqual(r.used(), used);
    }
  });
  test('068: ' + c.name + ' rejects out-of-range and non-numeric new input without RNG', () => {
    for (const n of c.bad.concat([2.5, -1, '2', '', null, NaN, Infinity])) {
      const r = rng();
      assert.throws(() => E.generate(c.id, Object.assign({}, c.opts, { total: n }), r));
      assert.strictEqual(r.used(), 0);
    }
  });
  test('068: ' + c.name + ' resumed invalid input keeps the pending state and rolls', () => {
    const r = rng(), pending = E.generate(c.id, c.opts, r);
    const saved = JSON.stringify(pending), log = r.log();
    for (const n of c.bad.concat([2.5, -1, '2', '', null, NaN, Infinity])) {
      assert.throws(() => E.resumeGeneration(pending.partial, { total: n }, r));
      assert.strictEqual(JSON.stringify(pending), saved);
      assert.deepStrictEqual(r.log(), log);
    }
    assert.strictEqual(E.resumeGeneration(pending.partial, { total: c.min }, r).total, c.min);
  });
}

test('068: legacy pending without a stored spec derives bounds from its procedure', () => {
  const pending = E.generate('ogre', { location: 'lair' }, rng());
  const legacy = JSON.parse(JSON.stringify(pending.partial));
  delete legacy.populationDecision;
  assert.throws(() => E.resumeGeneration(legacy, { total: 10 }, P.createRollSource([])));
  assert.strictEqual(E.resumeGeneration(legacy, { total: 11 }, P.createRollSource([])).total, 11);
});

test('068: no invented maximum for an article with unknown population', () => {
  const r = P.createRollSource([]);
  const pending = E.generate('minotaur', {}, r);
  assert.strictEqual(pending.needs[0].max, null);
  assert.strictEqual(E.resumeGeneration(pending.partial, { total: 100001 }, r).total, 100001);
});

test('068: an outside singleton does not invent a maximum for an unresolved lair', () => {
  const spec = E.populationDecision('djinn', { location: 'lair' });
  assert.strictEqual(spec.max, null);
});

test('068: actual known roles after losses stay outside generation bounds', () => {
  for (const n of [0, 1, 25]) {
    const r = P.createRollSource([]);
    const known = E.generate('wolf', { knownParty: { id: 'known-pack', parts: [{ key: 'wolf', count: n, creatureId: 'wolf' }] } }, r);
    assert.strictEqual(known.kind, 'known');
    assert.strictEqual(known.total, n);
    assert.strictEqual(known.party.id, 'known-pack');
    assert.strictEqual(r.used(), 0);
  }
});

test('068: explicit knownPopulation input is distinct from new determination', () => {
  for (const n of [0, 1, 25]) {
    const result = E.generate('wolf', { total: n, knownPopulation: true }, P.createRollSource([]));
    assert.strictEqual(result.total, n);
  }
});

test('068: explicit Referee correction is not revalidated as a new population', () => {
  const initial = E.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'marching' }, P.createRollSource([]));
  const corrected = E.correct(initial, { total: 1 });
  const done = E.advance(corrected, {}, P.createRollSource([]));
  assert.strictEqual(done.generation.total, 1);
  assert.strictEqual(initial.generation.total, 4);
});

// Заранее заданные решения.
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


console.log('\nГраницы ввода: ' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
