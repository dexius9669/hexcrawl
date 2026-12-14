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

// Extract the production entity-binding/capture functions from psiu316-ui so
// campaign ownership is exercised directly, with only unrelated UI hooks stubbed.
const uiSource = html.match(/<script id="psiu316-ui">([\s\S]*?)<\/script>/)[1];
const ownershipStart = uiSource.indexOf('function record(id)');
const ownershipEnd = uiSource.indexOf('function restoreCurrent()');
assert.ok(ownershipStart >= 0 && ownershipEnd > ownershipStart, 'captureCampaign block not found');
vm.runInContext(
  'var C = PSIUCampaign; var P = PSIU316; var window = globalThis;' +
  'function serializeMapState(){ return campaign.map.data; }' +
  'function normalizeLiveArtifacts(){} function identifyTreasure(){}',
  ctx
);
vm.runInContext(uiSource.slice(ownershipStart, ownershipEnd), ctx);
const changeStart = uiSource.indexOf('function campaignChange(event)');
const changeEnd = uiSource.indexOf('function initCampaign()');
assert.ok(changeStart >= 0 && changeEnd > changeStart, 'campaignChange block not found');
vm.runInContext('function renderCampaign(){}', ctx);
vm.runInContext(uiSource.slice(changeStart, changeEnd), ctx);

function campaignHarness(campaign) {
  const state = {
    encounter: null, encounterMode: null, lair: null, lairView: null, lairOrigin: null,
    dragon: null, travel: null, navigation: null, pursuit: null, detection: null,
    drivenHorses: null, randomDirection: null, withinHex: null, treasure: null,
    treasureBuyers: {}, artifactState: {}, busy: false
  };
  ctx.campaign = campaign;
  ctx.state = state;
  ctx.active = campaign.current;
  function capture() {
    ctx.state = state;
    vm.runInContext('captureCampaign()', ctx);
    return ctx.campaign;
  }
  function reopen() {
    const decoded = C.decode(C.encode(ctx.campaign));
    ctx.campaign = decoded;
    ctx.active = decoded.current;
    state.busy = false;
    Object.keys(state).forEach(key => {
      if (key === 'busy') return;
      state[key] = activeValue(key);
    });
    state.artifactState = C.artifactAdapter(decoded);
    return decoded;
  }
  function activeValue(key) {
    const active = ctx.active;
    if (active[key] === undefined) return key === 'treasureBuyers' || key === 'artifactState' ? {} : null;
    return active[key];
  }
  function reassign(encounterId, groupId) {
    ctx.state = state;
    ctx.active = ctx.campaign.current;
    ctx.__changeEvent = { target: { dataset: { campaignGroup: encounterId }, value: groupId } };
    vm.runInContext('campaignChange(__changeEvent)', ctx);
  }
  function roundTrip() {
    capture();
    return reopen();
  }
  return {
    state,
    capture,
    reopen,
    reassign,
    roundTrip,
    campaign() { return ctx.campaign; }
  };
}

function campaignMap() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
}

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

function setupCapturedTroll(custom = true) {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const { state: event } = F.encounter(P, custom);
  const loot = F.treasure(P, C, campaign, event);
  h.state.encounter = event;
  h.state.encounterMode = 'manual';
  h.capture();
  let stored = h.campaign();
  let e = stored.entities.find(entity => entity.kind === 'encounter');
  const originalGroupId = e.groupId;
  const party = C.find(stored, originalGroupId);
  let pop = L.population.allocate(party.data, [
    { id: 'known-watch', postId: 'known-watch', postLabel: 'Старый пост', roleKey: 'trolls', count: 5 }
  ]).population;
  pop = L.population.markAbsent(pop, [{ roleKey: 'trolls', count: 2, reason: 'Разведка' }]);
  pop.casualties = [{ id: 'known-casualty', roleKey: 'trolls', count: 1 }];
  pop.roles.find(role => role.key === 'trolls').recordedWatch = { post: 'known-watch', active: true };
  L.population.refresh(pop);
  party.data = pop;
  party.saved = true;
  party.location = { mapId: stored.map.id, col: 0, row: 0 };
  e.saved = true;
  e.location = { mapId: stored.map.id, col: 0, row: 1 };
  e.history = C.clone(e.data);
  delete e.history.lair;
  delete e.history.treasure;
  h.roundTrip();
  stored = h.campaign();
  e = C.find(stored, e.id);
  const group = C.find(stored, originalGroupId);
  const rng = rolls(4, 3);
  const lair = L.fromEncounter(h.state.encounter, {
    articleId: 'troll', sideEntrances: [], mainRunes: [], mainLords: 1, kind: 'small-raid',
    partyPopulation: group.data, rng
  });
  h.state.lair = lair;
  h.state.lairView = L.finish(lair, {}, rng);
  h.state.lairOrigin = 'encounter';
  h.state.encounter.lair = lair;
  h.roundTrip();
  stored = h.campaign();
  const lairEntity = C.find(stored, e.lairId);
  lairEntity.saved = true;
  lairEntity.location = { mapId: stored.map.id, col: 2, row: 1 };
  h.roundTrip();
  return {
    h, rng, rngFaces: [4, 3], originalEncounterId: e.id, originalLairId: lairEntity.id,
    originalGroupId, originalTreasureId: loot.id, originalArtifactId: stored.artifacts.instances[0].id,
    expectedGroup: plain(group.data), expectedLoot: plain(loot.data), expectedArtifact: plain(stored.artifacts)
  };
}

