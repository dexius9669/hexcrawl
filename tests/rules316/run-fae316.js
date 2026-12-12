#!/usr/bin/env node
// Нормативные тесты II.4b: народы фэйри, Песни, Руны и составы отрядов.
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'DaD_Hexcrawl.html');
const F = require('./fae-tables.js');

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.log('FAIL ' + name + '\n     ' + (err && err.message ? err.message : err));
  }
}

function loadEngine() {
  const html = fs.readFileSync(HTML, 'utf8');
  const match = html.match(/<script id="psiu316-rules">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('нет блока psiu316-rules');
  return new Function(match[1] + '\nreturn PSIU316;')();
}

let P;
try {
  P = loadEngine();
} catch (err) {
  console.error('Не удалось загрузить PSIU316:', err.message);
  process.exit(1);
}

const Fae = P.fae;
const rng = (faces) => P.createRollSource(faces);
const sum = (arr) => arr.reduce((s, x) => s + x, 0);

function part(party, key) {
  return party.parts.filter(p => p.key === key)[0] || null;
}
function count(party, key) {
  const p = part(party, key);
  return p ? p.count : 0;
}
function magiCaste(party, caste) {
  return party.magi.filter(m => m.caste === caste).reduce((s, m) => s + m.count, 0);
}
function leaderTotal(party) {
  return party.leaders.reduce((s, l) => s + l.count, 0);
}
function start(people, opts, faces) {
  return Fae.parties.start(people, opts || {}, rng(faces || []));
}
function finish(state, decisions) {
  return Fae.parties.finish(state, decisions || {});
}

if (!Fae) {
  console.error('PSIU316.fae отсутствует');
  process.exit(1);
}

// ---------- каталог ----------

test('каталог: 20 Песен и 20 Рун с точными названиями и порядком', () => {
  assert.strictEqual(Fae.songs.length, 20);
  assert.strictEqual(Fae.runes.length, 20);
  assert.deepStrictEqual(Fae.songs.map(x => x.name), F.SONGS.map(x => x.name));
  assert.deepStrictEqual(Fae.runes.map(x => x.name), F.RUNES.map(x => x.name));
});

test('каталог: стоимость, подготовка и спасбросок каждой формулы', () => {
  const check = (got, exp, kind) => {
    assert.strictEqual(got.cost, exp.cost, exp.id + ' cost');
    assert.strictEqual(got.prep, exp.prep, exp.id + ' prep');
    assert.strictEqual(got.save, exp.save, exp.id + ' save');
    assert.strictEqual(got.duration, exp.duration, exp.id + ' duration (' + kind + ')');
  };
  F.SONGS.forEach(exp => check(Fae.byId[exp.id], exp, 'song'));
  F.RUNES.forEach(exp => check(Fae.byId[exp.id], exp, 'rune'));
});

test('каталог: прочерк спасброска — отсутствие спасброска, а не 0', () => {
  const omen = Fae.byId['song-omen'];
  assert.strictEqual(omen.save, null);
  assert.notStrictEqual(omen.save, 0);
  assert.strictEqual(Fae.byId['rune-death'].cost, 13);
  assert.strictEqual(Fae.byId['song-eternity'].cost, 10);
  assert.strictEqual(Fae.byId['rune-passage'].duration, '28 суток мира смертных');
});

test('каталог: Песни и Руны не смешиваются с 24 знаками письменности', () => {
  assert.strictEqual(Fae.catalog('song').length, 20);
  assert.strictEqual(Fae.catalog('rune').length, 20);
  assert.strictEqual(Fae.catalog('sign'), 0);
});

// ---------- народные последовательности ----------

test('последовательности: первые три Руны дварфов, троллей, эльфов и фей', () => {
  assert.deepStrictEqual(Fae.sequences('dwarf').runes.slice(0, 3), F.SEQUENCES.dwarf.runes.slice(0, 3));
  assert.deepStrictEqual(Fae.sequences('troll').runes.slice(0, 3), F.SEQUENCES.troll.runes.slice(0, 3));
  assert.deepStrictEqual(Fae.sequences('elf').runes.slice(0, 3), F.SEQUENCES.elf.runes.slice(0, 3));
  assert.deepStrictEqual(Fae.sequences('fairy').runes.slice(0, 3), F.SEQUENCES.fairy.runes.slice(0, 3));
});

test('последовательности: первые четыре Песни троллей и фей', () => {
  assert.deepStrictEqual(Fae.sequences('troll').songs.slice(0, 4), F.SEQUENCES.troll.songs.slice(0, 4));
  assert.deepStrictEqual(Fae.sequences('fairy').songs.slice(0, 4), F.SEQUENCES.fairy.songs.slice(0, 4));
});

test('последовательности: гоблины не имеют Песен и Рун', () => {
  assert.deepStrictEqual(Fae.sequences('goblin').songs, []);
  assert.deepStrictEqual(Fae.sequences('goblin').runes, []);
});

// ---------- репертуары ----------

test('репертуар дварфа: мастер, владыка и король', () => {
  const master = Fae.repertoire('dwarf', 'dwarf-rune-master');
  assert.strictEqual(master.status, 'resolved');
  assert.strictEqual(master.pn, 12);
  assert.deepStrictEqual(master.songs, F.SEQUENCES.dwarf.songs.slice(0, 2));
  assert.deepStrictEqual(master.runes, F.SEQUENCES.dwarf.runes.slice(0, 3));
  const lord = Fae.repertoire('dwarf', 'dwarf-rune-lord');
  assert.deepStrictEqual(lord.songs, F.SEQUENCES.dwarf.songs.slice(0, 6));
  assert.deepStrictEqual(lord.runes, F.SEQUENCES.dwarf.runes.slice(0, 8));
  const king = Fae.repertoire('dwarf', 'dwarf-king');
  assert.strictEqual(king.songs.length, 10);
  assert.strictEqual(king.runes.length, 16);
  assert.strictEqual(king.pn, 24);
});

test('репертуар тролля-владыки: путь обучения оставлен Рефери', () => {
  const lord = Fae.repertoire('troll', 'troll-lord');
  assert.strictEqual(lord.status, 'needs-decision');
  assert.strictEqual(lord.tracks.length, 2);
  const a = Fae.repertoire('troll', 'troll-lord', { track: 'song-sword-run' });
  assert.deepStrictEqual(a.songs, ['song-sword']);
  assert.deepStrictEqual(a.runes, ['rune-passage', 'rune-glamour', 'rune-foresight']);
  const b = Fae.repertoire('troll', 'troll-lord', { track: 'four-songs-passage' });
  assert.deepStrictEqual(b.songs, F.SEQUENCES.troll.songs.slice(0, 4));
  assert.deepStrictEqual(b.runes, ['rune-passage']);
});

test('репертуар эльфийского мага охоты: два пути, выбор Рефери', () => {
  const mage = Fae.repertoire('elf', 'elf-hunting-mage');
  assert.strictEqual(mage.status, 'needs-decision');
  assert.strictEqual(mage.tracks.length, 2);
  const a = Fae.repertoire('elf', 'elf-hunting-mage', { track: 'first-song-three-runes' });
  assert.deepStrictEqual(a.songs, ['song-shield']);
  assert.deepStrictEqual(a.runes, ['rune-passage', 'rune-sea', 'rune-glamour']);
  const b = Fae.repertoire('elf', 'elf-hunting-mage', { track: 'four-songs-first-rune' });
  assert.deepStrictEqual(b.songs, F.SEQUENCES.elf.songs.slice(0, 4));
  assert.deepStrictEqual(b.runes, ['rune-passage']);
});

test('репертуар эльфов: знатная охота, набег, принц, Мастер', () => {
  const noble = Fae.repertoire('elf', 'elf-noble-hunting-mage');
  assert.deepStrictEqual(noble.songs, F.SEQUENCES.elf.songs.slice(0, 4));
  assert.deepStrictEqual(noble.runes, F.SEQUENCES.elf.runes.slice(0, 3));
  const raid = Fae.repertoire('elf', 'elf-raiding-mage');
  assert.deepStrictEqual(raid.songs, F.SEQUENCES.elf.songs.slice(0, 6));
  assert.deepStrictEqual(raid.runes, F.SEQUENCES.elf.runes.slice(0, 4));
  const prince = Fae.repertoire('elf', 'elf-prince');
  assert.strictEqual(prince.songs.length, 9);
  assert.strictEqual(prince.runes.length, 6);
  assert.strictEqual(prince.pn, 24);
  const master = Fae.repertoire('elf', 'elf-master');
  assert.strictEqual(master.songs.length, 12);
  assert.strictEqual(master.runes.length, 8);
});

test('репертуар феи по рангу: 10-й и 15-й ранги', () => {
  const r10 = Fae.fairyRank(10);
  assert.strictEqual(r10.pn, 16);
  assert.strictEqual(r10.songs.length, 10);
  assert.strictEqual(r10.runes.length, 9);
  assert.strictEqual(r10.silver, 10);
  assert.strictEqual(r10.gems, 1);
  const r15 = Fae.fairyRank(15);
  assert.strictEqual(r15.pn, 21);
  assert.strictEqual(r15.songs.length, 13);
  assert.strictEqual(r15.runes.length, 9);
  assert.strictEqual(r15.silver, 15);
  assert.strictEqual(r15.gems, 1);
});

test('репертуар: повторное изучение формулы запрещено', () => {
  const result = Fae.validateRepertoire('elf', ['song-shield', 'song-shield'], []);
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.issues[0].code, 'duplicate');
});

