#!/usr/bin/env node
// II7-011 / II7-012: corrections and known-ledger transfers, without population RNG.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const F = require('./population-ledger-fixture');
const html = fs.readFileSync(path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign'])
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
const P = ctx.PSIU316, L = P.lairs, C = ctx.PSIUCampaign;
const plain = v => JSON.parse(JSON.stringify(v));
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}
function noRandom(fn) {
  vm.runInContext('Math.random = function () { throw new Error("Unexpected RNG"); }', ctx);
  return fn();
}
function counts(pop, total = 90, free = 75) {
  assert.strictEqual(pop.total, total);
  assert.strictEqual(pop.allTotal, total + 1);
  assert.strictEqual(pop.separateTotal, 1);
  assert.strictEqual(pop.conservation.assigned, 10);
  assert.strictEqual(pop.conservation.absent, 5);
  assert.strictEqual(pop.conservation.unassigned, free);
  assert.strictEqual(pop.conservation.ok, true);
}
function facts(pop) {
  const { total, allTotal, separateTotal, unassigned, conservation, byRole, ...rest } = plain(pop);
  return rest;
}

for (const [n, free] of [[70, 55], [15, 0], [100, 85]]) test('011: correct 90 → ' + n + ' preserves all facts and RNG', () => {
  const l = F.lair(P), before = JSON.stringify(l);
  const out = noRandom(() => L.correctPopulation(l, { unarmored: n }));
  assert.strictEqual(out.status, 'updated');
  counts(out.lair.population, n, free);
  const expected = plain(l.population); expected.roles[0].count = n;
  assert.deepStrictEqual(facts(out.lair.population), facts(expected));
  for (const k of ['structure', 'magic', 'treasure', 'removedTreasure', 'history'])
    assert.deepStrictEqual(plain(out.lair[k]), plain(l[k]), k);
  assert.strictEqual(out.lair.reinforcements[0]?.count || 0, free);
  assert.strictEqual(JSON.stringify(l), before);
});

for (const change of [{ unarmored: 14 }, { unarmored: -1 }, { unarmored: 15.5 }, { unknown: 10 }, { unarmored: 70, king: -1 }])
  test('011: invalid correction is atomic ' + JSON.stringify(change), () => {
    const l = F.lair(P), before = JSON.stringify(l);
    assert.throws(() => noRandom(() => L.correctPopulation(l, change)));
    assert.strictEqual(JSON.stringify(l), before);
  });