test('II7-013-R04: troll conflict reconciliation shares the original encounter group without duplicates', () => {
  const setup = setupCapturedTroll(true);
  const { h, rng, originalEncounterId, originalLairId, originalGroupId, originalTreasureId, originalArtifactId } = setup;
  let campaign = h.campaign();
  let e = C.find(campaign, originalEncounterId);
  let l = C.find(campaign, originalLairId);
  let group = C.find(campaign, originalGroupId);
  assert.equal(l.data.populationScope, 'party');
  assert.equal(l.groupId, undefined);
  assert.equal(l.encounterId, e.id);
  assert.equal(l.data.population, group.data);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 1);
  assert.deepEqual(plain(l.data.rolls), []);
  // Step 3: the party is part of the lair population; resident decisions are still pending.
  let view = L.finish(l.data, { populationMembership: 1 }, rng);
  h.state.lairView = view;
  campaign = h.roundTrip();
  e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  assert.ok(view.missing.some(spec => spec.id === 'resident:allied-spellcaster'));
  // Step 4: exclude the allied spellcaster; partial residents remain separate.
  view = L.finish(l.data, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  h.state.lairView = view;
  campaign = h.roundTrip();
  e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  let encounterGroup = C.find(campaign, e.groupId);
  let lairGroup = C.find(campaign, l.groupId);
  assert.ok(view.missing.some(spec => spec.id === 'rankPerLord'));
  assert.equal(l.data.populationScope, 'partial');
  assert.equal(l.data.population.allTotal, 24);
  assert.equal(encounterGroup.id, originalGroupId);
  assert.equal(encounterGroup.data.allTotal, 25);
  assert.notEqual(l.groupId, originalGroupId);
  assert.equal(lairGroup.data.allTotal, 24);
  assert.equal(lairGroup.data.roles.some(role => role.key === 'allied-spellcaster'), false);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(l.data.rolls.map(roll => roll.face)), setup.rngFaces);
  assert.deepEqual(plain(encounterGroup.data.assigned), setup.expectedGroup.assigned);
  assert.deepEqual(plain(encounterGroup.data.absent), setup.expectedGroup.absent);
  assert.deepEqual(plain(encounterGroup.data.casualties), setup.expectedGroup.casualties);
  // Step 7: the proposed count conflicts; the engine restores the encountered party.
  view = L.finish(l.data, { rankPerLord: 1, mainTrolls: 21 }, armyRolls());
  h.state.lairView = view;
  assert.equal(view.status, 'conflict');
  campaign = h.roundTrip();
  e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  group = C.find(campaign, originalGroupId);
  assert.equal(l.data.populationScope, 'partial');
  assert.equal(l.data.separateParty, undefined);
  assert.ok(l.data.population.roles.some(role => role.key === 'allied-spellcaster'));
  assert.equal(l.data.population.allTotal, 25);
  assert.equal(l.data.popInfo.scopeConflicts[0].roleKey, 'trolls');
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 1,
    'restoration must reconcile the provisional group into the original encounter group');
  assert.equal(l.groupId, originalGroupId);
  assert.equal(l.data.population, group.data);
  assert.deepEqual(plain(l.data.rolls.map(roll => roll.face)), setup.rngFaces);
  // Step 10: the Referee explicitly establishes the whole encountered party as the lair population.
  view = L.finish(l.data, { populationMembership: 2 }, armyRolls());
  h.state.lairView = view;
  assert.equal(view.status, 'ready');
  assert.equal(view.populationScope, 'complete');
  assert.equal(view.separateParty, undefined);
  campaign = h.roundTrip();
  e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  group = C.find(campaign, originalGroupId);
  assert.equal(l.data.status, 'ready');
  assert.equal(l.data.populationScope, 'complete');
  assert.equal(l.data.separateParty, undefined);
  assert.equal(e.groupId, originalGroupId);
  assert.equal(l.groupId, originalGroupId);
  assert.equal(l.data.population, group.data);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 1);
  assert.equal(l.encounterId, e.id);
  assert.equal(e.lairId, l.id);
  assert.deepEqual(plain(l.data.rolls.map(roll => roll.face)), setup.rngFaces);
  assert.equal(l.data.population.allTotal, 25);
  assert.equal(l.data.population.conservation.ok, true);
  for (const role of setup.expectedGroup.roles) {
    const actual = l.data.population.roles.find(role2 => role2.key === role.key);
    assert.deepEqual(plain(actual), role, role.key);
  }
  for (const entry of setup.expectedGroup.assigned) {
    assert.ok(l.data.population.assigned.some(item => item.id === entry.id && JSON.stringify(plain(item)) === JSON.stringify(entry)),
      'existing assignment ' + entry.id);
  }
  for (const entry of setup.expectedGroup.absent) {
    assert.ok(l.data.population.absent.some(item => item.roleKey === entry.roleKey && item.count === entry.count && item.reason === entry.reason),
      'existing absence');
  }
  assert.ok(l.data.population.casualties.some(item => item.id === 'known-casualty'));
  const newAssignments = l.data.population.assigned.filter(item => item.postId && item.postId !== 'known-watch');
  assert.ok(newAssignments.some(item => item.postId === 'troll-main-guard' && item.roleKey === 'trolls' &&
    item.requested === 21 && item.count === 13), 'new legitimate lair assignment survives reconciliation');
  assert.equal(new Set(l.data.population.assigned.map(item => item.id)).size, l.data.population.assigned.length);
  assert.equal(l.data.population.roles.find(role => role.key === 'trolls').recordedWatch.post, 'known-watch');
  assert.deepEqual(plain(l.data.population.meta), plain(setup.expectedGroup.meta));
  assert.equal(e.history.generation.total, 25);
  assert.equal(e.location.col, 0);
  assert.equal(l.location.col, 2);
  assert.equal(e.treasureId, originalTreasureId);
  assert.equal(l.treasureId, originalTreasureId);
  assert.deepEqual(plain(C.find(campaign, originalTreasureId).data), setup.expectedLoot);
  assert.equal(C.find(campaign, originalTreasureId).data.entries[0].hoard.items.other[0].campaignDisposition, 'collected');
  assert.equal(campaign.artifacts.instances[0].id, originalArtifactId);
  assert.deepEqual(plain(campaign.artifacts), setup.expectedArtifact);
  // Mutating the shared canonical population is visible through both owners after reopening.
  const changed = C.changePopulation(l.data, 'trolls', 'arrival', 3);
  h.state.lair = changed;
  h.state.lairView = changed;
  campaign = h.roundTrip();
  e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  group = C.find(campaign, originalGroupId);
  assert.equal(e.groupId, originalGroupId);
  assert.equal(l.groupId, originalGroupId);
  assert.equal(l.data.population, group.data);
  assert.equal(group.data.byRole.trolls, setup.expectedGroup.byRole.trolls + 3);
  assert.equal(l.data.population.allTotal, 28);
  assert.equal(l.data.structure.tunnelLengthM, changed.structure.tunnelLengthM);
  for (let i = 0; i < 3; i++) {
    campaign = h.roundTrip();
    const stored = h.campaign();
    const storedE = C.find(stored, originalEncounterId);
    const storedL = C.find(stored, originalLairId);
    assert.equal(storedE.groupId, originalGroupId);
    assert.equal(storedL.groupId, originalGroupId);
    assert.equal(storedL.data.population, C.find(stored, originalGroupId).data);
    assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 1);
    assert.deepEqual(plain(storedL.data.rolls.map(roll => roll.face)), setup.rngFaces);
  }
});

