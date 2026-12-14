#!/usr/bin/env node
// II7-014: known facts survive real encounter adapters and Campaign V1.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const F = require('./role-transfer-fixture');
const html = fs.readFileSync(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign'])
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
const P = ctx.PSIU316, L = P.lairs, C = ctx.PSIUCampaign;
const plain = v => JSON.parse(JSON.stringify(v));
const defaults = ['Коварство', 'Ненависть', 'Тьма', 'Левитация', 'Внушение'];
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}
function sameFacts(source, roles) {
  for (const role of source) {
    const target = roles.find(p => p.key === role.key); assert.ok(target, role.key);
    for (const key of Object.keys(role)) assert.deepStrictEqual(plain(target[key]), plain(role[key]), role.key + '.' + key);
  }
}
const lairOptions = () => ({ articleId: 'troll', sideEntrances: [], mainRunes: [], mainLords: 1 });
const transfers = {
  'known parts': (s, r) => L.population.known(s.generation.parts),
  'known generation': (s, r) => L.population.known(s.generation),
  'fromParty': (s, r) => L.population.fromParty(s.generation.party),
  'populationFor.encounter': (s, r) => L.populationFor('troll', { encounter: s.generation }, r).population,
  'populationFor.party': (s, r) => L.populationFor('troll', { party: s.generation.party }, r).population,
  'fromEncounter generation': (s, r) => L.fromEncounter(s.generation, { ...lairOptions(), population: L.population.known(s.generation), rng: r }).population,
  'fromEncounter workflow': (s, r) => L.fromEncounter(s, { ...lairOptions(), population: L.population.known(s.generation), rng: r }).population,
  'encounters.prepareLair': (s, r) => P.encounters.prepareLair(s, { ...lairOptions(), population: L.population.known(s.generation), decisions: { mainTrolls: 21 } }, r).population
};
test('fixture: actual troll generation gives the existing default ally and completed presence roll', () => {
  const { state, rng } = F.encounter(P), ally = state.generation.parts.find(p => p.key === 'allied-spellcaster');
  assert.strictEqual(state.generation.kind, 'fae'); assert.strictEqual(ally.count, 1);
  assert.strictEqual(ally.category, 'allies'); assert.strictEqual(ally.creatureId, 'human-spellcaster');
  assert.strictEqual(ally.pn, 15); assert.deepStrictEqual(plain(ally.spells), defaults);
  assert.strictEqual(state.generation.party.alliedCheck.roll, 1); assert.strictEqual(rng.used(), 1);
});
for (const custom of [false, true]) for (const [name, transfer] of Object.entries(transfers))
  test('014: ' + name + ' preserves ' + (custom ? 'known non-default' : 'default') + ' role facts', () => {
    const { state, rng } = F.encounter(P, custom), before = JSON.stringify(state), knownLog = plain(rng.log());
    const r = P.createRollSource(Array(2000).fill(1));
    const pop = transfer(state, r);
    sameFacts(state.generation.parts, pop.roles);
    assert.deepStrictEqual(plain(pop.roles.find(p => p.key === 'allied-spellcaster').spells), custom ? ['Сон', 'Яд'] : defaults);
    assert.strictEqual(JSON.stringify(state), before); assert.deepStrictEqual(plain(rng.log()), knownLog);
    assert.ok(!r.log().some(x => /союзного Заклинателя|состава троллей|магических способностей владыки/.test(x.purpose)));
  });
