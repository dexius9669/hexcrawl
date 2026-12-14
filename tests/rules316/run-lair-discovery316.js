#!/usr/bin/env node
// II7-043/II7-044: encounter lair discovery and consistent location context.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('node:crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign']) {
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
}
const P = ctx.PSIU316;
const E = P.encounters;
const L = P.lairs;
const C = ctx.PSIUCampaign;
const plain = value => JSON.parse(JSON.stringify(value));
const rolls = (...faces) => P.createRollSource(faces);
vm.runInContext('Math.random = () => { throw new Error("Unexpected RNG"); };', ctx);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); }
}
function manual(articleId, options, rng) {
  return E.run(Object.assign({ mode: 'manual', articleId, skipActivity: true }, options || {}), rng);
}
function campaignMap() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8')).map.data;
}

test('II7-043: goblin discovery roll 1 places the encounter in a lair with k6×30 roster', () => {
  const r = rolls(1, 1);
  const state = manual('goblin', {}, r);
  assert.equal(state.status, 'completed');
  assert.equal(state.location, 'lair');
  assert.equal(state.discovery.status, 'in-lair');
  assert.equal(state.discovery.roll, 1);
  assert.equal(state.generation.party.kind, 'lair');
  assert.equal(state.generation.total, 45);
  assert.deepEqual(plain(state.generation.parts.map(p => [p.key, p.count, p.armor])), [
    ['unarmored', 24, 'none'],
    ['armored', 6, 'leather'],
    ['bugbears', 15, null],
    ['king', 1, null]
  ]);
  assert.equal(state.generation.parts.find(p => p.key === 'king').includedInTotal, false);
  assert.equal(r.used(), 2);
  assert.equal(state.rolls[0].face, 1);
  assert.equal(state.rolls[0].purpose, 'к6 логова');
});

test('II7-043: goblin discovery roll 3 stays outside and uses 5d6 encounter roster', () => {
  const r = rolls(3, 2, 3, 4, 5, 6, 1, 1);
  const state = manual('goblin', {}, r);
  assert.equal(state.status, 'completed');
  assert.equal(state.location, 'outside');
  assert.equal(state.discovery.status, 'outside');
  assert.equal(state.discovery.roll, 3);
  assert.equal(state.generation.party.kind, 'outside');
  assert.equal(state.generation.total, 20);
  assert.deepEqual(plain(state.generation.parts.map(p => [p.key, p.count])), [['unarmored', 20], ['bugbears', 0]]);
  assert.equal(state.generation.parts.some(p => p.key === 'king'), false);
  assert.equal(r.used(), 8);
  assert.equal(state.rolls[0].purpose, 'к6 логова');
});

test('II7-044: explicit location wins without a discovery roll for legacy location forms', () => {
  for (const options of [
    { location: 'lair' },
    { inLair: true },
    { context: { lair: true } }
  ]) {
    const r = rolls();
    const state = manual('goblin', Object.assign({ total: 90 }, options), r);
    assert.equal(state.status, 'completed');
    assert.equal(state.location, 'lair');
    assert.equal(state.discovery.status, 'established');
    assert.equal(state.discovery.rng, false);
    assert.equal(state.generation.party.kind, 'lair');
    assert.equal(state.generation.total, 105);
    assert.equal(r.used(), 0);
  }
  const r = rolls();
  const outside = manual('goblin', { location: 'outside', total: 30, fae: { bugbearCheck: 'fail' } }, r);
  assert.equal(outside.location, 'outside');
  assert.equal(outside.generation.party.kind, 'outside');
  assert.equal(outside.generation.total, 30);
  assert.equal(outside.discovery.status, 'established');
  assert.equal(r.used(), 0);
  const r2 = rolls();
  const falseContext = manual('goblin', { context: { lair: false }, total: 30, fae: { bugbearCheck: 'fail' } }, r2);
  assert.equal(falseContext.location, 'outside');
  assert.equal(falseContext.generation.party.kind, 'outside');
  assert.equal(r2.used(), 0);
});