test('II7-013-R04: a deferred conflict resolved as separate keeps independent populations and references', () => {
  const setup = setupCapturedTroll(true);
  const { h, rng, originalEncounterId, originalLairId, originalGroupId, originalTreasureId } = setup;
  let campaign = h.campaign();
  let l = C.find(campaign, originalLairId);
  L.finish(l.data, { populationMembership: 1 }, rng);
  let view = L.finish(l.data, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  assert.ok(view.missing.some(spec => spec.id === 'rankPerLord'));
  h.state.lairView = view;
  campaign = h.roundTrip();
  l = C.find(campaign, originalLairId);
  view = L.finish(l.data, { rankPerLord: 1, mainTrolls: 21 }, armyRolls());
  assert.equal(view.status, 'conflict');
  h.state.lairView = view;
  campaign = h.roundTrip();
  l = C.find(campaign, originalLairId);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 1);
  view = L.finish(l.data, { populationMembership: 0, rankPerLord: 8, mainTrolls: 21 }, armyRolls());
  assert.equal(view.status, 'ready');
  assert.equal(view.populationScope, 'complete');
  assert.equal(view.separateParty, true);
  h.state.lairView = view;
  campaign = h.roundTrip();
  const e = C.find(campaign, originalEncounterId);
  l = C.find(campaign, originalLairId);
  const encounterGroup = C.find(campaign, originalGroupId);
  const separateGroup = C.find(campaign, l.groupId);
  assert.equal(e.groupId, originalGroupId);
  assert.notEqual(l.groupId, originalGroupId);
  assert.equal(separateGroup.id, l.groupId);
  assert.notEqual(l.data.population, encounterGroup.data);
  assert.equal(l.data.population, separateGroup.data);
  assert.equal(encounterGroup.data.allTotal, 25);
  assert.equal(encounterGroup.data.roles.some(role => role.key === 'allied-spellcaster'), true);
  assert.equal(l.data.population.roles.some(role => role.key === 'allied-spellcaster'), false);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.equal(l.encounterId, e.id);
  assert.equal(e.lairId, l.id);
  assert.equal(e.treasureId, originalTreasureId);
  assert.notEqual(l.treasureId, originalTreasureId);
  assert.deepEqual(plain(C.find(campaign, originalTreasureId).data), setup.expectedLoot);
  assert.equal(l.data.population.allTotal, view.population.allTotal);
  assert.deepEqual(plain(l.data.rolls.map(roll => roll.face)), setup.rngFaces);
  for (let i = 0; i < 3; i++) {
    campaign = h.roundTrip();
    const stored = h.campaign();
    const storedL = C.find(stored, originalLairId);
    assert.equal(storedL.groupId, l.groupId);
    assert.equal(storedL.data.population, C.find(stored, l.groupId).data);
    assert.equal(C.find(stored, originalGroupId).data.allTotal, 25);
    assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);
  }
});