test('репертуар: чужая или неверная последовательность отклоняется', () => {
  const wrong = Fae.validateRepertoire('dwarf', ['song-sword', 'song-shield'], []);
  assert.strictEqual(wrong.ok, false);
  assert.strictEqual(wrong.issues[0].code, 'sequence');
  const foreign = Fae.validateRepertoire('dwarf', [], ['rune-glamour']);
  assert.strictEqual(foreign.ok, false);
});

test('король троллей не получает автоматически весь репертуар', () => {
  const king = Fae.repertoire('troll', 'troll-king');
  assert.strictEqual(king.status, 'needs-decision');
  assert.strictEqual(king.reason, 'referee-repertoire');
  const chosen = Fae.repertoire('troll', 'troll-king', {
    songs: F.SEQUENCES.troll.songs.slice(0, 3),
    runes: F.SEQUENCES.troll.runes.slice(0, 2)
  });
  assert.strictEqual(chosen.status, 'resolved');
  assert.strictEqual(chosen.songs.length, 3);
  assert.strictEqual(chosen.runes.length, 2);
});

// ---------- человеческие Чары у фэйри ----------

test('гоблинский король: ПН 12, Общие Чары ≤3, без Телепатии и без Песен/Рун', () => {
  const king = Fae.goblinKingMagic();
  assert.strictEqual(king.pn, 12);
  assert.strictEqual(king.faeSongs.length, 0);
  assert.strictEqual(king.faeRunes.length, 0);
  assert.ok(king.candidates.length > 0);
  assert.ok(!king.candidates.some(c => c.id === 'common-telepathy'));
  for (const c of king.candidates) {
    for (const m of c.modes) {
      assert.ok(m.cost <= 3, c.id + ' mode ' + m.cost);
      assert.strictEqual(m.available, true);
    }
  }
});

test('гоблинский король: дорогие режимы многовариантной формулы недоступны', () => {
  const vigor = Fae.goblinKingMagic().candidates.filter(c => c.id === 'common-vigor')[0];
  assert.deepStrictEqual(vigor.modes.map(m => m.cost), [2]);
  assert.ok(!vigor.modes.some(m => m.cost === 4 || m.cost === 6));
});

test('эльфийские принцы и Мастера: Общие Чары ≤6', () => {
  for (const caste of ['elf-prince', 'elf-master']) {
    const magic = Fae.humanCommonForCaste(caste);
    assert.strictEqual(magic.maxCost, 6);
    assert.ok(magic.candidates.some(c => c.id === 'common-wish'));
    assert.ok(!magic.candidates.some(c => c.id === 'common-longevity'));
    for (const c of magic.candidates) {
      for (const m of c.modes) assert.ok(m.cost <= 6, c.id + ' ' + m.cost);
    }
  }
});

test('эльфийские человеческие Чары: к6=1 — Чары не действуют, Напряжение сохраняется', () => {
  const failed = Fae.elfHumanSpellCompletion(rng([1]));
  assert.strictEqual(failed.roll, 1);
  assert.strictEqual(failed.active, false);
  assert.strictEqual(failed.tensionRetained, true);
  const ok = Fae.elfHumanSpellCompletion(rng([2]));
  assert.strictEqual(ok.active, true);
  assert.strictEqual(ok.sharedTension, true);
});

// ---------- постоянные и охранные Руны ----------

test('постоянные Руны: таблица допустимых носителей и режимов', () => {
  assert.strictEqual(Fae.permanentRunes.length, F.PERMANENT_RUNES.length);
  const traps = Fae.permanentRunes.filter(r => r.id === 'rune-traps');
  assert.strictEqual(traps.length, 2);
  assert.ok(traps.some(r => r.mode === 'renewable'));
  assert.ok(traps.some(r => r.mode === 'permanent-property'));
  assert.strictEqual(Fae.canBindPermanent('rune-glamour', 'structure', 'renewable'), true);
  assert.strictEqual(Fae.canBindPermanent('rune-glamour', 'weapon', 'renewable'), false);
  assert.strictEqual(Fae.canBindPermanent('rune-smith', 'weapon', 'permanent-base'), true);
  assert.strictEqual(Fae.canBindPermanent('rune-death', 'item', 'renewable'), false);
});

