#!/usr/bin/env node
// Интеграционные проверки II.6a: публичные вкладки «Встречи», «Логова»,
// «Сокровища» и сохранение карты. Требуется Playwright (пропускается, если
// браузерный раннер недоступен).
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const FILE_URL = 'file://' + HTML;

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_PATH,
    'playwright',
    path.resolve(ROOT, '..', 'fame-fortune_charsheet', 'node_modules', 'playwright')
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); } catch (err) { /* next */ }
  }
  return null;
}

const playwright = loadPlaywright();
if (!playwright) {
  console.log('SKIP: Playwright не найден; браузерные проверки II.6a пропущены.');
  process.exit(0);
}

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/home/dexius/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  '/home/dexius/.cache/ms-playwright/chromium-1194/chrome-linux64/chrome'
].filter(Boolean);
const executablePath = CHROMIUM_CANDIDATES.find(p => fs.existsSync(p));

let browser;
let passed = 0;
let failed = 0;
const failures = [];

async function test(name, fn) {
  let page;
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', err => errors.push('pageerror: ' + err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
    await page.goto(FILE_URL);
    await page.waitForSelector('#encForm', { state: 'attached' });
    await fn(page);
    if (errors.length) throw new Error(errors.join('\n'));
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.log('FAIL ' + name + '\n     ' + (err && err.message ? err.message : err));
  } finally {
    if (page) await page.close();
  }
}

async function queue(page, values) {
  await page.evaluate(faces => {
    window.__randomCalls = 0;
    window.__queue = faces.slice();
    Math.random = () => {
      window.__randomCalls++;
      return window.__queue.length ? window.__queue.shift() : 0;
    };
  }, values);
}

async function lcg(page, seed) {
  await page.evaluate(value => {
    let state = value;
    window.__randomCalls = 0;
    Math.random = () => {
      window.__randomCalls++;
      state = (1103515245 * state + 12345) % 2147483648;
      return state / 2147483648;
    };
  }, seed);
}

async function text(page, selector) {
  return (await page.locator(selector).innerText()).trim();
}

async function clickTab(page, name) {
  await page.click('.tab-btn[data-tab="' + name + '"]');
}

async function manualEncounter(page, article, total) {
  await clickTab(page, 'encounter');
  await page.selectOption('#encMode', 'manual');
  await page.fill('#encArticle', article);
  await page.fill('#encTotal', total === undefined || total === null ? '' : String(total));
  await page.click('#encGenerate');
  await page.waitForTimeout(80);
}

async function fillDecisions(page, container, selector) {
  const inputs = page.locator(container + ' input[data-decision-id]');
  const count = await inputs.count();
  for (let i = 0; i < count; i++) {
    const input = inputs.nth(i);
    const min = await input.getAttribute('min');
    await input.fill(min || '1');
  }
  const selects = page.locator(container + ' select[data-decision-id]');
  const selectCount = await selects.count();
  for (let i = 0; i < selectCount; i++) {
    const select = selects.nth(i);
    const options = await select.locator('option').count();
    if (options) await select.selectOption({ index: 0 });
  }
  const button = page.locator(container + ' button[data-act="' + (container.indexOf('lair') >= 0 ? 'lair-apply' : 'pending-continue') + '"]');
  if (await button.count()) await button.click();
  await page.waitForTimeout(120);
}

async function selectedLabels(page, selector) {
  return page.locator(selector).allInnerTexts();
}

