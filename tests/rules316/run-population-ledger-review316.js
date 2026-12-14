#!/usr/bin/env node
// II7-012-R01/R02: complete real cave structures and transfer actual encounter results.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const F = require('./population-ledger-fixture');
const html = fs.readFileSync(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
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
vm.runInContext('Math.random = function () { throw new Error("Unexpected RNG"); }', ctx);
function known(roles, posts) {
  let pop = L.population.known(roles);
  pop = L.population.allocate(pop, posts).population;
  pop = L.population.markAbsent(pop, [{ roleKey: roles[0].key, count: 5, reason: 'У переправы' }]);
  pop.assigned.forEach((a, i) => { a.id = 'recorded-assignment-' + i; a.metadata = { watch: 'night', index: i }; });
  pop.meta.day = 12;
  return pop;
}
const goblinRoles = [{ key: 'unarmored', count: 90, creatureId: 'goblin' }];
const dwarfRoles = [{ key: 'dwarves', count: 200, creatureId: 'dwarf' }, { key: 'rune-masters', count: 20, creatureId: 'dwarf' }];
const dwarfPosts = [
  { id: 'dwarf-main-masters', roleKey: 'rune-masters', count: 6 },
  { id: 'dwarf-main-guard', roleKey: 'dwarves', count: 30 },
  { id: 'dwarf-throne-masters', roleKey: 'rune-masters', count: 12 },
  { id: 'dwarf-throne-guard', roleKey: 'dwarves', count: 60 }
];
const trollRoles = [{ key: 'trolls', count: 90, creatureId: 'troll' }, { key: 'troll-lords', count: 6, creatureId: 'troll-lord' }];
const trollPosts = [
  { id: 'troll-main-lords', roleKey: 'troll-lords', count: 2 },
  { id: 'troll-main-guard', roleKey: 'trolls', count: 21 },
  { id: 'troll-hoard-guard', roleKey: 'troll-lords', count: 1 }
];
function prepare(id, pop, options = {}) {
  const r = P.createRollSource(Array(2000).fill(1));
  const st = L.start(id, { population: pop, lairType: 'cave-complex', sideEntrances: [], mainRunes: [], mainLords: 2,
    treasure: { status: 'none', final: true, entries: [] }, ...options }, r);
  // Known magical state isolates guard completion from fresh door/Rune checks.
  st.magic = { status: 'none', masters: [], patterns: [] };
  return { st, r };
}
function canonicalGuards(lair) {
  const posts = lair.structure.guards.map(g => g.postId);
  assert.strictEqual(new Set(posts).size, posts.length, 'duplicate post identities');
  assert.strictEqual(new Set(lair.population.assigned.map(a => a.id)).size, lair.population.assigned.length, 'duplicate assignment identities');
  for (const a of lair.population.assigned) {
    const g = lair.structure.guards.find(g => g.id === a.id && g.postId === a.postId && g.roleKey === a.roleKey);
    assert.ok(g, 'missing canonical guard ' + a.id); assert.strictEqual(g.count, a.count);
    assert.deepStrictEqual(plain(g.metadata || null), plain(a.metadata || null));
  }
}
function finishKnown(id, roles, posts, decisions, options = {}) {
  const pop = known(roles, posts), before = JSON.stringify(pop);
  const { st, r } = prepare(id, pop, options), used = r.used();
  const done = L.finish(st, decisions, r);
  assert.strictEqual(done.status, 'ready');
  assert.deepStrictEqual(plain(done.population.assigned), plain(pop.assigned));
  assert.deepStrictEqual(plain(done.population.absent), plain(pop.absent));
  assert.strictEqual(done.population.conservation.unassigned, pop.conservation.unassigned);
  canonicalGuards(done);
  const accepted = JSON.stringify(done.population);
  L.finish(done, {}, r);
  const reopened = L.deserialize(L.serialize(done));
  L.finish(reopened, {}, r);
  assert.strictEqual(JSON.stringify(reopened.population), accepted);
  canonicalGuards(reopened);
  assert.strictEqual(JSON.stringify(pop), before); assert.strictEqual(r.used(), used);
  return done;
}

test('R01: 90 goblins, known main guard 10 and absent 5 complete as 10/5/75', () => {
  const done = finishKnown('goblin', goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }], { mainGuard: 10 });
  assert.strictEqual(done.population.total, 90);
  assert.strictEqual(done.population.conservation.assigned, 10);
  assert.strictEqual(done.population.conservation.absent, 5);
  assert.strictEqual(done.population.conservation.unassigned, 75);
});
test('R01: dwarf complex reuses main and throne guards with their original IDs', () => {
  const done = finishKnown('dwarf', dwarfRoles, dwarfPosts, { chambersPerLevel: 21 });
  assert.strictEqual(done.population.conservation.assigned, 108);
  assert.strictEqual(done.structure.throneRoom.guards.length, 2);
});
test('R01: troll complex reuses main and hoard guards with their original IDs', () => {
  const done = finishKnown('troll', trollRoles, trollPosts, { mainTrolls: 21 });
  assert.strictEqual(done.population.conservation.assigned, 24);
  assert.strictEqual(done.structure.hoardGuard.postId, 'troll-hoard-guard');
  assert.strictEqual(done.structure.hoardGuard.id, 'recorded-assignment-2');
});
for (const [id, roles, posts, decisions, expected] of [
  ['dwarf', dwarfRoles, dwarfPosts.slice(0, 2), { chambersPerLevel: 21 }, 108],
  ['troll', trollRoles, trollPosts.slice(1, 2), { mainTrolls: 21 }, 24]
]) test('R01: ' + id + ' preserves existing posts and legitimately allocates new ones', () => {
  const pop = known(roles, posts), before = JSON.stringify(pop);
  const { st, r } = prepare(id, pop);
  const done = L.finish(st, decisions, r); assert.strictEqual(done.status, 'ready');
  assert.strictEqual(done.population.conservation.assigned, expected);
  for (const a of pop.assigned) assert.deepStrictEqual(plain(done.population.assigned.find(x => x.id === a.id)), plain(a));
  canonicalGuards(done); assert.strictEqual(JSON.stringify(pop), before);
});
test('R01: a new goblin side post uses free inhabitants once', () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }]);
  const { st, r } = prepare('goblin', pop, { sideEntrances: ['constructed'] });
  const done = L.finish(st, { mainGuard: 10, 'sideGuard:side-1': 5 }, r);
  assert.strictEqual(done.status, 'ready'); assert.strictEqual(done.population.conservation.assigned, 15);
  assert.strictEqual(done.population.conservation.unassigned, 70); canonicalGuards(done);
});
test('R01: unrelated recorded posts remain represented in structure guards', () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }, { id: 'mine-watch', roleKey: 'unarmored', count: 2 }]);
  const { st, r } = prepare('goblin', pop);
  const done = L.finish(st, { mainGuard: 10 }, r); assert.strictEqual(done.status, 'ready');
  assert.strictEqual(done.population.conservation.assigned, 12); canonicalGuards(done);
});
for (const [id, roles, posts, decisions, options] of [
  ['goblin', goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }], { mainGuard: 20 }],
  ['dwarf', dwarfRoles, [{ id: 'dwarf-throne-guard', roleKey: 'dwarves', count: 50 }], { chambersPerLevel: 21 }],
  ['troll', trollRoles, [{ id: 'troll-main-guard', roleKey: 'trolls', count: 22 }], { mainTrolls: 21 }],
  ['goblin', goblinRoles, [{ id: 'side-1-guard', roleKey: 'unarmored', count: 5 }], { mainGuard: 10, 'sideGuard:side-1': 6 }, { sideEntrances: ['constructed'] }]
]) test('R01: ' + id + ' rejects conflicting recorded guard decisions without partial allocations', () => {
  const pop = known(roles, posts), { st, r } = prepare(id, pop, options);
  const before = L.serialize(st), used = r.used(), result = L.finish(st, decisions, r);
  assert.strictEqual(result.status, 'conflict'); assert.ok(result.conflicts.length);
  assert.match(result.note, /Рефери/); assert.strictEqual(L.serialize(st), before); assert.strictEqual(r.used(), used);
});
test('R01: conflict may be reconciled by a compatible decision, then saved as Campaign V1', () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }]);
  const { st, r } = prepare('goblin', pop);
  assert.strictEqual(L.finish(st, { mainGuard: 20 }, r).status, 'conflict');
  assert.strictEqual(L.finish(st, { mainGuard: 10 }, r).status, 'ready');
  delete st.knownTreasure;
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8'));
  const c = C.create(base.map.data), g = C.entity(c, 'group', st.population);
  const le = C.entity(c, 'lair', st, { groupId: g.id });
  c.current = { lairId: le.id, lair: st, lairView: st };
  const back = C.decode(C.encode(c)), l = C.find(back, le.id).data;
  assert.strictEqual(l.population, C.find(back, g.id).data);
  assert.strictEqual(l.population.conservation.assigned, 10); canonicalGuards(l);
});
test('R01: repeated allocate reuses canonical assignment and its requested shortage', () => {
  let pop = L.population.known([{ key: 'guards', count: 10 }]);
  pop = L.population.allocate(pop, [{ id: 'main', roleKey: 'guards', count: 30 }]).population;
  pop.assigned[0].id = 'short-guard'; pop.assigned[0].metadata = { watch: 'night' };
  const result = L.population.allocate(pop, [{ id: 'main', roleKey: 'guards', count: 30 }]);
  assert.deepStrictEqual(plain(result.population.assigned), plain(pop.assigned));
  assert.strictEqual(result.allocations[0].id, 'short-guard'); assert.strictEqual(result.shortages[0].shortfall, 20);
});
test('R01: duplicate requested post IDs cannot create duplicate assignments or projections', () => {
  const pop = L.population.known(goblinRoles);
  const post = { id: 'main', roleKey: 'unarmored', count: 10 };
  const out = L.population.allocate(pop, [post, post]);
  assert.strictEqual(out.population.assigned.length, 1); assert.strictEqual(out.allocations.length, 1);
});
test('R01: an empty post shortage is reported once, and divergent duplicate requests conflict', () => {
  const pop = L.population.known([{ key: 'guards', count: 0 }]);
  const post = { id: 'empty-post', roleKey: 'guards', count: 10 };
  const out = L.population.allocate(pop, [post, post]);
  assert.strictEqual(out.shortages.length, 1);
  assert.throws(() => L.population.allocate(pop, [post, { ...post, count: 20 }]), e => e.code === 'guard-allocation-conflict');
});
test('R01: recorded requested metadata cannot authorize more guards than requested', () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 11 }]);
  pop.assigned[0].requested = 10;
  assert.throws(() => L.population.allocate(pop, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }]), e => e.code === 'guard-allocation-conflict');
});
test('R01: a legitimate new post does not reuse an unrelated assignment ID', () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }]);
  pop.assigned[0].id = 'side-1-guard';
  const { st, r } = prepare('goblin', pop, { sideEntrances: ['constructed'] });
  const done = L.finish(st, { mainGuard: 10, 'sideGuard:side-1': 5 }, r);
  assert.strictEqual(done.status, 'ready'); canonicalGuards(done);
  assert.deepStrictEqual(plain(done.population.assigned[0]), plain(pop.assigned[0]));
});
for (const [name, change] of [
  ['count', p => ({ id: 'goblin-main-guard', roleKey: 'unarmored', count: 11 })],
  ['zero count', p => ({ id: 'goblin-main-guard', roleKey: 'unarmored', count: 0 })],
  ['role', p => ({ id: 'goblin-main-guard', roleKey: 'another-role', count: 10 })],
  ['duplicate recorded post', p => { p.assigned.push({ ...p.assigned[0], id: 'other-assignment', count: 1 }); L.population.refresh(p); return { id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }; }]
]) test('R01: allocator exposes explicit conflict for ' + name, () => {
  const pop = known(goblinRoles, [{ id: 'goblin-main-guard', roleKey: 'unarmored', count: 10 }]);
  const post = change(pop), before = JSON.stringify(pop);
  assert.throws(() => L.population.allocate(pop, [post]), e => e.code === 'guard-allocation-conflict' && e.conflicts.length > 0);
  assert.strictEqual(JSON.stringify(pop), before);
});

