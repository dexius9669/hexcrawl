#!/usr/bin/env node
// II7-043/II7-044: focused public encounter discovery/location workflow in Chromium.
'use strict';

const assert = require('node:assert/strict');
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

async function queueFaces(page, faces) {
  await page.evaluate(faces => {
    const raw = faces.map(face => (face - 0.5) / 6);
    window.__calls = 0;
    window.__raw = raw;
    Math.random = () => {
      window.__calls++;
      if (!window.__raw.length) throw new Error('Unexpected gameplay RNG');
      return window.__raw.shift();
    };
  }, faces);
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

async function flush(page) {
  assert.ok(await page.evaluate(() => PSIUCampaignUI.flush()));
}

async function openEncounter(page, article, total) {
  await tab(page, 'encounter');
  await page.selectOption('#encMode', 'manual');
  await page.fill('#encArticle', article);
  if (total != null) await page.fill('#encTotal', String(total));
}

async function currentEncounter(page) {
  return page.evaluate(() => {
    const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    const id = c.current.encounterId;
    const e = c.entities.find(x => x.id === id) || c.entities.find(x => x.kind === 'encounter');
    return {
      id: e.id,
      saved: e.saved,
      groupId: e.groupId || null,
      lairId: e.lairId || null,
      data: e.data,
      groups: c.entities.filter(x => x.kind === 'group').length,
      lairs: c.entities.filter(x => x.kind === 'lair').length
    };
  });
}

async function reload(page) {
  await page.addInitScript(() => {
    window.__calls = 0;
    Math.random = () => {
      window.__calls++;
      throw new Error('Unexpected gameplay RNG');
    };
  });
  await page.reload();
  await page.waitForFunction(() => !!window.PSIUCampaignUI);
  await tab(page, 'encounter');
}

(async () => {
  await test('goblin roll 1 enters lair and reload preserves the completed discovery', async page => {
    await queueFaces(page, [1, 1, 3, 3]);
    await openEncounter(page, 'Гоблин');
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    let e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'lair');
    assert.equal(e.data.discovery.status, 'in-lair');
    assert.equal(e.data.discovery.roll, 1);
    assert.equal(e.data.generation.party.kind, 'lair');
    assert.equal(e.data.generation.total, 45);
    assert.equal(e.data.rolls.length, 4);
    assert.equal(await page.evaluate(() => __calls), 4);
    assert.equal(e.saved, false);
    assert.equal(e.groupId, null);
    assert.equal(e.lairs, 0);
    assert.equal(e.groups, 0);
    assert.match(await page.locator('#encOutput').innerText(), /В логове/);
    assert.match(await page.locator('#encOutput').innerText(), /Проверка обнаружения: 1/);

    await flush(page);
    await reload(page);
    e = await currentEncounter(page);
    assert.equal(e.data.location, 'lair');
    assert.deepEqual(e.data.discovery, { ...e.data.discovery, status: 'in-lair', roll: 1 });
    assert.equal(e.data.generation.party.kind, 'lair');
    assert.equal(e.data.rolls.length, 4);
    assert.equal(e.saved, false);
    assert.equal(await page.evaluate(() => __calls), 0);
    assert.match(await page.locator('#encOutput').innerText(), /В логове/);
  });

  await test('goblin roll 3 stays outside and remains a temporary encounter', async page => {
    await queueFaces(page, [3, 2, 3, 4, 5, 6, 1, 1, 3, 3]);
    await openEncounter(page, 'Гоблин');
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    const e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'outside');
    assert.equal(e.data.discovery.status, 'outside');
    assert.equal(e.data.discovery.roll, 3);
    assert.equal(e.data.generation.party.kind, 'outside');
    assert.equal(e.data.generation.total, 20);
    assert.equal(await page.evaluate(() => __calls), 10);
    assert.equal(e.saved, false);
    assert.equal(e.groups, 0);
    assert.match(await page.locator('#encOutput').innerText(), /Вне логова/);
  });

  await test('elf roll 8 asks for Spellcaster, survives reload, and resolves castle column with it', async page => {
    await queueFaces(page, [4, 4, 2, 3, 1, 3, 3]);
    await openEncounter(page, 'Эльф', 20);
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    let e = await currentEncounter(page);
    assert.equal(e.data.status, 'needs-context');
    assert.equal(e.data.stage, 'location');
    assert.deepEqual(e.data.pending.needs, ['spellcaster']);
    assert.equal(await page.evaluate(() => __calls), 0);
    assert.equal(await page.locator('#encPendingSpellcaster').count(), 1);
    assert.match(await page.locator('#encPending').innerText(), /Заклинатель/);

    await flush(page);
    await reload(page);
    assert.equal(await page.locator('#encPendingSpellcaster').count(), 1);
    await queueFaces(page, [4, 4, 2, 3, 1, 3, 3]);
    await page.check('#encPendingSpellcaster');
    await page.locator('#encPending [data-act="pending-continue"]').click();
    await page.waitForTimeout(120);
    e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'castle');
    assert.equal(e.data.discovery.status, 'entrance-found');
    assert.equal(e.data.discovery.roll, 8);
    assert.equal(e.data.discovery.found, true);
    assert.equal(e.data.generation.party.kind, 'small-raid');
    assert.equal(e.data.generation.total, 20);
    assert.equal(await page.evaluate(() => __calls), 7);
    assert.match(await page.locator('#encOutput').innerText(), /В замке/);

    await queueFaces(page, [4, 4, 2, 3, 1, 3, 3]);
    await flush(page);
    await reload(page);
    e = await currentEncounter(page);
    assert.equal(e.data.location, 'castle');
    assert.equal(e.data.discovery.status, 'entrance-found');
    assert.equal(e.data.discovery.roll, 8);
    assert.equal(e.data.generation.party.kind, 'small-raid');
    assert.equal(e.data.rolls.length, 7);
    assert.equal(await page.evaluate(() => __calls), 0);
  });

  await test('elf roll 8 without Spellcaster uses outside column', async page => {
    await queueFaces(page, [4, 4, 2, 3, 1, 4, 3, 3]);
    await openEncounter(page, 'Эльф', 20);
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#encPendingSpellcaster').count(), 1);
    await page.locator('#encPending [data-act="pending-continue"]').click();
    await page.waitForTimeout(120);
    const e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'outside');
    assert.equal(e.data.discovery.status, 'not-found');
    assert.equal(e.data.discovery.roll, 8);
    assert.equal(e.data.discovery.found, false);
    assert.equal(e.data.generation.party.kind, 'hunting');
    assert.equal(e.data.generation.total, 20);
    assert.equal(await page.evaluate(() => __calls), 8);
    assert.match(await page.locator('#encOutput').innerText(), /Вне логова/);
  });

  await test('explicit lair checkbox skips discovery and uses lair procedure without RNG', async page => {
    await openEncounter(page, 'Гоблин', 90);
    await page.locator('#encForm summary:has-text("Уточнения и проверки")').click();
    await page.check('#encLairContext');
    await queueFaces(page, [3, 3]);
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    const e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'lair');
    assert.equal(e.data.discovery.status, 'established');
    assert.equal(e.data.discovery.rng, false);
    assert.equal(e.data.generation.party.kind, 'lair');
    assert.equal(e.data.generation.total, 105);
    assert.equal(e.data.rolls.length, 2);
    assert.equal(e.data.rolls.every(r => r.purpose === '2к6 действия отряда'), true);
    assert.equal(await page.evaluate(() => __calls), 2);
    assert.match(await page.locator('#encOutput').innerText(), /установлено явно/);
  });

  await test('naga pending shore checkbox discovers palace and uses palace population', async page => {
    await queueFaces(page, [5, 6, 4, 3, 3, 3]);
    await openEncounter(page, 'Нага');
    await page.click('#encGenerate');
    await page.waitForTimeout(100);
    let e = await currentEncounter(page);
    assert.equal(e.data.status, 'needs-context');
    assert.deepEqual(e.data.pending.needs, ['shore']);
    assert.equal(await page.locator('#encPendingShore').count(), 1);
    assert.equal(await page.evaluate(() => __calls), 0);
    await page.check('#encPendingShore');
    await page.locator('#encPending [data-act="pending-continue"]').click();
    await page.waitForTimeout(120);
    e = await currentEncounter(page);
    assert.equal(e.data.status, 'completed');
    assert.equal(e.data.location, 'lair');
    assert.equal(e.data.discovery.status, 'in-lair');
    assert.equal(e.data.discovery.roll, 11);
    assert.equal(e.data.generation.result.palace, true);
    assert.equal(e.data.generation.result.palaceNaga, 3);
    assert.equal(e.data.generation.total, 3);
    assert.equal(await page.evaluate(() => __calls), 6);
    assert.match(await page.locator('#encOutput').innerText(), /В логове/);
    assert.equal(e.data.rolls.some(r => r.purpose === '2к6 подводного дворца'), false);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