test('II7-044: goblin outside and inside use their respective population procedures', () => {
  const outside = E.generate('goblin', { location: 'outside', total: 30, fae: { bugbearCheck: 'fail' } }, rolls());
  assert.equal(outside.status, 'resolved');
  assert.equal(outside.party.kind, 'outside');
  assert.equal(outside.total, 30);
  assert.equal(outside.source, 'Приложение I. Гоблин. Встреча');
  assert.deepEqual(plain(outside.parts.map(p => [p.key, p.count])), [['unarmored', 30], ['bugbears', 0]]);
  assert.equal(outside.parts.some(p => p.armor === 'leather'), false);
  const inside = E.generate('goblin', { location: 'lair', total: 90, fae: { bugbears: 15 } }, rolls());
  assert.equal(inside.status, 'resolved');
  assert.equal(inside.party.kind, 'lair');
  assert.equal(inside.total, 105);
  assert.equal(inside.source, 'Приложение I. Гоблин. Логово');
  assert.deepEqual(plain(inside.parts.map(p => [p.key, p.count, p.armor])), [
    ['unarmored', 72, 'none'],
    ['armored', 18, 'leather'],
    ['bugbears', 15, null],
    ['king', 1, null]
  ]);
});

test('II7-043: elf discovery asks for Spellcaster and roll 8 differs with and without one', () => {
  const pendingRng = rolls();
  const pending = manual('elf', {}, pendingRng);
  assert.equal(pending.status, 'needs-context');
  assert.equal(pending.stage, 'location');
  assert.equal(pending.pending.kind, 'location');
  assert.deepEqual(plain(pending.pending.needs), ['spellcaster']);
  assert.equal(pending.discovery.status, 'needs-context');
  assert.equal(pendingRng.used(), 0);

  const withCasterRng = rolls(4, 4, 2, 3);
  const withCaster = manual('elf', {
    total: 20,
    context: { spellcaster: true },
    fae: { mounted: false, raidingMages: 1 }
  }, withCasterRng);
  assert.equal(withCaster.status, 'completed');
  assert.equal(withCaster.location, 'castle');
  assert.equal(withCaster.discovery.status, 'entrance-found');
  assert.equal(withCaster.discovery.roll, 8);
  assert.equal(withCaster.discovery.found, true);
  assert.equal(withCaster.generation.party.kind, 'small-raid');
  assert.equal(withCaster.generation.total, 20);
  assert.equal(withCasterRng.used(), 4);

  const withoutCasterRng = rolls(4, 4, 2, 3);
  const withoutCaster = manual('elf', {
    total: 20,
    context: { spellcaster: false },
    fae: { mounted: false, huntingMage: false }
  }, withoutCasterRng);
  assert.equal(withoutCaster.status, 'completed');
  assert.equal(withoutCaster.location, 'outside');
  assert.equal(withoutCaster.discovery.status, 'not-found');
  assert.equal(withoutCaster.discovery.roll, 8);
  assert.equal(withoutCaster.discovery.found, false);
  assert.equal(withoutCaster.generation.party.kind, 'hunting');
  assert.equal(withoutCaster.generation.total, 20);
  assert.equal(withoutCasterRng.used(), 4);
});

test('II7-044: explicit elf castle forms use the castle column without exception or full population', () => {
  for (const options of [
    { location: 'castle' },
    { location: 'lair' },
    { inLair: true },
    { context: { lair: true } }
  ]) {
    const r = rolls();
    const state = manual('elf', Object.assign({
      total: 20,
      fae: { sum: 5, mounted: false, raidingMages: 1 }
    }, options), r);
    assert.equal(state.status, 'completed');
    assert.equal(state.location, 'castle');
    assert.equal(state.discovery.status, 'established');
    assert.equal(state.generation.party.kind, 'small-raid');
    assert.equal(state.generation.total, 20);
    assert.equal(state.generation.decision || null, null);
    assert.equal(r.used(), 0);
  }
  const outside = E.generate('elf', {
    location: 'outside', total: 20, fae: { sum: 5, mounted: false, huntingMage: false }
  }, rolls());
  assert.equal(outside.status, 'resolved');
  assert.equal(outside.party.kind, 'hunting');
  assert.equal(outside.location, 'outside');
});

