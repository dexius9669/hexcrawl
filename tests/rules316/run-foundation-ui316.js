#!/usr/bin/env node
// II.7.1a: реальные публичные действия в Chromium; отсутствие браузера — ошибка.
'use strict';
const assert = require('assert');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = 'file://' + path.resolve(__dirname, '../../DaD_Hexcrawl.html');
let passed = 0, failed = 0;
const args = process.env.CHROMIUM_SINGLE_PROCESS === '1'
  ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : [];

async function test(name, fn, mobile = false) {
  // Separate browser also works in restricted single-process headless hosts.
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args });
  try {
    const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.goto(url);
    await page.waitForFunction(() => !!window.PSIUCampaignUI);
    await random(page);
    await fn(page);
    assert.deepStrictEqual(errors, []);
    console.log('ok   ' + name); passed++;
  } catch (e) {
    console.error('FAIL ' + name + '\n' + e.stack); failed++;
  } finally { await browser.close(); }
}
async function tab(p, id) { await p.click('.tab-btn[data-tab="' + id + '"]'); }
async function random(p, faces = []) {
  await p.evaluate(faces => {
    window.__calls = 0;
    window.__faces = faces.slice();
    Math.random = () => { window.__calls++; return window.__faces.length ? window.__faces.shift() : 0; };
  }, faces);
}
async function snapshot(p) { return p.evaluate(() => JSON.parse(PSIUCampaignUI.snapshot())); }
function current(c, kind) { return c.entities.find(e => e.id === c.current[kind + 'Id']); }
async function manual(p, article, lair = false) {
  await tab(p, 'encounter');
  await p.selectOption('#encMode', 'manual');
  await p.fill('#encArticle', article);
  if (lair) {
    await p.locator('#encForm summary:has-text("Уточнения и проверки")').click();
    await p.check('#encLairContext');
  }
}
async function bounds(input, min, max) {
  assert.strictEqual(await input.getAttribute('min'), String(min));
  assert.strictEqual(await input.getAttribute('max'), max === null ? null : String(max));
}
async function saveAndReload(p, kind) {
  const id = current(await snapshot(p), kind).id;
  if (kind === 'encounter') {
    assert.strictEqual(await p.locator('[data-campaign="save-encounter"]').count(), 0);
    assert.ok(await p.evaluate(() => PSIUCampaignUI.flush()));
  } else {
    await p.locator('[data-campaign="save-' + kind + '"]').first().click();
    await p.waitForFunction(id => {
      const raw = localStorage.getItem('psiu316CampaignV1');
      return raw && JSON.parse(raw).entities.some(e => e.id === id && e.saved);
    }, id);
  }
  await p.reload();
  await p.waitForFunction(() => !!window.PSIUCampaignUI);
  await random(p);
  await tab(p, kind === 'lair' ? 'lair' : 'encounter');
  assert.strictEqual(current(await snapshot(p), kind).id, id);
  return id;
}

