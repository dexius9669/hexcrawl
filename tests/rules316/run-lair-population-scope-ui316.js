#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { encounter: makeTroll, treasure: makeTreasure } = require('./role-transfer-fixture');

const url = pathToFileURL(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html')).href;
const launch = { executablePath: process.env.CHROMIUM_PATH, headless: true,
  args: process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : [] };
let passed = 0;
let failed = 0;

async function check(name, run) {
  const browser = await chromium.launch(launch);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => !!window.PSIUCampaignUI);
    await run(page);
    assert.deepEqual(errors, []);
    console.log('ok   ' + name);
    passed++;
  } catch (error) {
    console.error('FAIL ' + name + '\n' + error.stack);
    failed++;
  } finally {
    await browser.close();
  }
}

async function initialize(page, people, linked = false) {
  return page.evaluate(({ people, linked, trollCode, treasureCode }) => {
    const P = PSIU316;
    const C = PSIUCampaign;
    const c = C.create(C.decode(PSIUCampaignUI.snapshot()).map.data);
    const elf = people === 'elf';
    const st = P.encounters.run({ mode: 'manual', articleId: people, skipActivity: true,
      ...(elf ? { kind: 'hunting', fae: { huntingPath: 'musician', mounted: false } } : {}) },
    P.createRollSource(elf ? [5, 1, 1] : [6, 6, 6, 6, 6, 4, 4]));
    const g = C.entity(c, 'group', P.lairs.population.known(st.generation), { articleId: people });
    g.data = P.lairs.population.markAbsent(g.data, [{ roleKey: g.data.roles[0].key, count: 1, reason: 'Посланец' }]);
    g.data.roles[0].recordedWatch = { active: false, note: null, starts: 0 };
    const troll = new Function('return (' + trollCode + ')')()(P).state;
    const loot = new Function('return (' + treasureCode + ')')()(P, C, c, troll);
    st.treasure = troll.treasure;
    const e = C.entity(c, 'encounter', st, { groupId: g.id, treasureId: loot.id });
    if (linked) {
      const castle = P.lairs.create('elf', { population: [{ key: 'court', creatureId: 'elf', count: 120 }] }, P.createRollSource([]));
      const residents = C.entity(c, 'group', castle.population, { articleId: 'elf', saved: true });
      const lair = C.entity(c, 'lair', castle, { groupId: residents.id, saved: true });
      g.atLairId = lair.id;
    }
    c.current = { encounterId: e.id, encounter: st, encounterMode: 'manual', treasureBuyers: {} };
    PSIUCampaignUI.import(C.encode(c));
    window.__rolls = 0;
    Math.random = () => { window.__rolls++; return 0.2; };
    return { encounterId: e.id, groupId: g.id, treasureId: loot.id, artifactId: c.artifacts.instances[0].id,
      roles: g.data.roles, absent: g.data.absent };
  }, { people, linked, trollCode: makeTroll.toString(), treasureCode: makeTreasure.toString() });
}

async function records(page, id) {
  return page.evaluate(id => {
    const C = PSIUCampaign;
    const c = C.decode(PSIUCampaignUI.snapshot());
    const e = C.find(c, id);
    const l = C.find(c, e.lairId);
    return { e, l, party: C.find(c, e.groupId), residents: l && C.find(c, l.groupId),
      loot: C.find(c, e.treasureId), artifacts: c.artifacts.instances,
      groups: c.entities.filter(entity => entity.kind === 'group').length,
      lairs: c.entities.filter(entity => entity.kind === 'lair').length,
      treasures: c.entities.filter(entity => entity.kind === 'treasure').length };
  }, id);
}

async function prepare(page) {
  await page.click('[data-tab="encounter"]');
  await page.click('[data-act="lair-prepare"]');
  await page.click('[data-tab="lair"]');
}

async function reload(page) {
  await page.evaluate(() => { if (!PSIUCampaignUI.flush()) throw new Error('Save failed'); });
  await page.addInitScript(() => { window.__rolls = 0; Math.random = () => { window.__rolls++; return 0.2; }; });
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  await page.click('[data-tab="lair"]');
}