test('II7-043: troll discovery roll 1 enters lair and roll 2 stays outside', () => {
  const fae = { kind: 'noble-hunt', rankAndFile: 15, lords: 1, alliedSpellcaster: false };
  const insideRng = rolls(1);
  const inside = manual('troll', { fae: Object.assign({ lairOgres: 2 }, fae) }, insideRng);
  assert.equal(inside.status, 'completed');
  assert.equal(inside.location, 'lair');
  assert.equal(inside.discovery.status, 'in-lair');
  assert.equal(inside.discovery.roll, 1);
  assert.equal(inside.generation.party.kind, 'noble-hunt');
  assert.match(inside.generation.source, /\. Логово$/);
  assert.equal(inside.generation.total, 20);
  assert.equal(insideRng.used(), 1);

  const outsideRng = rolls(2);
  const outside = manual('troll', { fae: Object.assign({ ogres: 1 }, fae) }, outsideRng);
  assert.equal(outside.status, 'completed');
  assert.equal(outside.location, 'outside');
  assert.equal(outside.discovery.status, 'outside');
  assert.equal(outside.discovery.roll, 2);
  assert.equal(outside.generation.party.kind, 'noble-hunt');
  assert.match(outside.generation.source, /\. Встреча$/);
  assert.equal(outside.generation.total, 17);
  assert.equal(outsideRng.used(), 1);
});

test('II7-043: dark elf discovery rolls 1–2 enter lair and 3 stays outside', () => {
  for (const face of [1, 2]) {
    const r = rolls(face);
    const state = manual('dark-elf', { total: 100 }, r);
    assert.equal(state.status, 'completed');
    assert.equal(state.location, 'lair');
    assert.equal(state.discovery.status, 'in-lair');
    assert.equal(state.discovery.roll, face);
    assert.equal(state.generation.party.kind, 'lair');
    assert.deepEqual(plain(state.generation.parts.map(p => [p.key, p.count])), [['chain', 10], ['leather', 90]]);
    assert.equal(r.used(), 1);
  }
  const r = rolls(3);
  const outside = manual('dark-elf', { total: 20 }, r);
  assert.equal(outside.status, 'completed');
  assert.equal(outside.location, 'outside');
  assert.equal(outside.discovery.status, 'outside');
  assert.equal(outside.discovery.roll, 3);
  assert.equal(outside.generation.party.kind, 'outside');
  assert.deepEqual(plain(outside.generation.parts.map(p => [p.key, p.count])), [['dark-elves', 20]]);
  assert.equal(r.used(), 1);
});

test('II7-043: naga requests shore, rejects non-shore palaces and rolls palace on 11–12', () => {
  const pendingRng = rolls();
  const pending = manual('naga', {}, pendingRng);
  assert.equal(pending.status, 'needs-context');
  assert.equal(pending.stage, 'location');
  assert.equal(pending.pending.kind, 'location');
  assert.deepEqual(plain(pending.pending.needs), ['shore']);
  assert.equal(pendingRng.used(), 0);

  const noShore = L.discovery('naga', { mode: 'encounter', shore: false, roll: 11 });
  assert.equal(noShore.inLair, false);
  assert.equal(noShore.rng, false);
  const noShoreRng = rolls();
  const ordinary = manual('naga', { side: 'neutral', context: { shore: false } }, noShoreRng);
  assert.equal(ordinary.status, 'completed');
  assert.equal(ordinary.location, 'outside');
  assert.equal(ordinary.generation.total, 1);
  assert.equal(ordinary.generation.result.palace, false);
  assert.equal(noShoreRng.used(), 0);

  const palaceRng = rolls(5, 6, 3);
  const palace = manual('naga', { side: 'neutral', context: { shore: true } }, palaceRng);
  assert.equal(palace.status, 'completed');
  assert.equal(palace.location, 'lair');
  assert.equal(palace.discovery.status, 'in-lair');
  assert.equal(palace.discovery.roll, 11);
  assert.equal(palace.generation.result.palace, true);
  assert.equal(palace.generation.result.palaceNaga, 3);
  assert.equal(palace.generation.total, 3);
  assert.equal(palaceRng.used(), 3);
  assert.deepEqual(plain(palace.rolls.map(r => r.purpose)), ['2к6 логова', '2к6 логова', 'к6 наг во дворце']);
  assert.equal(palace.rolls.some(r => r.purpose === '2к6 подводного дворца'), false);

  const outsideRng = rolls(5, 5);
  const outside = manual('naga', { side: 'neutral', context: { shore: true } }, outsideRng);
  assert.equal(outside.status, 'completed');
  assert.equal(outside.location, 'outside');
  assert.equal(outside.discovery.status, 'outside');
  assert.equal(outside.discovery.roll, 10);
  assert.equal(outside.generation.result.palace, false);
  assert.equal(outside.generation.total, 1);
  assert.equal(outsideRng.used(), 2);
});