test('II7-013-R04: a genuinely unrelated known group is not merged even with identical roles and totals', () => {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const { state: event } = F.encounter(P, true);
  h.state.encounter = event;
  h.state.encounterMode = 'manual';
  h.capture();
  let stored = h.campaign();
  const e = stored.entities.find(entity => entity.kind === 'encounter');
  const originalGroupId = e.groupId;
  const party = C.find(stored, originalGroupId);
  const sameRoles = plain(party.data);
  const lairState = L.create('troll', {
    population: sameRoles, mode: 'visit', sideEntrances: [], mainRunes: [], mainLords: 1,
    decisions: { mainTrolls: 21 }
  }, armyRolls());
  assert.equal(lairState.status, 'ready');
  assert.equal(lairState.population.allTotal, 25);
  assert.equal(lairState.partyRoleKeys, undefined);
  const expectedUnrelated = plain(lairState.population);
  const unrelated = C.entity(stored, 'group', L.population.known(sameRoles), { saved: true });
  const lairEntity = C.entity(stored, 'lair', lairState, { groupId: unrelated.id, saved: true });
  party.atLairId = lairEntity.id;
  h.state.lair = lairEntity.data;
  h.state.lairView = lairEntity.data;
  h.state.lairOrigin = 'encounter';
  ctx.active = stored.current;
  ctx.active.lairId = lairEntity.id;
  stored = h.roundTrip();
  const restoredE = C.find(stored, e.id);
  const restoredLair = C.find(stored, lairEntity.id);
  const restoredParty = C.find(stored, originalGroupId);
  const restoredUnrelated = C.find(stored, unrelated.id);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.equal(restoredE.groupId, originalGroupId);
  assert.equal(restoredLair.groupId, unrelated.id);
  assert.notEqual(restoredLair.groupId, originalGroupId);
  assert.equal(restoredLair.data.population, restoredUnrelated.data);
  assert.notEqual(restoredLair.data.population, restoredParty.data);
  assert.deepEqual(plain(restoredParty.data), sameRoles);
  assert.deepEqual(plain(restoredUnrelated.data), expectedUnrelated);
});

function sevenInhabitants() {
  return L.population.known([
    { key: 'travelers', label: 'Путники', count: 7, creatureId: 'human', category: 'rankAndFile' }
  ]);
}

function addUnrelatedSeven(campaign) {
  return C.entity(campaign, 'group', sevenInhabitants(), {
    name: 'Отряд Б', articleId: 'human', saved: true,
    location: { mapId: campaign.map.id, col: 1, row: 1 }
  });
}