test('охранные Руны дварфов: все ветви, включая 7 и к6', () => {
  assert.strictEqual(Fae.guardRune('dwarf', 2).id, 'rune-traps');
  assert.strictEqual(Fae.guardRune('dwarf', 6).id, 'rune-traps');
  assert.strictEqual(Fae.guardRune('dwarf', 7, 2).id, 'rune-traps');
  assert.strictEqual(Fae.guardRune('dwarf', 7, 5).id, 'rune-paralysis');
  assert.strictEqual(Fae.guardRune('dwarf', 8).id, 'rune-paralysis');
  assert.strictEqual(Fae.guardRune('dwarf', 9).id, 'rune-tomorrow');
  assert.strictEqual(Fae.guardRune('dwarf', 10).id, 'rune-might');
  assert.strictEqual(Fae.guardRune('dwarf', 11).id, 'rune-invulnerability');
  assert.strictEqual(Fae.guardRune('dwarf', 12).id, 'rune-invulnerability');
});

test('охранные Руны троллей: все ветви', () => {
  for (const s of [2, 3, 4, 5, 6, 7]) assert.strictEqual(Fae.guardRune('troll', s).id, 'rune-traps');
  assert.strictEqual(Fae.guardRune('troll', 8).id, 'rune-glamour');
  assert.strictEqual(Fae.guardRune('troll', 9).id, 'rune-might');
  assert.strictEqual(Fae.guardRune('troll', 10).id, 'rune-mirage');
  assert.strictEqual(Fae.guardRune('troll', 11).id, 'rune-glamour');
  assert.strictEqual(Fae.guardRune('troll', 12).id, 'rune-mirage');
});

// ---------- гоблины ----------

test('гоблины: 30 вне логова, успешная проверка — 27 гоблинов и 3 багбира', () => {
  const p = finish(start('goblin', { location: 'outside', total: 30, bugbearCheck: 'success' }));
  assert.strictEqual(p.status, 'ready');
  assert.strictEqual(p.total, 30);
  assert.strictEqual(p.rankAndFile, 27);
  assert.strictEqual(count(p, 'bugbears'), 3);
  assert.strictEqual(p.combatants, 30);
});

test('гоблины: неудачная проверка — 30 гоблинов без багбиров', () => {
  const p = finish(start('goblin', { location: 'outside', total: 30, bugbearCheck: 'fail' }));
  assert.strictEqual(p.rankAndFile, 30);
  assert.strictEqual(count(p, 'bugbears'), 0);
});

test('гоблины: логово 90 — 72 без доспехов, 18 в кожаных, 15 багбиров', () => {
  const p = finish(start('goblin', { location: 'lair', population: 90 }));
  assert.strictEqual(count(p, 'unarmored'), 72);
  assert.strictEqual(count(p, 'armored'), 18);
  assert.strictEqual(count(p, 'bugbears'), 15);
  assert.strictEqual(p.rankAndFile, 90);
  assert.strictEqual(p.total, 105);
  assert.strictEqual(count(p, 'king'), 1);
  assert.strictEqual(part(p, 'king').includedInTotal, false);
});

test('гоблины: граница нападения 15 против 10 и 14 против 10', () => {
  assert.strictEqual(Fae.goblinAttack(15, 10).attacks, true);
  assert.strictEqual(Fae.goblinAttack(14, 10).attacks, false);
  assert.strictEqual(Fae.goblinAttack(30, 10).attacks, true);
});

test('гоблины: король вне численности и с ограниченной человеческой магией', () => {
  const p = finish(start('goblin', { location: 'lair', population: 90 }));
  const king = part(p, 'king');
  assert.strictEqual(king.count, 1);
  assert.strictEqual(king.creatureId, 'goblin');
  assert.strictEqual(king.magic.pn, 12);
  assert.strictEqual(king.magic.art, 'human-common');
  assert.strictEqual(king.magic.faeSongs.length, 0);
  assert.ok(p.issues.some(i => i.code === 'goblin-king-accounting'));
});

test('гоблины: сокровища логова удваиваются', () => {
  const p = finish(start('goblin', { location: 'lair', population: 90 }));
  assert.strictEqual(p.treasure.lairMultiplier, 2);
});

// ---------- дварфы ----------

test('дварфы: войско с тремя владыками — 600 + 3 мастера + 3 владыки = 606', () => {
  const p = finish(start('dwarf', { kind: 'army', lords: 3 }));
  assert.strictEqual(p.status, 'ready');
  assert.strictEqual(p.total, 606);
  assert.strictEqual(p.rankAndFile, 600);
  assert.strictEqual(magiCaste(p, 'dwarf-rune-master'), 3);
  assert.strictEqual(magiCaste(p, 'dwarf-rune-lord'), 3);
  assert.strictEqual(leaderTotal(p), 3);
});

test('дварфы: великое войско с шестью владыками — 1200 + 6 + 6 + 1 = 1213', () => {
  const p = finish(start('dwarf', { kind: 'great-army', lords: 6 }));
  assert.strictEqual(p.total, 1213);
  assert.strictEqual(p.rankAndFile, 1200);
  assert.strictEqual(magiCaste(p, 'dwarf-rune-master'), 6);
  assert.strictEqual(magiCaste(p, 'dwarf-rune-lord'), 6);
  assert.strictEqual(magiCaste(p, 'dwarf-king'), 1);
  assert.strictEqual(leaderTotal(p), 7);
});

test('дварфы: дозор требует решения о численности 10–20', () => {
  const state = start('dwarf', { kind: 'watch' });
  const waiting = finish(state);
  assert.strictEqual(waiting.status, 'needs-decision');
  assert.deepStrictEqual(waiting.missing.map(m => m.id), ['rankAndFile']);
  const p = finish(state, { rankAndFile: 14 });
  assert.strictEqual(p.total, 15);
  assert.strictEqual(p.rankAndFile, 14);
  assert.strictEqual(magiCaste(p, 'dwarf-rune-master'), 1);
});

test('дварфы: стража — к6 мастеров, при каждом 5 дварфов', () => {
  const p = finish(start('dwarf', { kind: 'guard' }, [4]));
  assert.strictEqual(magiCaste(p, 'dwarf-rune-master'), 4);
  assert.strictEqual(p.rankAndFile, 20);
  assert.strictEqual(p.total, 24);
});

