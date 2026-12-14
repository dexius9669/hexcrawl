// Focused II.6b workflows in the existing single-file application (Playwright).
'use strict';
const fs = require('fs'),
  path = require('path'),
  assert = require('assert');
let pw;
for (const p of [
  process.env.PLAYWRIGHT_PATH,
  'playwright',
  path.resolve(__dirname, '../../../fame-fortune_charsheet/node_modules/playwright'),
].filter(Boolean)) {
  try {
    pw = require(p);
    break;
  } catch {}
}
if (!pw) {
  console.log('SKIP: Playwright unavailable');
  process.exit(0);
}
const url = 'file://' + path.resolve(__dirname, '../../DaD_Hexcrawl.html');
let browser,
  passed = 0,
  failed = 0;
const singleProcess = process.env.CHROMIUM_SINGLE_PROCESS === '1';
const launchOptions = { headless: true, executablePath: process.env.CHROMIUM_PATH,
  args: singleProcess ? ['--no-sandbox', '--no-zygote', '--single-process', '--disable-gpu'] : [] };
async function test(name, fn, init) {
  if (process.env.TEST_FILTER && !new RegExp(process.env.TEST_FILTER, 'i').test(name)) return;
  const testBrowser = singleProcess ? await pw.chromium.launch(launchOptions) : browser;
  const context = await testBrowser.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('dialog', (d) => d.accept());
  try {
    if (init) await p.addInitScript(init);
    await p.goto(url);
    await p.waitForFunction(() => !!window.PSIUCampaignUI);
    await fn(p);
    assert.deepStrictEqual(errors, []);
    passed++;
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.error('FAIL ' + name + '\n' + e.stack);
    try {
      console.error('UI: ' + (await p.locator('#campaignStatus').innerText()));
    } catch {}
  } finally {
    if (singleProcess) await testBrowser.close();
    else await context.close();
  }
}
async function tab(p, t) {
  await p.click('.tab-btn[data-tab="' + t + '"]');
}
async function snap(p) {
  return p.evaluate(() => JSON.parse(PSIUCampaignUI.snapshot()));
}
async function restored(p) {
  return p.evaluate(() => {
    let c = PSIUCampaign.decode(PSIUCampaignUI.snapshot());
    return {
      id: c.id,
      mapId: c.map.id,
      revision: c.revision,
      entities: c.entities.map((e) => ({
        id: e.id,
        kind: e.kind,
        saved: e.saved,
        groupId: e.groupId,
        lairId: e.lairId,
        treasureId: e.treasureId,
        location: e.location,
        historyTotal: e.history?.generation?.total,
        total: e.data.population?.total || e.data.total,
        byRole: e.data.population?.byRole || e.data.byRole,
        structure: e.data.structure,
        coins: e.data.coins,
      })),
      artifacts: c.artifacts,
      currentIds: {
        encounterId: c.current.encounterId,
        lairId: c.current.lairId,
        treasureId: c.current.treasureId,
      },
    };
  });
}
async function manual(p, name, total) {
  await tab(p, 'encounter');
  await p.selectOption('#encMode', 'manual');
  await p.fill('#encArticle', name);
  if (total != null) await p.fill('#encTotal', String(total));
  await p.click('#encGenerate');
}
async function decisions(p, container) {
  for (const i of await p.locator(container + ' input[data-decision-id]').all()) {
    let min = Number((await i.getAttribute('min')) || 1);
    await i.fill(String(Math.max(1, min)));
  }
  for (const s of await p.locator(container + ' select[data-decision-id]').all())
    await s.selectOption({ index: 0 });
  await p
    .locator(container + ' button[data-act]')
    .last()
    .click();
}
async function goblin(p) {
  await tab(p, 'lair');
  await p.selectOption('#lairPeople', 'goblin');
  await p.selectOption('#lairType', 'cave-complex');
  await p.fill('#lairPopulation', '90');
  await p.click('#lairGenerate');
  if (await p.locator('#lairPending').count()) await decisions(p, '#lairPending');
  await p.click('[data-campaign="save-lair"]');
}
async function noRandom(p) {
  await p.evaluate(() => {
    window.__calls = 0;
    Math.random = () => {
      window.__calls++;
      throw Error('Unexpected gameplay RNG');
    };
  });
}
async function flush(p) {
  assert.ok(await p.evaluate(() => PSIUCampaignUI.flush()));
}
(async () => {
  if (!singleProcess) browser = await pw.chromium.launch(launchOptions);
  try {
    await test('temporary ordinary encounter reload and reopen without RNG', async (p) => {
      await manual(p, 'Волк', 4);
      assert.strictEqual(await p.locator('[data-campaign="save-encounter"]').count(), 0);
      let a = await restored(p),
        e = a.entities.find((e) => e.kind === 'encounter');
      assert.strictEqual(e.saved, false);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await noRandom(p);
      await p.evaluate((id) => PSIUCampaignUI.open(id), e.id);
      let b = await restored(p);
      assert.strictEqual(b.id, a.id);
      assert.strictEqual(b.currentIds.encounterId, e.id);
      assert.ok((await p.locator('#encOutput').innerText()).includes('Волк'));
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('paused encounter resumes after reload with completed rolls intact', async (p) => {
      await manual(p, 'Волк');
      assert.ok(await p.locator('#encPending').count());
      let a = await snap(p);
      let before = a.entities.find((e) => e.kind === 'encounter').data.rolls;
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await tab(p, 'encounter');
      assert.ok(await p.locator('#encPending').count());
      await p.locator('#encPending input[data-decision-id="total"]').fill('4');
      await p.locator('#encPending button[data-act="pending-continue"]').click();
      let b = await snap(p);
      assert.deepStrictEqual(
        b.entities.find((e) => e.kind === 'encounter').data.rolls.slice(0, before.length),
        before,
      );
      assert.ok((await p.locator('#encOutput').innerText()).includes('Волк'));
    });
    await test('lair parent hex association and open from map survive reload', async (p) => {
      await goblin(p);
      await p.click('[data-campaign="link-lair"]');
      await p.evaluate(() => selectHex(hexes[0]));
      await p.selectOption('#campaignLinkMode', 'hex');
      await p.click('[data-campaign="associate"]');
      let a = await restored(p),
        l = a.entities.find((e) => e.kind === 'lair');
      assert.strictEqual(l.location.q, undefined);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await tab(p, 'map');
      await p.evaluate(() => selectHex(hexes[0]));
      await noRandom(p);
      await p.locator('#campaignMapLinks [data-campaign="open"][data-record="' + l.id + '"]').click();
      assert.ok((await p.locator('#lairOutput').innerText()).includes('Пещерный комплекс'));
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('losses preserve goblin tunnels treasure and survive reload', async (p) => {
      await goblin(p);
      let a = await restored(p),
        l = a.entities.find((e) => e.kind === 'lair');
      await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
      await p.selectOption('#campaignRole', 'unarmored');
      await p.selectOption('#campaignChange', 'loss');
      await p.fill('#campaignCount', '30');
      await p.click('[data-campaign="population"]');
      let b = await restored(p),
        next = b.entities.find((e) => e.id === l.id);
      assert.strictEqual(next.byRole.unarmored + next.byRole.armored, 60);
      assert.strictEqual(next.structure.tunnelLengthM, l.structure.tunnelLengthM);
      assert.strictEqual(next.treasureId, l.treasureId);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      let c = await restored(p);
      assert.strictEqual(c.entities.find((e) => e.id === l.id).byRole.unarmored + next.byRole.armored, 60);
    });
    await test('marker movement rename deletion and replacement retain canonical lair', async (p) => {
      await goblin(p);
      await p.click('[data-campaign="link-lair"]');
      await p.evaluate(() => selectFine(hexes[0].fineCells[0]));
      await p.selectOption('#campaignLinkMode', 'marker');
      await p.click('[data-campaign="associate"]');
      let a = await restored(p),
        l = a.entities.find((e) => e.kind === 'lair');
      assert.ok(l.location.objectId);
      await p.evaluate((id) => {
        let f = findObjectById(id);
        let h = hexes.find((h) => h.col === 1 && h.row === 0),
          cell = h.fineCells[0];
        f.h.objects.splice(f.h.objects.indexOf(f.o), 1);
        h.objects.push(f.o);
        setObjectCell(f.o, cell);
        f.o.name = 'Известный вход';
        saveMapState();
      }, l.location.objectId);
      let b = await restored(p);
      assert.strictEqual(b.entities.find((e) => e.id === l.id).location.col, 1);
      await p.evaluate((id) => deleteObject(findObjectById(id).o), l.location.objectId);
      let c = await restored(p);
      assert.ok(!c.entities.find((e) => e.id === l.id).location.objectId);
      const oldMap = c.mapId;
      await p.evaluate(() => initMap());
      let d = await restored(p);
      assert.notStrictEqual(d.mapId, oldMap);
      assert.strictEqual(d.entities.find((e) => e.id === l.id).location.mapId, oldMap);
      assert.strictEqual(d.entities.find((e) => e.id === l.id).treasureId, l.treasureId);
    });
    await test('two lairs in one subhex have independent stable identities', async (p) => {
      await goblin(p);
      await p.click('[data-campaign="link-lair"]');
      await p.evaluate(() => selectFine(hexes[0].fineCells[0]));
      await p.selectOption('#campaignLinkMode', 'fine');
      await p.click('[data-campaign="associate"]');
      await goblin(p);
      await p.click('[data-campaign="link-lair"]');
      await p.selectOption('#campaignLinkMode', 'fine');
      await p.click('[data-campaign="associate"]');
      const c = await restored(p),
        ls = c.entities.filter((e) => e.kind === 'lair');
      assert.strictEqual(ls.length, 2);
      assert.notStrictEqual(ls[0].groupId, ls[1].groupId);
      assert.notStrictEqual(ls[0].treasureId, ls[1].treasureId);
      assert.strictEqual(ls[0].location.q, ls[1].location.q);
    });
    await test('partial coin removal and invalid quantity do not recreate treasure', async (p) => {
      await tab(p, 'treasure');
      await p.evaluate(() => {
        Math.random = () => 0.5;
      });
      await p.selectOption('#treasureKind', 'cache');
      await p.click('#treasureButton');
      let a = await snap(p);
      let t = a.entities.find((e) => e.kind === 'treasure');
      let cache = t.data.items[0],
        metal = cache.coins.bronze ? 'bronze' : cache.coins.silver ? 'silver' : 'gold';
      let old = cache.coins[metal];
      assert.ok(old > 0);
      await p.locator('#treasureOutput .campaign-removal summary').first().click();
      await p.locator('#treasureOutput [data-coin-metal]').first().selectOption(metal);
      await p.locator('#treasureOutput [data-coin-quantity]').first().fill('1');
      await p.locator('#treasureOutput [data-campaign="treasure-remove"]').first().click();
      let b = await snap(p);
      assert.strictEqual(b.entities.find((e) => e.id === t.id).data.items[0].coins[metal], old - 1);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      let c = await snap(p);
      assert.strictEqual(c.entities.find((e) => e.id === t.id).data.items[0].coins[metal], old - 1);
    });
    await test('artifact instances and two-cup availability survive reload import', async (p) => {
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'artifact');
      await p.selectOption('#tArtifact', '19');
      await p.click('#treasureButton');
      let a = await restored(p);
      assert.strictEqual(a.artifacts.instances.length, 1);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'artifact');
      await p.selectOption('#tArtifact', '19');
      await p.click('#treasureButton');
      let b = await restored(p);
      assert.strictEqual(b.artifacts.instances.length, 2);
      assert.notStrictEqual(b.artifacts.instances[0].id, b.artifacts.instances[1].id);
      let raw = await p.evaluate(() => PSIUCampaignUI.snapshot());
      await p.evaluate((raw) => PSIUCampaignUI.import(raw), raw);
      assert.deepStrictEqual((await restored(p)).artifacts.instances, b.artifacts.instances);
      await p.click('#treasureButton');
      assert.ok((await p.locator('#treasureOutput').innerText()).includes('След истории'));
    });
    await test('complete export import preserves identity and lazy expansion', async (p) => {
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'hoard');
      await p.click('#treasureButton');
      await p.locator('#treasureOutput button[data-act="hoard-expand"]').first().click();
      await p.click('[data-campaign="save-treasure"]');
      const before = await snap(p);
      await p.locator('.campaign-controls summary').click();
      const [download] = await Promise.all([p.waitForEvent('download'), p.click('[data-campaign="export"]')]);
      const raw = fs.readFileSync(await download.path(), 'utf8');
      await noRandom(p);
      assert.ok(await p.evaluate((raw) => PSIUCampaignUI.import(raw), raw));
      const after = await snap(p);
      assert.strictEqual(after.id, before.id);
      assert.deepStrictEqual(after.entities, before.entities);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('invalid import and finite artifact conflicts preserve active campaign', async (p) => {
      await manual(p, 'Волк', 4);
      let before = await p.evaluate(() => PSIUCampaignUI.snapshot());
      let result = await p.evaluate(() => {
        try {
          PSIUCampaignUI.import('{');
          return false;
        } catch {
          return true;
        }
      });
      assert.ok(result);
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.snapshot()), before);
      await p.locator('.campaign-controls summary').click();
      await p.setInputFiles('#campaignImportFile', {
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{'),
      });
      await p.waitForTimeout(100);
      assert.ok((await p.locator('#campaignStatus').innerText()).includes('Импорт отклонён'));
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.snapshot()), before);
    });
    await test('legacy V4 map migration retains terrain objects roads rivers and overrides', async (p) => {
      const before = await p.evaluate(() => serializeMapState());
      const previous = (await snap(p)).id;
      let legacy = JSON.parse(JSON.stringify(before));
      legacy.features.push(
        {
          type: 'road',
          points: [
            [10, 10],
            [20, 20],
          ],
        },
        {
          type: 'river',
          points: [
            [5, 5],
            [25, 25],
          ],
        },
      );
      await p.addInitScript((m) => {
        localStorage.setItem('dadMapStateV4', JSON.stringify(m));
        ['psiu316CampaignV1', 'psiu316CampaignV1:backup', 'psiu316CampaignV1:pending'].forEach((k) =>
          localStorage.removeItem(k),
        );
      }, legacy);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      const c = await snap(p);
      assert.notStrictEqual(c.id, previous);
      assert.deepStrictEqual(c.map.data.hexes, before.hexes);
      assert.strictEqual(c.map.data.features.length, before.features.length + 2);
      assert.ok(await p.evaluate(() => !!localStorage.getItem('dadMapStateV4')));
    });
    await test(
      'corrupt local data is retained and warns instead of claiming saved',
      async (p) => {
        assert.ok((await p.locator('#campaignStatus').innerText()).includes('версия'));
        assert.strictEqual(
          await p.evaluate(() => localStorage.getItem('psiu316CampaignV1')),
          '{"schemaVersion":999}',
        );
      },
      () => {
        localStorage.setItem('psiu316CampaignV1', '{"schemaVersion":999}');
      },
    );
    await test('storage failure keeps export available and warns', async (p) => {
      await p.evaluate(() => {
        Storage.prototype.setItem = function () {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        };
      });
      await manual(p, 'Волк', 4);
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.flush()), false);
      assert.ok((await p.locator('#campaignStatus').innerText()).includes('Не удалось сохранить'));
      const raw = await p.evaluate(() => PSIUCampaignUI.snapshot());
      assert.ok(JSON.parse(raw).entities.length);
    });
    await test('daily checks and transient encounters create no automatic markers', async (p) => {
      let before = await p.evaluate(() => hexes.reduce((s, h) => s + h.objects.length, 0));
      await manual(p, 'Волк', 4);
      let a = await restored(p);
      assert.ok(!a.entities.find((e) => e.kind === 'encounter').saved);
      assert.strictEqual(await p.evaluate(() => hexes.reduce((s, h) => s + h.objects.length, 0)), before);
      await p.selectOption('#encMode', 'daily');
      await p.evaluate(() => {
        Math.random = () => 0;
      });
      await p.click('#encGenerate');
      assert.ok((await p.locator('#encOutput').innerText()).includes('Встречи не произошло'));
      assert.strictEqual(await p.evaluate(() => hexes.reduce((s, h) => s + h.objects.length, 0)), before);
    });
    await test('repeated visits share inhabitants and treasure and preserve earlier population', async (p) => {
      await goblin(p);
      await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
      await noRandom(p);
      await p.click('[data-campaign="visit"]');
      await p.locator('#campaign-encounter summary:has-text("Заметки и изменения")').click();
      let a = await restored(p),
        e = a.entities.find((e) => e.kind === 'encounter'),
        l = a.entities.find((e) => e.kind === 'lair');
      assert.strictEqual(e.historyTotal, 105);
      await tab(p, 'lair');
      await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
      await p.selectOption('#campaignRole', 'unarmored');
      await p.fill('#campaignCount', '30');
      await p.click('[data-campaign="population"]');
      await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
      await p.click('[data-campaign="visit"]');
      let b = await restored(p),
        events = b.entities.filter((e) => e.kind === 'encounter');
      assert.strictEqual(events.length, 2);
      assert.strictEqual(events[0].groupId, events[1].groupId);
      assert.strictEqual(events[0].treasureId, events[1].treasureId);
      assert.strictEqual(events[0].historyTotal, 105);
      assert.strictEqual(events[1].historyTotal, 75);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      assert.strictEqual((await restored(p)).entities.filter((e) => e.kind === 'encounter').length, 2);
    });
    for (const version of [2, 3])
      await test('legacy V' + version + ' migrates using existing map placement', async (p) => {
        let before = await p.evaluate(() => serializeMapState()),
          m = JSON.parse(JSON.stringify(before));
        const previous = (await snap(p)).id;
        m.version = version;
        m.hexes.forEach((h) =>
          h.objects.forEach((o) => {
            o.miles = (o.km * 6) / 10;
            delete o.km;
            if (version === 2) {
              o.u = 0;
              o.v = 0;
              delete o.q;
              delete o.r;
            }
          }),
        );
        await p.addInitScript(
          ({ m, v }) => {
            localStorage.setItem('dadMapStateV' + v, JSON.stringify(m));
            ['psiu316CampaignV1', 'psiu316CampaignV1:backup', 'psiu316CampaignV1:pending'].forEach((k) =>
              localStorage.removeItem(k),
            );
          },
          { m, v: version },
        );
        await p.reload();
        await p.waitForFunction(() => !!window.PSIUCampaignUI);
        let c = await snap(p);
        assert.notStrictEqual(c.id, previous);
        assert.strictEqual(c.map.data.version, 4);
        assert.deepStrictEqual(
          c.map.data.hexes.map((h) => h.terrain),
          before.hexes.map((h) => h.terrain),
        );
        assert.deepStrictEqual(c.map.data.features, before.features);
        assert.strictEqual(
          c.map.data.hexes.reduce((n, h) => n + h.objects.length, 0),
          before.hexes.reduce((n, h) => n + h.objects.length, 0),
        );
        await flush(p);
      });
    await test('guard Rune activation and recharge survive reload', async (p) => {
      await tab(p, 'lair');
      await p.selectOption('#lairPeople', 'troll');
      await p.check('#lairLarge');
      await p.check('#lairKing');
      await p.selectOption('#lairTraps', 'all');
      await p.locator('#lairRunesWrap summary').click();
      await p.locator('#lairRunes input[data-troll-rune="rune-traps"]').check();
      await p.evaluate(() => {
        let n = 1234567;
        Math.random = () => {
          n = (1103515245 * n + 12345) % 2147483648;
          return n / 2147483648;
        };
      });
      await p.click('#lairGenerate');
      if (await p.locator('#lairPending').count()) await decisions(p, '#lairPending');
      await p.locator('#lairOutput [data-act="rune-activate"]').first().click();
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await tab(p, 'lair');
      assert.ok((await p.locator('#lairOutput').innerText()).includes('израсходован'));
      await noRandom(p);
      await p.locator('#lairOutput [data-act="rune-recharge"]').first().click();
      assert.ok((await p.locator('#lairOutput').innerText()).includes('Напряжение 1'));
      await flush(p);
    });
    await test('failed generation rolls back reservations and previous result', async (p) => {
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'cache');
      await p.click('#treasureButton');
      let before = await p.evaluate(() => PSIUCampaignUI.snapshot());
      await p.evaluate(() => {
        PSIU316.treasures.cache.roll = function (opts, rng) {
          PSIU316.treasures.magic.artifact({ id: '02' }, rng);
          throw Error('Generation interrupted');
        };
      });
      await p.click('#treasureButton');
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.snapshot()), before);
      assert.ok((await p.locator('#campaignStatus').innerText()).includes('Предыдущий результат'));
    });
    await test('multiple cache artifacts reserve atomically within one UI action', async (p) => {
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'cache');
      await p.fill('#tCacheCount', '2');
      await p.evaluate(() => {
        window.__faces = [0, 5 / 6, 5 / 6, 1 / 6, 0, 0, 5 / 6, 5 / 6, 1 / 6, 0];
        Math.random = () => (__faces.length ? __faces.shift() : 0);
      });
      await p.click('#treasureButton');
      let c = await restored(p);
      assert.strictEqual(c.artifacts.instances.filter((i) => i.definitionId === '02').length, 1);
      assert.strictEqual(c.artifacts.traces.filter((i) => i.definitionId === '02').length, 1);
      await flush(p);
    });
    await test('explicit fae treasure expansion persists without a second roll', async (p) => {
      await goblin(p);
      await p.locator('#lairOutput [data-campaign="profile-expand"]').first().click();
      let a = await snap(p);
      let t = a.entities.find((e) => e.kind === 'treasure');
      let ordinary = t.data.entries[0];
      assert.ok(ordinary.hoard);
      assert.ok(ordinary.hoard.coins.bronze >= 144);
      const before = ordinary.hoard.coins.bronze;
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      await noRandom(p);
      await tab(p, 'lair');
      let b = await snap(p);
      assert.strictEqual(b.entities.find((e) => e.id === t.id).data.entries[0].hoard.coins.bronze, before);
      assert.strictEqual(await p.evaluate(() => __calls), 0);
    });
    await test('initial population correction retains a serializable lair', async (p) => {
      await goblin(p);
      await p.locator('#lairOutput summary:has-text("Исправить первоначальное население")').click();
      await p.locator('#lairOutput input[data-lair-role="unarmored"]').fill('75');
      await p.locator('#lairOutput [data-act="lair-correct-population"]').click();
      await flush(p);
      let c = await snap(p);
      assert.strictEqual(c.entities.find((e) => e.kind === 'group').data.byRole.unarmored, 75);
      assert.ok(!(await p.locator('#campaignStatus').innerText()).includes('Не удалось'));
    });
    await test('invalid quantity preserves partial treasure state', async (p) => {
      await tab(p, 'treasure');
      await p.evaluate(() => (Math.random = () => 0.5));
      await p.click('#treasureButton');
      let before = await p.evaluate(() => PSIUCampaignUI.snapshot());
      await p.locator('#treasureOutput .campaign-removal summary').first().click();
      await p.locator('#treasureOutput [data-coin-quantity]').first().fill('999999999');
      await p.locator('#treasureOutput [data-campaign="treasure-remove"]').first().click();
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.snapshot()), before);
      assert.ok((await p.locator('#campaignStatus').innerText()).includes('Недостаточно монет'));
    });
    await test('legacy fallback cannot overwrite an unsupported campaign document', async (p) => {
      const m = await p.evaluate(() => serializeMapState());
      await p.addInitScript((m) => {
        localStorage.setItem('dadMapStateV4', JSON.stringify(m));
        localStorage.setItem('psiu316CampaignV1', '{"schemaVersion":999}');
        localStorage.removeItem('psiu316CampaignV1:backup');
        localStorage.removeItem('psiu316CampaignV1:pending');
      }, m);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      assert.strictEqual(
        await p.evaluate(() => localStorage.getItem(PSIUCampaign.key)),
        '{"schemaVersion":999}',
      );
      assert.strictEqual(await p.evaluate(() => PSIUCampaignUI.flush()), false);
    });
    await test('two troll king jewelry items retain separate value multipliers', async (p) => {
      await p.evaluate(() => {
        let c = PSIUCampaign.create(serializeMapState());
        let t = PSIUCampaign.entity(
          c,
          'treasure',
          {
            entries: [
              {
                id: 'troll-king',
                count: 1,
                owner: 'Король троллей',
                outsideProfile: { jewelry: { count: 1, valueMultiplier: 2 } },
                lairExtraProfile: { jewelry: { count: 1, valueMultiplier: 4 } },
              },
            ],
          },
          { saved: true },
        );
        c.current = { treasureId: t.id, treasure: t.data, treasureBuyers: {} };
        PSIUCampaignUI.import(PSIUCampaign.encode(c));
        Math.random = () => 0.5;
      });
      await tab(p, 'treasure');
      await p.locator('#treasureOutput [data-campaign="profile-expand"]').click();
      await p.locator('#treasureOutput button[data-act="hoard-expand"][data-category="jewelry"]').click();
      await p.locator('#treasureOutput button[data-act="hoard-expand"][data-category="jewelry"]').click();
      const c = await snap(p);
      let items = c.entities.find((e) => e.kind === 'treasure').data.entries[0].hoard.items.jewelry;
      assert.deepStrictEqual(
        items.map((i) => i.campaignMultiplierApplied),
        [2, 4],
      );
      assert.strictEqual(items[1].valueBronze, items[0].valueBronze * 2);
      await flush(p);
    });
    await test('destroying a known unique instance preserves occupied availability', async (p) => {
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'artifact');
      await p.selectOption('#tArtifact', '02');
      await p.click('#treasureButton');
      await p.locator('#treasureInventory').locator('..').locator('summary').first().click();
      await p
        .locator('#treasureInventory details')
        .filter({ hasText: 'Меч Крови' })
        .locator('summary')
        .click();
      await p.locator('#treasureInventory select[data-artifact-instance]').selectOption('destroyed');
      await flush(p);
      await p.reload();
      await p.waitForFunction(() => !!window.PSIUCampaignUI);
      let c = await restored(p);
      assert.strictEqual(c.artifacts.instances[0].status, 'destroyed');
      await tab(p, 'treasure');
      await p.selectOption('#treasureKind', 'artifact');
      await p.selectOption('#tArtifact', '02');
      await p.click('#treasureButton');
      assert.ok((await p.locator('#treasureOutput').innerText()).includes('След истории'));
      assert.strictEqual((await restored(p)).artifacts.instances.length, 1);
    });
    await test('new campaign controls fit 390 and 1440 in both themes', async (p) => {
      await goblin(p);
      await p.locator('#campaign-lair summary:has-text("Заметки и изменения")').click();
      for (const width of [390, 1440]) {
        await p.setViewportSize({ width, height: 1000 });
        for (const theme of ['light', 'dark']) {
          await p.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
          for (const t of ['encounter', 'lair', 'treasure', 'map']) {
            await tab(p, t);
            assert.ok(
              await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
              width + ' ' + theme + ' ' + t,
            );
          }
        }
      }
    });
    await test('range-only goblin profile completes from its actual qualifying population', async (p) => {
      await goblin(p);
      await p.locator('#lairOutput [data-campaign="profile-expand"][data-owner="lair:e1"]').click();
      const input=p.locator('#lairOutput input[data-profile-id="profile:coin-0"]');
      assert.strictEqual(await input.getAttribute('min'),'180'); assert.strictEqual(await input.getAttribute('max'),'1800');
      await noRandom(p); await input.fill('180'); await p.locator('#lairOutput [data-campaign="profile-complete"]').click();
      const c=await snap(p), t=c.entities.find(e=>e.kind==='treasure');
      assert.strictEqual(t.data.entries[1].hoard.coins.bronze,360); assert.strictEqual(await p.evaluate(()=>__calls),0);
      await flush(p);
    });
    await test('partial profile reload collection and completion retain identity and remaining coins', async (p) => {
      await p.evaluate(()=>{
        const c=PSIUCampaign.create(serializeMapState()), t=PSIUCampaign.entity(c,'treasure',{entries:[{count:2,owner:'Профиль',profile:{coins:[{metal:'bronze',dice:'d6'},{metal:'bronze',min:10,max:100}],magic:{count:1}}}]});
        c.current={treasureId:t.id,treasure:t.data}; PSIUCampaignUI.import(PSIUCampaign.encode(c)); Math.random=()=>0.5;
      });
      await tab(p,'treasure'); await p.locator('#treasureOutput [data-campaign="profile-expand"]').click();
      let c=await snap(p), t=c.entities.find(e=>e.kind==='treasure'), entry=t.data.entries[0]; const collection=t.id, hoardId=entry.hoard.campaignItemId;
      await p.locator('#treasureOutput .campaign-removal summary').first().click();
      await p.locator('#treasureOutput [data-coin-quantity]').first().fill('2');
      await p.locator('#treasureOutput [data-campaign="treasure-remove"]').first().click();
      c=await snap(p); const remaining=c.entities.find(e=>e.id===collection).data.entries[0].hoard.coins.bronze;
      await flush(p); await p.reload(); await p.waitForFunction(()=>!!window.PSIUCampaignUI); await tab(p,'treasure'); await noRandom(p);
      await p.locator('#treasureOutput [data-profile-id="profile:coin-1"]').fill('20');
      await p.locator('#treasureOutput [data-campaign="profile-complete"]').click();
      c=await snap(p); entry=c.entities.find(e=>e.id===collection).data.entries[0];
      assert.strictEqual(entry.hoard.campaignItemId,hoardId); assert.strictEqual(entry.hoard.coins.bronze,remaining+20);
      assert.ok(entry.profileResolution.complete); assert.strictEqual(await p.evaluate(()=>__calls),0);
    });
    await test('communal troll ranges have public controls and no invented quantity dice', async (p) => {
      await p.evaluate(()=>{
        const c=PSIUCampaign.create(serializeMapState()),t=PSIUCampaign.entity(c,'treasure',{entries:[],communal:{status:'needs-decision',ranges:{gold:[100,600],gems:[1,100],things:[1,10]}}});
        c.current={treasureId:t.id,treasure:t.data};PSIUCampaignUI.import(PSIUCampaign.encode(c));
      });
      await tab(p,'treasure');await noRandom(p);await p.locator('#treasureOutput [data-campaign="profile-expand"]').click();
      await p.locator('[data-profile-id="communal:coin-0"]').fill('600');await p.locator('[data-profile-id="communal:gems"]').fill('100');await p.locator('[data-profile-id="communal:things"]').fill('10');
      await p.locator('[data-campaign="profile-complete"]').click();const c=await snap(p),treasure=c.entities.find(e=>e.kind==='treasure').data;
      assert.strictEqual(treasure.communal.hoard.coins.gold,600);assert.strictEqual(treasure.communal.hoard.slots.gems,100);assert.strictEqual(treasure.communal.hoard.slots.other,10);assert.ok(treasure.final);assert.strictEqual(await p.evaluate(()=>__calls),0);
    });
    await test('invalid aggregate input keeps result and RNG intact',async(p)=>{
      await goblin(p);await p.locator('#lairOutput [data-campaign="profile-expand"][data-owner="lair:e1"]').click();
      const before=await p.evaluate(()=>PSIUCampaignUI.snapshot());await noRandom(p);
      await p.locator('#lairOutput [data-profile-id="profile:coin-0"]').fill('1');await p.locator('#lairOutput [data-campaign="profile-complete"]').click();
      assert.strictEqual(await p.evaluate(()=>PSIUCampaignUI.snapshot()),before);assert.strictEqual(await p.evaluate(()=>__calls),0);assert.ok((await p.locator('#campaignStatus').innerText()).includes('диапазона'));
    });
    await test('both hiding is expressible through two public checks and survives reload',async(p)=>{
      await tab(p,'encounter');await p.selectOption('#encMode','manual');await p.fill('#encArticle','Волк');await p.fill('#encTotal','4');
      await p.locator('#encForm details').first().evaluate(el=>el.open=true);
      await p.selectOption('#encDetectMode','check');await p.fill('#encDetectHiding','4');await p.fill('#encDetectSearching','4');await p.uncheck('#encDetectActive');await p.check('#encDetectDirect');await p.check('#encDetectBoth');await p.uncheck('#encDetectReverseActive');
      await p.evaluate(()=>Math.random=()=>0.999);await p.click('#encGenerate');
      let c=await snap(p), e=c.entities.find(e=>e.kind==='encounter');assert.strictEqual(e.data.detection.checks.length,2);
      assert.strictEqual(e.data.detection.checks[0].status,'detected');assert.strictEqual(e.data.detection.checks[1].status,'signs');assert.strictEqual(e.data.detection.checks[1].modifiers.noActiveSearch,-2);
      const detection=e.data.detection;await flush(p);await p.reload();await p.waitForFunction(()=>!!window.PSIUCampaignUI);await noRandom(p);await tab(p,'encounter');
      c=await snap(p);assert.deepStrictEqual(c.entities.find(x=>x.id===e.id).data.detection,detection);assert.strictEqual(await p.evaluate(()=>__calls),0);
      assert.ok((await p.locator('#encOutput').innerText()).includes('Противник обнаруживает отряд'));
    });
    await test('two browser tabs cannot silently overwrite a newer campaign',async(p)=>{
      const other=await p.context().newPage();other.on('dialog',d=>d.accept());await other.goto(url);await other.waitForFunction(()=>!!window.PSIUCampaignUI);
      try {
        await p.locator('.campaign-controls summary').click();await p.fill('#campaignName','Новая работа');await p.locator('#campaignName').dispatchEvent('change');await flush(p);
        const saved=await p.evaluate(()=>localStorage.getItem(PSIUCampaign.key));
        await other.locator('.campaign-controls summary').click();await other.fill('#campaignNotes','Устаревшая вкладка');await other.locator('#campaignNotes').dispatchEvent('change');
        assert.strictEqual(await other.evaluate(()=>PSIUCampaignUI.flush()),false);assert.strictEqual(await p.evaluate(()=>localStorage.getItem(PSIUCampaign.key)),saved);
        assert.ok((await other.locator('#campaignStatus').innerText()).includes('другой вкладке'));assert.ok(await other.locator('[data-campaign="reload"]').isVisible());
        assert.ok((await other.evaluate(()=>PSIUCampaignUI.snapshot())).includes('Устаревшая вкладка'));
      }finally{await other.close();}
    });
    await test('baseline II.6b campaign imports without RNG and reconciles only missing treasure',async(p)=>{
      const raw=fs.readFileSync(path.join(__dirname,'fixtures/campaign-ii6b.json'),'utf8');await noRandom(p);
      await p.evaluate(raw=>PSIUCampaignUI.import(raw),raw);assert.strictEqual(await p.evaluate(()=>__calls),0);
      let c=await snap(p), id=c.current.lairId;await p.evaluate(id=>PSIUCampaignUI.open(id),id);
      await p.locator('#lairOutput [data-campaign="profile-expand"][data-owner="lair:e3"]').click();
      const form=p.locator('#lairOutput .psiu-profile-decisions');assert.ok(await form.locator('[data-profile-reconcile]').count());
      await form.locator('[data-profile-id="outside:coin-0"]').fill('1000');await form.locator('[data-profile-id="lair-extra:coin-0"]').fill('500');await form.locator('[data-profile-id="lair-extra:gems"]').fill('2');
      await form.locator('[data-profile-reconcile]').check();await form.locator('[data-campaign="profile-complete"]').click();
      c=await snap(p);const lair=c.entities.find(e=>e.id===id),t=c.entities.find(e=>e.id===lair.treasureId);
      assert.strictEqual(t.data.entries[3].hoard.coins.silver,1500);assert.strictEqual(t.data.entries[3].hoard.slots.jewelry,2);
      assert.strictEqual(c.artifacts.instances.length,1);assert.strictEqual(await p.evaluate(()=>__calls),0);await flush(p);
    });
    await test('manual profile and bilateral controls fit 390 768 1440 in both themes',async(p)=>{
      await goblin(p);await p.locator('#lairOutput [data-campaign="profile-expand"][data-owner="lair:e1"]').click();
      for(const width of [390,768,1440]){await p.setViewportSize({width,height:1000});for(const theme of ['light','dark']){
        await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);for(const t of ['roll','map','encounter','lair','treasure']){await tab(p,t);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+theme+' '+t);}
      }}
    });
    await test('tengu reinforcement sizes resume through public controls without new rolls',async(p)=>{
      await manual(p,'Тэнгу',5);await p.locator('#encOutput summary:has-text("Исправления и дополнительные проверки")').click();
      await p.fill('#encTenguPopulation','5');await p.evaluate(()=>Math.random=()=>0);await p.locator('[data-act="reinf-tengu"]').click();
      let c=await snap(p),e=c.entities.find(e=>e.kind==='encounter');assert.strictEqual(e.data.reinforcements.totalGroups,1);
      await noRandom(p);await p.locator('[data-reinf-tengu="0"]').fill('11');await p.locator('[data-act="reinf-complete"]').click();
      c=await snap(p);e=c.entities.find(e=>e.kind==='encounter');assert.strictEqual(e.data.reinforcements.groups[0].actual,5);assert.strictEqual(e.data.reinforcements.groups[0].arrivalMinutes,3);
      await p.locator('#encOutput summary:has-text("Исправления и дополнительные проверки")').click();await p.fill('#encReinfCount','3');await p.fill('#encReinfMinutes','2');await p.selectOption('#encReinfDirection','north');await p.locator('[data-act="reinf-generic"]').click();
      c=await snap(p);const r=c.entities.find(e=>e.kind==='encounter').data.reinforcements;assert.strictEqual(r.totalGroups,1);assert.strictEqual(r.groups[0].actual,5);assert.strictEqual(r.additionalGroups[0].count,3);assert.strictEqual(await p.evaluate(()=>__calls),0);
    });
    await test('goblin army quantity preserves gathering result in public workflow',async(p)=>{
      await p.evaluate(()=>{Math.random=()=>0.5;});
      await manual(p,'Гоблин',10);await p.locator('#encOutput summary:has-text("Исправления и дополнительные проверки")').click();await p.fill('#encReinfOpponents','10');await p.evaluate(()=>Math.random=()=>0);await p.locator('[data-act="reinf-goblin"]').click();
      const before=(await snap(p)).entities.find(e=>e.kind==='encounter').data.reinforcements;assert.strictEqual(before.gatheringDays,1);
      await noRandom(p);await p.fill('#encReinfArmy','500');await p.locator('[data-act="reinf-complete"]').click();const after=(await snap(p)).entities.find(e=>e.kind==='encounter').data.reinforcements;
      assert.strictEqual(after.army.total,500);assert.strictEqual(after.shadowRoll,before.shadowRoll);assert.strictEqual(after.gatheringDays,before.gatheringDays);assert.strictEqual(await p.evaluate(()=>__calls),0);
    });
  } finally {
    if (browser) await browser.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
