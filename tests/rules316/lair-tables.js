'use strict';
// Независимая запись книги 3.3.16 для логов II.4c.
// Не генерируется из PSIU316: значения переписаны из «Пещерных комплексов
// фэйри», статей Приложения I и Приложения III.

const GUARD_RUNES = {
  dwarf: {
    2: 'rune-traps', 3: 'rune-traps', 4: 'rune-traps', 5: 'rune-traps', 6: 'rune-traps',
    7: { 1: 'rune-traps', 2: 'rune-traps', 3: 'rune-traps', 4: 'rune-paralysis', 5: 'rune-paralysis', 6: 'rune-paralysis' },
    8: 'rune-paralysis', 9: 'rune-tomorrow', 10: 'rune-might',
    11: 'rune-invulnerability', 12: 'rune-invulnerability'
  },
  troll: {
    2: 'rune-traps', 3: 'rune-traps', 4: 'rune-traps', 5: 'rune-traps', 6: 'rune-traps', 7: 'rune-traps',
    8: 'rune-glamour', 9: 'rune-might', 10: 'rune-mirage',
    11: 'rune-glamour', 12: 'rune-mirage'
  }
};

const SUPPORT = {
  dragon: 'explicit',
  anakim: 'explicit',
  goblin: 'explicit',
  dwarf: 'explicit',
  troll: 'explicit',
  'dark-elf': 'explicit',
  elf: 'explicit',
  ghoul: 'explicit',
  djinn: 'explicit',
  ifrit: 'explicit',
  naga: 'explicit',
  rakshasa: 'explicit',
  ogre: 'explicit',
  tengu: 'explicit',
  centaur: 'explicit',
  hydra: 'explicit',
  griffin: 'explicit',
  lycanthrope: 'explicit',
  roc: 'explicit',
  trau: 'described',
  hamadryad: 'described',
  dryad: 'described',
  minotaur: 'described',
  nymph: 'described',
  cyclops: 'described',
  vampire: 'described',
  sphinx: 'described',
  fairy: 'referee',
  human: 'referee',
  wolf: 'none',
  aitvaras: 'none',
  hippogriff: 'none',
  'troll-lord': 'not-applicable',
  'unicorn-goat': 'not-applicable',
  'human-hunter': 'not-applicable'
};

const LAIR_OCCURRENCE = {
  goblin: { die: 6, values: [1, 2] },
  'dark-elf': { die: 6, values: [1, 2] },
  troll: { die: 6, values: [1] },
  ogre: { ranges: [[11, 12]] },
  ghoul: { ranges: [[4, 5]], terrain: 'desert' },
  djinn: { ranges: [[4, 5]], terrain: 'forest' },
  ifrit: { ranges: [[7, 8]], terrain: 'desert' },
  naga: { ranges: [[11, 12]], shore: true },
  rakshasa: { ranges: [[11, 12]] },
  lycanthrope: { ranges: [[11, 12]] },
  griffin: { ranges: [[7, 8]], terrain: 'forest' },
  tengu: { ranges: [[4, 5]] }
};

const TREASURE = {
  goblinLairMultiplier: 2,
  dwarfValueMultipliersApplyTo: 'items',
  trollHoard: { gold: [100, 600], gems: [1, 100], other: [1, 10] },
  trollLordAdditional: { silver: [400, 1000], gems: [1, 4], other: [1, 3] },
  trollKingAdditional: { silver: [500, 5000], gems: [2, 20], jewelry: 1 },
  elfCastleMultiplier: 1,
  fairyCastleMultiplier: 2
};

module.exports = {
  GUARD_RUNES,
  SUPPORT,
  LAIR_OCCURRENCE,
  TREASURE
};