test('II7-043: terrain-gated discovery asks only for terrain and does not invent impossible rolls', () => {
  const pendingRng = rolls();
  const pending = manual('ghoul', {}, pendingRng);
  assert.equal(pending.status, 'needs-context');
  assert.equal(pending.stage, 'location');
  assert.deepEqual(plain(pending.pending.needs), ['terrain']);
  assert.equal(pendingRng.used(), 0);
  const resumeRng = rolls(2, 2);
  const inLair = E.advance(pending, { terrain: 'desert' }, resumeRng);
  assert.equal(inLair.stage, 'generation');
  assert.equal(inLair.location, 'lair');
  assert.equal(inLair.discovery.status, 'in-lair');
  assert.equal(inLair.discovery.roll, 4);
  assert.equal(inLair.generation.needs[0].min, 20);
  assert.equal(inLair.generation.needs[0].max, 120);
  assert.equal(resumeRng.used(), 2);

  const impossibleRng = rolls();
  const outside = manual('ghoul', { terrain: 'forest' }, impossibleRng);
  assert.equal(outside.status, 'completed');
  assert.equal(outside.location, 'outside');
  assert.equal(outside.discovery.status, 'impossible');
  assert.equal(outside.generation.total, 1);
  assert.equal(impossibleRng.used(), 0);
});

test('II7-043: articles without a discovery check never receive invented probabilities', () => {
  const r = rolls(2, 2);
  const generated = E.generate('lion', {}, r);
  assert.equal(generated.status, 'resolved');
  assert.equal(generated.total, 4);
  assert.equal(generated.location, 'outside');
  assert.equal(generated.discovery.status, 'not-applicable');
  assert.equal(generated.discovery.rng, false);
  assert.equal(r.used(), 2);
  assert.equal(r.log().some(x => /логов/.test(x.purpose || '')), false);
  const stateRng = rolls(2, 2);
  const state = E.run({ mode: 'manual', articleId: 'lion', skipActivity: true }, stateRng);
  assert.equal(state.status, 'completed');
  assert.equal(state.location, 'outside');
  assert.equal(state.rolls.length, 2);
});

test('II7-043: discovery context pauses survive save/reload and each check runs once', () => {
  const start = E.start({
    mode: 'manual', articleId: 'elf', total: 20, skipActivity: true,
    fae: { mounted: false, raidingMages: 1 }
  });
  const paused = E.advance(start, null, rolls());
  assert.equal(paused.status, 'needs-context');
  assert.equal(paused.pending.needs[0], 'spellcaster');
  const restoredPending = E.deserialize(E.serialize(paused));
  const rng = rolls(4, 4, 2, 3);
  const done = E.advance(restoredPending, { context: { spellcaster: true } }, rng);
  assert.equal(done.status, 'completed');
  assert.equal(done.location, 'castle');
  assert.equal(done.discovery.status, 'entrance-found');
  assert.equal(done.discovery.roll, 8);
  assert.equal(done.rolls.filter(x => /эльфийского замка/.test(x.purpose || '')).length, 2);
  assert.equal(done.rolls.length, 4);
  assert.equal(rng.used(), 4);

  const noRng = rolls();
  const repeated = E.advance(E.deserialize(E.serialize(done)), null, noRng);
  assert.equal(repeated.status, 'completed');
  assert.equal(repeated.rolls.length, done.rolls.length);
  assert.deepEqual(plain(repeated.discovery), plain(done.discovery));
  assert.equal(noRng.used(), 0);
});

test('II7-043: completed discovery survives generation pause, save/reload and continuation', () => {
  const r = rolls(1);
  const pending = manual('dark-elf', {}, r);
  assert.equal(pending.status, 'referee');
  assert.equal(pending.location, 'lair');
  assert.equal(pending.discovery.status, 'in-lair');
  assert.equal(pending.discovery.roll, 1);
  assert.equal(pending.rolls.length, 1);
  assert.equal(pending.generation.needs[0].min, 30);
  assert.equal(pending.generation.needs[0].max, 180);
  const restored = E.deserialize(E.serialize(pending));
  const noRng = rolls();
  const done = E.advance(restored, { decisions: { population: 90 } }, noRng);
  assert.equal(done.status, 'completed');
  assert.equal(done.location, 'lair');
  assert.deepEqual(plain(done.discovery), plain(pending.discovery));
  assert.equal(done.generation.party.kind, 'lair');
  assert.equal(done.generation.total, 90);
  assert.equal(done.rolls.length, 1);
  assert.equal(noRng.used(), 0);
});