const transfers = {
  'population.known': (id, value, r) => L.population.known(value),
  'population.fromParty': (id, value, r) => L.population.fromParty(value),
  'populationFor.encounter': (id, value, r) => L.populationFor(id, { encounter: value }, r).population,
  'populationFor.party': (id, value, r) => L.populationFor(id, { party: value }, r).population,
  'populationFor.population': (id, value, r) => L.populationFor(id, { population: value }, r).population
};
for (const [id, options, expected, rolled] of [['wolf', { total: 4 }, 4, 0], ['lion', {}, 4, 2]]) {
  for (const [name, transfer] of Object.entries(transfers)) test('R02: actual ' + id + ' encounter through ' + name, () => {
    const r = P.createRollSource([2, 2]);
    const encounter = P.encounters.run({ mode: 'manual', articleId: id, skipActivity: true, ...options }, r).generation;
    assert.strictEqual(encounter.kind, 'ordinary'); assert.strictEqual(encounter.total, expected); assert.strictEqual(r.used(), rolled);
    assert.ok(encounter.population && !encounter.population.roles);
    const before = JSON.stringify(encounter), used = r.used(), pop = transfer(id, encounter, r);
    assert.strictEqual(pop.total, expected); assert.strictEqual(pop.roles[0].creatureId, id);
    assert.strictEqual(pop.conservation.unassigned, expected);
    assert.strictEqual(r.used(), used); assert.strictEqual(JSON.stringify(encounter), before);
  });
}
for (const [name, transfer] of Object.entries(transfers)) {
  test('R02: ' + name + ' prefers canonical nested ledger over simplified parts', () => {
    const pop = F.population(P);
    const value = { status: 'resolved', parts: [{ key: 'projection', count: 4 }], population: pop };
    const before = JSON.stringify(value), result = transfer('goblin', value, P.createRollSource([]));
    assert.deepStrictEqual(plain(result), plain(pop));
    result.assigned[0].metadata.watch = 'changed'; assert.strictEqual(JSON.stringify(value), before);
  });
  test('R02: ' + name + ' rejects malformed purported ledger despite valid parts', () => {
    for (const population of [
      { roles: 'broken' }, { roles: null }, { parts: null }, { assigned: [], absent: [] },
      { roles: [{ key: 'guard', count: 1 }], assigned: [{ roleKey: 'unknown', count: 1 }], absent: [] },
      { roles: [{ key: 'guard', count: 1 }], assigned: [{ roleKey: 'guard', count: 2 }], absent: [] },
      { roles: [{ key: 'guard', count: 1 }], assigned: [], absent: null }
    ]) {
      const value = { status: 'resolved', parts: [{ key: 'projection', count: 4 }], population }, before = JSON.stringify(value);
      assert.throws(() => transfer('goblin', value, P.createRollSource([])));
      assert.strictEqual(JSON.stringify(value), before);
    }
  });
  test('R02: ' + name + ' ignores numeric and object summaries in favor of valid parts', () => {
    for (const population of [4, 999, 0, { total: 999, known: true }, { total: 999, rolls: [6, 6], referee: false }]) {
      const value = { status: 'resolved', parts: [{ key: 'wolf', count: 4, creatureId: 'wolf' }], population };
      assert.strictEqual(transfer('wolf', value, P.createRollSource([])).total, 4);
    }
  });
}
test('R02: fromEncounter uses an explicit known ledger instead of an ordinary party summary', () => {
  const g = P.encounters.generate('lion', {}, P.createRollSource([2, 2]));
  const r = P.createRollSource([]);
  const known = L.population.known([{ key: 'goblins', label: 'Гоблины', count: 4, creatureId: 'goblin', category: 'rankAndFile' }]);
  const st = L.fromEncounter(g, { articleId: 'goblin', lairType: 'cave', population: known, rng: r });
  const out = L.finish(st, {}, r);
  assert.strictEqual(out.status, 'ready'); assert.strictEqual(out.population.total, 4); assert.strictEqual(r.used(), 0);
});
console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