function completeTrollMembershipTwo(setup) {
  const { h, originalLairId } = setup;
  const campaign = h.campaign();
  const l = C.find(campaign, originalLairId);
  const view = L.finish(l.data, { populationMembership: 2, mainTrolls: 21 }, armyRolls());
  assert.equal(view.status, 'ready');
  h.state.lairView = view;
  return h.roundTrip();
}

test('II7-013-R05: compatible reassignment before any lair keeps both canonical groups', () => {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const { state: event } = F.encounter(P, true);
  h.state.encounter = event;
  h.state.encounterMode = 'manual';
  h.capture();
  let stored = h.campaign();
  const encounter = stored.entities.find(entity => entity.kind === 'encounter');
  const originalId = encounter.groupId;
  const original = plain(C.find(stored, originalId).data);
  const unrelated = addUnrelatedSeven(stored);
  const unrelatedData = plain(unrelated.data);
  stored = h.roundTrip();
  h.reassign(encounter.id, unrelated.id);
  stored = h.roundTrip();
  const restoredE = C.find(stored, encounter.id);
  assert.equal(restoredE.groupId, unrelated.id);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(stored, originalId).data), original);
  assert.deepEqual(plain(C.find(stored, unrelated.id).data), unrelatedData);
  C.validate(stored);
});

test('II7-013-R05: R05 accepted shared population rejects reassignment to unrelated seven-member group', () => {
  const setup = setupCapturedTroll(true);
  const { h, originalEncounterId, originalLairId, originalGroupId, originalTreasureId, originalArtifactId } = setup;
  let campaign = completeTrollMembershipTwo(setup);
  assert.equal(C.find(campaign, originalLairId).groupId, originalGroupId);
  let encounter = C.find(campaign, originalEncounterId);
  const unrelated = addUnrelatedSeven(campaign);
  const unrelatedData = plain(unrelated.data);
  const originalData = plain(C.find(campaign, originalGroupId).data);
  const treasureData = plain(C.find(campaign, originalTreasureId).data);
  const artifactData = plain(campaign.artifacts);
  campaign = h.roundTrip();
  assert.throws(() => h.reassign(encounter.id, unrelated.id), /Нельзя|связ|насел/);
  campaign = h.campaign();
  let lair = C.find(campaign, originalLairId);
  encounter = C.find(campaign, originalEncounterId);
  assert.equal(encounter.groupId, originalGroupId);
  assert.equal(lair.groupId, originalGroupId);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(campaign, originalGroupId).data), originalData);
  assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);
  assert.equal(C.find(campaign, originalTreasureId).id, originalTreasureId);
  assert.deepEqual(plain(C.find(campaign, originalTreasureId).data), treasureData);
  assert.deepEqual(plain(campaign.artifacts), artifactData);
  assert.equal(campaign.artifacts.instances[0].id, originalArtifactId);
  for (let i = 0; i < 3; i++) {
    campaign = h.roundTrip();
    lair = C.find(campaign, originalLairId);
    encounter = C.find(campaign, originalEncounterId);
    assert.equal(lair.groupId, originalGroupId);
    assert.equal(encounter.groupId, originalGroupId);
    assert.equal(lair.data.population, C.find(campaign, originalGroupId).data);
    assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
    assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);
    C.validate(campaign);
  }
});

test('II7-013-R05: capture never merges or deletes shared group after a direct stale association', () => {
  const setup = setupCapturedTroll(true);
  const { h, originalEncounterId, originalLairId, originalGroupId } = setup;
  let campaign = completeTrollMembershipTwo(setup);
  const unrelated = addUnrelatedSeven(campaign);
  const unrelatedData = plain(unrelated.data);
  campaign = h.roundTrip();
  const encounter = C.find(campaign, originalEncounterId);
  const lair = C.find(campaign, originalLairId);
  const originalData = plain(C.find(campaign, originalGroupId).data);
  encounter.groupId = unrelated.id;
  campaign = h.roundTrip();
  assert.equal(C.find(campaign, originalLairId).groupId, originalGroupId);
  assert.equal(C.find(campaign, originalEncounterId).groupId, unrelated.id);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(campaign, originalGroupId).data), originalData);
  assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);
  assert.equal(C.find(campaign, originalLairId).data.population, C.find(campaign, originalGroupId).data);
  C.validate(campaign);
});

