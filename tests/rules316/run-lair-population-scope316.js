#!/usr/bin/env node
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
const armyRolls = (...faces) => rolls(...faces, ...Array(300).fill(1));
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
  return encounter('goblin', {}, rolls(6, 6, 6, 6, 6, 4, 4));
}

function elfHunt() {
  return encounter('elf', { kind: 'hunting', fae: { huntingPath: 'musician', mounted: false } }, rolls(5, 1, 1));
}

const dwarfSite = { sideEntrances: [], mainRunes: [] };

function assertKnown(ledger, population) {
  for (const role of ledger.roles) {
    assert.deepEqual(plain(population.roles.find(r => r.key === role.key)), plain(role), role.key);
  }
  for (const journal of ['assigned', 'absent', 'casualties']) {
    for (const entry of ledger[journal] || []) {
      assert.deepEqual(plain(population[journal].find(item => item.id === entry.id)), plain(entry), entry.id);
    }
  }
  assert.equal(population.conservation.ok, true);
  assert.equal(new Set(population.roles.map(r => r.key)).size, population.roles.length);
}

test('fixture: the generators produce the intended actual encounter rosters', () => {
  assert.equal(dwarfGuard().generation.total, 6);
  assert.equal(goblinRaid().generation.total, 30);
  assert.equal(goblinRaid().generation.parts.find(r => r.key === 'bugbears').count, 3);
  assert.equal(elfHunt().generation.total, 5);
});

