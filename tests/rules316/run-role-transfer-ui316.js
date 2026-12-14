#!/usr/bin/env node
// II7-014: generated in-lair encounter -> public lair -> Campaign V1 save/reopen.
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
    const { state } = make(P, custom, true), t = makeLoot(P, C, c, state);
    const e = C.entity(c, 'encounter', state, { treasureId: t.id });
    c.current = { encounterId: e.id, encounter: state, encounterMode: 'manual', treasureBuyers: {} };
    window.__roleSource = state; window.__roleSourceBefore = JSON.stringify(state);
    PSIUCampaignUI.import(C.encode(c));
    window.__calls = 0; Math.random = () => { window.__calls++; return 0; };
    return { encounterId: e.id, treasureId: t.id, instanceId: c.artifacts.instances[0].id,
      expectedRoles: state.generation.parts, party: state.generation.party, rolls: state.generation.rolls };
  }, { makeCode: F.encounter.toString(), treasureCode: F.treasure.toString(), custom });
}
async function facts(p) {
  return p.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), C = PSIUCampaign;
    const e = C.find(c, c.current.encounterId), l = e && e.lairId ? C.find(c, e.lairId) : null;
    return { e, l, group: l ? (l.groupId ? C.find(c, l.groupId) : null) : (e && e.groupId ? C.find(c, e.groupId) : null),
      treasure: e && e.treasureId ? C.find(c, e.treasureId) : null,
      lairTreasure: l && l.treasureId ? C.find(c, l.treasureId) : null,
      artifacts: c.artifacts, groups: c.entities.filter(e => e.kind === 'group').length,
      lairs: c.entities.filter(e => e.kind === 'lair').length,
      treasures: c.entities.filter(e => e.kind === 'treasure').length };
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
    const source = await setup(p, custom), initial = await facts(p);
    assert.strictEqual(initial.groups, 0, 'ordinary encounter does not create an independent group');
    assert.strictEqual(initial.lairs, 0);
    assert.strictEqual(initial.treasures, 1);
    await p.click('.tab-btn[data-tab="encounter"]');
    await p.locator('[data-act="lair-prepare"]').first().click();
    await p.click('.tab-btn[data-tab="lair"]');
    await p.fill('#lairPending [data-decision-id="mainTrolls"]', '21');
    await p.click('#lairPending [data-act="lair-apply"]');
    const done = await facts(p); roleFacts(done, source.expectedRoles);
    assert.strictEqual(done.l.data.status, 'ready'); assert.strictEqual(done.l.data.structure.kind, 'troll-cave-complex');
    assert.strictEqual(done.l.groupId, done.group.id); assert.ok(done.e.lairId === done.l.id);
    assert.strictEqual(done.e.groupId, undefined, 'discovery does not link the encounter party as lair membership');
    assert.strictEqual(done.treasure.id, source.treasureId);
    assert.notStrictEqual(done.l.treasureId, source.treasureId, 'encounter property is not transferred into the lair treasury');
    assert.ok(done.lairTreasure && done.lairTreasure.id !== done.treasure.id);
    assert.strictEqual(done.treasures, 2);
    assert.deepStrictEqual(done.artifacts, initial.artifacts);
    assert.strictEqual(done.artifacts.instances[0].id, source.instanceId);
    assert.deepStrictEqual(done.group.data.meta.encounter.rolls, source.rolls);
    assert.deepStrictEqual(done.group.data.meta.party.treasure.ownership, source.party.treasure.ownership);
    assert.deepStrictEqual(done.e.data.generation.rolls, source.rolls);
    assert.ok(!(done.l.data.rolls || []).some(r => /союзного Заклинателя|состава троллей|магических способностей владыки/.test(r.purpose)));
    assert.ok(await p.evaluate(() => JSON.stringify(__roleSource) === __roleSourceBefore));
    const encounterLoot = JSON.parse(JSON.stringify(done.treasure.data));
    await p.click('[data-campaign="save-lair"]');
    await p.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
    await p.addInitScript(() => { window.__calls = 0; Math.random = () => { window.__calls++; return 0; }; });
    await p.reload(); await p.waitForFunction(() => !!window.PSIUCampaignUI);
    const back = await facts(p); roleFacts(back, source.expectedRoles);
    assert.strictEqual(back.l.id, done.l.id); assert.strictEqual(back.group.id, done.group.id);
    assert.strictEqual(back.treasure.id, source.treasureId);
    assert.deepStrictEqual(back.treasure.data, encounterLoot);
    assert.strictEqual(back.lairTreasure.id, done.lairTreasure.id);
    assert.deepStrictEqual(back.lairTreasure.data, done.lairTreasure.data);
    assert.deepStrictEqual(back.artifacts, done.artifacts);
    assert.deepStrictEqual(back.group.data, done.group.data);
    assert.strictEqual(back.treasures, 2); assert.strictEqual(back.lairs, 1); assert.strictEqual(back.groups, 1);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await p.click('.tab-btn[data-tab="encounter"]');
    const reopen = p.locator('[data-act="lair-open"], [data-act="lair-prepare"]');
    await reopen.first().click();
    assert.strictEqual(await p.evaluate(() => __calls), 0);
  });
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