function complex(id, pop, options = {}) {
  const r = P.createRollSource(Array(2000).fill(3));
  const st = L.start(id, { population: pop, sideEntrances: [], mainRunes: ['rune-traps'], ...options }, r);
  const ds = Object.fromEntries(st.decisions.map(d => [d.id, Math.max(1, d.min || 1)]));
  const out = L.finish(st, ds, r);
  assert.strictEqual(out.status, 'ready');
  return out;
}
function conflict(l, changes) {
  const before = JSON.stringify(l), out = noRandom(() => L.correctPopulation(l, changes));
  assert.strictEqual(out.status, 'conflict');
  assert.ok(out.conflicts.length);
  assert.match(out.note, /Рефери/);
  assert.strictEqual(JSON.stringify(l), before);
  assert.deepStrictEqual(plain(out.lair), plain(l));
}
test('011: goblin chamber removal is an explicit atomic structural conflict', () => {
  const l = complex('goblin', F.population(P).roles);
  l.structure.elements[3].notes = 'Существующее место';
  l.magic.patterns.push({ id: 'chamber-pattern', status: 'spent', focus: 'chamber-3' });
  conflict(l, { unarmored: 70 });
});
test('011: safe tunnel recalculation keeps rooms, guards, patterns and treasure', () => {
  const l = complex('goblin', F.population(P).roles);
  l.structure.elements[1].longestWallM = 5;
  const out = noRandom(() => L.correctPopulation(l, { unarmored: 100 }));
  assert.strictEqual(out.status, 'updated');
  assert.strictEqual(out.lair.structure.tunnelLengthM, 60);
  assert.deepStrictEqual(plain(out.lair.structure.elements), plain(l.structure.elements));
  for (const k of ['guards', 'guardShortages']) assert.deepStrictEqual(plain(out.lair.structure[k]), plain(l.structure[k]));
  for (const k of ['magic', 'treasure']) assert.deepStrictEqual(plain(out.lair[k]), plain(l[k]));
});
test('011: new chambers append without replacing existing identities', () => {
  const l = complex('dark-elf', [{ key: 'dark-elves', count: 90, creatureId: 'dark-elf' }]);
  l.structure.elements[1].notes = 'Известное место';
  const out = noRandom(() => L.correctPopulation(l, { 'dark-elves': 120 }));
  assert.strictEqual(out.status, 'updated');
  assert.strictEqual(out.lair.structure.chambers, 4);
  assert.deepStrictEqual(plain(out.lair.structure.elements.slice(0, 4)), plain(l.structure.elements));
});
test('011: known walls exceeding corrected tunnels require reconciliation', () => {
  const l = complex('goblin', F.population(P).roles);
  l.structure.elements[0].longestWallM = 50;
  conflict(l, { unarmored: 89 }); // two chambers would also conflict
  l.structure.elements[0].longestWallM = 59;
  conflict(l, { unarmored: 95 }); // same three rooms, wall constraint alone
});
for (const id of ['dwarf', 'troll']) test('011: ' + id + ' level reduction preserves levels and side references', () => {
  const key = id === 'dwarf' ? 'dwarves' : 'trolls';
  const l = complex(id, [{ key, count: 650, creatureId: id }]);
  l.structure.sideEntranceLevels.push({ sideId: 'known-side', level: l.structure.levelCount });
  conflict(l, { [key]: 100 });
});
test('011: unchanged dwarf levels retain custom facts; added levels preserve earlier ones', () => {
  const l = complex('dwarf', [{ key: 'dwarves', count: 150, creatureId: 'dwarf' }]);
  l.structure.levels[1].notes = 'Известная шахта';
  for (const count of [160, 250]) {
    const out = noRandom(() => L.correctPopulation(l, { dwarves: count }));
    assert.strictEqual(out.status, 'updated');
    assert.deepStrictEqual(plain(out.lair.structure.levels.slice(0, 2)), plain(l.structure.levels));
    assert.deepStrictEqual(plain(out.lair.magic), plain(l.magic));
  }
});
test('011: fewer Rune maintainers require reconciliation without removing their identities', () => {
  const l = complex('dwarf', [
    { key: 'dwarves', count: 100, creatureId: 'dwarf' },
    { key: 'rune-masters', count: 20, creatureId: 'dwarf' }
  ]);
  l.population.assigned = []; L.population.refresh(l.population);
  // Both counts still imply two levels; the conflict is the existing masters.
  conflict(l, { 'rune-masters': 19 });
});
test('011: a known troll door and pattern cannot disappear after a role correction', () => {
  const l = complex('troll', [
    { key: 'trolls', count: 200, creatureId: 'troll' },
    { key: 'troll-lords', count: 4, creatureId: 'troll-lord' }
  ]);
  l.population.assigned = []; L.population.refresh(l.population);
  l.magic.patterns.push({ id: 'lord-room-pattern', focus: 'lord-4-door', status: 'spent' });
  conflict(l, { 'troll-lords': 3 });
});