test('II7-013: an encountered dwarf guard is a known component, not a six-dwarf tribe', () => {
  const event = dwarfGuard();
  const rng = armyRolls(3, 1, 2, 2);
  const party = L.population.known(event.generation);
  party.roles[0].key = 'bridge-dwarves';
  const known = L.population.allocate(party, [{ id: 'bridge-watch', roleKey: 'bridge-dwarves', count: 1 }]).population;
  known.roles[0].equipment = { metal: 'iron', insignia: ['Мост'] };
  known.absent.push({ id: 'dwarf-away', roleKey: 'bridge-dwarves', count: 1 });
  known.casualties = [{ id: 'dwarf-lost', roleKey: 'bridge-dwarves', count: 1 }];
  L.population.refresh(known);
  const original = JSON.stringify([event, known]);
  const start = L.fromEncounter(event, { ...dwarfSite, partyPopulation: known, rng });
  const pending = L.finish(start, {}, rng);
  assert.ok(pending.missing.some(d => d.id === 'populationMembership'), 'dwarf guard membership must be explicit');
  assert.equal(rng.used(), 0);
  const result = L.finish(start, { populationMembership: 1, chambersPerLevel: 21 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.allTotal, 429);
  assertKnown(known, result.population);
  assert.equal(result.population.meta.party.kind, 'guard');
  assert.deepEqual(plain(rng.log().slice(0, 4).map(r => r.face)), [3, 1, 2, 2]);
  assert.equal(rng.log().filter(r => /мастеров рун стражи/.test(r.purpose)).length, 2);
  assert.equal(rng.log().filter(r => /владык рун великого войска/.test(r.purpose)).length, 1);
  assert.equal(JSON.stringify([event, known]), original);
});

test('II7-013: an external goblin party fits into the lair quotas, with independent bugbear membership', () => {
  for (const resident of [0, 1]) {
    const event = goblinRaid();
    const rng = rolls(2);
    const start = L.fromEncounter(event, { lairType: 'cave', rng });
    const pending = L.finish(start, { populationMembership: 1 }, rng);
    assert.equal(pending.status, 'needs-decision', 'bugbears may be residents or accompanying creatures');
    assert.ok(pending.missing.some(d => d.id === 'resident:bugbears'));
    assert.equal(rng.used(), 0);
    const result = L.finish(start, { 'resident:bugbears': resident }, rng);
    assert.equal(result.status, 'ready');
    const pop = result.population;
    assert.equal(pop.roles.filter(r => r.creatureId === 'goblin' && r.includedInTotal).reduce((n, r) => n + r.count, 0), 60);
    assert.equal(pop.roles.filter(r => r.creatureId === 'bugbear').reduce((n, r) => n + r.count, 0), 15);
    assert.equal(pop.allTotal, 76);
    assert.equal(pop.byRole.unarmored, 27);
    assert.equal(resident === 1 ? pop.byRole.bugbears === 3 : pop.byRole.bugbears !== 3, true);
    assert.equal(pop.conservation.ok, true);
    assert.equal(rng.used(), 1);
    assert.match(rng.log()[0].purpose, /к6×30/);
  }
});

test('II7-013: an elf castle requests its total and preserves both the known mage and soldiers', () => {
  const event = elfHunt();
  const rng = rolls();
  const start = L.fromEncounter(event, { rng });
  const party = L.population.known(event.generation);
  const pending = L.finish(start, { populationMembership: 1 }, rng);
  assert.ok(pending.missing.some(d => d.id === 'castlePopulation'), 'the castle total is an actual Referee decision');
  assert.equal(pending.populationScope, 'partial');
  assertKnown(party, pending.population);
  const reopened = L.deserialize(L.serialize(start));
  const result = L.finish(reopened, { castlePopulation: 13 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.populationScope, 'complete');
  assert.equal(result.population.total, 13);
  assertKnown(party, result.population);
  assert.equal(L.finish(L.deserialize(L.serialize(result)), {}, rng).population.total, 13);
  assert.equal(rng.used(), 0);
});

test('II7-013: an explicit complete ledger wins over either encounter-party input', () => {
  const event = elfHunt();
  const seen = event.generation;
  const known = L.population.known([{ key: 'fortress-court', count: 120, creatureId: 'elf', affiliation: { house: 'Свет' } }]);
  const original = JSON.stringify([event, known]);
  const rng = rolls();
  for (const input of [{ encounter: seen }, { party: seen.party }]) {
    const info = L.populationFor('elf', { ...input, population: known }, rng);
    assert.equal(info.population.total, 120, 'explicit complete population takes precedence over party');
    assert.equal(info.status, 'ready');
    assertKnown(known, info.population);
  }
  const result = P.encounters.prepareLair(event, { population: known }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.total, 120);
  assert.equal(JSON.stringify([event, known]), original);
  assert.equal(rng.used(), 0);
});

test('II7-013: a castle total below the known inhabitants is rejected without changing accepted facts', () => {
  const rng = rolls();
  const start = L.fromEncounter(elfHunt(), { rng });
  const pending = L.finish(start, { populationMembership: 1 }, rng);
  assert.equal(pending.status, 'needs-decision');
  const accepted = () => JSON.stringify({
    population: start.population, decisions: start.decisions, rolls: start.rolls,
    generated: start.generated, treasure: start.treasure, populationScope: start.populationScope
  });
  const original = accepted();
  const result = L.finish(start, { castlePopulation: 4 }, rng);
  assert.equal(result.status, 'conflict');
  assert.equal(accepted(), original);
  assert.deepEqual(plain(start.popInfo.scopeConflicts), plain(result.conflicts));
  assert.equal(rng.used(), 0);
  assert.equal(L.finish(start, { castlePopulation: 5 }, rng).population.allTotal, 5);
});

test('II7-013: the Referee can explicitly establish that an elf party is the full population', () => {
  const rng = rolls();
  const result = P.encounters.prepareLair(elfHunt(), { decisions: { populationMembership: 2 } }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.populationScope, 'complete');
  assert.equal(result.values.populationMembership, 2);
  assert.equal(result.population.total, 5);
  assert.equal(result.generated.population, false);
  assert.equal(rng.used(), 0);
});

test('II7-013: Campaign V1 preserves one resident ledger and existing owner while castle decisions are pending and completed', () => {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
  let campaign = C.create(map);
  const event = elfHunt();
  const troll = F.encounter(P).state;
  const loot = F.treasure(P, C, campaign, troll);
  event.treasure = troll.treasure;
  const rng = rolls();
  const site = L.fromEncounter(event, { rng });
  const pending = L.finish(site, { populationMembership: 1 }, rng);
  assert.equal(pending.status, 'needs-decision');
  site.treasure = site.knownTreasure = loot.data;
  const group = C.entity(campaign, 'group', site.population);
  const lair = C.entity(campaign, 'lair', site, { groupId: group.id, treasureId: loot.id });
  event.lair = site;
  C.entity(campaign, 'encounter', event, { groupId: group.id, lairId: lair.id, treasureId: loot.id });
  const old = JSON.stringify([site.population, loot.data, campaign.artifacts]);
  campaign = C.decode(C.encode(campaign));
  const reopened = C.find(campaign, lair.id).data;
  assert.equal(reopened.populationScope, 'partial');
  assert.equal(JSON.stringify([reopened.population, reopened.treasure, campaign.artifacts]), old);
  const finished = L.finish(reopened, { castlePopulation: 11 }, rng);
  C.find(campaign, group.id).data = finished.population;
  campaign = C.decode(C.encode(campaign));
  assert.equal(C.find(campaign, lair.id).data.population.allTotal, 11);
  assert.equal(C.find(campaign, lair.id).data.population, C.find(campaign, group.id).data);
  assert.equal(C.find(campaign, lair.id).data.treasure, C.find(campaign, loot.id).data);
  assert.deepEqual(plain(campaign.artifacts), plain(JSON.parse(old)[2]));
  assert.equal(campaign.entities.filter(e => e.kind === 'group').length, 1);
  assert.equal(campaign.entities.filter(e => e.kind === 'treasure').length, 1);
  assert.equal(rng.used(), 0);
});

test('II7-013: a rolled goblin population that cannot hold the party is reported once and survives reopening', () => {
  const event = goblinRaid();
  const source = JSON.stringify(event);
  const rng = rolls(1);
  const lair = L.fromEncounter(event, { lairType: 'cave', rng });
  L.finish(lair, { populationMembership: 1 }, rng);
  const known = JSON.stringify(lair.population);
  const result = L.finish(lair, { 'resident:bugbears': 1 }, rng);
  assert.equal(result.status, 'conflict');
  assert.equal(result.conflicts[0].roleKey, 'unarmored');
  assert.equal(result.conflicts[0].available, 24);
  assert.equal(JSON.stringify(lair.population), known);
  assert.equal(JSON.stringify(event), source);
  assert.equal(rng.used(), 1);
  const reopened = L.deserialize(L.serialize(lair));
  assert.equal(L.finish(reopened, {}, rolls()).status, 'conflict');
  assert.deepEqual(plain(reopened.rolls), plain(lair.rolls));
  assert.equal(reopened.populationScope, 'partial');
});

test('II7-013: an unresolved companion decision can be replaced by an explicit complete roster', () => {
  const rng = rolls();
  const lair = L.fromEncounter(goblinRaid(), { lairType: 'cave', rng });
  assert.equal(L.finish(lair, { populationMembership: 1 }, rng).status, 'needs-decision');
  const result = L.finish(lair, { populationMembership: 2 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.allTotal, 30);
  assert.equal(rng.used(), 0);
});

test('II7-013: a troll lair resumes cached tribe rolls and keeps the raid ally outside the census', () => {
  const { state: event } = F.encounter(P, true);
  const source = JSON.stringify(event);
  const rng = rolls(4, 3);
  const site = L.fromEncounter(event, { ...dwarfSite, mainLords: 1, kind: 'small-raid', rng });
  L.finish(site, { populationMembership: 1 }, rng);
  const pending = L.finish(site, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  assert.equal(pending.status, 'needs-decision');
  assert.ok(pending.missing.some(d => d.id === 'rankPerLord'));
  assert.equal(site.populationScope, 'partial');
  assert.equal(site.population.byRole.trolls, 20);
  assert.equal(site.population.byRole['allied-spellcaster'], undefined);
  assert.equal(site.population.meta.party.alliedCheck.roll, 1);
  assert.deepEqual(plain(site.rolls.map(r => r.face)), [4, 3]);
  assert.equal(rng.used(), 2);
  const reopened = L.deserialize(L.serialize(site));
  const continuation = armyRolls();
  const result = L.finish(reopened, { rankPerLord: 8, mainTrolls: 21 }, continuation);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.allTotal, 33);
  assert.equal(result.population.byRole['troll-lord-magi'], 1);
  assert.ok(!continuation.log().some(r => /набега|троллей в логове|огров в логове|Заклинателя/.test(r.purpose)));
  assert.equal(JSON.stringify(event), source);
  const repeated = P.encounters.prepareLair({ ...event, lair: result }, {}, rolls());
  assert.deepEqual(plain(repeated.population), plain(result.population));
});

test('II7-013: dark-elf armor quotas use a Referee split without replacing the known grouped role', () => {
  const event = encounter('dark-elf', { fae: { population: 7 } }, rolls());
  const rng = rolls();
  const site = L.fromEncounter(event, { sideEntrances: [], rng });
  const first = L.finish(site, { populationMembership: 1 }, rng);
  assert.ok(first.missing.some(d => d.id === 'chain:dark-elves'));
  const second = L.finish(site, { 'chain:dark-elves': 4 }, rng);
  assert.ok(second.missing.some(d => d.id === 'population'));
  const reopened = L.deserialize(L.serialize(site));
  const rejected = L.finish(reopened, { population: 30 }, rng);
  assert.equal(rejected.status, 'conflict');
  const completed = L.finish(reopened, { population: 40 }, rng);
  assert.equal(completed.status, 'ready');
  assert.equal(completed.population.total, 40);
  assert.equal(completed.population.byRole.leather, 33);
  assertKnown(L.population.known(event.generation), completed.population);
  assert.equal(rng.used(), 0);
});

test('II7-013: an ogre group occupies male places within the inclusive population range', () => {
  const event = encounter('ogre', { total: 4 }, rolls(6, 5));
  const rng = rolls();
  const site = L.fromEncounter(event, { populationNumber: 11, rng });
  const pending = L.finish(site, { populationMembership: 1 }, rng);
  assert.ok(pending.missing.some(d => d.id === 'ogreFemales'));
  const accepted = JSON.stringify(site.population);
  assert.equal(L.finish(site, { ogreFemales: 8 }, rng).status, 'conflict');
  assert.equal(JSON.stringify(site.population), accepted);
  const complete = L.finish(site, { ogreFemales: 7 }, rng);
  assert.equal(complete.status, 'ready');
  assert.equal(complete.population.allTotal, 11);
  assert.equal(complete.population.byRole.ogresses, 7);
  assertKnown(L.population.known(event.generation), complete.population);
  assert.equal(rng.used(), 0);
});

test('II7-013: an explicit assertion about a different complete ledger is rejected without using matching sizes as identity', () => {
  const event = elfHunt();
  const other = L.population.known(event.generation.parts);
  const before = JSON.stringify(other);
  const rng = rolls();
  assert.throws(() => L.fromEncounter(event, { population: other, decisions: { populationMembership: 1 }, rng }),
    { code: 'population-membership-conflict' });
  assert.equal(JSON.stringify(other), before);
  assert.equal(rng.used(), 0);
});

test('II7-013: complete V1 records without scope and explicitly known empty populations remain authoritative', () => {
  const rng = rolls();
  const site = L.create('elf', { population: [] }, rng);
  delete site.populationScope;
  const back = L.deserialize(L.serialize(site));
  assert.equal(back.populationScope, undefined);
  const result = P.encounters.prepareLair({ ...elfHunt(), lair: back }, {}, rng);
  assert.equal(result.population.roles.length, 0);
  assert.equal(result.status, 'ready');
  assert.equal(rng.used(), 0);
});

test('II7-013: the encounter workflow resumes lair decisions independently of its earlier party decisions', () => {
  const rng = rolls();
  let state = P.encounters.run({ mode: 'manual', articleId: 'elf', skipActivity: true, kind: 'noble-hunt',
    decisions: { total: 9 }, fae: { nobleMages: 2, mounted: false }, lair: {} }, rng);
  assert.equal(state.generation.total, 9);
  assert.equal(state.pending.kind, 'lair');
  state = P.encounters.advance(state, { decisions: { populationMembership: 1 } }, rng);
  assert.ok(state.pending.needs.some(d => d.id === 'castlePopulation'));
  state = P.encounters.deserialize(P.encounters.serialize(state));
  state = P.encounters.advance(state, { decisions: { castlePopulation: 21 } }, rng);
  assert.equal(state.stage, 'done');
  assert.equal(state.lair.population.total, 21);
  assert.equal(state.generation.total, 9);
  assert.equal(rng.used(), 0);
});

test('II7-013: incomplete party drafts cannot silently become the complete population', () => {
  const rng = rolls();
  const draft = P.fae.parties.start('elf', { kind: 'noble-hunt', nobleMages: 2, mounted: false }, rng);
  assert.equal(draft.status, 'needs-decision');
  const source = JSON.stringify(draft);
  assert.throws(() => L.populationFor('elf', { party: draft }, rng), { code: 'unresolved-encounter-party' });
  assert.throws(() => L.start('elf', { encounter: { generation: draft } }, rng), { code: 'unresolved-encounter-party' });
  assert.equal(L.populationFor('elf', { party: draft, population: [] }, rng).population.total, 0);
  assert.equal(JSON.stringify(draft), source);
  assert.equal(rng.used(), 0);
});

test('II7-013-R01: a reopened goblin conflict permits changing the assumed membership and keeps its roll', () => {
  const event = goblinRaid();
  const party = L.population.allocate(L.population.known(event.generation), [
    { id: 'outside-watch', roleKey: 'unarmored', count: 2 }
  ]).population;
  party.absent.push({ id: 'absent-scout', roleKey: 'unarmored', count: 1 });
  party.casualties = [{ id: 'recorded-casualty', roleKey: 'bugbears', count: 1 }];
  L.population.refresh(party);
  const original = JSON.stringify([event, party]);
  const rng = rolls(1);
  const lair = L.fromEncounter(event, { partyPopulation: party, lairType: 'cave', rng });
  L.finish(lair, { populationMembership: 1 }, rng);
  const conflict = L.finish(lair, { 'resident:bugbears': 1 }, rng);
  assert.equal(conflict.status, 'conflict');
  assert.deepEqual(plain([conflict.conflicts[0].count, conflict.conflicts[0].available]), [27, 24]);
  assert.equal(rng.used(), 1);
  for (const legacy of [false, true]) {
    const archived = plain(lair);
    if (legacy) {
      delete archived.populationOptions;
      delete archived.populationRollStart;
    }
    const reopened = L.deserialize(L.serialize(archived));
    assertKnown(party, reopened.population);
    const retryRng = rolls();
    const finished = L.finish(reopened, { populationMembership: 0 }, retryRng);
    assert.equal(finished.status, 'ready', 'correcting an unresolved assumption must not be locked');
    assert.equal(finished.populationScope, 'complete');
    assert.equal(finished.population.allTotal, 46);
    assert.equal(finished.population.byRole.unarmored, 24);
    assert.ok(conflict.missing.some(d => d.id === 'populationMembership'));
    assert.deepEqual(plain(finished.rolls), plain(lair.rolls));
    assert.equal(retryRng.used(), 0);
    assert.equal(JSON.stringify([event, party]), original);
    const accepted = JSON.stringify(finished);
    assert.equal(L.finish(finished, { populationMembership: 1 }, retryRng).status, 'locked');
    assert.equal(JSON.stringify(finished), accepted);
  }
});

test('II7-013-R01: dismissing an assumed dwarf guard only rolls the newly unknown guard slot', () => {
  const event = dwarfGuard();
  const known = L.population.known(event.generation);
  known.roles.push({ key: 'guide', label: 'Проводник', creatureId: 'human', count: 1 });
  L.population.refresh(known);
  const first = rolls(2, 2, 1);
  const site = L.fromEncounter(event, { ...dwarfSite, partyPopulation: known, rng: first });
  L.finish(site, { populationMembership: 1 }, first);
  assert.equal(L.finish(site, { 'resident:guide': 1 }, first).status, 'conflict');
  const reopened = L.deserialize(L.serialize(site));
  assertKnown(known, reopened.population);
  const revised = rolls(4);
  const result = L.finish(reopened, { populationMembership: 0 }, revised);
  assert.equal(result.status, 'needs-decision');
  assert.equal(reopened.populationScope, 'complete');
  assert.equal(reopened.population.allTotal, 239);
  assert.deepEqual(plain(reopened.guardDetails.map(guard => guard.rankAndFile)), [20, 10]);
  assert.equal(revised.used(), 1);
  assert.deepEqual(plain(reopened.rolls.slice(0, first.used())), plain(first.log()));
  assert.equal(first.used(), 3);
});

test('II7-013-R01: excluding a companion resolves a saved formation conflict without changing the resident guard', () => {
  const event = dwarfGuard();
  const known = L.population.known(event.generation);
  known.roles.push({ key: 'guide', label: 'Проводник', creatureId: 'human', count: 1 });
  L.population.refresh(known);
  const first = rolls(2, 2, 1);
  const site = L.fromEncounter(event, { ...dwarfSite, partyPopulation: known, rng: first });
  L.finish(site, { populationMembership: 1 }, first);
  assert.equal(L.finish(site, { 'resident:guide': 1 }, first).status, 'conflict');
  const reopened = L.deserialize(L.serialize(site));
  const revised = rolls();
  const result = L.finish(reopened, { 'resident:guide': 0 }, revised);
  assert.equal(result.status, 'needs-decision');
  assert.equal(reopened.populationScope, 'complete');
  assert.equal(result.population.byRole.guide, undefined);
  assertKnown(L.population.known(event.generation), result.population);
  assert.deepEqual(plain(reopened.guardDetails.map(guard => guard.rankAndFile)), [5, 10]);
  assert.equal(revised.used(), 0);
  assert.deepEqual(plain(reopened.rolls), plain(first.log()));
});

function assignPersonalTreasure(event, roleKey) {
  const hoard = L.treasure.fromCounts({ gold: 3, other: 1 });
  hoard.items.other.push({ kind: 'thing', campaignItemId: 'personal-purse', ownerRoleKey: roleKey,
    campaignDisposition: 'collected', valueBronze: 250 });
  const loot = { status: 'resolved', final: true, entries: [{ id: 'personal-property', category: 'individual', roleKey, hoard }],
    changes: [{ id: 'collection-1', itemId: 'personal-purse', status: 'collected', destination: 'Персонаж' }] };
  event.treasure = { status: 'prepared', treasure: loot, rng: false };
  return loot;
}

test('II7-013-R02: an unrelated elf party keeps its property while the castle resolves its own treasury', () => {
  const event = elfHunt();
  const owner = event.generation.parts.find(r => r.category === 'rankAndFile').key;
  const loot = assignPersonalTreasure(event, owner);
  const original = JSON.stringify(event);
  const rng = rolls();
  const lair = L.fromEncounter(event, { rng });
  L.finish(lair, { populationMembership: 0 }, rng);
  const reopened = L.deserialize(L.serialize(lair));
  const result = L.finish(reopened, { castlePopulation: 13 }, rng);
  assert.equal(result.status, 'ready');
  assert.equal(result.population.allTotal, 13);
  assert.equal(result.population.roles.some(r => r.key === owner), false);
  assert.equal(result.treasure.status, 'needs-decision', 'the castle must request its own treasury');
  assert.ok(!result.knownTreasure);
  assert.deepEqual(plain(result.treasure.entries), []);
  assert.equal(P.encounters.prepareTreasure({ ...event, lair: result }, {}, rng).treasure, loot);
  const treasury = rolls(1, 1);
  const completed = L.finish(L.deserialize(L.serialize(result)), { treasuryRolls: 1 }, treasury);
  assert.equal(completed.treasure.status, 'resolved');
  assert.equal(completed.treasure.baseRolls, 1);
  assert.equal(completed.treasure.entries[0].category, 'communal');
  assert.equal(treasury.used(), 2);
  assert.equal(L.finish(completed, { treasuryRolls: 2 }, rng).status, 'locked');
  assert.equal(completed.values.treasuryRolls, 1);
  const repeated = P.encounters.prepareLair({ ...event, lair: completed }, {}, rng);
  assert.deepEqual(plain(repeated.treasure), plain(completed.treasure));
  assert.equal(JSON.stringify(event), original);
  assert.equal(rng.used(), 0);
});

test('II7-013-R02: supplying the same encounter collection explicitly does not make it site property', () => {
  const event = elfHunt();
  const loot = assignPersonalTreasure(event, 'rank');
  const rng = rolls();
  const site = L.start('elf', { encounter: event, treasure: loot }, rng);
  L.finish(site, { populationMembership: 0 }, rng);
  const finished = L.finish(site, { castlePopulation: 13 }, rng);
  assert.equal(finished.treasure.status, 'needs-decision');
  assert.ok(!finished.knownTreasure);
  assert.equal(event.treasure.treasure, loot);
  assert.equal(rng.used(), 0);
});

test('II7-013-R02: property with an identifiable bugbear owner follows its membership', () => {
  for (const resident of [0, 1]) {
    const event = goblinRaid();
    const loot = assignPersonalTreasure(event, 'bugbears');
    const before = JSON.stringify(loot);
    const rng = rolls(2);
    const lair = L.fromEncounter(event, { lairType: 'cave', rng });
    L.finish(lair, { populationMembership: 1 }, rng);
    const result = L.finish(lair, { 'resident:bugbears': resident }, rng);
    assert.equal(result.status, 'ready');
    if (resident) assert.deepEqual(plain(result.treasure), plain(loot));
    else {
      assert.equal(result.treasure.status, 'aggregate');
      assert.ok(!result.knownTreasure);
      assert.ok(!L.serialize(result).includes('personal-purse'));
    }
    assert.equal(JSON.stringify(event.treasure.treasure), before);
    assert.equal(rng.used(), 1);
  }
});

test('II7-013-R02: a separately supplied lair cache has priority over the unrelated party property', () => {
  const event = elfHunt();
  assignPersonalTreasure(event, 'rank');
  const cache = { status: 'resolved', final: true, entries: [{ id: 'known-site-cache', category: 'stored' }] };
  const rng = rolls();
  const lair = L.fromEncounter(event, { treasure: cache, rng });
  L.finish(lair, { populationMembership: 0 }, rng);
  const result = L.finish(lair, { castlePopulation: 13 }, rng);
  assert.equal(result.status, 'ready');
  assert.deepEqual(plain(result.treasure), cache);
  assert.equal(rng.used(), 0);
});

test('II7-013-R02: a V1 archive with a proven older wrong treasure link retains its canonical encounter owner', () => {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
  const campaign = C.create(map);
  const event = elfHunt();
  const originalOwner = event.generation.parts.find(r => r.category === 'rankAndFile').key;
  const troll = F.encounter(P).state;
  const loot = F.treasure(P, C, campaign, troll);
  loot.data.entries[0].roleKey = originalOwner;
  loot.data.entries[0].hoard.items.other[0].ownerRoleKey = originalOwner;
  event.treasure = troll.treasure;
  const site = L.fromEncounter(event, { rng: rolls() });
  L.finish(site, { populationMembership: 0 }, rolls());
  L.finish(site, { castlePopulation: 13 }, rolls());
  // Exact deprecated link and fields produced by the baseline's Campaign UI.
  delete site.treasureOrigin;
  site.encounterLinked = true;
  site.treasure = site.knownTreasure = loot.data;
  const residents = C.entity(campaign, 'group', site.population);
  const e = C.entity(campaign, 'encounter', event, { treasureId: loot.id });
  const l = C.entity(campaign, 'lair', site, { view: site, encounterId: e.id, groupId: residents.id, treasureId: loot.id });
  event.lair = site;
  e.lairId = l.id;
  const original = JSON.stringify([loot.data, campaign.artifacts]);
  const restored = C.decode(C.encode(campaign));
  const restoredLair = C.find(restored, l.id);
  assert.ok(!restoredLair.treasureId);
  assert.ok(!restoredLair.data.knownTreasure);
  assert.equal(restoredLair.data.population.allTotal, 13);
  assert.equal(C.find(restored, e.id).treasureId, loot.id);
  assert.equal(JSON.stringify([C.find(restored, loot.id).data, restored.artifacts]), original);
  assert.deepEqual(plain(C.decode(C.encode(restored))), plain(restored));

  // The encounter may instead have opened a treasure collection already stored at this lair.
  event.treasure.status = 'from-lair';
  const shared = C.decode(C.encode(campaign));
  assert.equal(C.find(shared, l.id).treasureId, loot.id);
  assert.equal(C.find(shared, l.id).data.treasure, C.find(shared, loot.id).data);
});

test('II7-013-R03: a deferred elf castle conflict permits revising membership after reopening', () => {
  const event = elfHunt();
  const source = JSON.stringify(event);
  const rng = rolls();
  const lair = L.fromEncounter(event, { rng });
  const party = JSON.stringify(lair.population);
  assert.equal(L.finish(lair, { populationMembership: 1 }, rng).status, 'needs-decision');
  const conflict = L.finish(lair, { castlePopulation: 4 }, rng);
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.conflicts[0].roleKey, 'hunting-mage');
  assert.deepEqual(plain([conflict.conflicts[0].count, conflict.conflicts[0].available]), [1, 0]);
  assert.ok(conflict.missing.some(d => d.id === 'populationMembership'));
  assert.ok(conflict.missing.some(d => d.id === 'castlePopulation'));
  assert.equal(JSON.stringify(lair.population), party);
  assert.deepEqual(plain(lair.popInfo.scopeConflicts), plain(conflict.conflicts));
  assert.equal(rng.used(), 0);
  const membershipOnly = L.deserialize(L.serialize(lair));
  const revisedOnly = L.finish(membershipOnly, { populationMembership: 0 }, rolls());
  assert.equal(revisedOnly.status, 'ready');
  assert.equal(revisedOnly.population.allTotal, 4, 'the attempted count is retained when only membership is revised');
  const archived = L.deserialize(L.serialize(lair));
  assert.equal(archived.populationScope, 'partial');
  assert.deepEqual(plain(archived.popInfo.scopeConflicts), plain(conflict.conflicts));
  const finished = L.finish(archived, { populationMembership: 0, castlePopulation: 4 }, rolls());
  assert.equal(finished.status, 'ready');
  assert.equal(finished.populationScope, 'complete');
  assert.equal(finished.population.allTotal, 4);
  assert.equal(finished.population.roles.length, 1);
  assert.equal(finished.separateParty, true);
  assert.deepEqual(plain(finished.rolls), plain(lair.rolls));
  assert.equal(JSON.stringify(event), source);
  assert.equal(finished.popInfo.scopeConflicts, undefined);
  assert.equal(finished.popInfo.excludedParty, undefined);
  assert.equal(finished.popInfo.reconcile, undefined);
});

test('II7-013-R03: a deferred elf conflict accepts a corrected population count without changing membership', () => {
  const event = elfHunt();
  const source = JSON.stringify(event);
  const rng = rolls();
  const lair = L.fromEncounter(event, { rng });
  L.finish(lair, { populationMembership: 1 }, rng);
  const conflict = L.finish(lair, { castlePopulation: 4 }, rng);
  assert.equal(conflict.status, 'conflict');
  const reopened = L.deserialize(L.serialize(lair));
  const finished = L.finish(reopened, { castlePopulation: 13 }, rolls());
  assert.equal(finished.status, 'ready');
  assert.equal(finished.populationScope, 'complete');
  assert.equal(finished.population.total, 13);
  assert.equal(finished.values.populationMembership, 1);
  assert.equal(finished.values.castlePopulation, 13);
  assertKnown(L.population.known(event.generation), finished.population);
  assert.equal(finished.popInfo.scopeConflicts, undefined);
  assert.equal(JSON.stringify(event), source);
  assert.equal(rng.used(), 0);
});

test('II7-013-R03: Campaign V1 reopening retains deferred conflict evidence and decisions', () => {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
  let campaign = C.create(map);
  const event = elfHunt();
  const rng = rolls();
  const lair = L.fromEncounter(event, { rng });
  L.finish(lair, { populationMembership: 1 }, rng);
  const conflict = L.finish(lair, { castlePopulation: 4 }, rng);
  assert.equal(conflict.status, 'conflict');
  const group = C.entity(campaign, 'group', lair.population);
  const lairEntry = C.entity(campaign, 'lair', lair, { groupId: group.id });
  campaign = C.decode(C.encode(campaign));
  const restored = C.find(campaign, lairEntry.id).data;
  assert.equal(restored.popInfo.scopeConflicts[0].roleKey, 'hunting-mage');
  assert.ok(restored.popInfo.populationDecisionIds.includes('castlePopulation'));
  assert.ok(restored.decisions.some(d => d.id === 'populationMembership'));
  assert.ok(restored.decisions.some(d => d.id === 'castlePopulation'));
  const reConflict = L.finish(restored, {}, rolls());
  assert.equal(reConflict.status, 'conflict');
  assert.ok(reConflict.missing.some(d => d.id === 'populationMembership'));
  assert.ok(reConflict.missing.some(d => d.id === 'castlePopulation'));
  const finished = L.finish(restored, { populationMembership: 0, castlePopulation: 4 }, rolls());
  assert.equal(finished.status, 'ready');
  assert.equal(finished.population.allTotal, 4);
  assert.equal(finished.popInfo.scopeConflicts, undefined);
  assert.equal(rng.used(), 0);
});

test('II7-013-R03: a deferred troll conflict preserves completed rolls and revises membership without rerolling', () => {
  const { state: event } = F.encounter(P, true);
  const source = JSON.stringify(event);
  const party = L.population.known(event.generation);
  const rng = rolls(4, 3);
  const site = L.fromEncounter(event, { ...dwarfSite, mainLords: 1, kind: 'small-raid', partyPopulation: party, rng });
  L.finish(site, { populationMembership: 1 }, rng);
  const pending = L.finish(site, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  assert.equal(pending.status, 'needs-decision');
  assert.deepEqual(plain(site.rolls.map(r => r.face)), [4, 3]);
  assert.equal(rng.used(), 2);
  const completed = JSON.stringify(site.rolls);
  const conflict = L.finish(site, { rankPerLord: 1, mainTrolls: 21 }, rng);
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.conflicts[0].roleKey, 'trolls');
  assert.deepEqual(plain([conflict.conflicts[0].count, conflict.conflicts[0].available]), [20, 3]);
  assert.ok(conflict.missing.some(d => d.id === 'populationMembership'));
  assert.ok(conflict.missing.some(d => d.id === 'rankPerLord'));
  assert.equal(JSON.stringify(site.rolls), completed);
  assert.equal(rng.used(), 2);
  const archived = L.deserialize(L.serialize(site));
  assert.equal(JSON.stringify(archived.rolls), completed);
  assert.equal(archived.popInfo.scopeConflicts[0].roleKey, 'trolls');
  const retry = armyRolls();
  const finished = L.finish(archived, { populationMembership: 0, rankPerLord: 8, mainTrolls: 21 }, retry);
  assert.equal(finished.status, 'ready');
  assert.equal(finished.populationScope, 'complete');
  assert.ok(!retry.log().some(r => /набега|троллей в логове|огров в логове|Заклинателя/.test(r.purpose)),
    'resolving the deferred conflict must not reroll completed population dice');
  assert.equal(JSON.stringify(finished.rolls), completed);
  assert.ok(!finished.population.roles.some(r => r.key === 'allied-spellcaster'));
  assert.equal(JSON.stringify(event), source);
});

test('II7-013-R03: reconsidered membership restores an excluded accompanying role and its ledger facts', () => {
  const { state: event } = F.encounter(P, true);
  const party = L.population.allocate(L.population.known(event.generation), [
    { id: 'hunt-post', roleKey: 'trolls', count: 5 }
  ]).population;
  party.absent.push({ id: 'away-trolls', roleKey: 'trolls', count: 2, reason: 'Разведка' });
  party.casualties = [{ id: 'lost-ally', roleKey: 'allied-spellcaster', count: 1 }];
  L.population.refresh(party);
  const source = JSON.stringify([event, party]);
  const rng = rolls(4, 3);
  const site = L.fromEncounter(event, { ...dwarfSite, mainLords: 1, kind: 'small-raid', partyPopulation: party, rng });
  L.finish(site, { populationMembership: 1 }, rng);
  const pending = L.finish(site, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  assert.equal(pending.status, 'needs-decision');
  assert.equal(site.population.byRole['allied-spellcaster'], undefined);
  const conflict = L.finish(site, { rankPerLord: 1, mainTrolls: 21 }, rng);
  assert.equal(conflict.status, 'conflict');
  assertKnown(party, site.population);
  assert.ok(site.population.roles.some(r => r.key === 'allied-spellcaster'));
  assert.equal(site.separateParty, undefined);
  const archived = L.deserialize(L.serialize(site));
  assertKnown(party, archived.population);
  const retry = armyRolls();
  const finished = L.finish(archived, { populationMembership: 2 }, retry);
  assert.equal(finished.status, 'ready');
  assert.equal(finished.populationScope, 'complete');
  assert.equal(finished.population.allTotal, party.allTotal);
  assertKnown(party, finished.population);
  assert.ok(!retry.log().some(r => /набега|троллей в логове|огров в логове|Заклинателя/.test(r.purpose)));
  assert.deepEqual(plain(finished.rolls), plain(site.rolls));
  assert.ok(!finished.decisions.some(d => d.id === 'rankPerLord' || d.id === 'resident:ogres' || d.id === 'resident:allied-spellcaster'));
  assert.equal(finished.values.rankPerLord, undefined);
  assert.equal(finished.values['resident:ogres'], undefined);
  assert.equal(finished.values['resident:allied-spellcaster'], undefined);
  assert.equal(finished.popInfo.scopeConflicts, undefined);
  assert.equal(finished.popInfo.excludedParty, undefined);
  assert.equal(JSON.stringify([event, party]), source);
});

test('II7-013-R03: revised membership after a deferred conflict separates party property', () => {
  const event = elfHunt();
  const owner = event.generation.parts.find(r => r.category === 'rankAndFile').key;
  const loot = assignPersonalTreasure(event, owner);
  const original = JSON.stringify(event);
  const rng = rolls();
  const site = L.fromEncounter(event, { rng });
  L.finish(site, { populationMembership: 1 }, rng);
  const conflict = L.finish(site, { castlePopulation: 4 }, rng);
  assert.equal(conflict.status, 'conflict');
  const reopened = L.deserialize(L.serialize(site));
  const result = L.finish(reopened, { populationMembership: 0, castlePopulation: 4 }, rolls());
  assert.equal(result.status, 'ready');
  assert.equal(result.population.allTotal, 4);
  assert.equal(result.population.roles.some(r => r.key === owner), false);
  assert.equal(result.separateParty, true);
  assert.equal(result.treasureOrigin, 'lair');
  assert.ok(!result.knownTreasure);
  assert.equal(result.treasure.status, 'needs-decision');
  assert.ok(result.treasure.missing.some(d => d.id === 'treasuryRolls'));
  assert.deepEqual(plain(result.treasure.entries), []);
  assert.equal(P.encounters.prepareTreasure({ ...event, lair: result }, {}, rolls()).treasure, loot);
  assert.equal(JSON.stringify(event), original);
  assert.equal(rng.used(), 0);
});

test('II7-013-R03: a complete population accepted after a deferred conflict remains locked', () => {
  const event = elfHunt();
  const rng = rolls();
  const site = L.fromEncounter(event, { rng });
  L.finish(site, { populationMembership: 1 }, rng);
  assert.equal(L.finish(site, { castlePopulation: 4 }, rng).status, 'conflict');
  const finished = L.finish(L.deserialize(L.serialize(site)), { castlePopulation: 13 }, rolls());
  assert.equal(finished.status, 'ready');
  const accepted = JSON.stringify(finished);
  for (const patch of [{ populationMembership: 0 }, { populationMembership: 2 }, { castlePopulation: 5 }]) {
    const retry = L.deserialize(JSON.stringify(finished));
    const result = L.finish(retry, patch, rolls());
    assert.equal(result.status, 'locked');
    assert.equal(JSON.stringify(retry), accepted);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