test('дварфы: подкрепление дозора — 1–5 войско, 6 великое войско', () => {
  const none = Fae.dwarfReinforcement({ called: false }, rng([]));
  assert.strictEqual(none.status, 'none');
  const army = Fae.dwarfReinforcement({ called: true }, rng([5, 3]));
  assert.strictEqual(army.kind, 'army');
  assert.strictEqual(army.party.magi.filter(m => m.caste === 'dwarf-rune-lord')[0].count, 2);
  const great = Fae.dwarfReinforcement({ called: true }, rng([6, 1]));
  assert.strictEqual(great.kind, 'great-army');
  assert.strictEqual(great.party.total, 203);
});

test('дварфы: известное подкрепление не перебрасывается', () => {
  const known = { status: 'known', total: 42 };
  const result = Fae.dwarfReinforcement({ called: true, known }, rng([]));
  assert.deepStrictEqual(result, known);
  const notCalled = Fae.dwarfReinforcement({ called: false, known }, rng([]));
  assert.strictEqual(notCalled.status, 'none');
});

test('дварфы: население племени — к6 отрядов стражи и великое войско', () => {
  const pop = Fae.dwarfTribe({ guardParties: 2 }, rng([1, 2, 2]));
  assert.strictEqual(pop.status, 'ready');
  assert.strictEqual(pop.rankAndFile, 5 + 10 + 400);
  assert.strictEqual(pop.magi.filter(m => m.caste === 'dwarf-rune-master')[0].count, 1 + 2 + 2);
  assert.strictEqual(pop.magi.filter(m => m.caste === 'dwarf-rune-lord')[0].count, 2);
  assert.strictEqual(pop.magi.filter(m => m.caste === 'dwarf-king')[0].count, 1);
  assert.strictEqual(pop.total, 5 + 10 + 400 + 1 + 2 + 2 + 2 + 1);
});

// ---------- тролли ----------

test('тролли: малый набег с тремя владыками по пять — 15 + 3 + 3 = 21', () => {
  const state = start('troll', { kind: 'small-raid', lords: 3, alliedSpellcaster: false });
  const p = finish(state, { rankPerLord: 5 });
  assert.strictEqual(p.status, 'ready');
  assert.strictEqual(p.rankAndFile, 15);
  assert.strictEqual(leaderTotal(p), 3);
  assert.strictEqual(count(p, 'ogres'), 3);
  assert.strictEqual(p.total, 21);
  assert.strictEqual(p.allies.length, 0);
});

test('тролли: союзный Заклинатель только после проверки 1–2 (к6)', () => {
  const noAlly = finish(start('troll', { kind: 'small-raid', lords: 1 }, [3]), { rankPerLord: 2 });
  assert.strictEqual(noAlly.allies.length, 0);
  const ally = finish(start('troll', { kind: 'small-raid', lords: 1 }, [1]), { rankPerLord: 2 });
  assert.strictEqual(ally.allies.length, 1);
  assert.strictEqual(ally.allies[0].creatureId, 'human-spellcaster');
  assert.strictEqual(ally.allies[0].pn, 15);
});

test('тролли: большой набег — огры на весь отряд, а не на владыку', () => {
  const p = finish(start('troll', { kind: 'large-raid', lords: 4, alliedSpellcaster: false }), { ogres: 11 });
  assert.strictEqual(p.rankAndFile, 80);
  assert.strictEqual(count(p, 'trau'), 4);
  assert.strictEqual(count(p, 'ogres'), 11);
  assert.strictEqual(p.total, 80 + 4 + 4 + 11);
});

test('тролли: королевское войско — трау и огры на всё войско, король сверх владык', () => {
  const state = start('troll', { kind: 'royal-army', lords: 3, king: true, alliedSpellcaster: false }, [4, 5]);
  const p = finish(state, { trau: 7 });
  assert.strictEqual(p.rankAndFile, 150);
  assert.strictEqual(leaderTotal(p), 4);
  assert.strictEqual(count(p, 'troll-king'), 1);
  assert.strictEqual(count(p, 'trau'), 7);
  assert.strictEqual(count(p, 'ogres'), 9);
  assert.strictEqual(p.total, 150 + 3 + 1 + 7 + 9);
});

test('тролли: в логове походные огры и трау заменяются, а не суммируются', () => {
  const state = start('troll', { location: 'lair', kind: 'large-raid', lords: 2, alliedSpellcaster: false }, [4]);
  const p = finish(state, { ogres: 4 });
  assert.strictEqual(p.rankAndFile, 40);
  assert.strictEqual(count(p, 'ogres'), 4);
  assert.strictEqual(count(p, 'trau'), 2);
  assert.strictEqual(p.total, 40 + 2 + 4 + 2);
});

test('тролли: крупное логово — 10 владык и 200 рядовых', () => {
  const p = finish(start('troll', { location: 'lair', largeLair: true, alliedSpellcaster: false, lairOgres: 5 }));
  assert.strictEqual(p.rankAndFile, 200);
  assert.strictEqual(leaderTotal(p), 10);
  assert.strictEqual(count(p, 'ogres'), 5);
  assert.strictEqual(count(p, 'trau'), 2);
  assert.strictEqual(p.total, 217);
});

test('тролли: конь только королю и владыке с более чем 500 серебряными', () => {
  const mounts = Fae.trollMounts({
    horsesIntroduced: true,
    king: true,
    lords: [{ silver: 500 }, { silver: 499 }, { silver: 1200 }]
  });
  assert.strictEqual(mounts.riders.length, 2);
  assert.strictEqual(mounts.riders[0].role, 'king');
  assert.strictEqual(mounts.riders[1].role, 'lord');
  assert.strictEqual(mounts.riders[1].silver, 1200);
  const none = Fae.trollMounts({ horsesIntroduced: false, king: true, lords: [{ silver: 1000 }] });
  assert.strictEqual(none.riders.length, 0);
});

test('тролли: серебро владыки принадлежит владыке, носильщика назначает Рефери', () => {
  const p = finish(start('troll', { kind: 'small-raid', lords: 1, alliedSpellcaster: false }), { rankPerLord: 1 });
  assert.strictEqual(p.treasure.ownership.lordSilver, 'lord');
  assert.strictEqual(p.treasure.ownership.kingSilver, 'king');
  assert.strictEqual(p.treasure.carriers.lordSilver, 'rank-troll');
  assert.strictEqual(p.treasure.carriers.kingSilver, 'trau-or-ogre');
  assert.strictEqual(p.treasure.carrierChoice, 'referee');
});

