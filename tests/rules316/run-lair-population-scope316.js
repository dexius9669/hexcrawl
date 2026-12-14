#!/usr/bin/env node
// II7-013 (revised scope): ordinary encounters are temporary; discovered lairs persist
// a complete population determined from PSIU 3.3.16 and their own treasure.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const F = require('./role-transfer-fixture');

const html = fs.readFileSync(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('node:crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign']) {
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
}
const P = ctx.PSIU316;
const L = P.lairs;
const C = ctx.PSIUCampaign;
const plain = value => JSON.parse(JSON.stringify(value));
const rolls = (...faces) => P.createRollSource(faces);
const armyRolls = (...faces) => rolls(...faces, ...Array(500).fill(1));
vm.runInContext('Math.random = () => { throw new Error("Unexpected RNG"); };', ctx);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); }
}

function encounter(articleId, input, rng) {
  const result = P.encounters.run({ mode: 'manual', articleId, skipActivity: true, ...input }, rng);
  assert.equal(result.generation.status, 'resolved');
  return result;
}

function dwarfGuard() {
  return encounter('dwarf', { kind: 'guard' }, rolls(1));
}

function goblinRaid() {
  return encounter('goblin', {}, rolls(6, 6, 6, 6, 6, 6, 4, 4));
}

function elfHunt() {
  return encounter('elf', { location: 'outside', kind: 'hunting', fae: { huntingPath: 'musician', mounted: false } }, rolls(5, 1, 1));
}

function campaignMap() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
}

test('fixture: actual encounter rosters are not lair populations', () => {
  assert.equal(dwarfGuard().generation.total, 6);
  assert.equal(goblinRaid().generation.total, 30);
  assert.equal(elfHunt().generation.total, 5);
});

test('II7-013: ordinary encounter without a lair remains a temporary event', () => {
  const event = encounter('wolf', { total: 4 }, rolls());
  const rng = rolls();
  const result = L.fromEncounter(event, { rng });
  assert.equal(result.status, 'not-applicable');
  assert.equal(rng.used(), 0);
  assert.equal(JSON.stringify(event.generation.parts[0]), JSON.stringify({ key: 'wolf', label: 'Волк', count: 4, creatureId: 'wolf', category: 'rankAndFile', includedInTotal: true }));
});