test('II7-044: known lair population facts are used without discovery or regeneration', () => {
  const known = {
    id: 'known-goblin-lair',
    parts: [
      { key: 'unarmored', label: 'Гоблины без доспехов', count: 20, creatureId: 'goblin', category: 'rankAndFile', armor: 'none' },
      { key: 'armored', label: 'Гоблины в кожаных доспехах', count: 5, creatureId: 'goblin', category: 'rankAndFile', armor: 'leather' },
      { key: 'bugbears', label: 'Багбиры', count: 15, creatureId: 'bugbear', category: 'subordinates' }
    ]
  };
  const r = rolls();
  const state = manual('goblin', { location: 'lair', knownParty: known }, r);
  assert.equal(state.status, 'completed');
  assert.equal(state.location, 'lair');
  assert.equal(state.generation.kind, 'known');
  assert.equal(state.generation.total, 40);
  assert.equal(state.generation.rolls.length, 0);
  assert.equal(r.used(), 0);
  assert.deepEqual(plain(state.generation.parts.map(p => [p.key, p.count])), [['unarmored', 20], ['armored', 5], ['bugbears', 15]]);

  const r2 = rolls();
  const withoutLocation = manual('goblin', { knownParty: known }, r2);
  assert.equal(withoutLocation.generation.kind, 'known');
  assert.equal(withoutLocation.generation.total, 40);
  assert.equal(withoutLocation.discovery, null);
  assert.equal(r2.used(), 0);
});

test('II7-044: discovered in-lair roster is an established fact for lair preparation', () => {
  const event = manual('goblin', {}, rolls(1, 1));
  assert.equal(event.location, 'lair');
  assert.equal(event.generation.total, 45);
  const prepRng = rolls();
  const start = L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave', rng: prepRng });
  assert.equal(start.generated.population, false);
  assert.equal(start.population.total, event.generation.total);
  assert.equal(prepRng.used(), 0);
  const noRng = rolls();
  const finished = L.finish(start, {}, noRng);
  assert.equal(finished.status, 'ready');
  assert.equal(finished.population.total, event.generation.total);
  assert.equal(noRng.used(), 0);
});

test('II7-013: ordinary encounters stay temporary while discovered lairs retain persistence', () => {
  const campaign = C.create(campaignMap());
  const outside = manual('goblin', {}, rolls(3, 2, 3, 4, 5, 6, 1, 1));
  const temporary = C.entity(campaign, 'encounter', outside);
  assert.equal(temporary.saved, false);
  assert.equal(temporary.groupId, undefined);
  assert.equal(campaign.entities.filter(e => e.kind === 'group').length, 0);

  const event = manual('goblin', {}, rolls(1, 1));
  const start = L.fromEncounter(event, { articleId: 'goblin', lairType: 'cave', rng: rolls() });
  const lair = L.finish(start, {}, rolls());
  assert.equal(lair.status, 'ready');
  const group = C.entity(campaign, 'group', lair.population);
  const treasure = C.entity(campaign, 'treasure', lair.treasure);
  const lairEntity = C.entity(campaign, 'lair', lair, { groupId: group.id, treasureId: treasure.id, saved: true });
  const encounterEntity = C.entity(campaign, 'encounter', event, { lairId: lairEntity.id, saved: true });
  encounterEntity.data.lair = lair;
  campaign.current = { encounterId: encounterEntity.id, encounter: event, lairId: lairEntity.id, lair, lairView: lair, treasureBuyers: {} };
  const reopened = C.decode(C.encode(campaign));
  assert.equal(reopened.entities.filter(e => e.kind === 'lair').length, 1);
  assert.equal(reopened.entities.filter(e => e.kind === 'group').length, 1);
  assert.equal(C.find(reopened, group.id).data.total, 45);
  assert.equal(C.find(reopened, encounterEntity.id).lairId, lairEntity.id);
  assert.equal(C.find(reopened, encounterEntity.id).groupId, undefined);
  assert.deepEqual(plain(C.find(reopened, encounterEntity.id).data.discovery), plain(event.discovery));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