test('тролли: магия владык проверяется 2к6, путь оставлен Рефери', () => {
  const low = Fae.trollLordMagic({ roll: 8 }, rng([]));
  assert.strictEqual(low.magic, false);
  const high = Fae.trollLordMagic({ roll: 9 }, rng([]));
  assert.strictEqual(high.magic, true);
  assert.strictEqual(high.repertoire.status, 'needs-decision');
});

test('тролли: партия магов владык возвращает реальных магов и ПН', () => {
  const party = finish(start('troll', { kind: 'small-raid', lords: 3, alliedSpellcaster: false }), { rankPerLord: 2 });
  const magic = Fae.trollPartyMagic(party, rng([1, 1, 2, 2, 6, 6]));
  assert.strictEqual(magic.magicLordCount, 1);
  assert.strictEqual(magic.nonMagicLords, 2);
  assert.strictEqual(magic.magicLords[0].pn, 18);
  assert.strictEqual(magic.magicLords[0].repertoire.status, 'needs-decision');
  assert.strictEqual(magic.king, null);
});

// ---------- эльфы ----------

test('эльфы: охотничий отряд — к6, маг на 2–3 (2к6) входит в численность', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [1, 1, 4, 1, 2]);
  const p = finish(state);
  assert.strictEqual(p.kind, 'hunting');
  assert.strictEqual(p.total, 4);
  assert.strictEqual(p.rankAndFile, 3);
  assert.strictEqual(magiCaste(p, 'elf-hunting-mage'), 1);
});

test('эльфы: знатные охотники — 3 мага при численности 7 дают 4 рядовых', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [3, 4, 5]);
  const waiting = finish(state);
  assert.strictEqual(waiting.status, 'needs-decision');
  const p = finish(state, { total: 7 });
  assert.strictEqual(p.kind, 'noble-hunt');
  assert.strictEqual(p.total, 7);
  assert.strictEqual(p.rankAndFile, 4);
  assert.strictEqual(magiCaste(p, 'elf-noble-hunting-mage'), 3);
});

test('эльфы: малый набег — 10–60 и к6 магов набега', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [4, 6, 4]);
  const p = finish(state, { total: 50 });
  assert.strictEqual(p.kind, 'small-raid');
  assert.strictEqual(p.rankAndFile, 46);
  assert.strictEqual(magiCaste(p, 'elf-raiding-mage'), 4);
});

test('эльфы: 11–12 вне замка с дополнительной к6 — знатные налётчики', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [5, 6, 1, 6, 6]);
  const p = finish(state, { total: 40 });
  assert.strictEqual(p.kind, 'noble-raiders');
  assert.strictEqual(p.total, 40);
  assert.strictEqual(magiCaste(p, 'elf-noble-hunting-mage'), 12);
  assert.strictEqual(magiCaste(p, 'elf-prince'), 1);
  assert.strictEqual(p.rankAndFile, 27);
});

test('эльфы: 11–12 вне замка с дополнительной к6 — малое войско', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [6, 6, 4, 3]);
  const p = finish(state, { total: 100, raidingMages: 5 });
  assert.strictEqual(p.kind, 'small-army');
  assert.strictEqual(p.rankAndFile, 94);
  assert.strictEqual(magiCaste(p, 'elf-raiding-mage'), 5);
  assert.strictEqual(magiCaste(p, 'elf-prince'), 1);
});

test('эльфы: 11–12 вне замка с дополнительной к6 — королевское войско', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [6, 6, 6, 2]);
  const p = finish(state, { total: 500, raidingMages: 6, princes: 2 });
  assert.strictEqual(p.kind, 'royal-army');
  assert.strictEqual(p.rankAndFile, 491);
  assert.strictEqual(magiCaste(p, 'elf-raiding-mage'), 6);
  assert.strictEqual(magiCaste(p, 'elf-prince'), 2);
  assert.strictEqual(magiCaste(p, 'elf-master'), 1);
});

test('эльфы: внутри замка 2–4 — знатные охотники', () => {
  const state = start('elf', { location: 'castle', mounted: false }, [1, 2, 1]);
  const p = finish(state, { total: 12 });
  assert.strictEqual(p.kind, 'noble-hunt');
  assert.strictEqual(p.rankAndFile, 11);
  assert.strictEqual(magiCaste(p, 'elf-noble-hunting-mage'), 1);
});

test('эльфы: внутри замка 5 — малый набег', () => {
  const state = start('elf', { location: 'castle', mounted: false }, [2, 3, 2]);
  const p = finish(state, { total: 30 });
  assert.strictEqual(p.kind, 'small-raid');
  assert.strictEqual(p.rankAndFile, 28);
});

test('эльфы: внутри замка 6 с дополнительной к6 — все три ветви', () => {
  const raiders = finish(start('elf', { location: 'castle', mounted: false }, [3, 3, 1, 2, 5]), { total: 30 });
  assert.strictEqual(raiders.kind, 'noble-raiders');
  const army = finish(start('elf', { location: 'castle', mounted: false }, [3, 3, 4, 2]), { total: 60, raidingMages: 2 });
  assert.strictEqual(army.kind, 'small-army');
  const royal = finish(start('elf', { location: 'castle', mounted: false }, [3, 3, 6, 1]), { total: 400, raidingMages: 4, princes: 1 });
  assert.strictEqual(royal.kind, 'royal-army');
});

test('эльфы: 7–12 внутри замка — королевское войско без дополнительной к6', () => {
  const state = start('elf', { location: 'castle', mounted: false }, [4, 5, 1]);
  const p = finish(state, { total: 500, raidingMages: 5, princes: 1 });
  assert.strictEqual(p.kind, 'royal-army');
  assert.strictEqual(p.rankAndFile, 493);
  assert.strictEqual(magiCaste(p, 'elf-master'), 1);
});

test('эльфы: выделение части войска не увеличивает исходную численность', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [5, 6, 1, 6, 6]);
  const p = finish(state, { total: 40 });
  const det = Fae.detachElves(p, { travelers: 5 });
  assert.strictEqual(det.status, 'ready');
  assert.strictEqual(det.engaged.total + det.remainder.total, p.total);
  assert.strictEqual(det.engaged.total, 16);
  assert.strictEqual(det.remainder.total, 24);
});

test('эльфы: королевское войско выделяет принца и половину младших магов', () => {
  const state = start('elf', { location: 'castle', mounted: false }, [4, 5, 1]);
  const p = finish(state, { total: 500, raidingMages: 6, princes: 2 });
  const det = Fae.detachElves(p, { travelers: 10 });
  assert.strictEqual(det.engaged.total, 34);
  assert.strictEqual(magiCaste(det.engaged, 'elf-prince'), 1);
  assert.strictEqual(magiCaste(det.engaged, 'elf-raiding-mage'), 3);
  assert.strictEqual(det.remainder.total, 466);
});