test('II7-013: newly discovered dwarf lair has a normative tribe, not the six-dwarf guard', () => {
  const event = dwarfGuard();
  const rng = armyRolls(3, 2, 3, 1, 2);
  const start = L.fromEncounter(event, { articleId: 'dwarf', sideEntrances: [], mainRunes: [], rng });
  assert.deepEqual(plain(start.decisions.map(d => d.id)), ['chambersPerLevel']);
  assert.equal(start.decisions.some(d => /membership|resident:/.test(d.id)), false);
  assert.equal(start.population.total, 441);
  assert.deepEqual(plain(start.population.byRole), { dwarves: 430, 'rune-masters': 8, 'rune-lords': 2, king: 1 });
  const result = L.finish(start, { chambersPerLevel: 21 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.total, 441);
  assert.equal(result.population.roles.some(r => r.creatureId === 'dwarf'), true);
  assert.deepEqual(plain(rng.log().slice(0, 5).map(r => [r.face, r.purpose])), [
    [3, 'к6 отрядов стражи племени'],
    [2, 'к6 мастеров рун стражи'],
    [3, 'к6 мастеров рун стражи'],
    [1, 'к6 мастеров рун стражи'],
    [2, 'к6 владык рун великого войска']
  ]);
  assert.equal(result.treasure.status, 'aggregate');
});

test('II7-013: newly discovered goblin lair has k6×30 goblins, bugbears and a king', () => {
  const event = goblinRaid();
  const rng = rolls(2);
  const start = L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave-complex', sideEntrances: [], rng });
  assert.deepEqual(plain(start.decisions.map(d => d.id)), ['mainGuard']);
  assert.equal(start.population.total, 75);
  assert.equal(start.population.allTotal, 76);
  assert.deepEqual(plain(start.population.byRole), { unarmored: 48, armored: 12, bugbears: 15, king: 1 });
  const result = L.finish(start, { mainGuard: 10 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.total, 75);
  assert.equal(rng.used(), 1);
  assert.equal(rng.log()[0].face, 2);
  assert.match(rng.log()[0].purpose, /к6×30/);
  assert.equal(result.treasure.status, 'aggregate');
  assert.deepEqual(plain(result.treasure.entries.map(e => e.id)), ['goblin-unarmored', 'goblin-armored', 'goblin-king']);
});

test('II7-013: elf castle requests the Referee decision instead of treating the party as inhabitants', () => {
  const event = elfHunt();
  const rng = rolls();
  const start = L.fromEncounter(event, { rng });
  const pending = L.finish(start, {}, rng);
  assert.equal(pending.status, 'needs-decision');
  assert.ok(pending.missing.some(d => d.id === 'castlePopulation'));
  assert.equal(start.population, null);
  assert.equal(start.decisions.some(d => /membership|resident:/.test(d.id)), false);
  const done = L.finish(start, { castlePopulation: 13 }, rng);
  assert.equal(done.status, 'ready');
  assert.equal(done.population.total, 13);
  assert.equal(done.population.roles[0].creatureId, 'elf');
  assert.equal(done.treasure.status, 'needs-decision');
  assert.equal(rng.used(), 0);
});

test('II7-013: explicitly established population facts retain assignments, absences and metadata', () => {
  const known = require('./population-ledger-fixture').population(P);
  const before = JSON.stringify(known);
  const rng = rolls();
  const start = L.fromEncounter(goblinRaid(), { articleId: 'goblin', lairType: 'cave', population: known, rng });
  assert.equal(start.generated.population, false);
  assert.deepEqual(plain(start.population.roles), plain(known.roles));
  assert.deepEqual(plain(start.population.assigned), plain(known.assigned));
  assert.deepEqual(plain(start.population.absent), plain(known.absent));
  assert.deepEqual(plain(start.population.meta), plain(known.meta));
  const result = L.finish(start, {}, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.total, 90);
  assert.equal(result.population.conservation.assigned, 10);
  assert.equal(result.population.conservation.absent, 5);
  assert.equal(JSON.stringify(known), before);
  assert.equal(rng.used(), 0);
});

test('II7-013: in-lair encounter total is an established fact; only missing females are requested', () => {
  const event = encounter('ogre', { location: 'lair', total: 15 }, rolls(6, 5));
  const rng = rolls();
  const start = L.fromEncounter(event, { rng });
  assert.deepEqual(plain(start.decisions.map(d => d.id)), ['ogreFemales']);
  assert.equal(start.population.byRole.ogres, 15);
  const result = L.finish(start, { ogreFemales: 4 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.byRole.ogresses, 4);
  assert.equal(rng.used(), 0);
});

test('II7-013: ordinary encounter property is not transferred into the lair treasury', () => {
  const event = goblinRaid();
  const partyLoot = { status: 'resolved', final: true, entries: [{ id: 'party-property', category: 'stored', coins: { gold: 7 } }], changes: [] };
  event.treasure = { status: 'prepared', treasure: partyLoot, rng: false };
  const before = JSON.stringify(event);
  const rng = rolls(2);
  const start = L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave', rng });
  const result = L.finish(start, {}, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.treasure.status, 'aggregate');
  assert.equal(L.serialize(result).includes('party-property'), false);
  assert.equal(JSON.stringify(event), before);
  assert.deepEqual(plain(JSON.parse(before).treasure.treasure), plain(partyLoot));
});

test('II7-013: native in-lair encounter population remains an established full population', () => {
  const generation = P.encounters.generate('goblin', {
    total: 90, location: 'lair', fae: { population: 90, bugbears: 15 }
  }, rolls(6, 6, 6, 6, 6, 4, 4));
  const rng = rolls();
  const start = L.fromEncounter(generation, { articleId: 'goblin', lairType: 'cave', rng });
  assert.equal(start.population.total, generation.total);
  assert.equal(start.generated.population, false);
  assert.equal(rng.used(), 0);
});

test('II7-013: discovered lair reopens and changes persist with stable treasure and artifact identity', () => {
  const campaign = C.create(campaignMap());
  const event = goblinRaid();
  const hoard = L.treasure.fromCounts({ gold: 7, other: 1, magic: 1 });
  const r = P.createRollSource([]);
  r.artifacts = C.randomAdapter(campaign);
  const artifact = P.treasures.magic.artifact({ id: '02' }, r);
  artifact.campaignItemId = 'known-artifact';
  hoard.items.magic.push(artifact);
  const loot = { status: 'resolved', final: true, entries: [{ id: 'known-lair-treasure', category: 'stored', hoard }], changes: [] };
  const lair = L.finish(L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave', treasure: loot, rng: rolls(2) }), {}, rolls());
  assert.equal(lair.status, 'ready');
  const g = C.entity(campaign, 'group', lair.population);
  const t = C.entity(campaign, 'treasure', lair.treasure);
  const le = C.entity(campaign, 'lair', lair, { groupId: g.id, treasureId: t.id, saved: true });
  const e = C.entity(campaign, 'encounter', event, { lairId: le.id, saved: true });
  e.data.lair = lair;
  campaign.artifacts.instances[0].treasureId = t.id;
  campaign.current = { encounterId: e.id, encounter: event, lairId: le.id, lair, lairView: lair, treasureBuyers: {} };

  const instanceId = campaign.artifacts.instances[0].id;
  let reopened = C.decode(C.encode(campaign));
  let l = C.find(reopened, le.id).data;
  assert.equal(l.population, C.find(reopened, g.id).data);
  assert.equal(l.treasure, C.find(reopened, t.id).data);
  assert.equal(reopened.artifacts.instances.length, 1);
  assert.equal(reopened.artifacts.instances[0].id, instanceId);
  assert.equal(l.treasure.entries[0].hoard.items.magic[0].instanceId, instanceId);
  const beforeTreasure = plain(l.treasure);

  const changed = C.changePopulation(l, 'unarmored', 'loss', 10);
  changed.treasure = changed.knownTreasure = C.find(reopened, t.id).data;
  C.find(reopened, g.id).data = changed.population;
  C.find(reopened, le.id).data = changed;
  C.find(reopened, e.id).data.lair = changed;
  reopened.current.lair = changed;
  reopened.current.lairView = changed;
  reopened = C.decode(C.encode(reopened));
  l = C.find(reopened, le.id).data;
  assert.equal(l.population.total, 65);
  assert.equal(l.population.conservation.ok, true);
  assert.deepEqual(plain(l.treasure), beforeTreasure);
  assert.equal(reopened.artifacts.instances[0].id, instanceId);
  assert.equal(reopened.artifacts.instances[0].treasureId, t.id);
  assert.equal(reopened.entities.filter(x => x.kind === 'group').length, 1);
});

test('II7-013: repeated preparation of the same discovered lair does not regenerate facts', () => {
  const event = goblinRaid();
  const rng = rolls(2);
  const start = L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave-complex', sideEntrances: [], rng });
  const done = L.finish(start, { mainGuard: 10 }, rng);
  assert.equal(done.status, 'ready');
  const fresh = rolls();
  const again = L.fromEncounter({ ...event, lair: done }, {}, fresh);
  const repeated = L.finish(again, {}, fresh);
  assert.equal(fresh.used(), 0);
  assert.deepEqual(plain(repeated.population), plain(done.population));
  assert.deepEqual(plain(repeated.treasure), plain(done.treasure));
});

test('II7-013: legacy campaign with an independent saved group remains readable without destructive migration', () => {
  const campaign = C.create(campaignMap());
  const old = require('./population-ledger-fixture').population(P);
  const group = C.entity(campaign, 'group', old, { saved: true, name: 'Старый отряд' });
  const event = encounter('wolf', { total: 4 }, rolls());
  const encounterEntity = C.entity(campaign, 'encounter', event, { groupId: group.id, saved: true });
  campaign.current = { encounterId: encounterEntity.id, encounter: event, treasureBuyers: {} };
  const before = JSON.parse(JSON.stringify({ group: group.data, entities: campaign.entities.length }));
  const reopened = C.decode(C.encode(campaign));
  assert.equal(reopened.entities.length, before.entities);
  const restored = C.find(reopened, group.id);
  assert.equal(restored.saved, true);
  assert.equal(restored.name, 'Старый отряд');
  assert.deepEqual(plain(restored.data), before.group);
  assert.equal(C.find(reopened, encounterEntity.id).groupId, group.id);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
