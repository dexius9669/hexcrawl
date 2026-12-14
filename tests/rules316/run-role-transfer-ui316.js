#!/usr/bin/env node
// II7-014: generated encounter -> public lair -> Campaign V1 save/reopen.
'use strict';
const assert = require('assert'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const F = require('./role-transfer-fixture');
const url = 'file://' + (process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'));
let passed = 0, failed = 0;
async function test(name, fn) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true,
    args: process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : [] });
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); p.setDefaultTimeout(5000);
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
  try {
    await p.goto(url); await p.waitForFunction(() => !!window.PSIUCampaignUI);
    await fn(p); assert.deepStrictEqual(errors, []); passed++; console.log('ok   ' + name);
  } catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
  finally { await browser.close(); }
}
async function setup(p, custom) {
  return p.evaluate(({ makeCode, treasureCode, custom }) => {
    const make = new Function('return (' + makeCode + ')')(), makeLoot = new Function('return (' + treasureCode + ')')();
    const P = PSIU316, C = PSIUCampaign, c = C.create(JSON.parse(PSIUCampaignUI.snapshot()).map.data);
    const { state } = make(P, custom), t = makeLoot(P, C, c, state);
    const e = C.entity(c, 'encounter', state, { treasureId: t.id });
    c.current = { encounterId: e.id, encounter: state, encounterMode: 'manual', treasureBuyers: {} };
    window.__roleSource = state; window.__roleSourceBefore = JSON.stringify(state);
    // Import intentionally has no group: the actual UI capture must create its canonical owner.
    PSIUCampaignUI.import(C.encode(c));
    window.__calls = 0; Math.random = () => { window.__calls++; return 0; };
    return { encounterId: e.id, treasureId: t.id, instanceId: c.artifacts.instances[0].id,
      expectedRoles: state.generation.parts, party: state.generation.party, rolls: state.generation.rolls };
  }, { makeCode: F.encounter.toString(), treasureCode: F.treasure.toString(), custom });
}
async function facts(p) {
  return p.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), C = PSIUCampaign;
    const e = C.find(c, c.current.encounterId), l = e.lairId ? C.find(c, e.lairId) : null;
    return { e, l, group: C.find(c, e.groupId), treasure: C.find(c, e.treasureId), artifacts: c.artifacts,
      groups: c.entities.filter(e => e.kind === 'group').length, treasures: c.entities.filter(e => e.kind === 'treasure').length };
  });
}
function roleFacts(result, expected) {
  assert.strictEqual(result.groups, 1);
  for (const role of expected) {
    const actual = result.group.data.roles.find(r => r.key === role.key); assert.ok(actual, role.key);
    for (const key of Object.keys(role)) assert.deepStrictEqual(actual[key], role[key], role.key + '.' + key);
  }
  assert.strictEqual(result.group.data.meta.party.kind, 'small-raid');
  assert.deepStrictEqual(result.group.data.meta.party.recordedBanner, ['Серая ладонь']);
  assert.deepStrictEqual(result.group.data.meta.party.orders, { destination: 'Переправа', intention: 'Вернуть должника' });
  assert.strictEqual(result.group.data.meta.party.parts, undefined);
  assert.strictEqual(result.group.data.meta.encounter.parts, undefined);
}
(async () => {
  for (const custom of [false, true]) await test('014 UI: generated troll with ' + (custom ? 'known non-default' : 'default') + ' repertoire retains facts and owners through save/reopen', async p => {
    const source = await setup(p, custom), initial = await facts(p); roleFacts(initial, source.expectedRoles);
    // Existing campaign facts are entered before transfer, without changing party composition.
    await p.evaluate(() => {
      const C = PSIUCampaign, P = PSIU316, c = C.decode(PSIUCampaignUI.snapshot());
      const e = C.find(c, c.current.encounterId), g = C.find(c, e.groupId);
      let pop = P.lairs.population.allocate(g.data, [{ id: 'troll-main-guard', roleKey: 'trolls', count: 2 }]).population;
      pop.assigned[0].id = 'known-guard'; pop.assigned[0].requested = 21; pop.assigned[0].metadata = { watch: 'night' };
      pop = P.lairs.population.markAbsent(pop, [{ roleKey: 'trolls', count: 3, reason: 'Посланы к переправе' }]);
      g.data = pop; PSIUCampaignUI.import(C.encode(c));
    });
    const before = await facts(p);
    await p.click('.tab-btn[data-tab="encounter"]');
    await p.locator('[data-act="lair-prepare"]').first().click();
    await p.click('.tab-btn[data-tab="lair"]');
    await p.selectOption('#lairPending [data-decision-id="populationMembership"]', '2');
    await p.fill('#lairPending [data-decision-id="mainTrolls"]', '21');
    await p.click('#lairPending [data-act="lair-apply"]');
    const done = await facts(p); roleFacts(done, source.expectedRoles);
    assert.strictEqual(done.l.data.status, 'ready'); assert.strictEqual(done.l.data.structure.kind, 'troll-cave-complex');
    assert.strictEqual(done.group.id, before.group.id); assert.strictEqual(done.l.groupId, done.e.groupId);
    assert.strictEqual(done.treasure.id, source.treasureId); assert.strictEqual(done.l.treasureId, source.treasureId);
    assert.strictEqual(done.treasures, 1); assert.deepStrictEqual(done.treasure.data, before.treasure.data);
    assert.deepStrictEqual(done.artifacts, before.artifacts);
    assert.strictEqual(done.artifacts.instances[0].id, source.instanceId);
    assert.deepStrictEqual(done.group.data.absent, before.group.data.absent);
    assert.deepStrictEqual(done.group.data.assigned.find(a => a.id === 'known-guard'), before.group.data.assigned[0]);
    assert.deepStrictEqual(done.group.data.meta.encounter.rolls, source.rolls);
    assert.deepStrictEqual(done.group.data.meta.party.treasure.ownership, source.party.treasure.ownership);
    assert.deepStrictEqual(done.e.data.generation.rolls, source.rolls);
    assert.ok(!(done.l.data.rolls || []).some(r => /союзного Заклинателя|состава троллей|магических способностей владыки/.test(r.purpose)));
    assert.ok(await p.evaluate(() => JSON.stringify(__roleSource) === __roleSourceBefore));
    await p.click('[data-campaign="save-lair"]');
    await p.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
    await p.addInitScript(() => { window.__calls = 0; Math.random = () => { window.__calls++; return 0; }; });
    await p.reload(); await p.waitForFunction(() => !!window.PSIUCampaignUI);
    const back = await facts(p); roleFacts(back, source.expectedRoles);
    assert.strictEqual(back.l.id, done.l.id); assert.strictEqual(back.group.id, done.group.id);
    assert.deepStrictEqual(back.treasure.data, done.treasure.data); assert.deepStrictEqual(back.artifacts, done.artifacts);
    assert.deepStrictEqual(back.group.data, done.group.data); assert.strictEqual(back.treasures, 1);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await p.click('.tab-btn[data-tab="encounter"]');
    const reopen = p.locator('[data-act="lair-open"], [data-act="lair-prepare"]');
    await reopen.first().click();
    assert.strictEqual(await p.evaluate(() => __calls), 0);
  });
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
