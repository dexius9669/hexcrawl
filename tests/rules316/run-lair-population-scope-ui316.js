#!/usr/bin/env node
// II7-013 (revised scope): public encounter -> discovered lair workflows in Chromium.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const url = pathToFileURL(process.env.PSIU_HTML || path.resolve(__dirname, '../../DaD_Hexcrawl.html')).href;
const launch = {
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: process.env.CHROMIUM_SINGLE_PROCESS === '1'
    ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : []
};
let passed = 0;
let failed = 0;

async function test(name, run) {
  const browser = await chromium.launch(launch);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(url);
    await page.waitForFunction(() => !!window.PSIUCampaignUI);
    await run(page);
    assert.deepEqual(errors, []);
    passed++;
    console.log('ok   ' + name);
  } catch (error) {
    failed++;
    console.error('FAIL ' + name + '\n' + error.stack);
  } finally {
    await browser.close();
  }
}

async function tab(page, name) {
  await page.click('.tab-btn[data-tab="' + name + '"]');
}

async function snapshot(page) {
  return page.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    return {
      current: {
        encounterId: c.current.encounterId || null,
        lairId: c.current.lairId || null,
        treasureId: c.current.treasureId || null
      },
      entities: c.entities.map(e => ({
        id: e.id, kind: e.kind, saved: e.saved, groupId: e.groupId || null,
        lairId: e.lairId || null, treasureId: e.treasureId || null,
        articleId: e.data && e.data.articleId,
        total: e.data && (e.data.population ? e.data.population.total : e.data.total),
        generation: e.data && e.data.generation ? {
          kind: e.data.generation.kind,
          total: e.data.generation.total
        } : null
      })),
      artifacts: c.artifacts.instances.map(i => ({ id: i.id, treasureId: i.treasureId || null }))
    };
  });
}


async function flush(page) {
  assert.ok(await page.evaluate(() => PSIUCampaignUI.flush()));
}

async function noRandom(page) {
  await page.evaluate(() => {
    window.__calls = 0;
    Math.random = () => {
      window.__calls++;
      throw new Error('Unexpected gameplay RNG');
    };
  });
}

async function manual(page, article, total) {
  await tab(page, 'encounter');
  await page.selectOption('#encMode', 'manual');
  await page.fill('#encArticle', article);
  if (total != null) await page.fill('#encTotal', String(total));
  await page.click('#encGenerate');
  await page.waitForTimeout(80);
}

async function applyPending(page, container) {
  if (!(await page.locator(container).count())) return;
  for (const input of await page.locator(container + ' input[data-decision-id]').all()) {
    const min = (await input.getAttribute('min')) || '1';
    await input.fill(min);
  }
  for (const select of await page.locator(container + ' select[data-decision-id]').all()) {
    await select.selectOption({ index: 0 });
  }
  await page.locator(container + ' button[data-act]').last().click();
  await page.waitForTimeout(120);
}

async function openLairDetails(page) {
  const summary = page.locator('#campaign-lair summary:has-text("Заметки и изменения")');
  if (await summary.count()) await summary.click();
}

