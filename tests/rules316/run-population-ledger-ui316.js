#!/usr/bin/env node
// II.7.1b: real correction, conflict and persistence controls in Chromium.
'use strict';
const assert = require('assert'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const F = require('./population-ledger-fixture');
const url = 'file://' + (process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html'));
let passed = 0, failed = 0;
async function test(name, fn) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true,
    args: process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : [] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await context.newPage(); p.setDefaultTimeout(5000);
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
  try {
    await p.goto(url); await p.waitForFunction(() => !!window.PSIUCampaignUI);
    await fn(p); assert.deepStrictEqual(errors, []); passed++; console.log('ok   ' + name);
  } catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
  finally { await browser.close(); }
}
async function noRandom(p) {
  await p.evaluate(() => { window.__calls = 0; Math.random = () => { window.__calls++; return 0; }; });
}
async function snap(p) { return p.evaluate(() => PSIUCampaignUI.snapshot()); }
async function facts(p) {
  return p.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), l = PSIUCampaign.find(c, c.current.lairId);
    return { l, group: PSIUCampaign.find(c, l.groupId), treasure: PSIUCampaign.find(c, l.treasureId), artifacts: c.artifacts };
  });
}
async function fixture(p, complex = false) {
  await p.evaluate(({ populationCode, lairCode, complex }) => {
    const population = new Function('return (' + populationCode + ')')();
    const makeLair = new Function('population', 'return (' + lairCode + ')')(population);
    const P = PSIU316, C = PSIUCampaign, c = C.create(JSON.parse(PSIUCampaignUI.snapshot()).map.data);
    let l = makeLair(P);
    if (complex) {
      const r = P.createRollSource(Array(2000).fill(3));
      l = P.lairs.start('goblin', { population: l.population.roles, sideEntrances: [], mainGuard: 10, treasure: l.treasure }, r);
      P.lairs.finish(l, {}, r);
      delete l.knownTreasure;
      l.population = population(P);
      l.structure.elements[3].notes = 'Существующее помещение';
    }
    const g = C.entity(c, 'group', l.population), t = C.entity(c, 'treasure', l.treasure);
    const le = C.entity(c, 'lair', l, { groupId: g.id, treasureId: t.id });
    const r = P.createRollSource([]); r.artifacts = C.randomAdapter(c);
    const item = P.treasures.magic.artifact({ id: '02' }, r);
    l.treasure.entries[0].hoard.slots.magic = 1;
    l.treasure.entries[0].hoard.items.magic.push(item);
    c.artifacts.instances[0].treasureId = t.id;
    c.current = { lairId: le.id, lair: l, lairView: l, lairOrigin: 'independent', treasureBuyers: {} };
    PSIUCampaignUI.import(C.encode(c));
  }, { populationCode: F.population.toString(), lairCode: F.lair.toString(), complex });
  await p.click('.tab-btn[data-tab="lair"]');
  await noRandom(p);
}
async function correct(p, n) {
  const details = p.locator('#lairOutput details').filter({ has: p.locator('[data-lair-role]') });
  if (!(await details.evaluate(el => el.open))) await details.locator('summary').click();
  await p.fill('#lairOutput [data-lair-role="unarmored"]', String(n));
  await p.click('#lairOutput [data-act="lair-correct-population"]');
}
function counts(pop, total = 90, free = 75) {
  assert.strictEqual(pop.total, total); assert.strictEqual(pop.allTotal, total + 1);
  assert.strictEqual(pop.conservation.assigned, 10); assert.strictEqual(pop.conservation.absent, 5);
  assert.strictEqual(pop.conservation.unassigned, free);
}
function preserved(before, after) {
  for (const k of ['id', 'groupId', 'treasureId']) assert.strictEqual(after.l[k], before.l[k]);
  for (const k of ['assigned', 'absent', 'casualties', 'meta', 'history'])
    assert.deepStrictEqual(after.group.data[k], before.group.data[k], k);
  for (const k of ['magic', 'history', 'removedTreasure']) assert.deepStrictEqual(after.l.data[k], before.l.data[k], k);
  assert.deepStrictEqual(after.l.data.structure.guards, before.l.data.structure.guards);
  assert.strictEqual(after.treasure.id, before.treasure.id);
  assert.deepStrictEqual(after.treasure.data, before.treasure.data);
  assert.deepStrictEqual(after.artifacts, before.artifacts);
}
(async () => {
    for (const [n, free] of [[70, 55], [15, 0], [100, 85]]) await test('011 UI: public correction 90 → ' + n + ' preserves canonical campaign facts', async p => {
      await fixture(p); const before = await facts(p); await correct(p, n);
      const after = await facts(p); counts(after.group.data, n, free); preserved(before, after);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('011 UI: reject 14 atomically, correct to 70, save/reload and transfer again', async p => {
      await fixture(p); const before = await snap(p), original = await facts(p);
      await correct(p, 14); assert.strictEqual(await snap(p), before);
      assert.match(await p.locator('#campaignStatus').innerText(), /населени|распределени/i);
      await correct(p, 70);
      await p.click('[data-campaign="save-lair"]');
      await p.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
      const saved = await facts(p); counts(saved.group.data, 70, 55); preserved(original, saved);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
      await p.reload(); await p.waitForFunction(() => !!window.PSIUCampaignUI); await noRandom(p);
      await p.click('.tab-btn[data-tab="lair"]');
      const restored = await facts(p); counts(restored.group.data, 70, 55); preserved(saved, restored);
      const transferred = await p.evaluate(() => {
        const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), pop = PSIUCampaign.find(c, c.current.lairId).data.population;
        return PSIU316.lairs.fromPopulation('goblin', pop, { lairType: 'cave' }).population;
      });
      counts(transferred, 70, 55);
      assert.deepStrictEqual(transferred.assigned, restored.group.data.assigned);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('011 UI: structural conflict preserves entire accepted state, then safe correction succeeds', async p => {
      await fixture(p, true); const before = await snap(p);
      await correct(p, 70); assert.strictEqual(await snap(p), before);
      assert.match(await p.locator('#campaignStatus').innerText(), /конфликт.*Рефери/i);
      await correct(p, 100); counts((await facts(p)).group.data, 100, 85);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('012 UI: known encounter → lair transfers canonical assignments and absences', async p => {
      await fixture(p);
      const id = await p.evaluate(() => {
        const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), C = PSIUCampaign;
        const l = C.find(c, c.current.lairId), g = C.find(c, l.groupId);
        // A known campaign group without an existing lair link uses the public prepare control.
        const st = PSIU316.encounters.run({ mode: 'manual', articleId: 'goblin',
          knownParty: { parts: g.data.roles, total: g.data.total }, skipActivity: true }, PSIU316.createRollSource([]));
        const e = C.entity(c, 'encounter', st, { groupId: g.id });
        c.current = { encounterId: e.id, encounter: st, encounterMode: 'manual', treasureBuyers: {} };
        PSIUCampaignUI.import(C.encode(c)); return e.id;
      });
      await p.click('.tab-btn[data-tab="encounter"]'); await noRandom(p);
      const before = await p.evaluate(id => {
        const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()); return PSIUCampaign.find(c, PSIUCampaign.find(c, id).groupId).data;
      }, id);
      await p.locator('[data-act="lair-prepare"]').first().click();
      const after = await facts(p); counts(after.group.data);
      for (const k of ['assigned', 'absent', 'meta', 'casualties', 'roles']) assert.deepStrictEqual(after.group.data[k], before[k]);
      // Only new cave entrance/structure generation may roll; population transfer itself is known.
      assert.strictEqual(after.l.data.generated.population, false);
      await p.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
      await p.reload(); await p.waitForFunction(() => !!window.PSIUCampaignUI); await noRandom(p);
      counts((await facts(p)).group.data); assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