test('014: unknown serializable fields remain isolated while required population fields normalize', () => {
  const { state } = F.encounter(P), source = state.generation.parts;
  const pop = L.population.known(source);
  const role = pop.roles.find(r => r.key === 'allied-spellcaster');
  role.recordedFacts.names.push('new'); role.affiliation.oath.push('new'); role.equipment.pack.push('new'); role.spells.push('new');
  const lord = pop.roles.find(r => r.key === 'troll-lord-magi'); lord.magic.repertoire.runes.push('new');
  assert.strictEqual(source.find(r => r.key === role.key).recordedFacts.names.length, 1);
  assert.strictEqual(source.find(r => r.key === role.key).equipment.pack.length, 2);
  assert.strictEqual(source.find(r => r.key === role.key).spells.length, 5);
  assert.strictEqual(source.find(r => r.key === lord.key).magic.repertoire.runes.length, 3);
  const normalized = L.population.known([{ count: 2, name: 'Известная роль', includedInTotal: 0, extra: { zero: 0, no: false, empty: null } }]);
  assert.strictEqual(normalized.roles[0].key, 'role-1'); assert.strictEqual(normalized.roles[0].label, 'Известная роль');
  assert.strictEqual(normalized.total, 0); assert.strictEqual(normalized.allTotal, 2);
  assert.deepStrictEqual(plain(normalized.roles[0].extra), { zero: 0, no: false, empty: null });
  assert.throws(() => L.population.known([{ key: 'bad', count: -1, spells: ['Сон'] }]));
});
test('014: explicit optional facts retain false, zero and empty values instead of receiving defaults', () => {
  const { state } = F.encounter(P), role = state.generation.parts.find(r => r.key === 'allied-spellcaster');
  role.armor = 0; role.magic = false; role.equipment = ''; role.note = '';
  sameFacts(state.generation.parts, L.population.known(state.generation.parts).roles);
});
for (const name of ['known generation', 'populationFor.encounter', 'fromEncounter workflow', 'encounters.prepareLair'])
  test('014: ' + name + ' preserves party metadata and completed encounter facts without copying role projections', () => {
    const { state } = F.encounter(P), before = JSON.stringify(state);
    const pop = transfers[name](state, P.createRollSource(Array(2000).fill(1)));
    const facts = pop.meta;
    assert.strictEqual(facts.party.kind, 'small-raid');
    for (const key of ['orders', 'recordedBanner', 'alliedCheck', 'equipment', 'treasure', 'magicNotice'])
      assert.deepStrictEqual(plain(facts.party[key]), plain(state.generation.party[key]), key);
    assert.deepStrictEqual(plain(facts.encounter.rolls), plain(state.generation.rolls));
    assert.deepStrictEqual(plain(facts.encounter.recordedWeather), { fog: true });
    for (const key of ['parts', 'roles', 'population', 'leaders', 'magi', 'allies', 'subordinates', 'mounts', 'separate', 'magicCandidates'])
      assert.strictEqual(facts.party[key], undefined, 'duplicate role container ' + key);
    assert.strictEqual(facts.encounter.parts, undefined); assert.strictEqual(facts.encounter.party, undefined);
    facts.party.orders.destination = 'elsewhere'; assert.strictEqual(JSON.stringify(state), before);
  });