test('II7-013-R05: reassignment while lair is pending or provisional is rejected without losing groups', () => {
  const pending = setupCapturedTroll(true);
  let campaign = pending.h.campaign();
  let unrelated = addUnrelatedSeven(campaign);
  let unrelatedData = plain(unrelated.data);
  campaign = pending.h.roundTrip();
  let encounter = C.find(campaign, pending.originalEncounterId);
  let lair = C.find(campaign, pending.originalLairId);
  assert.equal(lair.data.populationScope, 'party');
  assert.equal(lair.groupId, undefined);
  const pendingA = plain(C.find(campaign, pending.originalGroupId).data);
  assert.throws(() => pending.h.reassign(encounter.id, unrelated.id), /Нельзя|связ|насел/);
  campaign = pending.h.roundTrip();
  encounter = C.find(campaign, pending.originalEncounterId);
  lair = C.find(campaign, pending.originalLairId);
  assert.equal(encounter.groupId, pending.originalGroupId);
  assert.equal(lair.groupId, undefined);
  assert.equal(lair.data.population, C.find(campaign, pending.originalGroupId).data);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(campaign, pending.originalGroupId).data), pendingA);
  assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);

  const partial = setupCapturedTroll(true);
  campaign = partial.h.campaign();
  lair = C.find(campaign, partial.originalLairId);
  let view = L.finish(lair.data, { populationMembership: 1 }, partial.rng);
  view = L.finish(lair.data, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, partial.rng);
  partial.h.state.lairView = view;
  campaign = partial.h.roundTrip();
  lair = C.find(campaign, partial.originalLairId);
  const provisionalId = lair.groupId;
  assert.notEqual(provisionalId, partial.originalGroupId);
  unrelated = addUnrelatedSeven(campaign);
  unrelatedData = plain(unrelated.data);
  campaign = partial.h.roundTrip();
  const aData = plain(C.find(campaign, partial.originalGroupId).data);
  const pData = plain(C.find(campaign, provisionalId).data);
  assert.throws(() => partial.h.reassign(C.find(campaign, partial.originalEncounterId).id, unrelated.id),
    /Нельзя|связ|насел/);
  campaign = partial.h.roundTrip();
  encounter = C.find(campaign, partial.originalEncounterId);
  lair = C.find(campaign, partial.originalLairId);
  assert.equal(encounter.groupId, partial.originalGroupId);
  assert.equal(lair.groupId, provisionalId);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 3);
  assert.deepEqual(plain(C.find(campaign, partial.originalGroupId).data), aData);
  assert.deepEqual(plain(C.find(campaign, provisionalId).data), pData);
  assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);
  C.validate(campaign);
});

test('II7-013-R05: reassignment during a deferred conflict is rejected and preserves evidence', () => {
  const setup = setupCapturedTroll(true);
  const { h, rng, originalEncounterId, originalLairId, originalGroupId } = setup;
  let campaign = h.campaign();
  let l = C.find(campaign, originalLairId);
  L.finish(l.data, { populationMembership: 1 }, rng);
  let view = L.finish(l.data, { 'resident:ogres': 1, 'resident:allied-spellcaster': 0 }, rng);
  assert.ok(view.missing.some(spec => spec.id === 'rankPerLord'));
  h.state.lairView = view;
  campaign = h.roundTrip();
  l = C.find(campaign, originalLairId);
  view = L.finish(l.data, { rankPerLord: 1, mainTrolls: 21 }, armyRolls());
  assert.equal(view.status, 'conflict');
  h.state.lairView = view;
  campaign = h.roundTrip();
  const unrelated = addUnrelatedSeven(campaign);
  const unrelatedData = plain(unrelated.data);
  campaign = h.roundTrip();
  const aData = plain(C.find(campaign, originalGroupId).data);
  const conflictBefore = plain(C.find(campaign, originalLairId).data.popInfo.scopeConflicts);
  const rollsBefore = plain(C.find(campaign, originalLairId).data.rolls);
  assert.throws(() => h.reassign(originalEncounterId, unrelated.id), /Нельзя|связ|насел/);
  campaign = h.roundTrip();
  l = C.find(campaign, originalLairId);
  assert.equal(C.find(campaign, originalEncounterId).groupId, originalGroupId);
  assert.equal(l.groupId, originalGroupId);
  assert.equal(campaign.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(campaign, originalGroupId).data), aData);
  assert.deepEqual(plain(C.find(campaign, unrelated.id).data), unrelatedData);
  assert.deepEqual(plain(l.data.popInfo.scopeConflicts), conflictBefore);
  assert.deepEqual(plain(l.data.rolls), rollsBefore);
  C.validate(campaign);
});