const imports = {
  'population.known': (p, r) => L.population.known(p),
  'population.fromParty': (p, r) => L.population.fromParty(p),
  'population.fromParty.population': (p, r) => L.population.fromParty({ parts: p.roles, population: p }),
  'populationFor.population': (p, r) => L.populationFor('goblin', { population: p }, r).population,
  'populationFor.party': (p, r) => L.populationFor('goblin', { party: p }, r).population,
  'populationFor.party.population': (p, r) => L.populationFor('goblin', { party: { status: 'ready', parts: p.roles, population: p } }, r).population,
  'populationFor.encounter': (p, r) => L.populationFor('goblin', { encounter: p }, r).population,
  'populationFor.encounter.population': (p, r) => L.populationFor('goblin', { encounter: { parts: p.roles, population: p } }, r).population,
  'fromPopulation': (p, r) => L.fromPopulation('goblin', p, { lairType: 'cave' }).population,
  'start.population': (p, r) => L.start('goblin', { population: p, lairType: 'cave' }, r).population,
  'start.party': (p, r) => L.start('goblin', { party: p, lairType: 'cave' }, r).population,
  'fromEncounter': (p, r) => L.fromEncounter(p, { articleId: 'goblin', lairType: 'cave', rng: r }).population,
  'JSON reopen': (p, r) => L.deserialize(L.serialize({ ...F.lair(P), population: p })).population
};
for (const [name, transfer] of Object.entries(imports)) {
  test('012: ' + name + ' preserves full ledger, repairs caches and isolates source', () => {
    const pop = F.population(P), before = JSON.stringify(pop), r = P.createRollSource([]);
    const out = noRandom(() => transfer(pop, r));
    counts(out); assert.deepStrictEqual(facts(out), facts(pop));
    assert.strictEqual(r.used(), 0);
    const stale = plain(pop);
    stale.total = 900; stale.allTotal = 901; stale.byRole.unarmored = 900;
    stale.conservation.assigned = 999; stale.unassigned[0].count = 900;
    const staleBefore = JSON.stringify(stale), restored = noRandom(() => transfer(stale, r));
    counts(restored); assert.deepStrictEqual(facts(restored), facts(pop));
    assert.strictEqual(JSON.stringify(stale), staleBefore);
    const again = noRandom(() => transfer(JSON.parse(JSON.stringify(out)), r));
    assert.deepStrictEqual(plain(again), plain(out));
    out.roles[0].details.names.push('new'); out.assigned[0].metadata.watch = 'changed';
    out.absent[0].metadata.destination = 'elsewhere'; out.meta.custom.day++;
    out.casualties[0].count++; out.history[0].text = 'changed';
    assert.strictEqual(JSON.stringify(pop), before);
  });
  test('012: ' + name + ' rejects invalid canonical ledgers atomically', () => {
    for (const corrupt of [
      p => { p.assigned[0].roleKey = 'missing'; },
      p => { p.absent[0].roleKey = 'missing'; },
      p => { p.roles[0].count = -1; },
      p => { p.assigned[0].count = -1; },
      p => { p.absent[0].count = 0.5; },
      p => { p.assigned[0].count = 86; },
      p => { p.roles.push({ ...p.roles[0] }); },
      p => { delete p.roles; },
      p => { delete p.absent; },
      p => { delete p.assigned; delete p.absent; delete p.casualties; },
      p => { p.casualties[0].count = -1; },
      p => { p.casualties[0].roleKey = 'missing'; },
      p => { p.assigned.push({ roleKey: 'king', count: 2 }); }
    ]) {
      const pop = F.population(P); corrupt(pop); const before = JSON.stringify(pop);
      assert.throws(() => noRandom(() => transfer(pop, P.createRollSource([]))));
      assert.strictEqual(JSON.stringify(pop), before);
    }
  });
}
test('012: new role lists initialize empty ledgers without mutable role aliases', () => {
  const parts = [{ key: 'inhabitants', count: 90, equipment: { weapons: ['spear'] } }];
  const pop = noRandom(() => L.population.known(parts));
  assert.deepStrictEqual(plain(pop.assigned), []); assert.deepStrictEqual(plain(pop.absent), []);
  assert.strictEqual(pop.conservation.unassigned, 90);
  pop.roles[0].equipment.weapons.push('bow'); assert.deepStrictEqual(parts[0].equipment.weapons, ['spear']);
});
test('012: recorded party status remains metadata rather than a generation pause', () => {
  const pop = F.population(P); pop.status = 'visited';
  const out = noRandom(() => L.populationFor('goblin', { party: pop }, P.createRollSource([])));
  assert.strictEqual(out.status, 'ready'); counts(out.population);
  assert.strictEqual(out.population.status, 'visited');
});
test('012: refresh rejects broken references before mutating any cached value', () => {
  const pop = F.population(P); pop.absent[0].roleKey = 'missing'; const before = JSON.stringify(pop);
  assert.throws(() => L.population.refresh(pop)); assert.strictEqual(JSON.stringify(pop), before);
});
test('012: Campaign V1 reopen rebuilds group caches and keeps canonical owner references', () => {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8'));
  const c = C.create(base.map.data), l = F.lair(P);
  const g = C.entity(c, 'group', l.population), t = C.entity(c, 'treasure', l.treasure);
  const le = C.entity(c, 'lair', l, { groupId: g.id, treasureId: t.id });
  c.current = { lairId: le.id, lair: l, lairView: l };
  l.population.total = 10000; l.population.allTotal = 10001; l.population.conservation.absent = 999;
  const before = C.encode(c), back = noRandom(() => C.decode(before));
  const restored = C.find(back, le.id).data;
  assert.strictEqual(restored.population, C.find(back, g.id).data);
  assert.strictEqual(restored.treasure, C.find(back, t.id).data);
  counts(restored.population);
  assert.deepStrictEqual(facts(restored.population), facts(l.population));
  assert.strictEqual(C.encode(c), before);
  const transferred = noRandom(() => L.fromPopulation('goblin', restored.population, { lairType: 'cave' }));
  counts(transferred.population);
  const lost = C.changePopulation(restored, 'unarmored', 'loss', 2);
  assert.strictEqual(lost.population.total, 88);
  assert.deepStrictEqual(plain(lost.structure), plain(restored.structure));
  const departed = C.changePopulation(restored, 'unarmored', 'departure', 2);
  assert.strictEqual(departed.population.conservation.absent, 7);
  counts(restored.population);
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