test('014: actual ogre special result and completed treasure-presence rolls survive both adapters', () => {
  const r = P.createRollSource([6, 5]);
  const state = P.encounters.run({ mode: 'manual', articleId: 'ogre', total: 4, location: 'outside', skipActivity: true }, r);
  assert.strictEqual(state.generation.result.treasureRoll, 11);
  const known = L.population.known(state.generation);
  for (const transfer of [
    (s, rng) => L.fromEncounter(s, { articleId: 'ogre', population: known, rng }),
    (s, rng) => P.encounters.prepareLair(s, { population: known }, rng)
  ]) {
    const rng = P.createRollSource([]), before = JSON.stringify(state), out = transfer(state, rng);
    assert.deepStrictEqual(plain(out.population.meta.encounter.result), plain(state.generation.result));
    assert.deepStrictEqual(plain(out.population.meta.encounter.rolls), plain(state.generation.rolls));
    assert.strictEqual(rng.used(), 0); assert.strictEqual(JSON.stringify(state), before);
  }
});
test('014: generated goblin king remains separate from the primary population total', () => {
  const gen = P.encounters.generate('goblin', { location: 'lair', total: 90, fae: { bugbears: 15 } }, P.createRollSource([]));
  const pop = L.population.known(gen);
  assert.strictEqual(pop.total, 105); assert.strictEqual(pop.allTotal, 106);
  assert.strictEqual(pop.roles.find(r => r.key === 'king').includedInTotal, false);
  sameFacts(gen.parts, pop.roles);
});
test('014: a complete known ledger preserves assignments/absences and is not replaced by a parts projection', () => {
  const { state } = F.encounter(P, true);
  let pop = L.population.known(state.generation);
  pop = L.population.allocate(pop, [{ id: 'troll-main-guard', roleKey: 'trolls', count: 2 }]).population;
  pop.assigned[0].id = 'known-assignment'; pop.assigned[0].requested = 21; pop.assigned[0].recorded = { day: 3 };
  pop = L.population.markAbsent(pop, [{ roleKey: 'trolls', count: 3, reason: 'Посланы к переправе' }]);
  const before = JSON.stringify(pop);
  const out = P.encounters.prepareLair(state, { ...lairOptions(), population: pop, decisions: { mainTrolls: 21 } }, P.createRollSource(Array(1000).fill(1)));
  assert.strictEqual(out.status, 'ready'); sameFacts(pop.roles, out.population.roles);
  assert.deepStrictEqual(plain(out.population.assigned.find(x => x.roleKey === 'trolls')), plain(pop.assigned[0]));
  assert.deepStrictEqual(plain(out.population.absent), plain(pop.absent));
  assert.strictEqual(JSON.stringify(pop), before);
});
test('014: generated facts, owners, item/artifact IDs persist through actual adapter and Campaign V1', () => {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
  const c = C.create(map), { state } = F.encounter(P, true), t = F.treasure(P, C, c, state);
  const e = C.entity(c, 'encounter', state, { treasureId: t.id });
  const source = JSON.stringify(state), sourceLoot = JSON.stringify(t.data);
  const lair = P.encounters.prepareLair(state, { ...lairOptions(), population: L.population.known(state.generation), treasure: t.data, decisions: { mainTrolls: 21 } }, P.createRollSource(Array(1000).fill(1)));
  assert.strictEqual(lair.status, 'ready');
  assert.deepStrictEqual(plain(lair.treasure), plain(t.data));
  assert.notStrictEqual(lair.treasure, t.data);
  assert.strictEqual(JSON.stringify(state), source); assert.strictEqual(JSON.stringify(t.data), sourceLoot);
  lair.treasure.entries[0].hoard.coins.gold++;
  assert.strictEqual(JSON.stringify(state), source); assert.strictEqual(JSON.stringify(t.data), sourceLoot);
  lair.treasure.entries[0].hoard.coins.gold--;
  // Canonical records retain their IDs; the copied engine result is bound to the existing owner.
  lair.treasure = t.data; lair.knownTreasure = t.data;
  const g = C.entity(c, 'group', lair.population), le = C.entity(c, 'lair', lair, { groupId: g.id, treasureId: t.id });
  e.groupId = g.id; e.lairId = le.id; e.data.lair = lair;
  c.current = { encounterId: e.id, encounter: state, lairId: le.id, lair, lairView: lair };
  const beforeArtifacts = plain(c.artifacts), reopened = C.decode(C.encode(c)), l = C.find(reopened, le.id).data;
  sameFacts(state.generation.parts, l.population.roles);
  assert.strictEqual(l.population, C.find(reopened, g.id).data);
  assert.strictEqual(l.treasure, C.find(reopened, t.id).data); assert.strictEqual(l.knownTreasure, l.treasure);
  assert.strictEqual(reopened.entities.filter(x => x.kind === 'group').length, 1);
  assert.strictEqual(reopened.entities.filter(x => x.kind === 'treasure').length, 1);
  assert.deepStrictEqual(plain(reopened.artifacts), beforeArtifacts);
  assert.strictEqual(l.treasure.entries[0].hoard.items.other[0].campaignItemId, 'known-cup');
  assert.strictEqual(l.treasure.entries[0].hoard.items.other[0].campaignDisposition, 'collected');
  assert.deepStrictEqual(plain(l.population.meta.party.treasure.ownership), plain(state.generation.party.treasure.ownership));
});
console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