(async () => {
  const cases = [
    { name: 'Огр вне логова', article: 'Огр', min: 1, max: 4, bad: [0, 5, 999] },
    { name: 'Огр в логове', article: 'Огр', lair: true, min: 11, max: 20, bad: [10, 21, 30] },
    { name: 'Кабан', article: 'Кабан', min: 2, max: 20, bad: [1, 21] },
    { name: 'Волк', article: 'Волк', min: 2, max: 20, bad: [1, 21] },
    { name: 'Дозор тэнгу', article: 'Тэнгу', min: 1, max: 10, bad: [0, 11] }
  ];
  for (const c of cases) await test('068 UI: ' + c.name + ', initial and pending bounds/rejection/continuation', async p => {
    await manual(p, c.article, c.lair);
    const initial = p.locator('#encTotal');
    await bounds(initial, c.min, c.max);
    for (const n of c.bad.concat([2.5, -1])) {
      const before = current(await snapshot(p), 'encounter');
      const calls = await p.evaluate(() => __calls);
      await initial.fill(String(n));
      await p.click('#encGenerate');
      assert.strictEqual(await initial.evaluate(el => el.checkValidity()), false);
      assert.deepStrictEqual(current(await snapshot(p), 'encounter'), before);
      assert.strictEqual(await p.evaluate(() => __calls), calls);
    }
    for (const n of [c.min, c.max]) {
      await initial.fill(String(n)); await p.click('#encGenerate');
      assert.strictEqual(current(await snapshot(p), 'encounter').data.generation.total, n);
    }
    await initial.fill(''); await p.click('#encGenerate');
    const input = p.locator('#encPending [data-decision-id="total"]');
    await bounds(input, c.min, c.max);
    const pending = current(await snapshot(p), 'encounter');
    const calls = await p.evaluate(() => __calls);
    for (const n of c.bad.concat([2.5, -1])) {
      await input.fill(String(n));
      await p.locator('#encPending [data-act="pending-continue"]').click();
      assert.deepStrictEqual(current(await snapshot(p), 'encounter').data, pending.data);
      assert.strictEqual(await p.evaluate(() => __calls), calls);
    }
    await input.fill(String(c.min));
    await p.locator('#encPending [data-act="pending-continue"]').click();
    const done = current(await snapshot(p), 'encounter');
    assert.strictEqual(done.id, pending.id);
    assert.strictEqual(done.data.generation.total, c.min);
    if (pending.data.generation.result) assert.deepStrictEqual(done.data.generation.result, pending.data.generation.result);
    assert.deepStrictEqual(done.data.rolls.slice(0, pending.data.rolls.length), pending.data.rolls);
  });

  await test('067 UI: temporary pending ogre survives reload with successful treasure check, then continues', async p => {
    await random(p, [0, 0, 0.99, 0.75]); // 1+1=2 вне логова, затем 6+5=11 проверка наличия монет
    await manual(p, 'Огр'); await p.click('#encGenerate');
    const before = current(await snapshot(p), 'encounter');
    assert.strictEqual(before.data.generation.result.treasureRoll, 11);
    const id = await saveAndReload(p, 'encounter');
    const restored = current(await snapshot(p), 'encounter');
    assert.strictEqual(restored.id, before.id);
    assert.deepStrictEqual(restored.data.generation.result, before.data.generation.result);
    assert.deepStrictEqual(restored.data.rolls, before.data.rolls);
    await bounds(p.locator('#encPending [data-decision-id="total"]'), 1, 4);
    await p.fill('#encPending [data-decision-id="total"]', '999');
    await p.locator('#encPending [data-act="pending-continue"]').click();
    assert.deepStrictEqual(current(await snapshot(p), 'encounter').data, restored.data);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await p.fill('#encPending [data-decision-id="total"]', '4');
    await p.locator('#encPending [data-act="pending-continue"]').click();
    const done = current(await snapshot(p), 'encounter');
    assert.strictEqual(done.id, id);
    assert.strictEqual(done.data.generation.kind, 'special');
    assert.deepStrictEqual(done.data.generation.result, before.data.generation.result);
    assert.deepStrictEqual(done.data.rolls.slice(0, before.data.rolls.length), before.data.rolls);
    assert.strictEqual(done.data.rolls.filter(r => r.purpose === '2к6 добычи огра').length, 2);
  });

  await test('010 UI mobile: pending ogre lair rejects invalid input, reloads and continues', async p => {
    await tab(p, 'lair');
    await p.selectOption('#lairPeople', 'ogre');
    await p.click('#lairGenerate');
    const a = p.locator('#lairOutput [data-decision-id="ogres"]');
    const b = p.locator('#lairOutput [data-decision-id="ogreFemales"]');
    await bounds(a, 11, 20);
    const before = current(await snapshot(p), 'lair');
    for (const n of [30, 15.5, -1]) {
      const calls = await p.evaluate(() => __calls);
      await a.fill(String(n)); await b.fill('4');
      await p.locator('#lairOutput [data-act="lair-apply"]').click();
      assert.deepStrictEqual(current(await snapshot(p), 'lair').data, before.data);
      assert.strictEqual(await p.evaluate(() => __calls), calls);
    }
    await saveAndReload(p, 'lair');
    assert.deepStrictEqual(current(await snapshot(p), 'lair').data.values, {});
    await p.fill('#lairOutput [data-decision-id="ogres"]', '15');
    await p.fill('#lairOutput [data-decision-id="ogreFemales"]', '4');
    await p.locator('#lairOutput [data-act="lair-apply"]').click();
    const done = current(await snapshot(p), 'lair');
    assert.strictEqual(done.id, before.id);
    assert.strictEqual(done.data.status, 'ready');
    assert.strictEqual(done.data.values.ogres, 15);
    assert.strictEqual(done.data.values.ogreFemales, 4);
    assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, true);

  await test('068 UI: an unknown maximum stays unbounded, including values above the old UI cap', async p => {
    await manual(p, 'Минотавр');
    await bounds(p.locator('#encTotal'), 1, null);
    await p.click('#encGenerate');
    await bounds(p.locator('#encPending [data-decision-id="total"]'), 1, null);
    await p.fill('#encPending [data-decision-id="total"]', '100001');
    await p.locator('#encPending [data-act="pending-continue"]').click();
    assert.strictEqual(current(await snapshot(p), 'encounter').data.generation.total, 100001);
  });

  await test('068 UI: legacy V1 pending metadata displays current bounds after public JSON import', async p => {
    await manual(p, 'Волк'); await p.click('#encGenerate');
    const raw = await p.evaluate(() => {
      const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
      const e = c.entities.find(e => e.id === c.current.encounterId);
      // Reconstruct only the old display metadata, not random outcomes or roles.
      for (const needs of [e.data.generation.needs, e.data.pending.needs]) {
        const total = needs.find(d => d.id === 'total'); total.min = 1; total.max = null;
      }
      return PSIUCampaign.encode(c);
    });
    await p.setInputFiles('#campaignImportFile', { name: 'legacy-pending.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
    await tab(p, 'encounter');
    await bounds(p.locator('#encPending [data-decision-id="total"]'), 2, 20);
    const before = current(await snapshot(p), 'encounter');
    await random(p);
    await p.fill('#encPending [data-decision-id="total"]', '1');
    await p.locator('#encPending [data-act="pending-continue"]').click();
    assert.deepStrictEqual(current(await snapshot(p), 'encounter').data, before.data);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
    await p.fill('#encPending [data-decision-id="total"]', '2');
    await p.locator('#encPending [data-act="pending-continue"]').click();
    assert.strictEqual(current(await snapshot(p), 'encounter').data.generation.total, 2);
  });

  await test('068 UI: explicit Referee correction to one wolf survives reload as temporary encounter', async p => {
    await manual(p, 'Волк'); await p.fill('#encTotal', '4'); await p.click('#encGenerate');
    await p.locator('#encOutput summary:has-text("Исправления и дополнительные проверки")').click();
    await p.fill('#encCorrectTotal', '1');
    await p.locator('#encOutput [data-act="correct-apply"]').click();
    assert.strictEqual(current(await snapshot(p), 'encounter').data.generation.total, 1);
    const id = await saveAndReload(p, 'encounter');
    const restored = current(await snapshot(p), 'encounter');
    assert.strictEqual(restored.id, id);
    assert.strictEqual(restored.data.generation.total, 1);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
  });

  await test('068 UI: saved lair revisit uses recorded post-loss population without RNG', async p => {
    await tab(p, 'lair');
    await p.selectOption('#lairPeople', 'goblin');
    await p.selectOption('#lairType', 'cave');
    await p.fill('#lairPopulation', '90');
    await p.click('#lairGenerate');
    if (await p.locator('#lairPending').count()) {
      for (const input of await p.locator('#lairPending input[data-decision-id]').all())
        await input.fill((await input.getAttribute('min')) || '1');
      await p.locator('#lairPending [data-act="lair-apply"]').last().click();
    }
    await p.click('[data-campaign="save-lair"]');
    const before = current(await snapshot(p), 'lair');
    await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
    await p.selectOption('#campaignRole', 'unarmored');
    await p.selectOption('#campaignChange', 'loss');
    await p.fill('#campaignCount', '30');
    await p.click('[data-campaign="population"]');
    const changed = await p.evaluate(() => {
      const c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
      return PSIUCampaign.find(c, c.current.lairId).data.population.total;
    });
    assert.strictEqual(changed, 75);
    await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
    await random(p);
    await p.click('[data-campaign="visit"]');
    const known = current(await snapshot(p), 'encounter');
    assert.strictEqual(known.data.generation.kind, 'known');
    assert.strictEqual(known.data.generation.total, 75);
    assert.strictEqual(known.groupId, before.groupId);
    assert.strictEqual(await p.evaluate(() => __calls), 0);
  });
  console.log('\nII.7.1a browser: ' + passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