test('II7-013-R05: immediate goblin conflict resolves into independent residents without overwriting the party', () => {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const event = goblinRaid();
  h.state.encounter = event;
  h.state.encounterMode = 'manual';
  h.capture();
  let stored = h.campaign();
  const eRecord = stored.entities.find(entity => entity.kind === 'encounter');
  const partyId = eRecord.groupId;
  const partyData = plain(C.find(stored, partyId).data);
  const rng = rolls(1);
  const site = L.fromEncounter(event, { lairType: 'cave', partyPopulation: C.find(stored, partyId).data, rng });
  L.finish(site, { populationMembership: 1 }, rng);
  const conflict = L.finish(site, { 'resident:bugbears': 1 }, rng);
  assert.equal(conflict.status, 'conflict');
  h.state.lair = site;
  h.state.lairView = conflict;
  h.state.lairOrigin = 'encounter';
  h.state.encounter.lair = site;
  stored = h.roundTrip();
  let l = stored.entities.find(entity => entity.kind === 'lair');
  assert.equal(l.groupId, partyId);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 1);
  const finished = L.finish(l.data, { populationMembership: 0 }, rolls());
  assert.equal(finished.status, 'ready');
  assert.equal(finished.separateParty, true);
  h.state.lairView = finished;
  stored = h.roundTrip();
  l = stored.entities.find(entity => entity.kind === 'lair');
  assert.notEqual(l.groupId, partyId);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);
  assert.deepEqual(plain(C.find(stored, partyId).data), partyData);
  assert.equal(l.data.population, C.find(stored, l.groupId).data);
  assert.equal(C.find(stored, eRecord.id).groupId, partyId);
  assert.equal(l.data.rolls.length, 1);
  C.validate(stored);
});

test('II7-013-R05: ambiguous legacy ownership stays intact without provenance', () => {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const { state: event } = F.encounter(P, true);
  const party = L.population.known(event.generation);
  const groupA = C.entity(campaign, 'group', party, { saved: true, articleId: 'troll' });
  const groupB = addUnrelatedSeven(campaign);
  const bData = plain(groupB.data);
  const lairState = L.fromEncounter(event, {
    articleId: 'troll', sideEntrances: [], mainRunes: [], mainLords: 1, kind: 'small-raid',
    partyPopulation: groupA.data, rng: rolls(4, 3)
  });
  const encounter = C.entity(campaign, 'encounter', event, {
    groupId: groupB.id, saved: true, history: plain(event)
  });
  delete encounter.history.lair;
  delete encounter.history.treasure;
  const lair = C.entity(campaign, 'lair', lairState, {
    groupId: groupA.id, encounterId: encounter.id, saved: true
  });
  encounter.lairId = lair.id;
  event.lair = lairState;
  campaign.current = {
    encounterId: encounter.id, encounter: event, encounterMode: 'manual',
    lairId: lair.id, lair: lairState, lairView: lairState, lairOrigin: 'encounter',
    treasureBuyers: {}
  };
  h.state.encounter = event;
  h.state.encounterMode = 'manual';
  h.state.lair = lairState;
  h.state.lairView = lairState;
  h.state.lairOrigin = 'encounter';
  let stored = h.roundTrip();
  stored = h.roundTrip();
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);
  const storedE = C.find(stored, encounter.id);
  const storedL = C.find(stored, lair.id);
  assert.equal(storedE.groupId, groupB.id);
  assert.equal(storedL.groupId, groupA.id);
  assert.notEqual(storedL.groupId, groupB.id);
  assert.equal(storedL.data.population, C.find(stored, groupA.id).data);
  assert.equal(C.find(stored, groupA.id).data.allTotal, 25);
  assert.deepEqual(plain(C.find(stored, groupB.id).data), bData);
  C.validate(stored);

  // A legacy lair with no group reference must not adopt another party group
  // solely because of matching roles, counts, partyRoleKeys, or association.
  const second = C.create(campaignMap());
  const h2 = campaignHarness(second);
  const { state: event2 } = F.encounter(P, true);
  const party2 = L.population.known(event2.generation);
  const groupC = C.entity(second, 'group', party2, { saved: true, articleId: 'troll' });
  const groupD = addUnrelatedSeven(second);
  const dData = plain(groupD.data);
  const lair2 = L.fromEncounter(event2, {
    articleId: 'troll', sideEntrances: [], mainRunes: [], mainLords: 1, kind: 'small-raid',
    partyPopulation: party2, rng: rolls(4, 3)
  });
  const encounter2 = C.entity(second, 'encounter', event2, { groupId: groupD.id, saved: true });
  encounter2.history = plain(event2);
  delete encounter2.history.lair;
  delete encounter2.history.treasure;
  const lairEntity2 = C.entity(second, 'lair', lair2, { encounterId: encounter2.id, saved: true });
  encounter2.lairId = lairEntity2.id;
  second.current = {
    encounterId: encounter2.id, encounter: event2, encounterMode: 'manual',
    lairId: lairEntity2.id, lair: lair2, lairView: lair2, lairOrigin: 'encounter',
    treasureBuyers: {}
  };
  h2.state.encounter = event2;
  h2.state.encounterMode = 'manual';
  h2.state.lair = lair2;
  h2.state.lairView = lair2;
  h2.state.lairOrigin = 'encounter';
  let stored2 = h2.roundTrip();
  stored2 = h2.roundTrip();
  assert.equal(C.find(stored2, groupC.id).data.allTotal, 25);
  assert.deepEqual(plain(C.find(stored2, groupD.id).data), dData);
  assert.equal(C.find(stored2, encounter2.id).groupId, groupD.id);
  assert.notEqual(C.find(stored2, lairEntity2.id).groupId, groupC.id);
  assert.notEqual(C.find(stored2, lairEntity2.id).groupId, groupD.id);
  assert.equal(C.find(stored2, lairEntity2.id).data.population.allTotal, 25);
  C.validate(stored2);
});

