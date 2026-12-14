#!/usr/bin/env node
// II7-014-R01/R02: a nested ledger must preserve the generated party's recorded facts.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const F = require('./role-transfer-fixture');
const html = fs.readFileSync(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign'])
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
const P = ctx.PSIU316, L = P.lairs, C = ctx.PSIUCampaign;
const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const projections = ['parts', 'roles', 'population', 'leaders', 'magi', 'allies', 'subordinates', 'mounts', 'separate', 'magicCandidates'];
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}
function nest(state) {
  const party = state.generation.party;
  let ledger = L.population.known(party.parts, { source: 'recorded-ledger', survey: { day: 12, notes: ['Переправа'] } });
  ledger = L.population.allocate(ledger, [{ id: 'troll-main-guard', roleKey: 'trolls', count: 2 }]).population;
  ledger.assigned[0].id = 'known-guard';
  ledger.assigned[0].recorded = { watch: 'night', day: 12 };
  ledger = L.population.markAbsent(ledger, [{ roleKey: 'trolls', count: 3, reason: 'Посланы к переправе' }]);
  ledger.absent[0].id = 'known-absence';
  ledger.absent[0].recorded = { returnDay: 14 };
  party.population = ledger;
  party.recordedRoute = { visited: ['Брод'], scouts: false, delay: 0, warning: null };
  return { party, ledger };
}
function fixture() {
  const generated = F.encounter(P);
  return { ...generated, ...nest(generated.state) };
}
function transfer(party, rng = P.createRollSource([])) {
  const out = L.populationFor('troll', { party }, rng);
  assert.strictEqual(out.status, 'ready');
  return out.population;
}
function samePartyFacts(pop, party) {
  assert.ok(pop.meta.party, 'missing outer party metadata');
  for (const key of Object.keys(party).filter(key => !projections.includes(key)))
    assert.deepStrictEqual(plain(pop.meta.party[key]), plain(party[key]), 'party.' + key);
  for (const key of projections) assert.strictEqual(pop.meta.party[key], undefined, 'duplicate role container ' + key);
}
function sameLedger(pop, ledger) {
  for (const key of ['roles', 'assigned', 'absent', 'casualties', 'total', 'allTotal', 'unassigned', 'conservation'])
    assert.deepStrictEqual(plain(pop[key]), plain(ledger[key]), key);
}
test('fixture: actual troll encounter has an allied spellcaster and a completed presence roll', () => {
  const { party, rng, ledger } = fixture(), ally = ledger.roles.find(r => r.key === 'allied-spellcaster');
  assert.strictEqual(ally.count, 1); assert.strictEqual(ally.category, 'allies');
  assert.strictEqual(ally.creatureId, 'human-spellcaster'); assert.strictEqual(ally.pn, 15);
  assert.deepStrictEqual(plain(ally.spells), ['Коварство', 'Ненависть', 'Тьма', 'Левитация', 'Внушение']);
  assert.strictEqual(party.kind, 'small-raid'); assert.strictEqual(party.alliedCheck.roll, 1);
  assert.strictEqual(rng.used(), 1); assert.strictEqual(ledger.total, 25);
});
test('R01: nested canonical roles, assignments and absences take precedence over a simplified parts projection', () => {
  const { party, ledger } = fixture();
  party.parts = plain(party.parts.slice(0, 1)); party.parts[0].count = 1; party.total = 1;
  const pop = transfer(party);
  sameLedger(pop, ledger);
  assert.strictEqual(pop.assigned[0].id, 'known-guard'); assert.strictEqual(pop.absent[0].id, 'known-absence');
  assert.strictEqual(pop.roles.length, new Set(pop.roles.map(r => r.key)).size);
});
test('R01: populationFor.party agrees with the existing fromParty source and metadata rules', () => {
  const { party } = fixture();
  const pop = transfer(party);
  assert.ok(pop.meta.party, 'missing outer party metadata');
  assert.deepStrictEqual(plain(pop), plain(L.population.fromParty(party)));
});
test('R01: kind, alliedCheck and completed rolls survive alongside a nested ledger', () => {
  const { party } = fixture(), pop = transfer(party);
  assert.ok(pop.meta.party, 'missing outer party metadata');
  for (const key of ['kind', 'alliedCheck', 'rolls', 'rolled'])
    assert.deepStrictEqual(plain(pop.meta.party[key]), plain(party[key]), key);
});
test('R01: equipment, treasure ownership and additional serializable party facts survive', () => {
  const { party } = fixture(), pop = transfer(party);
  samePartyFacts(pop, party);
  assert.deepStrictEqual(plain(pop.meta.party.treasure.ownership), plain(party.treasure.ownership));
});
test('R01: existing ledger metadata remains exact while outer party facts are added', () => {
  const { party, ledger } = fixture(), pop = transfer(party);
  for (const key of Object.keys(ledger.meta)) assert.deepStrictEqual(plain(pop.meta[key]), plain(ledger.meta[key]), key);
  assert.strictEqual(ledger.meta.party, undefined);
  assert.deepStrictEqual(plain(pop.meta.survey), { day: 12, notes: ['Переправа'] });
});
test('R01: result mutations cannot change the party, its nested ledger or recorded facts', () => {
  const { state, party, ledger } = fixture(), source = JSON.stringify(state), known = JSON.stringify(ledger);
  const pop = transfer(party);
  samePartyFacts(pop, party);
  pop.roles.find(r => r.key === 'allied-spellcaster').spells.push('new');
  pop.assigned[0].recorded.watch = 'day'; pop.absent[0].recorded.returnDay++;
  pop.meta.survey.notes.push('new'); pop.meta.party.orders.destination = 'elsewhere';
  pop.meta.party.alliedCheck.roll = 6; pop.meta.party.equipment.rank = 'new';
  pop.meta.party.treasure.ownership.lordSilver = 'new'; pop.meta.party.recordedRoute.visited.push('new');
  assert.strictEqual(JSON.stringify(state), source); assert.strictEqual(JSON.stringify(ledger), known);
});
test('R01: JSON and lair serialization/reopening preserve the combined facts and a second transfer', () => {
  const { party, ledger } = fixture(), pop = transfer(party);
  const reopened = L.population.known(JSON.parse(JSON.stringify(pop)));
  sameLedger(reopened, ledger); samePartyFacts(reopened, party);
  assert.deepStrictEqual(plain(reopened), plain(pop));
  const lair = L.fromPopulation('troll', reopened, { sideEntrances: [], mainRunes: [], mainLords: 1 });
  const restored = L.deserialize(L.serialize(lair));
  assert.deepStrictEqual(plain(restored.population), plain(pop));
  const again = transfer({ ...plain(party), population: restored.population });
  assert.deepStrictEqual(plain(again), plain(pop));
});
test('R01: Campaign V1 reopens one group and the existing treasure/artifact owner', () => {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
  const c = C.create(map), { state } = F.encounter(P), t = F.treasure(P, C, c, state);
  const { party, ledger } = nest(state), source = JSON.stringify(state), pop = transfer(party);
  const g = C.entity(c, 'group', pop); c.current.groupId = g.id;
  const artifacts = plain(c.artifacts), loot = plain(t.data), reopened = C.decode(C.encode(c));
  const restored = C.find(reopened, g.id).data;
  sameLedger(restored, ledger); samePartyFacts(restored, party);
  assert.deepStrictEqual(plain(restored), plain(pop));
  assert.strictEqual(reopened.entities.filter(e => e.kind === 'group').length, 1);
  assert.strictEqual(reopened.entities.filter(e => e.kind === 'treasure').length, 1);
  assert.deepStrictEqual(plain(C.find(reopened, t.id).data), loot);
  assert.deepStrictEqual(plain(reopened.artifacts), artifacts);
  assert.deepStrictEqual(plain(restored.roles.find(r => r.key === 'troll-lord-magi').artifactInstanceIds), [artifacts.instances[0].id]);
  assert.strictEqual(JSON.stringify(state), source);
});
test('R01: transfer, reopening and retransfer do not redetermine known facts or consume RNG', () => {
  const { state, party, rng } = fixture(), before = JSON.stringify(state), log = plain(rng.log());
  const target = P.createRollSource([]);
  vm.runInContext('Math.random = function () { throw new Error("unexpected RNG"); };', ctx);
  const pop = transfer(party, target), reopened = L.population.known(JSON.parse(JSON.stringify(pop)));
  transfer({ ...plain(party), population: reopened }, target);
  assert.strictEqual(target.used(), 0); assert.strictEqual(rng.used(), 1);
  assert.deepStrictEqual(plain(rng.log()), log); assert.strictEqual(JSON.stringify(state), before);
});
for (const [name, run] of [
  ['populationFor.party', transfer],
  ['population.fromParty', party => L.population.fromParty(party)]
]) {
  test('R02: ' + name + ' fills a partial party record and preserves conflicting canonical facts', () => {
    const { state, party, ledger } = fixture();
    ledger.meta.party = {
      orders: { destination: 'Верхняя переправа' },
      recordedRoute: { visited: ['Старый брод'], scouts: false, delay: 0, warning: null, notes: ['Патруль'] }
    };
    party.recordedRoute = { visited: ['Брод'], scouts: true, delay: 2, warning: 'Паводок', day: 14, witnesses: ['Керн'] };
    const source = JSON.stringify(state), target = P.createRollSource([]);
    const pop = run(party, target);
    samePartyFacts(pop, {
      ...party,
      orders: { destination: 'Верхняя переправа', intention: 'Вернуть должника' },
      recordedRoute: {
        visited: ['Старый брод'], scouts: false, delay: 0, warning: null, notes: ['Патруль'], day: 14, witnesses: ['Керн']
      }
    });
    sameLedger(pop, ledger);
    assert.deepStrictEqual(plain(pop.meta.survey), plain(ledger.meta.survey));
    pop.meta.party.recordedRoute.witnesses.push('new');
    pop.meta.party.recordedRoute.notes.push('new');
    assert.strictEqual(JSON.stringify(state), source);
    assert.strictEqual(target.used(), 0);
  });

  test('R02: ' + name + ' retains a new fact after reopening and can repeat the transfer unchanged', () => {
    const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
    const campaign = C.create(map), { state, rng } = F.encounter(P);
    const treasure = F.treasure(P, C, campaign, state);
    const { party, ledger } = nest(state), target = P.createRollSource([]);
    delete party.recordedRoute;
    const first = run(party, target);
    assert.strictEqual(first.meta.party.recordedRoute, undefined);
    party.population = L.population.known(plain(first));
    party.recordedRoute = { visited: ['Брод'], day: 14 };
    const source = JSON.stringify(state), knownRolls = plain(rng.log());

    const combined = run(party, target);
    assert.deepStrictEqual(plain(combined.meta.party.recordedRoute), { visited: ['Брод'], day: 14 });
    assert.deepStrictEqual(plain(combined.meta), { ...plain(first.meta), party: { ...plain(first.meta.party), recordedRoute: party.recordedRoute } });
    samePartyFacts(combined, party);
    sameLedger(combined, ledger);

    const lair = L.fromPopulation('troll', combined, { sideEntrances: [], mainRunes: [], mainLords: 1 });
    const restored = L.deserialize(L.serialize(lair));
    assert.deepStrictEqual(plain(restored.population), plain(combined));
    restored.treasure = restored.knownTreasure = treasure.data;
    const group = C.entity(campaign, 'group', restored.population);
    const site = C.entity(campaign, 'lair', restored, { groupId: group.id, treasureId: treasure.id });
    const reopened = C.decode(C.encode(campaign)), openedLair = C.find(reopened, site.id).data;
    assert.strictEqual(openedLair.population, C.find(reopened, group.id).data);
    assert.strictEqual(openedLair.treasure, C.find(reopened, treasure.id).data);
    assert.strictEqual(openedLair.knownTreasure, openedLair.treasure);
    assert.deepStrictEqual(plain(openedLair.population), plain(combined));
    assert.deepStrictEqual(plain(openedLair.treasure), plain(treasure.data));
    assert.strictEqual(reopened.entities.filter(e => e.kind === 'group').length, 1);
    assert.strictEqual(reopened.entities.filter(e => e.kind === 'treasure').length, 1);
    assert.deepStrictEqual(plain(reopened.artifacts), plain(campaign.artifacts));

    const again = run({ ...party, population: openedLair.population }, target);
    assert.strictEqual(JSON.stringify(again), JSON.stringify(combined));
    assert.strictEqual(JSON.stringify(state), source);
    assert.deepStrictEqual(plain(rng.log()), knownRolls);
    assert.strictEqual(target.used(), 0);
  });
}
test('R02: encounter wrappers also add new party facts alongside existing encounter metadata', () => {
  const { state, party, ledger } = fixture(), encounter = state.generation;
  encounter.population = ledger;
  ledger.meta.party = { recordedBanner: ['Старое знамя'] };
  ledger.meta.encounter = { recordedWeather: { fog: false } };
  const target = P.createRollSource([]);
  const out = L.populationFor('troll', { encounter }, target);
  assert.strictEqual(out.status, 'ready');
  samePartyFacts(out.population, { ...party, recordedBanner: ['Старое знамя'] });
  sameLedger(out.population, ledger);
  assert.deepStrictEqual(plain(out.population.meta.encounter), plain(ledger.meta.encounter));
  assert.strictEqual(target.used(), 0);
});
console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