test('эльфы: если выделенная группа не вмещает магов — решение Рефери', () => {
  const state = start('elf', { kind: 'royal-army', total: 3, raidingMages: 1, princes: 1, mounted: false });
  const p = finish(state, {});
  const det = Fae.detachElves(p, { travelers: 1 });
  assert.strictEqual(det.status, 'needs-decision');
  assert.strictEqual(det.code, 'detachment-too-small');
});

test('эльфы: на 11 гексах от замка отряд всегда конный, на 10 — проверка 2к6', () => {
  const far = start('elf', { location: 'outside', distanceHexes: 11 }, [3, 4, 2]);
  assert.strictEqual(far.rolled.mounted, true);
  assert.strictEqual(far.rolled.mountedSource, 'distance');
  const near = start('elf', { location: 'outside', distanceHexes: 10 }, [3, 4, 2, 4, 3]);
  assert.strictEqual(near.rolled.mounted, true);
  assert.strictEqual(near.rolled.mountedSource, 'roll');
  const nearNo = start('elf', { location: 'outside', distanceHexes: 10 }, [3, 4, 2, 4, 4]);
  assert.strictEqual(nearNo.rolled.mounted, false);
});

test('эльфы: маги входят в численность; нельзя выбрать численность меньше магов', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [3, 4, 5]);
  const bad = finish(state, { total: 2 });
  assert.strictEqual(bad.status, 'invalid');
  assert.strictEqual(bad.code, 'composition-does-not-fit');
});

// ---------- феи ----------

function fairyParty(faces, decisions) {
  const state = start('fairy', {}, faces);
  return finish(state, decisions);
}

test('феи: строка 2–5 — только ранги 1 и 2 одновременно', () => {
  const p = fairyParty([1, 1], { rank1: 5, rank2: 3 });
  assert.strictEqual(p.status, 'ready');
  assert.deepStrictEqual(p.ranks.map(r => [r.rank, r.count]), [[1, 5], [2, 3], [4, 0], [6, 0], [10, 0], [15, 0]]);
  assert.strictEqual(p.total, 8);
});

test('феи: строка 6 — ранги 1, 2, 4, 6 одновременно', () => {
  const p = fairyParty([1, 5], { rank1: 4, rank2: 5, rank4: 2, rank6: 1 });
  assert.strictEqual(p.total, 12);
  assert.deepStrictEqual(p.ranks.map(r => r.rank), [1, 2, 4, 6, 10, 15]);
});

test('феи: 7 и 1–3 (к6) — та же строка, что 6', () => {
  const p = fairyParty([2, 5, 2], { rank1: 1, rank2: 1, rank4: 1, rank6: 1 });
  assert.strictEqual(p.row, 'row-6');
  assert.strictEqual(p.total, 4);
});

test('феи: 7 и 4–6 (к6) — строка 8', () => {
  const p = fairyParty([3, 4, 5], { rank1: 2, rank2: 1, rank4: 1, rank6: 1 });
  assert.strictEqual(p.row, 'row-8');
  assert.strictEqual(p.total, 5);
});

test('феи: строка 9–10 — все пять рангов одновременно', () => {
  const p = fairyParty([4, 6], { rank1: 10, rank2: 5, rank4: 3, rank6: 2, rank10: 1 });
  assert.strictEqual(p.row, 'row-9-10');
  assert.strictEqual(p.total, 21);
  assert.strictEqual(p.ranks.filter(r => r.count > 0).length, 5);
});

test('феи: строка 11 — ранг 15 не появляется', () => {
  const p = fairyParty([5, 6], { rank1: 10, rank2: 5, rank4: 3, rank6: 2, rank10: 1 });
  assert.strictEqual(p.row, 'row-11');
  assert.strictEqual(p.ranks.filter(r => r.rank === 15)[0].count, 0);
});

test('феи: строка 12 — все шесть рангов', () => {
  const p = fairyParty([6, 6], { rank1: 10, rank2: 5, rank4: 3, rank6: 2, rank10: 2, rank15: 1 });
  assert.strictEqual(p.row, 'row-12');
  assert.strictEqual(p.total, 23);
  assert.strictEqual(p.ranks.filter(r => r.count > 0).length, 6);
});

test('феи: таблица задаёт все ранги, а не один выбранный', () => {
  const state = start('fairy', {}, [6, 6]);
  const waiting = finish(state);
  assert.strictEqual(waiting.status, 'needs-decision');
  assert.deepStrictEqual(waiting.missing.map(m => m.id), ['rank1', 'rank2', 'rank4', 'rank6', 'rank10', 'rank15']);
});

test('феи: ранги 1–6 имеют по одной серебряной монете', () => {
  for (const rank of [1, 2, 4, 6]) {
    const r = Fae.fairyRank(rank);
    assert.strictEqual(r.silver, 1);
    assert.strictEqual(r.gems, 0);
  }
});

test('эльфы: известные местные силы ограничивают отряд, а не добавляют существ', () => {
  const state = start('elf', { location: 'outside', mounted: false, localForces: 20 }, [5, 6, 1, 6, 6]);
  const p = finish(state, { total: 40 });
  assert.strictEqual(p.status, 'ready');
  assert.strictEqual(p.total, 20);
  assert.strictEqual(p.localRemainder, 0);
  assert.ok(p.issues.some(i => i.code === 'local-forces-capped'));
  assert.strictEqual(magiCaste(p, 'elf-noble-hunting-mage'), 12);
  assert.strictEqual(magiCaste(p, 'elf-prince'), 1);
});

test('феи: самоцвет с поправкой −2 к броску стоимости, минимум 1', () => {
  const gem = Fae.fairyGem(rng([1, 6]));
  assert.strictEqual(gem.typeRoll, 1);
  assert.strictEqual(gem.valueRoll, 4);
  assert.strictEqual(gem.valueSilver, 300);
  const min = Fae.fairyGem(rng([1, 1]));
  assert.strictEqual(min.valueRoll, 1);
  assert.strictEqual(min.valueSilver, 0);
});

test('феи: казна замка — вдвое больше бросков, чем у эльфийского замка', () => {
  const castle = Fae.fairyCastle({});
  assert.strictEqual(castle.status, 'needs-decision');
  assert.strictEqual(castle.treasuryRollMultiplier, 2);
});

// ---------- свартальвы ----------

test('свартальвы: логово 100 — 10 в кольчугах, 90 в кожаных', () => {
  const p = finish(start('dark-elf', { location: 'lair', population: 100 }));
  assert.strictEqual(count(p, 'chain'), 10);
  assert.strictEqual(count(p, 'leather'), 90);
  assert.strictEqual(p.total, 100);
});

