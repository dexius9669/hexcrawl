// II.6c regressions for resumable fae treasure and bilateral encounter detection.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign']) vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
const P = ctx.PSIU316, C = ctx.PSIUCampaign, profiles = P.hoards.profiles;
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); } }
const clone = v => JSON.parse(JSON.stringify(v));
const empty = () => P.createRollSource([]);
const entry = (profile, count = 1, extra = {}) => ({ count, profile: clone(profile), ...extra });
function pending(e) { return e.profileResolution.components.filter(d => d.status === 'pending'); }
function resolveMinimum(e) { const ds = {}; for (const d of pending(e)) ds[d.id] = d.min * d.qualifyingCount; profiles.complete(e, ds); }

test('range-only profile preserves per-inhabitant bounds and goblin quantity multiplier', () => {
  const e = entry(P.fae.treasure.profile.goblin.armored, 3, { multiplier: 2 });
  profiles.prepare(e, empty()); const d = pending(e)[0];
  assert.strictEqual(d.qualifyingCount, 3); assert.strictEqual(d.min, 10); assert.strictEqual(d.max, 100);
  profiles.complete(e, { [d.id]: 100 }); assert.strictEqual(e.hoard.coins.bronze, 200); assert.ok(e.profileResolution.complete);
});
test('fixed quantities and known zero are resolved without RNG', () => {
  const e = entry({ jewelry: { count: 2 }, books: { count: 0 } }, 4);
  profiles.prepare(e, empty()); assert.strictEqual(e.hoard.slots.jewelry, 8); assert.strictEqual(e.hoard.slots.books, 0);
  assert.strictEqual(e.profileResolution.components[1].status, 'resolved'); assert.strictEqual(pending(e).length, 0);
});
test('explicit dice are rolled once per applicable inhabitant', () => {
  const e = entry(P.fae.treasure.profile.goblin.normal, 2, { multiplier: 2 }), rng = P.createRollSource([2, 5]);
  profiles.prepare(e, rng); assert.strictEqual(e.hoard.coins.bronze, 14);
  profiles.prepare(e, empty()); assert.strictEqual(e.hoard.coins.bronze, 14); assert.strictEqual(rng.log().length, 2);
});
test('mixed profile resumes after JSON round trip without quantity rerolls', () => {
  let e = entry({ coins: [{ metal: 'silver', min: 2, max: 20 }], gems: { dice: 'd3' } }, 2);
  profiles.prepare(e, P.createRollSource([2, 6])); assert.strictEqual(e.hoard.slots.gems, 4);
  e = clone(e); resolveMinimum(e); assert.strictEqual(e.hoard.coins.silver, 4); assert.strictEqual(e.hoard.slots.gems, 4);
  assert.strictEqual(e.profileResolution.components[1].quantityRolls.length, 2);
});
test('identical coin labels from carried and additional profiles remain distinct decisions', () => {
  const e = { count: 2, outsideProfile: { coins: [{ metal: 'silver', min: 1, max: 100 }] }, lairExtraProfile: { coins: [{ metal: 'silver', min: 400, max: 1000 }] } };
  profiles.prepare(e, empty()); const [a, b] = pending(e); assert.notStrictEqual(a.id, b.id);
  profiles.complete(e, { [a.id]: 5 }); assert.strictEqual(pending(e).length, 1);
  profiles.complete(e, { [b.id]: 800 }); assert.strictEqual(e.hoard.coins.silver, 805);
});
test('conditional troll profile records successful subgroup before manual quantity', () => {
  const e = entry(P.fae.treasure.profile.troll.rank, 2), rng = P.createRollSource([6, 5, 1, 1]);
  profiles.prepare(e, rng); assert.strictEqual(pending(e)[0].qualifyingCount, 1);
  assert.strictEqual(e.profileResolution.sources[0].presenceChecks.length, 2); resolveMinimum(e);
  assert.strictEqual(e.hoard.coins.bronze, 1); assert.strictEqual(rng.log().length, 4);
});
test('failed presence is absent treasure, not an unresolved zero', () => {
  const e = entry(P.fae.treasure.profile.troll.rank, 1);
  profiles.prepare(e, P.createRollSource([1, 1])); assert.strictEqual(e.profileResolution.components[0].status, 'absent');
  assert.strictEqual(e.hoard.coins.bronze, 0); assert.strictEqual(pending(e).length, 0);
});
test('ordinary dwarf has one gem on 1 at d6 rather than d6 gems', () => {
  const e = entry(P.fae.treasure.profile.dwarf.castes.dwarf.lair, 2), rng = P.createRollSource([1, 2]);
  profiles.prepare(e, rng); assert.strictEqual(e.hoard.slots.gems, 1); assert.strictEqual(rng.log().length, 2);
  resolveMinimum(e); assert.strictEqual(e.hoard.coins.silver, 4);
});
test('goblin king jewelry presence precedes quantity and both quantities double once', () => {
  const e = entry(P.fae.treasure.profile.goblin.king, 1, { multiplier: 2 });
  profiles.prepare(e, P.createRollSource([1, 6])); assert.strictEqual(e.hoard.slots.jewelry, 6);
  resolveMinimum(e); assert.strictEqual(e.hoard.coins.gold, 20);
  const absent = entry(P.fae.treasure.profile.goblin.king); profiles.prepare(absent, P.createRollSource([6]));
  assert.strictEqual(absent.hoard.slots.jewelry, 0); assert.strictEqual(absent.profileResolution.components[1].status, 'absent');
});
test('dwarf item value multipliers never multiply quantities or coins', () => {
  const e = entry(P.fae.treasure.profile.dwarf.castes['dwarf-king'].lair);
  profiles.prepare(e, P.createRollSource([3])); resolveMinimum(e);
  assert.strictEqual(e.hoard.coins.gold, 10); assert.strictEqual(e.hoard.slots.gems, 1); assert.strictEqual(e.hoard.slots.jewelry, 2);
  assert.strictEqual(e.hoard.campaignValueRanges.gems[0].multiplier, 10); assert.strictEqual(e.hoard.campaignValueRanges.jewelry[0].multiplier, 5);
});
test('troll king carried and extra jewelry retain independent value multipliers', () => {
  const e = { count: 1, outsideProfile: P.fae.treasure.profile.troll.king.outside, lairExtraProfile: P.fae.treasure.profile.troll.king.lairExtra };
  profiles.prepare(e, P.createRollSource([3])); resolveMinimum(e);
  assert.deepStrictEqual(clone(e.hoard.campaignValueRanges.jewelry), [{ from: 0, to: 1, multiplier: 2 }, { from: 1, to: 2, multiplier: 4 }]);
  assert.strictEqual(e.hoard.slots.jewelry, 2); assert.strictEqual(e.hoard.coins.silver, 1500);
});
test('communal troll treasure uses three Referee ranges without random distributions', () => {
  const e = { ranges: { gold: [100, 600], gems: [1, 100], things: [1, 10] } };
  profiles.prepare(e, empty()); assert.strictEqual(pending(e).length, 3);
  const ds = {}; for (const d of pending(e)) ds[d.id] = d.max;
  profiles.complete(e, ds); assert.strictEqual(e.hoard.coins.gold, 600); assert.strictEqual(e.hoard.slots.gems, 100); assert.strictEqual(e.hoard.slots.other, 10);
});
test('invalid manual inputs are atomic and consume no RNG', () => {
  const e = entry({ gems: { min: 1, max: 10 }, jewelry: { min: 1, max: 4 } }); profiles.prepare(e, empty());
  const before = JSON.stringify(e), [a, b] = pending(e);
  for (const bad of [0, -1, 11, 1.5, '2', null, NaN]) { assert.throws(() => profiles.complete(e, { [a.id]: bad })); assert.strictEqual(JSON.stringify(e), before); }
  assert.throws(() => profiles.complete(e, { [a.id]: 3, [b.id]: 99 })); assert.strictEqual(JSON.stringify(e), before);
  assert.throws(() => profiles.complete(e, { unknown: 2 })); assert.strictEqual(JSON.stringify(e), before);
});
test('partial collection and expanded artifact keep identity while quantities append', () => {
  const c = C.create(clone(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'))).map.data));
  const e = entry({ coins: [{ metal: 'silver', min: 1, max: 10 }], magic: { count: 1 }, jewelry: { min: 1, max: 4 } });
  profiles.prepare(e, empty()); const artifact = P.treasures.magic.artifact({ id: '19' }, empty()); C.reserve(c, artifact);
  e.hoard.items.magic.push(artifact); artifact.campaignDisposition = 'collected';
  e.hoard.coins.silver = 0; const hoard = e.hoard, items = e.hoard.items.magic, id = artifact.instanceId;
  resolveMinimum(e); assert.strictEqual(e.hoard, hoard); assert.strictEqual(e.hoard.items.magic, items);
  assert.strictEqual(artifact.instanceId, id); assert.strictEqual(artifact.campaignDisposition, 'collected'); assert.strictEqual(c.artifacts.instances.length, 1);
  assert.strictEqual(C.treasureTotals(hoard).unknownValueItems, 1);
});
test('manual completion preserves already collected coins from an earlier component', () => {
  const e = entry({ coins: [{ metal: 'silver', min: 1, max: 10 }], gems: { min: 1, max: 10 } }); profiles.prepare(e, empty());
  const [a,b] = pending(e); profiles.complete(e, { [a.id]: 10 }); e.hoard.coins.silver -= 6;
  profiles.complete(e, { [b.id]: 2 }); assert.strictEqual(e.hoard.coins.silver, 4); assert.strictEqual(e.hoard.counts.silver, 10);
});
test('II.6b snapshot restores shared owners history maps artifacts paused states and Rune facts', () => {
  const raw = fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8').trim(); const c = C.decode(raw);
  assert.strictEqual(C.encode(c), raw); const lair = C.find(c, c.current.lairId);
  assert.strictEqual(lair.data.treasure, C.find(c, lair.treasureId).data); assert.ok(lair.location.objectId);
  assert.ok(c.entities.some(e => e.kind === 'encounter' && e.data.pending));
  assert.ok(c.entities.some(e => e.kind === 'lair' && e.data.magic.patterns.some(p => p.status === 'charged')));
  assert.ok(c.entities.some(e => e.kind === 'lair' && e.data.magic.patterns.some(p => p.status === 'spent')));
  assert.ok(c.artifacts.instances.length); assert.ok(c.entities.some(e => e.history));
});
test('legacy partial profiles require explicit reconciliation without recreating historical rolls', () => {
  const c = C.decode(fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8'));
  const t = C.find(c, C.find(c, c.current.lairId).treasureId), e = t.data.entries.find(e => e.id === 'troll-king');
  const hoard = e.hoard, oldItems = e.hoard.items, before = clone(e.hoard);
  profiles.prepare(e, empty()); assert.strictEqual(pending(e).length, 3);
  assert.throws(() => resolveMinimum(e), /сверку/);
  const ds = {}; for (const d of pending(e)) ds[d.id] = d.min * d.qualifyingCount;
  profiles.complete(e, ds, { reconcile: true }); assert.strictEqual(e.hoard, hoard); assert.strictEqual(e.hoard.items, oldItems);
  assert.strictEqual(e.hoard.slots.jewelry, before.slots.jewelry); assert.strictEqual(e.hoard.coins.silver, 1500);
  C.decode(C.encode(c));
});
test('legacy conditional population must be reconciled explicitly, not guessed', () => {
  const e = entry(P.fae.treasure.profile.troll.rank, 10, { hoard: P.hoards.fromCounts({}), unexpanded: ['Монеты: бронзовые'] });
  profiles.prepare(e, empty()); const d = pending(e)[0]; assert.strictEqual(d.qualifyingCount, null);
  assert.throws(() => profiles.complete(e, { [d.id]: 2 }, { reconcile: true }));
  profiles.complete(e, { [d.id]: { amount: 5, qualifyingCount: 2 } }, { reconcile: true }); assert.strictEqual(e.hoard.coins.bronze, 5);
});
test('both parties hiding perform separate directional checks with passive observation', () => {
  const enc = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding', detection: { checks: [
    { id: 'party-detects-opponent', hiding: 4, searching: 4, activeSearch: false, direct: true, dice: [6, 6] },
    { id: 'opponent-detects-party', hiding: 4, searching: 4, activeSearch: false, dice: [1, 1] }
  ] } }, empty());
  assert.strictEqual(enc.detection.checks.length, 2); assert.strictEqual(enc.detection.checks[0].modifiers.noActiveSearch, -2);
  assert.strictEqual(enc.detection.checks[0].status, 'detected'); assert.strictEqual(enc.detection.checks[1].status, 'not-detected');
  assert.strictEqual(enc.contact.status, 'direct');
});
test('bilateral signs and successful evasion retain generated party and completed rolls', () => {
  for (const dice of [[1,1], [6,6]]) {
    const enc = P.encounters.run({ mode: 'manual', articleId: 'wolf', total: 4, activity: 'hiding', detection: { checks: [
      { hiding: 4, searching: 4, dice }, { hiding: 4, searching: 4, dice: [1,1] }
    ] } }, empty());
    assert.strictEqual(enc.status, dice[0] === 1 ? 'avoided' : 'signs');
    assert.strictEqual(enc.generation.total, 4); assert.strictEqual(enc.surprise, null);
    assert.strictEqual(P.encounters.deserialize(P.encounters.serialize(enc)).status, enc.status);
  }
});
test('tengu reinforcement decisions preserve the group roll and known city population',()=>{
  const r=P.reinforcements.tengu({groups:2,cityPopulation:15},empty());const before=JSON.stringify(r);
  assert.throws(()=>P.reinforcements.complete(r,{sizes:[10,20]}));assert.strictEqual(JSON.stringify(r),before);
  const out=P.reinforcements.complete(r,{sizes:[11,20]});assert.strictEqual(out.totalGroups,2);assert.strictEqual(out.groups[0].actual,11);assert.strictEqual(out.groups[1].actual,4);assert.strictEqual(out.groups[1].arrivalMinutes,6);assert.strictEqual(out.shortfall,16);
});
test('goblin gathered army quantity completes without repeating shadowing or days',()=>{
  const r=P.reinforcements.goblin({total:10,opponents:10,shadowRoll:1,gatheringDays:2},empty());
  const out=P.reinforcements.complete(r,{total:1000});assert.strictEqual(out.army.total,1000);assert.strictEqual(out.shadowRoll,1);assert.strictEqual(out.gatheringDays,2);
  assert.throws(()=>P.reinforcements.complete(r,{total:2001}));assert.strictEqual(r.army.status,'referee');
});
test('ogre and trau lairs retain individual treasure presence checks',()=>{
  for(const [id,key] of [['ogre','ogres'],['trau','trau']]){
    const rng=P.createRollSource(Array(2000).fill(3));const l=P.lairs.start(id,{population:{parts:[{key,count:2,creatureId:id}]}},rng);
    for(let i=0;i<5;i++){const ds={};for(const d of l.decisions||[])ds[d.id]=Math.max(1,d.min||1);P.lairs.finish(l,ds,rng);if(l.status==='ready')break;}
    const e=l.treasure.entries[0];assert.ok(e.profile.on2d6);assert.strictEqual(e.count,2);
    profiles.prepare(e,P.createRollSource([6,6,1,1,2]));assert.strictEqual(e.profileResolution.sources[0].qualifyingCount,1);
  }
});
console.log('\n' + passed + ' passed, ' + failed + ' failed'); if (failed) process.exitCode = 1;