async function choose(page, decision, value) {
  await page.selectOption('#lairPending [data-decision-id="' + decision + '"]', String(value));
  await page.click('#lairPending [data-act="lair-apply"]');
}

(async () => {
  await check('elf castle: save the encounter, resume the census, preserve the original treasure and role facts', async page => {
    const ids = await initialize(page, 'elf');
    await page.click('[data-tab="encounter"]');
    await page.click('[data-campaign="save-encounter"]');
    await prepare(page);
    const output = page.locator('#lairOutput');
    assert.match(await output.innerText(), /Известный отряд/);
    await choose(page, 'populationMembership', 1);
    assert.match(await output.innerText(), /Полное население не определено/);
    assert.match(await output.innerText(), /Известные обитатели/);
    await page.click('[data-campaign="save-lair"]');
    const pending = await records(page, ids.encounterId);
    assert.equal(pending.l.data.populationScope, 'partial');
    assert.equal(pending.residents.id, ids.groupId);
    await reload(page);
    assert.equal(await page.evaluate(() => __rolls), 0);
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '4');
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await output.innerText(), /не помещаются/);
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '13');
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await output.innerText(), /Полное население/);
    const done = await records(page, ids.encounterId);
    assert.equal(done.residents.data.total, 13);
    assert.equal(done.e.history.generation.total, 5);
    assert.equal(done.residents.id, ids.groupId);
    assert.deepEqual(done.residents.data.roles.slice(0, ids.roles.length), ids.roles);
    assert.deepEqual(done.residents.data.absent, ids.absent);
    assert.equal(done.loot.id, ids.treasureId);
    assert.equal(done.artifacts[0].id, ids.artifactId);
    assert.deepEqual(done.loot, pending.loot);
    assert.equal(await page.evaluate(() => __rolls), 0);
    await reload(page);
    await page.click('[data-tab="encounter"]');
    await page.click('[data-act="lair-open"]');
    const reopened = await records(page, ids.encounterId);
    assert.equal(reopened.l.id, done.l.id);
    assert.deepEqual(reopened.residents, done.residents);
    assert.equal(reopened.groups, 1);
    assert.equal(reopened.lairs, 1);
    assert.equal(reopened.treasures, 1);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('goblin lair: travelling bugbears stay with the encounter while residents keep their recorded roles', async page => {
    const ids = await initialize(page, 'goblin');
    await prepare(page);
    await choose(page, 'populationMembership', 1);
    await choose(page, 'resident:bugbears', 0);
    await page.fill('#lairPending [data-decision-id="mainGuard"]', '10');
    const side = page.locator('#lairPending input[data-decision-id^="sideGuard:"]');
    for (const field of await side.all()) await field.fill('2');
    await page.click('#lairPending [data-act="lair-apply"]');
    const done = await records(page, ids.encounterId);
    assert.equal(done.l.data.status, 'ready');
    assert.equal(done.party.id, ids.groupId);
    assert.equal(done.party.data.byRole.bugbears, 3);
    assert.equal(done.residents.data.allTotal, 76);
    assert.equal(done.residents.data.byRole.unarmored, 27);
    assert.equal(done.residents.data.byRole.bugbears, undefined);
    assert.deepEqual(done.residents.data.absent, ids.absent);
    assert.notEqual(done.residents.id, done.party.id);
    assert.equal(done.l.treasureId, ids.treasureId);
    assert.equal(done.treasures, 1);
    await reload(page);
    assert.deepEqual(await records(page, ids.encounterId), done);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('a party linked to an already known castle keeps its own roster', async page => {
    const ids = await initialize(page, 'elf', true);
    await prepare(page);
    const done = await records(page, ids.encounterId);
    assert.equal(done.lairs, 1);
    assert.equal(done.groups, 2);
    assert.equal(done.party.id, ids.groupId);
    assert.equal(done.party.data.total, 5);
    assert.equal(done.residents.data.total, 120);
    assert.equal(done.residents.data.roles[0].key, 'court');
    assert.equal(done.loot.id, ids.treasureId);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