(async () => {
await test('ordinary wolf encounter survives reload without a persistent population record', async page => {
  const before = await page.evaluate(() => hexes.reduce((n, h) => n + h.objects.length, 0));
  await manual(page, 'Волк', 4);
  let s = await snapshot(page);
  assert.equal(s.entities.filter(e => e.kind === 'group').length, 0);
  assert.equal(await page.locator('#campaignGroup [data-campaign="known-encounter"]').count(), 0);
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  s = await snapshot(page);
  assert.equal(s.entities.filter(e => e.kind === 'group').length, 0);
  const encounter = s.entities.find(e => e.kind === 'encounter');
  assert.ok(encounter && encounter.generation.kind === 'ordinary' && encounter.generation.total === 4);
  assert.equal(await page.evaluate(() => hexes.reduce((n, h) => n + h.objects.length, 0)), before);
});

await test('ordinary encounter without a discovered lair cannot become a permanent campaign record', async page => {
  await manual(page, 'Волк', 4);
  assert.equal(await page.locator('#campaign-encounter [data-campaign="save-encounter"]').count(), 0);
  assert.equal(await page.locator('#campaign-encounter [data-campaign="link-encounter"]').count(), 0);
  assert.match(await page.locator('#campaign-encounter').innerText(), /Временная встреча/);
  await page.evaluate(() => {
    for (const action of ['save-encounter', 'link-encounter']) {
      const button = document.createElement('button');
      button.id = 'probe-' + action;
      button.dataset.campaign = action;
      button.textContent = action;
      document.body.appendChild(button);
    }
  });
  let s = await snapshot(page);
  const temporaryId = s.current.encounterId;
  const revision = await page.evaluate(() => PSIUCampaign.decode(PSIUCampaignUI.snapshot()).revision);
  await page.click('#probe-save-encounter');
  await page.waitForTimeout(40);
  assert.match(await page.locator('#campaignStatus').innerText(), /без обнаруженного логова/);
  assert.equal(await page.evaluate(() => PSIUCampaign.decode(PSIUCampaignUI.snapshot()).revision), revision);
  await page.click('#probe-link-encounter');
  await page.waitForTimeout(40);
  assert.match(await page.locator('#campaignStatus').innerText(), /без обнаруженного логова/);
  assert.equal(await page.locator('#campaignAssociation').isVisible(), false);
  s = await snapshot(page);
  const temporary = s.entities.find(e => e.id === temporaryId);
  assert.ok(temporary && temporary.saved === false && temporary.lairId === null && temporary.generation.total === 4);
  assert.equal(s.entities.filter(e => e.kind === 'encounter' && e.saved).length, 0);
  assert.equal(await page.locator('#campaign-encounter summary:has-text("История встреч")').count(), 0);

  await flush(page);
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  s = await snapshot(page);
  const restored = s.entities.find(e => e.id === temporaryId);
  assert.ok(restored && restored.saved === false && restored.generation.total === 4);
  assert.equal(s.current.encounterId, temporaryId);
  assert.equal(s.entities.filter(e => e.kind === 'encounter' && e.saved).length, 0);

  const legacyRaw = fs.readFileSync(path.join(__dirname, 'fixtures/campaign-ii6b.json'), 'utf8');
  const legacyId = JSON.parse(legacyRaw).entities.find(e => e.kind === 'encounter' && e.saved && !e.lairId).id;
  await page.evaluate(raw => PSIUCampaignUI.import(raw), legacyRaw);
  await page.evaluate(id => PSIUCampaignUI.open(id), legacyId);
  assert.equal(await page.evaluate(() => PSIUCampaign.decode(PSIUCampaignUI.snapshot()).current.encounterId), legacyId);
  assert.equal(await page.evaluate(id => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    return PSIUCampaign.find(c, id).saved;
  }, legacyId), true);
  assert.ok((await page.locator('#encOutput').innerText()).includes('Волк'));
});

await test('goblin encounter discovers a normative lair, separate treasure, saved changes and a non-regenerating visit', async page => {
  await page.evaluate(() => { Math.random = () => 0.1; });
  await manual(page, 'Гоблин', 30);
  await page.click('#encOutput [data-act="lair-prepare"]');
  await page.waitForTimeout(120);
  await tab(page, 'lair');
  await applyPending(page, '#lairPending');
  assert.ok(await page.locator('#lairPending').count() === 0, 'lair completes after only its normative guard decision');
  let state = await page.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const l = c.entities.find(e => e.kind === 'lair');
    const g = c.entities.find(e => e.id === l.groupId);
    const t = c.entities.find(e => e.id === l.treasureId);
    const e = c.entities.find(x => x.kind === 'encounter');
    return {
      lairId: l.id, groupId: g && g.id, treasureId: t && t.id,
      pop: l.data.population, byRole: l.data.population.byRole,
      treasureData: t && t.data, encounterTotal: e.data.generation.total,
      encounterLocation: e.data.location, discoveryRoll: e.data.discovery && e.data.discovery.roll,
      encounterLairId: e.lairId, encounterGroupId: e.groupId || null,
      encounterTreasureId: e.treasureId || null,
      groups: c.entities.filter(x => x.kind === 'group').length
    };
  });
  assert.equal(state.pop.total, 45);
  assert.equal(state.pop.allTotal, 46);
  assert.deepEqual(state.byRole, { unarmored: 24, armored: 6, bugbears: 15, king: 1 });
  assert.equal(state.encounterLocation, 'lair');
  assert.equal(state.discoveryRoll, 1);
  assert.equal(state.encounterTotal, 45, 'in-lair encounter roster remains historical and temporary');
  assert.equal(state.encounterLairId, state.lairId);
  assert.equal(state.encounterGroupId, null, 'encounter party is not made lair membership');
  assert.equal(state.groups, 1);
  assert.equal(state.treasureData.status, 'aggregate');
  const treasureBefore = JSON.stringify(state.treasureData);
  const ids = { lairId: state.lairId, groupId: state.groupId, treasureId: state.treasureId };

  await page.click('[data-campaign="save-lair"]');
  await openLairDetails(page);
  await page.selectOption('#campaignRole', 'unarmored');
  await page.selectOption('#campaignChange', 'loss');
  await page.fill('#campaignCount', '10');
  await page.click('[data-campaign="population"]');
  state = await page.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const l = c.entities.find(e => e.kind === 'lair');
    const g = c.entities.find(e => e.id === l.groupId);
    const t = c.entities.find(e => e.id === l.treasureId);
    return { pop: g.data, treasureId: t.id, treasureData: t.data };
  });
  assert.equal(state.pop.total, 35);
  assert.equal(state.treasureId, ids.treasureId);
  assert.equal(JSON.stringify(state.treasureData), treasureBefore);

  await flush(page);
  await page.addInitScript(() => { window.__calls = 0; Math.random = () => { window.__calls++; throw new Error('Unexpected RNG'); }; });
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  const restored = await page.evaluate(ids => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const l = c.entities.find(e => e.id === ids.lairId);
    const g = c.entities.find(e => e.id === ids.groupId);
    const t = c.entities.find(e => e.id === ids.treasureId);
    const e = c.entities.find(x => x.kind === 'encounter');
    return { pop: g.data, treasureId: t.id, treasureData: t.data, encounterLairId: e.lairId };
  }, ids);
  assert.equal(restored.pop.total, 35);
  assert.equal(restored.treasureId, ids.treasureId);
  assert.equal(JSON.stringify(restored.treasureData), treasureBefore);
  assert.equal(await page.evaluate(() => __calls), 0);

  await tab(page, 'lair');
  await openLairDetails(page);
  await noRandom(page);
  await page.click('[data-campaign="visit"]');
  await page.waitForTimeout(120);
  const visit = await page.evaluate(ids => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const events = c.entities.filter(e => e.kind === 'encounter');
    const latest = events[events.length - 1];
    const l = c.entities.find(e => e.id === ids.lairId);
    const g = c.entities.find(e => e.id === ids.groupId);
    return {
      kind: latest.data.generation.kind,
      total: latest.data.generation.total,
      groupId: latest.groupId,
      lairId: latest.lairId,
      lairPop: g.data.total,
      lairIdNow: l.id,
      lairTreasureId: l.treasureId
    };
  }, ids);
  assert.equal(visit.kind, 'known');
  assert.equal(visit.total, 35);
  assert.equal(visit.groupId, ids.groupId);
  assert.equal(visit.lairId, ids.lairId);
  assert.equal(visit.lairPop, 35);
  assert.equal(visit.lairIdNow, ids.lairId);
  assert.equal(visit.lairTreasureId, ids.treasureId);
  assert.equal(await page.evaluate(() => __calls), 0);
});

