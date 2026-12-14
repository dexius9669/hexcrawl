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

async function initialize(page, people, linked = false, treasureOwner = null) {
  return page.evaluate(({ people, linked, treasureOwner, trollCode, treasureCode }) => {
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
    if (treasureOwner) {
      const { entries: [entry] } = loot.data;
      const owner = treasureOwner === 'rank' ? g.data.roles.find(r => r.category === 'rankAndFile').key : treasureOwner;
      entry.category = 'individual';
      entry.roleKey = owner;
      entry.hoard.items.other[0].ownerRoleKey = owner;
      entry.hoard.items.magic[0].ownerRoleKey = owner;
    }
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
  }, { people, linked, treasureOwner, trollCode: makeTroll.toString(), treasureCode: makeTreasure.toString() });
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

async function initializeTroll(page) {
  return page.evaluate(({ trollCode, treasureCode }) => {
    const P = PSIU316;
    const C = PSIUCampaign;
    const c = C.create(C.decode(PSIUCampaignUI.snapshot()).map.data);
    const event = new Function('return (' + trollCode + ')')()(P).state;
    const loot = new Function('return (' + treasureCode + ')')()(P, C, c, event);
    let pop = P.lairs.population.known(event.generation);
    pop = P.lairs.population.allocate(pop, [
      { id: 'known-watch', postId: 'known-watch', postLabel: 'Старый пост', roleKey: 'trolls', count: 5 }
    ]).population;
    pop = P.lairs.population.markAbsent(pop, [{ roleKey: 'trolls', count: 2, reason: 'Разведка' }]);
    pop.casualties = [{ id: 'known-casualty', roleKey: 'trolls', count: 1 }];
    pop.roles.find(role => role.key === 'trolls').recordedWatch = { post: 'known-watch', active: true };
    P.lairs.population.refresh(pop);
    const group = C.entity(c, 'group', pop, { articleId: 'troll', saved: true,
      location: { mapId: c.map.id, col: 0, row: 0 } });
    const encounter = C.entity(c, 'encounter', event, { groupId: group.id, treasureId: loot.id, saved: true,
      location: { mapId: c.map.id, col: 0, row: 1 } });
    encounter.history = C.clone(event);
    delete encounter.history.lair;
    delete encounter.history.treasure;
    const lair = P.lairs.fromEncounter(event, {
      articleId: 'troll', sideEntrances: [], mainRunes: [], mainLords: 1, kind: 'small-raid',
      partyPopulation: pop, rng: P.createRollSource([])
    });
    lair.treasure = lair.knownTreasure = loot.data;
    lair.treasureOrigin = 'encounter';
    lair.encounterLinked = true;
    const view = P.lairs.finish(lair, {}, P.createRollSource([]));
    // A saved Campaign V1 from the production binding aliases the party ledger.
    lair.population = pop;
    if (view && view.population) view.population = pop;
    const lairEntity = C.entity(c, 'lair', lair, { view, saved: false });
    c.current = {
      encounterId: encounter.id, encounter: event, encounterMode: 'manual',
      lairId: lairEntity.id, lair: lairEntity.data, lairView: view, lairOrigin: 'encounter',
      treasureBuyers: {}
    };
    if (!PSIUCampaignUI.import(C.encode(c))) throw new Error('Troll fixture was not opened');
    window.__rolls = 0;
    Math.random = () => { window.__rolls++; return 0.2; };
    return {
      encounterId: encounter.id, groupId: group.id, lairId: lairEntity.id,
      treasureId: loot.id, artifactId: c.artifacts.instances[0].id
    };
  }, { trollCode: makeTroll.toString(), treasureCode: makeTreasure.toString() });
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
    const original = await records(page, ids.encounterId);
    await prepare(page);
    const done = await records(page, ids.encounterId);
    assert.equal(done.lairs, 1);
    assert.equal(done.groups, 2);
    assert.equal(done.party.id, ids.groupId);
    assert.equal(done.party.data.total, 5);
    assert.equal(done.residents.data.total, 120);
    assert.equal(done.residents.data.roles[0].key, 'court');
    assert.equal(done.loot.id, ids.treasureId);
    assert.deepEqual(done.loot, original.loot);
    assert.notEqual(done.l.treasureId, done.loot.id);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('II7-013-R02: opening a castle from a second party does not share the first party’s property', async page => {
    const ids = await initialize(page, 'elf', false, 'rank');
    await prepare(page);
    await choose(page, 'populationMembership', 1);
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '13');
    await page.click('#lairPending [data-act="lair-apply"]');
    const first = await records(page, ids.encounterId);
    assert.equal(first.l.treasureId, ids.treasureId);

    page.once('dialog', dialog => dialog.accept());
    const secondId = await page.evaluate(lairId => {
      const P = PSIU316;
      const C = PSIUCampaign;
      const c = C.decode(PSIUCampaignUI.snapshot());
      const event = P.encounters.run({ mode: 'manual', articleId: 'elf', skipActivity: true,
        kind: 'hunting', fae: { huntingPath: 'musician', mounted: false } }, P.createRollSource([5, 1, 1]));
      const group = C.entity(c, 'group', P.lairs.population.known(event.generation), { articleId: 'elf', atLairId: lairId });
      const encounter = C.entity(c, 'encounter', event, { groupId: group.id });
      c.current = { encounterId: encounter.id, encounter: event, encounterMode: 'manual', treasureBuyers: {} };
      if (!PSIUCampaignUI.import(C.encode(c))) throw new Error('Second encounter fixture was not opened');
      return encounter.id;
    }, first.l.id);
    await prepare(page);
    const second = await records(page, secondId);
    assert.equal(second.l.id, first.l.id);
    assert.notEqual(second.party.id, first.party.id);
    assert.ok(!second.e.treasureId);
    assert.ok(!second.e.data.treasure);
    assert.equal(second.treasures, 1);
    assert.deepEqual(second.artifacts, first.artifacts);
    await reload(page);
    assert.deepEqual(await records(page, secondId), second);
    assert.equal((await records(page, ids.encounterId)).loot.id, ids.treasureId);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('II7-013-R01: revise a saved goblin conflict in the Referee form without another population roll', async page => {
    const ids = await initialize(page, 'goblin');
    await prepare(page);
    await choose(page, 'populationMembership', 1);
    await page.evaluate(() => { Math.random = () => { window.__rolls++; return 0; }; });
    await choose(page, 'resident:bugbears', 1);
    assert.match(await page.locator('#lairPending').innerText(), /известно 27, по составу доступно 24/);
    const conflict = await records(page, ids.encounterId);
    assert.equal(conflict.l.view.status, 'conflict');
    await page.click('[data-campaign="save-lair"]');
    await reload(page);
    assert.match(await page.locator('#lairPending').innerText(), /известно 27, по составу доступно 24/);
    assert.equal(await page.locator('#lairPending [data-decision-id="populationMembership"]').count(), 1,
      'the saved conflict must expose the membership resolution');
    await choose(page, 'populationMembership', 0);
    await page.fill('#lairPending [data-decision-id="mainGuard"]', '10');
    for (const field of await page.locator('#lairPending input[data-decision-id^="sideGuard:"]').all()) await field.fill('2');
    await page.click('#lairPending [data-act="lair-apply"]');
    const finished = await records(page, ids.encounterId);
    assert.equal(finished.l.id, conflict.l.id);
    assert.equal(finished.l.data.status, 'ready');
    assert.equal(finished.residents.data.allTotal, 46);
    assert.deepEqual(finished.l.data.rolls, conflict.l.data.rolls);
    assert.equal(finished.party.id, ids.groupId);
    assert.deepEqual(finished.party.data.roles, ids.roles);
    assert.deepEqual(finished.party.data.absent, ids.absent);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('II7-013-R02: an independent castle keeps a separate treasury and the elf party keeps its artifacts', async page => {
    const ids = await initialize(page, 'elf', false, 'rank');
    const original = await records(page, ids.encounterId);
    await prepare(page);
    await choose(page, 'populationMembership', 0);
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '13');
    await page.click('#lairPending [data-act="lair-apply"]');
    const first = await records(page, ids.encounterId);
    assert.equal(first.residents.data.total, 13);
    assert.notEqual(first.l.treasureId, ids.treasureId, 'the unrelated encounter collection must not become the castle treasury');
    assert.equal(first.l.data.treasure.status, 'needs-decision');
    await page.click('[data-campaign="save-lair"]');
    await reload(page);
    await page.fill('#lairTreasury [data-decision-id="treasuryRolls"]', '1');
    await page.click('#lairTreasury [data-act="lair-apply"]');
    const done = await records(page, ids.encounterId);
    assert.equal(done.l.data.treasure.status, 'resolved');
    assert.equal(done.l.data.treasure.baseRolls, 1);
    assert.equal(await page.evaluate(() => __rolls), 2);
    assert.deepEqual(done.loot, original.loot);
    assert.deepEqual(done.artifacts, original.artifacts);
    assert.equal(done.treasures, 2);
    assert.equal(done.party.id, ids.groupId);
    await reload(page);
    await page.click('[data-tab="encounter"]');
    await page.click('[data-act="lair-open"]');
    assert.deepEqual(await records(page, ids.encounterId), done);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('II7-013-R03: resolve a saved deferred castle conflict by revising membership in the Referee form', async page => {
    const ids = await initialize(page, 'elf', false, 'rank');
    const original = await records(page, ids.encounterId);
    await prepare(page);
    await choose(page, 'populationMembership', 1);
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '4');
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await page.locator('#lairOutput').innerText(), /не помещаются/);
    const conflict = await records(page, ids.encounterId);
    assert.equal(conflict.l.view.status, 'conflict');
    assert.equal(conflict.l.data.popInfo.scopeConflicts[0].roleKey, 'hunting-mage');
    assert.ok(conflict.l.view.missing.some(d => d.id === 'populationMembership'));
    assert.ok(conflict.l.view.missing.some(d => d.id === 'castlePopulation'));
    await page.click('[data-campaign="save-lair"]');
    await reload(page);
    assert.match(await page.locator('#lairPending').innerText(), /не помещаются/);
    assert.equal(await page.locator('#lairPending [data-decision-id="populationMembership"]').count(), 1,
      'the saved deferred conflict must expose membership revision');
    assert.equal(await page.locator('#lairPending [data-decision-id="castlePopulation"]').count(), 1,
      'the saved deferred conflict must expose count correction');
    const saved = await records(page, ids.encounterId);
    assert.equal(saved.l.view.status, 'conflict');
    assert.deepEqual(saved.l.data.rolls, conflict.l.data.rolls);
    await page.selectOption('#lairPending [data-decision-id="populationMembership"]', '0');
    await page.fill('#lairPending [data-decision-id="castlePopulation"]', '4');
    await page.click('#lairPending [data-act="lair-apply"]');
    const done = await records(page, ids.encounterId);
    assert.equal(done.l.id, conflict.l.id);
    assert.equal(done.l.data.status, 'ready');
    assert.equal(done.l.data.populationScope, 'complete');
    assert.equal(done.l.view.status, 'ready');
    assert.equal(done.residents.data.allTotal, 4);
    assert.equal(done.residents.data.roles.length, 1);
    assert.ok(!('scopeConflicts' in done.l.data.popInfo) || done.l.data.popInfo.scopeConflicts === undefined);
    assert.equal(done.party.id, ids.groupId);
    assert.equal(done.party.data.total, 5);
    assert.deepEqual(done.party.data.roles, ids.roles);
    assert.deepEqual(done.party.data.absent, ids.absent);
    assert.notEqual(done.residents.id, done.party.id);
    assert.equal(done.lairs, 1);
    assert.equal(done.loot.id, ids.treasureId);
    assert.deepEqual(done.loot.data, original.loot.data);
    assert.deepEqual(done.artifacts, original.artifacts);
    assert.equal(done.l.data.treasureOrigin, 'lair');
    assert.equal(done.l.data.treasure.status, 'needs-decision');
    assert.ok(done.l.data.treasure.missing.some(d => d.id === 'treasuryRolls'));
    assert.notEqual(done.l.treasureId, ids.treasureId);
    assert.equal(await page.evaluate(() => __rolls), 0);
    await reload(page);
    const stable = await records(page, ids.encounterId);
    assert.deepEqual(stable.residents, done.residents);
    assert.deepEqual(stable.party, done.party);
    assert.equal(stable.l.id, done.l.id);
    assert.equal(stable.lairs, 1);
    assert.equal(stable.treasures, done.treasures);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  await check('II7-013-R04: troll conflict reconciliation keeps one canonical population through UI save/reopen', async page => {
    const ids = await initializeTroll(page);
    const initial = await records(page, ids.encounterId);
    assert.equal(initial.party.data.allTotal, 25);
    assert.equal(initial.party.data.assigned.find(item => item.id === 'known-watch').count, 5);
    assert.deepEqual(initial.party.data.absent.map(item => [item.roleKey, item.count, item.reason]), [['trolls', 2, 'Разведка']]);
    assert.equal(initial.party.data.casualties[0].id, 'known-casualty');
    assert.equal(initial.l.data.populationScope, 'party');
    assert.equal(initial.groups, 1);
    await page.click('[data-tab="lair"]');
    await choose(page, 'populationMembership', 1);
    assert.equal(await page.locator('#lairPending [data-decision-id="resident:ogres"]').count(), 1);
    await page.selectOption('#lairPending [data-decision-id="resident:ogres"]', '1');
    await page.selectOption('#lairPending [data-decision-id="resident:allied-spellcaster"]', '0');
    await page.evaluate(() => {
      window.__rolls = 0;
      window.__faces = [4, 3];
      Math.random = () => {
        window.__rolls++;
        const face = window.__faces.shift();
        return face ? (face - 0.5) / 6 : 0.2;
      };
    });
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await page.locator('#lairOutput').innerText(), /Полное население не определено/);
    let state = await records(page, ids.encounterId);
    assert.equal(state.l.data.populationScope, 'partial');
    assert.equal(state.l.data.population.allTotal, 24);
    assert.equal(state.party.id, ids.groupId);
    assert.equal(state.party.data.allTotal, 25);
    assert.notEqual(state.l.groupId, ids.groupId);
    assert.equal(state.residents.data.allTotal, 24);
    assert.deepEqual(state.l.data.rolls.map(roll => roll.face), [4, 3]);
    assert.equal(state.groups, 2);
    await reload(page);
    state = await records(page, ids.encounterId);
    assert.equal(state.l.data.population.allTotal, 24);
    assert.equal(state.party.data.allTotal, 25);
    assert.equal(state.groups, 2);
    assert.deepEqual(state.l.data.rolls.map(roll => roll.face), [4, 3]);
    await page.fill('#lairPending [data-decision-id="rankPerLord"]', '1');
    await page.fill('#lairPending [data-decision-id="mainTrolls"]', '21');
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await page.locator('#lairOutput').innerText(), /не помещаются/);
    const conflict = await records(page, ids.encounterId);
    assert.equal(conflict.l.view.status, 'conflict');
    assert.ok(conflict.l.data.population.roles.some(role => role.key === 'allied-spellcaster'));
    assert.equal(conflict.l.data.population.allTotal, 25);
    assert.equal(conflict.l.data.separateParty, undefined);
    assert.equal(conflict.groups, 1);
    assert.equal(conflict.l.groupId, ids.groupId);
    assert.deepEqual(conflict.l.data.rolls.map(roll => roll.face), [4, 3]);
    await reload(page);
    assert.match(await page.locator('#lairPending').innerText(), /не помещаются/);
    assert.equal(await page.locator('#lairPending [data-decision-id="populationMembership"]').count(), 1);
    await page.selectOption('#lairPending [data-decision-id="populationMembership"]', '2');
    await page.click('#lairPending [data-act="lair-apply"]');
    assert.match(await page.locator('#lairOutput').innerText(), /Полное население/);
    const done = await records(page, ids.encounterId);
    assert.equal(done.l.data.status, 'ready');
    assert.equal(done.l.data.populationScope, 'complete');
    assert.equal(done.l.data.separateParty, undefined);
    assert.equal(done.e.groupId, ids.groupId);
    assert.equal(done.l.groupId, ids.groupId);
    assert.equal(done.party.id, ids.groupId);
    assert.equal(done.residents.id, ids.groupId);
    assert.equal(done.l.data.population, done.party.data);
    assert.equal(done.groups, 1);
    assert.equal(done.l.data.population.allTotal, 25);
    assert.equal(done.l.data.population.conservation.ok, true);
    assert.ok(done.l.data.population.roles.some(role => role.key === 'allied-spellcaster'));
    assert.ok(done.l.data.population.roles.find(role => role.key === 'trolls').recordedWatch);
    assert.ok(done.l.data.population.assigned.some(item => item.id === 'known-watch' && item.count === 5));
    assert.ok(done.l.data.population.assigned.some(item => item.postId === 'troll-main-guard'));
    assert.deepEqual(done.l.data.population.absent.map(item => [item.roleKey, item.count, item.reason]), [['trolls', 2, 'Разведка']]);
    assert.equal(done.l.data.population.casualties[0].id, 'known-casualty');
    assert.equal(new Set(done.l.data.population.assigned.map(item => item.id)).size, done.l.data.population.assigned.length);
    assert.equal(done.e.treasureId, ids.treasureId);
    assert.equal(done.l.treasureId, ids.treasureId);
    assert.equal(done.loot.data.entries[0].hoard.items.other[0].campaignDisposition, 'collected');
    assert.equal(done.artifacts[0].id, ids.artifactId);
    assert.deepEqual(done.l.data.rolls.map(roll => roll.face), [4, 3]);
    await page.click('[data-campaign="save-lair"]');
    await reload(page);
    const stable = await records(page, ids.encounterId);
    assert.equal(stable.groups, 1);
    assert.equal(stable.l.groupId, ids.groupId);
    assert.equal(stable.l.data.population, stable.party.data);
    assert.deepEqual(stable.l.data.population, done.l.data.population);
    assert.deepEqual(stable.l.data.rolls, done.l.data.rolls);
    // Mutate the shared canonical population through the Referee campaign controls.
    await page.evaluate(() => { document.querySelectorAll('#campaign-lair details').forEach(details => { details.open = true; }); });
    await page.selectOption('#campaignRole', 'trolls');
    await page.selectOption('#campaignChange', 'arrival');
    await page.fill('#campaignCount', '1');
    await page.click('#campaign-lair [data-campaign="population"]');
    const changed = await records(page, ids.encounterId);
    assert.equal(changed.groups, 1);
    assert.equal(changed.l.groupId, ids.groupId);
    assert.equal(changed.l.data.population, changed.party.data);
    assert.equal(changed.party.data.byRole.trolls, stable.party.data.byRole.trolls + 1);
    assert.equal(changed.l.data.population.allTotal, 26);
    await reload(page);
    const mutated = await records(page, ids.encounterId);
    assert.equal(mutated.groups, 1);
    assert.equal(mutated.e.groupId, ids.groupId);
    assert.equal(mutated.l.groupId, ids.groupId);
    assert.equal(mutated.l.data.population, mutated.party.data);
    assert.equal(mutated.party.data.byRole.trolls, stable.party.data.byRole.trolls + 1);
    assert.equal(mutated.groups, 1);
    assert.deepEqual(mutated.l.data.rolls.map(roll => roll.face), [4, 3]);
  });

  await check('II7-013-R05: known-party selector rejects incompatible reassignment of an accepted shared lair population', async page => {
    const ids = await initializeTroll(page);
    await page.click('[data-tab="lair"]');
    await choose(page, 'populationMembership', 2);
    let state = await records(page, ids.encounterId);
    assert.equal(state.l.data.populationScope, 'complete');
    assert.equal(state.l.groupId, ids.groupId);
    assert.equal(state.party.id, ids.groupId);
    assert.equal(state.party.data.allTotal, 25);
    await page.click('[data-campaign="save-lair"]');
    page.once('dialog', dialog => dialog.accept());
    const groupB = await page.evaluate(() => {
      const P = PSIU316, C = PSIUCampaign;
      const c = C.decode(PSIUCampaignUI.snapshot());
      const pop = P.lairs.population.known([
        { key: 'travelers', label: 'Путники', count: 7, creatureId: 'human', category: 'rankAndFile' }
      ]);
      const g = C.entity(c, 'group', pop, { name: 'Отряд Б', articleId: 'human', saved: true });
      if (!PSIUCampaignUI.import(C.encode(c))) throw new Error('Seven-member group was not imported');
      return g.id;
    });
    await page.click('[data-tab="encounter"]');
    await page.click('#campaign-encounter summary:has-text("Заметки и изменения")');
    await page.selectOption('[data-campaign-group="' + ids.encounterId + '"]', groupB);
    const rejected = await records(page, ids.encounterId);
    assert.equal(rejected.groups, 2);
    assert.equal(rejected.e.groupId, ids.groupId);
    assert.equal(rejected.l.groupId, ids.groupId);
    assert.equal(rejected.l.data.population, rejected.party.data);
    assert.equal(rejected.party.id, ids.groupId);
    assert.equal(rejected.party.data.allTotal, 25);
    assert.equal(rejected.loot.id, ids.treasureId);
    assert.equal(rejected.artifacts[0].id, ids.artifactId);
    const b = await page.evaluate(id => {
      const C = PSIUCampaign;
      const c = C.decode(PSIUCampaignUI.snapshot());
      const g = C.find(c, id);
      return { id: g.id, total: g.data.allTotal, roles: g.data.roles.map(r => [r.key, r.count]) };
    }, groupB);
    assert.deepEqual(b, { id: groupB, total: 7, roles: [['travelers', 7]] });
    assert.match(await page.locator('#campaignStatus').innerText(), /Нельзя|связ|насел/);
    await reload(page);
    const reopened = await records(page, ids.encounterId);
    assert.equal(reopened.groups, 2);
    assert.equal(reopened.e.groupId, ids.groupId);
    assert.equal(reopened.l.groupId, ids.groupId);
    assert.equal(reopened.party.data.allTotal, 25);
    assert.equal(reopened.loot.id, ids.treasureId);
    assert.equal(reopened.artifacts[0].id, ids.artifactId);
    assert.equal(await page.evaluate(() => __rolls), 0);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
