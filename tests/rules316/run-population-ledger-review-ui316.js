#!/usr/bin/env node
// II7-012-R01/R02: actual public completion and actual encounter output in Chromium.
'use strict';
const assert = require('assert'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const F = require('./population-ledger-fixture');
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
async function fixture(p) {
  await p.evaluate(code => {
    const make = new Function('return (' + code + ')')(), P = PSIU316, C = PSIUCampaign;
    const pop = make(P); pop.roles = pop.roles.slice(0, 1);
    pop.assigned[0].postId = 'goblin-main-guard'; pop.assigned[0].postLabel = 'Главный вход';
    P.lairs.population.refresh(pop);
    const l = P.lairs.fromPopulation('goblin', pop, { lairType: 'cave-complex', sideEntrances: [] });
    const view = P.lairs.finish(l, {}, P.createRollSource([]));
    const c = C.create(JSON.parse(PSIUCampaignUI.snapshot()).map.data), g = C.entity(c, 'group', l.population);
    const le = C.entity(c, 'lair', l, { groupId: g.id });
    le.view = view;
    c.current = { lairId: le.id, lair: l, lairView: view, lairOrigin: 'independent', treasureBuyers: {} };
    PSIUCampaignUI.import(C.encode(c));
  }, F.population.toString());
  await p.click('.tab-btn[data-tab="lair"]');
  await p.evaluate(() => { window.__calls = 0; Math.random = () => { window.__calls++; return 0; }; });
}
async function facts(p) {
  return p.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), l = PSIUCampaign.find(c, c.current.lairId);
    return { l, group: PSIUCampaign.find(c, l.groupId) };
  });
}
function populationFacts(result) {
  const pop = result.group.data;
  assert.strictEqual(pop.total, 90); assert.strictEqual(pop.conservation.assigned, 10);
  assert.strictEqual(pop.conservation.absent, 5); assert.strictEqual(pop.conservation.unassigned, 75);
  assert.strictEqual(pop.assigned.length, 1); assert.strictEqual(pop.assigned[0].id, 'assignment-10');
  assert.deepStrictEqual(pop.assigned[0].metadata, { watch: 'night' });
}
function completed(result) {
  populationFacts(result); assert.strictEqual(result.l.data.status, 'ready');
  assert.strictEqual(result.l.data.structure.kind, 'goblin-cave-complex');
  const guards = result.l.data.structure.guards;
  assert.strictEqual(guards.length, 1);
  assert.strictEqual(guards[0].id, 'assignment-10'); assert.strictEqual(guards[0].postId, 'goblin-main-guard');
  assert.strictEqual(guards[0].count, 10); assert.deepStrictEqual(guards[0].metadata, { watch: 'night' });
}
async function finish(p, n) {
  await p.fill('#lairPending [data-decision-id="mainGuard"]', String(n));
  await p.click('#lairPending [data-act="lair-apply"]');
}
(async () => {
  await test('R01 UI: complete known cave complex, save/reopen, finish again without duplicate guards', async p => {
    await fixture(p); const before = await facts(p); populationFacts(before);
    await finish(p, 10); const done = await facts(p); completed(done);
    assert.deepStrictEqual(done.group.data.assigned, before.group.data.assigned);
    assert.deepStrictEqual(done.group.data.absent, before.group.data.absent);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await p.click('[data-campaign="save-lair"]');
    await p.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
    await p.addInitScript(() => { window.__calls = 0; Math.random = () => { window.__calls++; return 0; }; });
    await p.reload(); await p.waitForFunction(() => !!window.PSIUCampaignUI);
    await p.click('.tab-btn[data-tab="lair"]'); const reopened = await facts(p); completed(reopened);
    assert.strictEqual(reopened.l.id, before.l.id); assert.strictEqual(reopened.group.id, before.group.id);
    assert.deepStrictEqual(reopened.group.data, done.group.data);
    await p.evaluate(() => {
      const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), l = PSIUCampaign.find(c, c.current.lairId).data;
      const before = JSON.stringify(l.population);
      PSIU316.lairs.finish(l, {}, PSIU316.createRollSource([]));
      if (JSON.stringify(l.population) !== before) throw new Error('Repeated completion changed population');
    });
    assert.strictEqual(await p.evaluate(() => __calls), 0);
  });
  await test('R01 UI: explicit guard conflict preserves accepted facts, compatible completion succeeds', async p => {
    await fixture(p); const before = await facts(p);
    await finish(p, 20); const conflict = await facts(p);
    assert.deepStrictEqual(conflict.l.data, before.l.data); assert.deepStrictEqual(conflict.group, before.group);
    assert.match(await p.locator('#lairOutput').innerText(), /конфликт.*Рефери/i);
    assert.match(await p.locator('#lairOutput').innerText(), /goblin-main-guard/);
    assert.strictEqual(await p.locator('#lairPending [data-act="lair-apply"]').count(), 1);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await finish(p, 10); completed(await facts(p)); assert.strictEqual(await p.evaluate(() => __calls), 0);
  });
  await test('R02 UI: ordinary wolf generated through public controls transfers as four wolves', async p => {
    await p.click('.tab-btn[data-tab="encounter"]');
    await p.selectOption('#encMode', 'manual'); await p.fill('#encArticle', 'Волк');
    await p.fill('#encTotal', '4'); await p.click('#encGenerate');
    const transferred = await p.evaluate(() => {
      const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot()), e = PSIUCampaign.find(c, c.current.encounterId).data;
      const source = e.generation, P = PSIU316, r = P.createRollSource([]), before = JSON.stringify(source);
      if (source.kind !== 'ordinary' || source.population.total !== 4) throw new Error('Not an actual ordinary summary');
      const values = [P.lairs.population.fromParty(source),
        P.lairs.populationFor('wolf', { encounter: source }, r).population,
        P.lairs.populationFor('wolf', { party: source }, r).population];
      if (JSON.stringify(source) !== before || r.used()) throw new Error('Transfer mutated source or rolled');
      return values;
    });
    for (const pop of transferred) { assert.strictEqual(pop.total, 4); assert.strictEqual(pop.roles[0].creatureId, 'wolf'); }
  });
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