await test('elf encounter discovers a castle only after the Referee sets its population and survives reload', async page => {
  await page.evaluate(() => { Math.random = () => 0.1; });
  await manual(page, 'Эльф', 5);
  assert.equal(await page.locator('#encPending [data-act="pending-continue"]').count(), 1);
  assert.equal(await page.locator('#encPendingSpellcaster').count(), 1);
  await page.locator('#encPending [data-act="pending-continue"]').click();
  await page.waitForTimeout(120);
  await page.click('#encOutput [data-act="lair-prepare"]');
  await page.waitForTimeout(120);
  await tab(page, 'lair');
  assert.equal(await page.locator('#lairPending [data-decision-id="castlePopulation"]').count(), 1);
  assert.equal(await page.locator('#lairPending [data-decision-id="populationMembership"]').count(), 0);
  const pendingText = await page.locator('#lairOutput').innerText();
  assert.match(pendingText, /Полное население эльфийского замка/);
  await page.fill('#lairPending [data-decision-id="castlePopulation"]', '13');
  await page.locator('#lairPending [data-act="lair-apply"]').click();
  await page.waitForTimeout(120);
  let state = await page.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const l = c.entities.find(e => e.kind === 'lair');
    const e = c.entities.find(x => x.kind === 'encounter');
    return {
      total: l.data.population.total, encounterTotal: e.data.generation.total,
      encounterGroupId: e.groupId || null, groupTotal: c.entities.find(x => x.id === l.groupId).data.total
    };
  });
  assert.equal(state.total, 13);
  assert.equal(state.encounterTotal, 5);
  assert.equal(state.encounterGroupId, null);
  assert.equal(state.groupTotal, 13);
  const lairId = await page.evaluate(() => PSIUCampaign.decode(PSIUCampaignUI.snapshot()).entities.find(e => e.kind === 'lair').id);
  await page.click('[data-campaign="save-lair"]');
  await flush(page);
  await page.addInitScript(() => { window.__calls = 0; Math.random = () => { window.__calls++; throw new Error('Unexpected RNG'); }; });
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  const back = await page.evaluate(id => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const l = c.entities.find(e => e.id === id);
    return { total: l.data.population.total, encounterTotal: c.entities.find(e => e.kind === 'encounter').data.generation.total };
  }, lairId);
  assert.equal(back.total, 13);
  assert.equal(back.encounterTotal, 5);
  assert.equal(await page.evaluate(() => __calls), 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