test('свартальвы: четыре заманенных — 16 в засаде, если силы позволяют', () => {
  const a = Fae.darkElfAmbush({ lured: 4, available: 100 });
  assert.strictEqual(a.engaged, 16);
  assert.strictEqual(a.shortfall, 0);
  const b = Fae.darkElfAmbush({ lured: 4, available: 12 });
  assert.strictEqual(b.engaged, 12);
  assert.strictEqual(b.shortfall, 4);
});

test('свартальвы: общий бросок судьбы один раз на всю группу', () => {
  const r = rng([3, 4]);
  const fate = Fae.darkElfFate(r);
  assert.strictEqual(fate.roll, 7);
  assert.strictEqual(fate.result, 'ambush');
  assert.strictEqual(r.used(), 2);
});

// ---------- свет, железо, отношения ----------

test('свет: обычная тень не защищает, тьма и подземелье снимают ограничения', () => {
  const light = Fae.lightIron('elf');
  assert.strictEqual(light.daylightPenalty, true);
  assert.strictEqual(light.canCastInDaylight, false);
  assert.strictEqual(light.normalShadow, 'does-not-protect');
  assert.strictEqual(light.darkRoom, 'no-restriction');
  assert.strictEqual(light.underground, 'no-restriction');
});

test('свет и железо: дварф невосприимчив к железу, но боится света', () => {
  const dwarf = Fae.lightIron('dwarf');
  assert.strictEqual(dwarf.iron, 'immune');
  assert.strictEqual(dwarf.daylightPenalty, true);
  const bugbear = Fae.lightIron('bugbear');
  assert.strictEqual(bugbear.daylightPenalty, false);
  assert.strictEqual(bugbear.iron, 'double-wounds');
  assert.strictEqual(bugbear.searingLightSaveModifier, -1);
});

test('свет и железо: свартальв каменеет от света без спасброска', () => {
  const dark = Fae.lightIron('dark-elf');
  assert.strictEqual(dark.daylight, 'petrified-no-save');
  assert.strictEqual(dark.lightSpell, 'petrified-no-save');
  assert.strictEqual(dark.searingLight, 'petrified-no-save');
  assert.strictEqual(dark.artificialLight, 'none');
});

test('свет и железо: человек, освоивший искусство фэйри, не получает уязвимостей', () => {
  const human = Fae.lightIron('human-fae');
  assert.strictEqual(human.daylightPenalty, false);
  assert.strictEqual(human.iron, 'none');
});

test('свет: Чары Света и Песня/Руна при одновременном завершении действуют обе', () => {
  const both = Fae.resolveLightAndFae();
  assert.strictEqual(both.lightSpell, 'active');
  assert.strictEqual(both.faeFormula, 'active');
  assert.strictEqual(both.bothTakeEffect, true);
});

test('отношения: эльфы и тролли нападают друг на друга, эльфы не нападают на фей', () => {
  assert.strictEqual(Fae.relations.between('elf', 'troll').action, 'attack-on-sight');
  assert.strictEqual(Fae.relations.between('troll', 'elf').action, 'attack-on-sight');
  assert.strictEqual(Fae.relations.between('elf', 'fairy').action, 'never-attack');
  assert.strictEqual(Fae.relations.between('elf', 'elf').magicAgainstKin, false);
});

test('отношения: дварфы нападают на гоблинов, тролли терпят покорных гоблинов', () => {
  assert.strictEqual(Fae.relations.between('dwarf', 'goblin').action, 'attack');
  assert.strictEqual(Fae.relations.between('troll', 'goblin').action, 'tolerate-while-they-acknowledge-supremacy');
  assert.strictEqual(Fae.relations.between('troll', 'fairy').action, 'attack');
  assert.strictEqual(Fae.relations.between('troll', 'dwarf').attitude, 'no-dealings');
});

test('отношения: нет универсальной случайной реакции, отменяющей статью', () => {
  const rule = Fae.relations.between('elf', 'troll');
  assert.strictEqual(rule.randomOverride, false);
  assert.strictEqual(Fae.relations.universalRandomReaction, false);
});

// ---------- население для II.4c ----------

test('население: гоблинское племя 90 — 90 гоблинов, 15 багбиров, король отдельно', () => {
  const pop = Fae.populations.goblin({ population: 90 });
  assert.strictEqual(pop.status, 'ready');
  assert.strictEqual(pop.rankAndFile, 90);
  assert.strictEqual(pop.bugbears, 15);
  assert.strictEqual(pop.total, 105);
  assert.strictEqual(pop.king.count, 1);
  assert.strictEqual(pop.king.includedInTotal, false);
});

test('население: эльфийский замок не подменяется встречным отрядом', () => {
  const r = rng([]);
  const castle = Fae.populations.elfCastle({}, r);
  assert.strictEqual(castle.status, 'needs-decision');
  assert.strictEqual(castle.reason, 'no-population-procedure');
  assert.strictEqual(r.used(), 0);
  assert.ok(castle.note.indexOf('встреч') >= 0 || castle.note.indexOf('отряд') >= 0);
});

test('население: замок фей — решение Рефери и двойная казна', () => {
  const r = rng([]);
  const castle = Fae.populations.fairyCastle({}, r);
  assert.strictEqual(castle.status, 'needs-decision');
  assert.strictEqual(castle.treasuryRollMultiplier, 2);
  assert.strictEqual(r.used(), 0);
});

test('население: логово свартальвов без числа — диапазон 30–180, решение Рефери', () => {
  const state = start('dark-elf', { location: 'lair' });
  const waiting = finish(state);
  assert.strictEqual(waiting.status, 'needs-decision');
  assert.deepStrictEqual(waiting.missing.map(m => [m.id, m.min, m.max]), [['population', 30, 180]]);
});

test('население: троллье племя строится тем же составом, что и встреча', () => {
  const state = Fae.populations.trollLair({ kind: 'large-raid', lords: 2, alliedSpellcaster: false, lairOgres: 3 }, rng([4]));
  const p = finish(state, { ogres: 4 });
  assert.strictEqual(p.rankAndFile, 40);
  assert.strictEqual(count(p, 'ogres'), 3);
  assert.strictEqual(count(p, 'trau'), 2);
});

// ---------- пауза и продолжение ----------

test('пауза: finish не бросает кости и не повторяет вид отряда', () => {
  const r = rng([3, 4, 5]);
  const state = Fae.parties.start('elf', { location: 'outside', mounted: false }, r);
  const used = r.used();
  const a = Fae.parties.finish(state, { total: 7 });
  const b = Fae.parties.finish(state, { total: 9 });
  assert.strictEqual(r.used(), used);
  assert.strictEqual(a.total, 7);
  assert.strictEqual(b.total, 9);
  assert.strictEqual(a.magi.length, b.magi.length);
  assert.strictEqual(magiCaste(a, 'elf-noble-hunting-mage'), 3);
  assert.strictEqual(magiCaste(b, 'elf-noble-hunting-mage'), 3);
});