(async () => {
  browser = await playwright.chromium.launch({ headless: true, executablePath });
  try {
    await test('вкладки загружаются без ошибок и сохраняют пять разделов', async page => {
      assert.strictEqual(await page.locator('.tab-btn').count(), 5);
      for (const name of ['roll', 'map', 'encounter', 'lair', 'treasure']) {
        await clickTab(page, name);
      }
    });

    await test('клавиатура: стрелки переключают вкладки', async page => {
      await page.focus('#tabRollBtn');
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(60);
      assert.strictEqual(await page.locator('#tabMapBtn').getAttribute('aria-selected'), 'true');
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(60);
      assert.strictEqual(await page.locator('#tabEncounterBtn').getAttribute('aria-selected'), 'true');
    });

    await test('движок 2.0 удалён; публичные процедуры работают без него', async page => {
      const legacy = await page.evaluate(() => ['enc2Run', 'enc2Continue', 'enc2DragonManual', 'enc2Visit', 'lostHandler', 'dirHandler', 'lairPlaceHandler', 'initLairs2', 'initTreasure2', 'rollLairCard2', 'rollLairComplex2', 'rollLairLoot2'].filter(name => typeof window[name] !== 'undefined'));
      assert.deepStrictEqual(legacy, []);
      await lcg(page, 12345);
      await manualEncounter(page, 'Волк', 4);
      await page.click('#encOutput button[data-act="treasure-prepare"]');
      await page.waitForTimeout(120);
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'goblin');
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      await clickTab(page, 'treasure');
      await page.selectOption('#treasureKind', 'cache');
      await page.click('#treasureButton');
      await page.waitForTimeout(80);
      assert.strictEqual(await page.locator('[onclick*="enc2"], [onchange*="enc2"]').count(), 0);
    });

    await test('дневная встреча: промах даёт компактный результат без отряда', async page => {
      await clickTab(page, 'encounter');
      await queue(page, [0, 0]);
      await page.selectOption('#encTerrain', 'open');
      await page.click('#encGenerate');
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Встречи не произошло'), body);
      assert.ok(!body.includes('Отряд'), body);
    });

    await test('ручная встреча: фиксированная численность и карточка существа', async page => {
      await queue(page, Array(20).fill(0.5));
      await manualEncounter(page, 'Волк', 4);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('4 × Волк'), body);
      assert.ok(body.includes('Ранения'), body);
      assert.ok(body.includes('Мораль'), body);
    });

    await test('ориентировочная численность: Рефери задаёт целое число', async page => {
      await queue(page, Array(20).fill(0.5));
      await manualEncounter(page, 'Волк');
      const field = page.locator('#encPending input[data-decision-id="total"]');
      assert.ok(await field.count(), 'нет решения о численности');
      await field.fill('4');
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(120);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('4 × Волк'), body);
      assert.ok(!body.includes('Решение Рефери'), body);
    });

    await test('ночной вариант: время выбирается, а не угадывается', async page => {
      await clickTab(page, 'encounter');
      await queue(page, [0.67, 0.99, 0.5, 0.99]);
      await page.selectOption('#encTerrain', 'woodedHills');
      await page.click('#encGenerate');
      assert.ok(await page.locator('#encPendingTime').count(), 'нет выбора времени');
      await page.selectOption('#encPendingTime', 'night');
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(120);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Тэнгу') || body.includes('Гоблин'), body);
    });

    await test('таблица: контекст сохраняет броски и продолжается', async page => {
      await clickTab(page, 'encounter');
      await queue(page, [0, 0.99, 0.67, 0.99]);
      await page.selectOption('#encTerrain', 'thickets');
      await page.click('#encGenerate');
      assert.ok(await page.locator('#encPending').count(), 'нет паузы контекста');
      const trail = page.locator('#encPendingTrail');
      assert.ok(await trail.count(), 'нет вопроса о тропе');
      await trail.check();
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(120);
      if (await page.locator('#encPending').count()) await fillDecisions(page, '#encPending');
      const body = await text(page, '#encOutput');
      assert.ok(!body.includes('Решение Рефери'), body);
      assert.ok(body.includes('Ликантроп') || body.includes('Медведь'), body);
    });

    await test('людская встреча: смешанный состав после решения Рефери', async page => {
      await queue(page, Array(40).fill(0.5));
      await manualEncounter(page, 'Солдаты');
      assert.ok(await page.locator('#encPending input[data-decision-id="infantry"]').count());
      await page.locator('#encPending input[data-decision-id="infantry"]').fill('10');
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(120);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Конница'), body);
      assert.ok(body.includes('Пехота'), body);
      assert.ok(body.includes('Оружие конницы'), body);
    });

    await test('Заклинатель: показывает ПН и доступных кандидатов формул', async page => {
      await queue(page, Array(40).fill(0.5));
      await manualEncounter(page, 'Заклинатель');
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Предел Напряжения'), body);
      assert.ok(body.includes('Формулы Заклинателя'), body);
    });

    await test('Заклинатель: проверка начальных формул не меняет встречу', async page => {
      await queue(page, Array(40).fill(0.5));
      await manualEncounter(page, 'Заклинатель');
      const details = page.locator('#encOutput details', { hasText: 'Проверить начальные' }).first();
      await details.locator('summary').click();
      await page.click('#encOutput button[data-act="formula-validate"]');
      await page.waitForTimeout(60);
      const check = await text(page, '#formulaCheck');
      assert.ok(check.length > 0, 'нет результата проверки');
    });

    await test('фэйри: состав отряда продолжается после решений', async page => {
      await queue(page, Array(60).fill(0.5));
      await manualEncounter(page, 'Фея');
      assert.ok(await page.locator('#encPending').count());
      await fillDecisions(page, '#encPending');
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Феи ранга'), body);
      assert.ok(body.includes('Песни и Руны'), body);
    });

    await test('вирм: возрастная ступень выбирается и не бросается', async page => {
      await lcg(page, 987654321);
      await manualEncounter(page, 'Дракон (вирм)');
      const age = page.locator('#encPending input[data-decision-id="ageStep"]');
      assert.ok(await age.count(), 'нет выбора ступени');
      const min = await age.getAttribute('min');
      await age.fill(min);
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(150);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Возраст'), body);
      assert.ok(body.includes('Дыхание'), body);
      assert.ok(!body.includes('Решение Рефери'), body);
    });

    await test('обнаружение: недостающие численности запрашиваются и продолжаются', async page => {
      await lcg(page, 987654321);
      await manualEncounter(page, 'Волк', 4);
      await page.click('#encDetails summary');
      await page.selectOption('#encDetectMode', 'check');
      await page.click('#encGenerate');
      await page.waitForTimeout(100);
      assert.ok(await page.locator('#encPendingHiding').count(), 'нет запроса скрывающихся');
      await page.fill('#encPendingHiding', '1');
      await page.fill('#encPendingSearching', '10');
      await page.click('#encPending button[data-act="pending-continue"]');
      await page.waitForTimeout(120);
      assert.ok((await text(page, '#encOutput')).includes('Обнаружение'));
    });

    await test('уклонение: нет внезапности и реакции после избегнутой встречи', async page => {
      await lcg(page, 987654321);
      await manualEncounter(page, 'Волк', 4);
      await page.click('#encDetails summary');
      await page.selectOption('#encDetectMode', 'check');
      await page.fill('#encDetectHiding', '1');
      await page.fill('#encDetectSearching', '10');
      await page.click('#encGenerate');
      await page.waitForTimeout(150);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Встреча избегнута') || body.includes('Не обнаружено'), body);
      const labels = await selectedLabels(page, '#encOutput .enc-label');
      assert.ok(!labels.includes('Внезапность'), labels.join(','));
      assert.ok(!labels.includes('Реакция'), labels.join(','));
    });

    await test('признаки присутствия не дают прямого контакта и добычи', async page => {
      await queue(page, Array(20).fill(0.5));
      await manualEncounter(page, 'Волк', 4);
      await page.click('#encDetails summary');
      await page.selectOption('#encDetectMode', 'known-signs');
      await page.click('#encGenerate');
      await page.waitForTimeout(100);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Только признаки присутствия'), body);
      assert.strictEqual(await page.locator('#encOutput button[data-act="treasure-prepare"]').count(), 0);
    });

    await test('прямой контакт: внезапность и реакция отображаются после проверок', async page => {
      await queue(page, Array(60).fill(0.5));
      await manualEncounter(page, 'Волк', 4);
      await page.click('#encDetails summary');
      await page.selectOption('#encDetectMode', 'automatic');
      await page.check('#encRollSurprise');
      await page.check('#encRollReaction');
      await page.click('#encGenerate');
      await page.waitForTimeout(120);
      const labels = await selectedLabels(page, '#encOutput .enc-label');
      assert.ok(labels.includes('Внезапность'), labels.join(','));
      assert.ok(labels.includes('Реакция'), labels.join(','));
    });

    await test('подкрепление дварфов вызывается явным действием', async page => {
      await lcg(page, 1234567);
      await manualEncounter(page, 'Дварф');
      const details = page.locator('#encOutput details', { hasText: 'Исправления' }).first();
      await details.locator('summary').click();
      const button = page.locator('#encOutput button[data-act="reinf-dwarf"]');
      assert.ok(await button.count(), 'нет кнопки дозора');
      await button.click();
      await page.waitForTimeout(120);
      assert.ok((await text(page, '#encOutput')).includes('Подкрепления'));
    });

    await test('логово гоблинов: население, устройство и охрана', async page => {
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'goblin');
      await lcg(page, 1234567);
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      const body = await text(page, '#lairOutput');
      assert.ok(body.includes('Пещерный комплекс'), body);
      assert.ok(body.includes('Тоннели'), body);
      assert.ok(body.includes('Охрана'), body);
    });

    await test('логово дварфов: недостаток стражи показан, а не выдуман', async page => {
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'dwarf');
      await lcg(page, 987654321);
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      const body = await text(page, '#lairOutput');
      assert.ok(body.includes('недостаток') || body.includes('Недостающих'), body);
      assert.ok(body.includes('Мастера рун'), body);
      const side = page.locator('#lairOutput select[data-side-level]').first();
      if (await side.count()) {
        await side.selectOption('1');
        await page.waitForTimeout(80);
        assert.strictEqual(await page.locator('#lairOutput select[data-side-level]').first().inputValue(), '1');
      }
    });

    await test('логово свартальвов: население и отсутствие магии', async page => {
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'dark-elf');
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      await page.locator('#lairPending input[data-decision-id="population"]').fill('90');
      await page.click('#lairPending button[data-act="lair-apply"]');
      await page.waitForTimeout(150);
      const body = await text(page, '#lairOutput');
      assert.ok(body.includes('кольчуга'), body);
      assert.ok(body.includes('Свартальвы не владеют магией'), body);
    });

    await test('логово вирма: возрастная ступень и клад', async page => {
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'dragon');
      await lcg(page, 987654321);
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      await page.locator('#lairPending input[data-decision-id="ageStep"]').fill('10');
      await page.click('#lairPending button[data-act="lair-apply"]');
      await page.waitForTimeout(200);
      const body = await text(page, '#lairOutput');
      assert.ok(body.includes('Клад'), body);
      assert.ok(body.includes('Вход'), body);
    });

    await test('охранный узор: срабатывание и возобновление меняют состояние', async page => {
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'troll');
      await page.check('#lairLarge');
      await page.check('#lairKing');
      await page.selectOption('#lairTraps', 'all');
      await page.locator('#lairRunesWrap summary').click();
      await page.locator('#lairRunes input[data-troll-rune="rune-traps"]').check();
      await lcg(page, 1234567);
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      const activate = page.locator('#lairOutput button[data-act="rune-activate"]').first();
      assert.ok(await activate.count(), 'нет заряженного узора');
      await activate.click();
      await page.waitForTimeout(120);
      assert.ok((await text(page, '#lairOutput')).includes('израсходован'));
      await page.locator('#lairOutput button[data-act="rune-recharge"]').first().click();
      await page.waitForTimeout(120);
      const body = await text(page, '#lairOutput');
      assert.ok(body.includes('заряжен'), body);
      assert.ok(body.includes('Напряжение 1'), body);
    });

    await test('передача встречи в логово определяет нормативное население и отдельную добычу', async page => {
      await lcg(page, 12345);
      await manualEncounter(page, 'Гоблин', 30);
      await page.click('#encOutput button[data-act="lair-prepare"]');
      await page.waitForTimeout(150);
      await clickTab(page, 'lair');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      const lairBody = await text(page, '#lairOutput');
      assert.ok(lairBody.includes('Багбиры'), lairBody);
      assert.ok(lairBody.includes('Гоблинский король'), lairBody);
      assert.ok(!lairBody.includes('30 обитателей'), lairBody);
      await clickTab(page, 'encounter');
      const encounterBody = await text(page, '#encOutput');
      assert.ok(encounterBody.includes('30'), encounterBody);
      assert.ok(encounterBody.includes('Логово'), encounterBody);
      await page.click('#encOutput button[data-act="treasure-prepare"]');
      await page.waitForTimeout(200);
      const body = await text(page, '#encOutput');
      assert.ok(body.includes('Гоблины без доспехов'), body);
    });

    await test('тайник: монеты, нагрузка и журнал', async page => {
      await clickTab(page, 'treasure');
      await queue(page, Array(10).fill(0.5));
      await page.selectOption('#treasureKind', 'cache');
      await page.click('#treasureButton');
      await page.waitForTimeout(100);
      const body = await text(page, '#treasureOutput');
      assert.ok(body.includes('Тайник'), body);
      assert.ok(body.includes('Монет'), body);
      assert.ok(body.includes('Нагрузка'), body);
    });

    await test('клад: обзор, раскрытие и продажа', async page => {
      await clickTab(page, 'treasure');
      await lcg(page, 1234);
      await page.selectOption('#treasureKind', 'hoard');
      await page.fill('#tHoardAge', '2');
      await page.click('#treasureButton');
      await page.waitForTimeout(150);
      assert.ok((await text(page, '#treasureOutput')).includes('Клад'));
      const expand = page.locator('#treasureOutput button[data-act="hoard-expand"]').first();
      assert.ok(await expand.count());
      await expand.click();
      await page.waitForTimeout(100);
      assert.ok((await text(page, '#treasureOutput')).includes('#1'));
      await page.locator('#treasureOutput select[data-sale-owner]').first().selectOption('merchant');
      await page.waitForTimeout(80);
      assert.ok((await text(page, '#treasureOutput')).includes('Выручка'));
    });

    await test('доспех с M = 0 остаётся зачарованным', async page => {
      await clickTab(page, 'treasure');
      await queue(page, [0, 0.5, 0.5]);
      await page.selectOption('#treasureKind', 'armor');
      await page.click('#treasureButton');
      await page.waitForTimeout(80);
      const body = await text(page, '#treasureOutput');
      assert.ok(body.includes('М'), body);
      assert.ok(body.includes('0'), body);
      assert.ok(body.includes('не означает отсутствие зачарования'), body);
    });

    await test('артефакт: второй экземпляр недоступен', async page => {
      await clickTab(page, 'treasure');
      await page.selectOption('#treasureKind', 'artifact');
      await page.selectOption('#tArtifact', '02');
      await queue(page, Array(10).fill(0.5));
      await page.click('#treasureButton');
      await page.waitForTimeout(80);
      assert.ok((await text(page, '#treasureOutput')).includes('Меч Крови'));
      await page.click('#treasureButton');
      await page.waitForTimeout(80);
      assert.ok((await text(page, '#treasureOutput')).includes('След истории'));
    });

    await test('артефакт с двумя экземплярами исчерпывается после двух находок', async page => {
      await clickTab(page, 'treasure');
      await page.selectOption('#treasureKind', 'artifact');
      await page.selectOption('#tArtifact', '19');
      await queue(page, Array(20).fill(0.5));
      await page.click('#treasureButton');
      await page.waitForTimeout(60);
      assert.ok((await text(page, '#treasureOutput')).includes('Кубок величия'));
      await page.click('#treasureButton');
      await page.waitForTimeout(60);
      assert.ok((await text(page, '#treasureOutput')).includes('Кубок величия'));
      await page.click('#treasureButton');
      await page.waitForTimeout(60);
      assert.ok((await text(page, '#treasureOutput')).includes('След истории'));
    });

    await test('презентация и продажа не потребляют RNG', async page => {
      await clickTab(page, 'treasure');
      await lcg(page, 1234);
      await page.selectOption('#treasureKind', 'hoard');
      await page.fill('#tHoardAge', '1');
      await page.click('#treasureButton');
      await page.waitForTimeout(120);
      await page.locator('#treasureOutput button[data-act="hoard-expand"]').first().click();
      await page.waitForTimeout(80);
      await page.evaluate(() => { window.__randomCalls = 0; });
      await clickTab(page, 'encounter');
      await clickTab(page, 'lair');
      await clickTab(page, 'treasure');
      await page.click('#themeToggle');
      await page.locator('#treasureOutput select[data-sale-owner]').first().selectOption('customer');
      await page.waitForTimeout(80);
      const calls = await page.evaluate(() => window.__randomCalls);
      assert.strictEqual(calls, 0);
    });

    await test('скрытые поля сокровищ не блокируют переключение процедур', async page => {
      await clickTab(page, 'treasure');
      for (const kind of ['cache', 'gems', 'jewelry', 'thing', 'barrel', 'human', 'inheritance', 'sale', 'magic', 'sword', 'armor', 'amulet', 'talisman', 'relic', 'artifact', 'hoard']) {
        await page.selectOption('#treasureKind', kind);
      }
      assert.strictEqual(await page.locator('#treasureFields input:invalid, #treasureFields select:invalid').count(), 0);
    });

    await test('адаптивность: 390/768/1440 без горизонтального переполнения', async page => {
      await lcg(page, 1234567);
      await manualEncounter(page, 'Фея');
      await fillDecisions(page, '#encPending');
      await clickTab(page, 'lair');
      await page.selectOption('#lairPeople', 'goblin');
      await page.click('#lairGenerate');
      await page.waitForTimeout(100);
      if (await page.locator('#lairPending').count()) await fillDecisions(page, '#lairPending');
      await clickTab(page, 'treasure');
      await page.selectOption('#treasureKind', 'hoard');
      await page.fill('#tHoardAge', '2');
      await page.click('#treasureButton');
      await page.waitForTimeout(120);
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const name of ['encounter', 'lair', 'treasure', 'map']) {
          await clickTab(page, name);
          await page.waitForTimeout(60);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert.ok(overflow <= 1, 'overflow ' + overflow + ' at ' + width + ' on ' + name);
        }
        await page.click('#themeToggle');
        await page.waitForTimeout(60);
      }
    });

    await test('карта: генерация, выбор гекса и JSON-экспорт', async page => {
      await clickTab(page, 'map');
      await page.click('button:has-text("Сгенерировать карту")');
      await page.waitForTimeout(400);
      assert.ok(await page.locator('#hexCanvas').isVisible());
      const box = await page.locator('#hexCanvas').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(100);
      assert.ok((await text(page, '#hexDetails')).length > 0);
      await page.click('#toolRoadMain');
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 8 });
      await page.mouse.up();
      await page.click('#toolErase');
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45);
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#exportJson')
      ]);
      assert.ok(download.suggestedFilename().endsWith('.json'));
      const downloadPath = await download.path();
      assert.ok(downloadPath, 'нет пути выгрузки');
      await page.setInputFiles('#importJson', downloadPath);
      await page.waitForTimeout(200);
      assert.ok(await page.locator('#hexCanvas').isVisible());
    });
  } finally {
    await browser.close();
  }

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) {
    console.error('\nПровалы:');
    for (const failure of failures) {
      console.error(' - ' + failure.name + ': ' + (failure.err && failure.err.stack ? failure.err.stack.split('\n').slice(0, 4).join('\n   ') : failure.err));
    }
    process.exit(1);
  }
})();