test('II7-013-R05: opening one independent lair through a second generated encounter keeps both parties independent', () => {
  const campaign = C.create(campaignMap());
  const h = campaignHarness(campaign);
  const { state: first } = F.encounter(P, true);
  h.state.encounter = first;
  h.state.encounterMode = 'manual';
  h.capture();
  let stored = h.campaign();
  const firstE = stored.entities.find(entity => entity.kind === 'encounter');
  const firstGroupId = firstE.groupId;
  const firstData = plain(C.find(stored, firstGroupId).data);
  const residents = L.population.known([
    { key: 'resident-trolls', label: 'Тролли-обитатели', count: 7, creatureId: 'troll', category: 'rankAndFile' }
  ]);
  const lairState = L.create('troll', {
    population: residents, mode: 'visit', sideEntrances: [], mainRunes: [], mainLords: 1,
    decisions: { mainTrolls: 21 }
  }, armyRolls());
  assert.equal(lairState.status, 'ready');
  const residentGroup = C.entity(stored, 'group', lairState.population, { saved: true, articleId: 'troll' });
  const residentData = plain(residentGroup.data);
  const lair = C.entity(stored, 'lair', lairState, { groupId: residentGroup.id, saved: true });
  stored.current.lairId = lair.id;
  stored.current.lair = lairState;
  stored.current.lairView = lairState;
  stored.current.lairOrigin = 'encounter';
  h.state.lair = lairState;
  h.state.lairView = lairState;
  h.state.lairOrigin = 'encounter';
  h.state.encounter.lair = lairState;
  firstE.lairId = lair.id;
  stored = h.roundTrip();
  assert.equal(C.find(stored, firstE.id).groupId, firstGroupId);
  assert.equal(C.find(stored, lair.id).groupId, residentGroup.id);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 2);

  const secondEvent = elfHunt();
  h.state.encounter = secondEvent;
  h.state.encounterMode = 'manual';
  h.state.lair = C.find(stored, lair.id).data;
  h.state.lairView = C.find(stored, lair.id).view || C.find(stored, lair.id).data;
  h.state.lairOrigin = 'encounter';
  const active = stored.current;
  active.encounterId = null;
  active.lairId = lair.id;
  active.lair = C.find(stored, lair.id).data;
  active.lairView = h.state.lairView;
  stored = h.roundTrip();
  const encounters = stored.entities.filter(entity => entity.kind === 'encounter');
  assert.equal(encounters.length, 2);
  const secondE = encounters.find(entity => entity.id !== firstE.id);
  assert.ok(secondE);
  assert.equal(secondE.lairId, lair.id);
  assert.notEqual(secondE.groupId, firstGroupId);
  assert.notEqual(secondE.groupId, residentGroup.id);
  assert.equal(C.find(stored, lair.id).groupId, residentGroup.id);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 3);
  assert.deepEqual(plain(C.find(stored, firstGroupId).data), firstData);
  assert.deepEqual(plain(C.find(stored, residentGroup.id).data), residentData);
  assert.equal(C.find(stored, secondE.groupId).data.allTotal, 5);
  stored = h.roundTrip();
  assert.equal(C.find(stored, lair.id).groupId, residentGroup.id);
  assert.equal(C.find(stored, secondE.groupId).groupId, undefined);
  assert.equal(stored.entities.filter(entity => entity.kind === 'group').length, 3);
  C.validate(stored);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