test('пауза: исправление численности не перебрасывает число магов', () => {
  const state = start('elf', { location: 'outside', mounted: false }, [3, 4, 5]);
  const p7 = finish(state, { total: 7 });
  const p9 = finish(state, { total: 9 });
  assert.strictEqual(p7.rankAndFile, 4);
  assert.strictEqual(p9.rankAndFile, 6);
  assert.strictEqual(p7.rolls.length, p9.rolls.length);
});

test('местные силы: недостаток возвращает ограничение, а не новых существ', () => {
  const p = finish(start('dark-elf', { location: 'lair', population: 100, localForces: 12 }));
  assert.strictEqual(p.total, 12);
  assert.strictEqual(p.localRemainder, 0);
  assert.ok(p.issues.some(i => i.code === 'local-forces-capped'));
  assert.strictEqual(count(p, 'chain') + count(p, 'leather'), 12);
});

test('таблицы народов: все строки дварфов, троллей, эльфов и фей', () => {
  const ones = Array(40).fill(1);
  for (const [sum, kind] of Object.entries(F.DWARF_PARTY)) {
    const st = start('dwarf', { sum: Number(sum) }, ones);
    assert.strictEqual(st.kind, kind, 'dwarf ' + sum);
  }
  for (const [sum, kind] of Object.entries(F.TROLL_OUTSIDE)) {
    const st = start('troll', { sum: Number(sum), alliedSpellcaster: false }, ones);
    assert.strictEqual(st.kind, kind, 'troll ' + sum);
  }
  for (const [extra, kind] of Object.entries(F.TROLL_RAID)) {
    const st = start('troll', { sum: 11, extra: Number(extra), alliedSpellcaster: false }, ones);
    assert.strictEqual(st.kind, kind, 'troll raid ' + extra);
  }
  for (const [sum, expected] of Object.entries(F.TROLL_LAIR)) {
    const branches = typeof expected === 'string' ? { null: expected } : expected;
    for (const [branch, kind] of Object.entries(branches)) {
      const st = Fae.populations.trollLair({
        tribeSum: Number(sum),
        tribeExtra: branch === 'null' ? null : (branch === '1-3' ? 2 : 5),
        alliedSpellcaster: false,
        lairOgres: 3
      }, rng(ones));
      assert.strictEqual(st.kind, kind, 'troll lair ' + sum + '/' + branch);
    }
  }
  for (const [sum, expected] of Object.entries(F.ELF_OUTSIDE)) {
    if (typeof expected === 'string') {
      const st = start('elf', { location: 'outside', sum: Number(sum), mounted: false }, ones);
      assert.strictEqual(st.kind, expected, 'elf outside ' + sum);
    } else {
      for (const [extra, kind] of Object.entries(expected)) {
        const st = start('elf', { location: 'outside', sum: Number(sum), extra: Number(extra), mounted: false }, ones);
        assert.strictEqual(st.kind, kind, 'elf outside ' + sum + '/' + extra);
      }
    }
  }
  for (const [sum, expected] of Object.entries(F.ELF_CASTLE)) {
    if (typeof expected === 'string') {
      const st = start('elf', { location: 'castle', sum: Number(sum), mounted: false }, ones);
      assert.strictEqual(st.kind, expected, 'elf castle ' + sum);
    } else {
      for (const [extra, kind] of Object.entries(expected)) {
        const st = start('elf', { location: 'castle', sum: Number(sum), extra: Number(extra), mounted: false }, ones);
        assert.strictEqual(st.kind, kind, 'elf castle ' + sum + '/' + extra);
      }
    }
  }
  function assertFairyRanges(st, ranges, label) {
    assert.strictEqual(st.decisions.length, Object.keys(ranges).length, label + ' count');
    for (const [rank, range] of Object.entries(ranges)) {
      const decision = st.decisions.filter(d => d.id === 'rank' + rank)[0];
      assert.ok(decision, label + ' rank ' + rank);
      assert.strictEqual(decision.min, range[0], label + ' rank ' + rank + ' min');
      assert.strictEqual(decision.max, range[1], label + ' rank ' + rank + ' max');
    }
  }
  for (const [sum, expected] of Object.entries(F.FAIRY_ROWS)) {
    if (Number(sum) === 7) {
      assertFairyRanges(start('fairy', { sum: 7, extra: 2 }, rng([])), expected['1-3'], 'fairy 7/1-3');
      assertFairyRanges(start('fairy', { sum: 7, extra: 5 }, rng([])), expected['4-6'], 'fairy 7/4-6');
    } else {
      assertFairyRanges(start('fairy', { sum: Number(sum) }, rng([])), expected, 'fairy ' + sum);
    }
  }
});

test('свет: Чары Света действуют как дневной свет для пяти народов', () => {
  for (const people of ['goblin', 'dwarf', 'troll', 'elf', 'fairy']) {
    const light = Fae.lightIron(people);
    assert.strictEqual(light.lightSpell, 'acts-as-daylight', people);
    assert.strictEqual(light.artificialLight, 'does-not-trigger', people);
  }
});

test('эльфы: нападение на людей на 1–3 (к6) при двойном превосходстве', () => {
  assert.strictEqual(Fae.elfAttack({ elves: 10, humans: 20, roll: 3 }).attacks, true);
  assert.strictEqual(Fae.elfAttack({ elves: 10, humans: 21, roll: 3 }).attacks, false);
  assert.strictEqual(Fae.elfAttack({ elves: 10, humans: 20, roll: 4 }).attacks, false);
});

test('тролли: известное число рядовых при владыке не требует решения', () => {
  const state = start('troll', { kind: 'small-raid', lords: 2, rankPerLord: 4, alliedSpellcaster: false });
  assert.deepStrictEqual(state.decisions, []);
  const p = finish(state, {});
  assert.strictEqual(p.rankAndFile, 8);
});

test('бестиарий: народы фэйри помечены procedures-ready', () => {
  for (const id of ['bugbear', 'goblin', 'dwarf', 'troll', 'troll-lord', 'troll-king', 'troll-horse', 'fairy', 'dark-elf', 'elf', 'elf-horse']) {
    assert.strictEqual(P.bestiary.get(id).stats.status, 'procedures-ready', id);
  }
});

// ---------- сводка ----------

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) {
  for (const f of failures) {
    console.log('\n--- ' + f.name + ' ---');
    console.log(f.err && f.err.stack ? f.err.stack : f.err);
  }
  process.exit(1);
}
