// Независимая фикстура II.4b: народы фэйри, Песни, Руны и составы.
// Транскрипция книги 3.3.16, Приложение I («Народы фэйри») и Приложение II
// («Песни и руны фэйри», «Начертательная магия»). Не генерируется из кода.
'use strict';

const SONGS = [
  { id: 'song-shield', name: 'Песня Щита', cost: 1, prep: 1, save: '6+', range: 'на себя', area: null, duration: '8 раундов' },
  { id: 'song-sword', name: 'Песня Меча', cost: 1, prep: 1, save: '6+', range: 'на себя', area: null, duration: '6 раундов' },
  { id: 'song-horse', name: 'Песня Коня', cost: 1, prep: 1, save: '6+', range: 'на своего скакуна', area: null, duration: '4 раунда' },
  { id: 'song-arrow', name: 'Песня Стрелы', cost: 1, prep: 1, save: '6+', range: 'одна собственная стрела', area: null, duration: 'до выстрела' },
  { id: 'song-forest', name: 'Песня Леса', cost: 2, prep: 1, save: '6+', range: 'на себя', area: null, duration: '12 часов' },
  { id: 'song-path', name: 'Песня Пути', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '1 день или ночь' },
  { id: 'song-wind', name: 'Песня Ветра', cost: 3, prep: 1, save: '7+', range: '36 м', area: null, duration: 'как у Ветра' },
  { id: 'song-shapes', name: 'Песня Обликов', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '10 минут' },
  { id: 'song-air', name: 'Песня Воздуха', cost: 3, prep: 1, save: '7+', range: 'в пределах слышимости', area: null, duration: '4 минуты' },
  { id: 'song-darkness', name: 'Песня Тьмы', cost: 4, prep: 2, save: '7+', range: null, area: 'радиус 6 м вокруг исполнителя', duration: '4 минуты' },
  { id: 'song-desire', name: 'Песня Желания', cost: 5, prep: 2, save: '7+', range: '36 м', area: null, duration: 'до выполнения или снятия' },
  { id: 'song-vengeance', name: 'Песня Мести', cost: 5, prep: 2, save: '7+', range: 'на себя или разумного добровольца', area: null, duration: 'до гибели мстителя или врага' },
  { id: 'song-fire', name: 'Песня Огня', cost: 6, prep: 5, save: '8+', range: null, area: 'полоса 3 × 18 м', duration: 'мгновенно' },
  { id: 'song-battle', name: 'Песня Битвы', cost: 6, prep: 5, save: '8+', range: 'на себя', area: null, duration: 'пока исполнитель сражается' },
  { id: 'song-storm', name: 'Песня Бури', cost: 6, prep: 5, save: '8+', range: '18 м', area: 'участок 6 × 6 м', duration: '3 раунда' },
  { id: 'song-dead', name: 'Песня Мёртвых', cost: 6, prep: 5, save: '8+', range: null, area: null, duration: 'три вопроса' },
  { id: 'song-corpse', name: 'Песня Трупа', cost: 7, prep: 5, save: '8+', range: 'рядом с собой', area: null, duration: 'до победы или поражения духа' },
  { id: 'song-omen', name: 'Песня Зловещего знамения', cost: 8, prep: 10, save: null, range: 'враг или вор в прямой видимости', area: null, duration: 'до снятия' },
  { id: 'song-small-lords', name: 'Песня Малых владык', cost: 8, prep: 10, save: '8+', range: 'рядом с собой', area: null, duration: '6 раундов' },
  { id: 'song-eternity', name: 'Песня Вечности', cost: 10, prep: 10, save: '9+', range: null, area: 'радиус 9 м вокруг исполнителя', duration: null }
];

const RUNES = [
  { id: 'rune-passage', name: 'Руна Перехода', cost: 2, prep: 1, save: '6+', range: 'узор на месте перехода', area: null, duration: '28 суток мира смертных' },
  { id: 'rune-paralysis', name: 'Руна Паралича', cost: 2, prep: 1, save: '6+', range: '18 м', area: null, duration: '10 раундов' },
  { id: 'rune-sea', name: 'Руна Моря', cost: 2, prep: 1, save: '6+', range: 'одно судно', area: null, duration: 'один дневной морской переход' },
  { id: 'rune-glamour', name: 'Руна Заворожения', cost: 3, prep: 1, save: '7+', range: null, area: 'радиус 6 м вокруг исполнителя', duration: '6 раундов' },
  { id: 'rune-foresight', name: 'Руна Прозрения', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '5 раундов' },
  { id: 'rune-mirage', name: 'Руна Миража', cost: 3, prep: 1, save: '7+', range: '18 м', area: null, duration: '1 день' },
  { id: 'rune-traps', name: 'Руна Ловушек', cost: 3, prep: 1, save: '7+', range: 'касание или радиус 9 м', area: null, duration: null },
  { id: 'rune-treasure', name: 'Руна Сокровищ', cost: 3, prep: 1, save: '7+', range: 'узор на кладе', area: null, duration: '3 месяца' },
  { id: 'rune-smith', name: 'Руна Кузнеца', cost: 4, prep: 2, save: '7+', range: 'касание предмета из цветного металла', area: null, duration: '24 часа или постоянно' },
  { id: 'rune-blade', name: 'Руна Клинка', cost: 4, prep: 2, save: '7+', range: 'касание железного или стального оружия либо доспеха', area: null, duration: '24 часа или постоянно' },
  { id: 'rune-might', name: 'Руна Мощи', cost: 5, prep: 2, save: '7+', range: 'на себя', area: null, duration: '10 минут' },
  { id: 'rune-bloodsight', name: 'Руна Кровавого зрения', cost: 6, prep: 5, save: '8+', range: 'доброволец в пределах 6 м', area: null, duration: '6 раундов' },
  { id: 'rune-quick-return', name: 'Руна Скорого возвращения', cost: 6, prep: 5, save: '8+', range: 'на себя', area: null, duration: 'мгновенно' },
  { id: 'rune-astral-night', name: 'Руна Астральной ночи', cost: 6, prep: 5, save: '8+', range: '15 м', area: 'участок 3 × 3 м', duration: '1 раунд' },
  { id: 'rune-foreknowledge', name: 'Руна Предвидения', cost: 6, prep: 5, save: '8+', range: 'касание или на себя', area: null, duration: 'один ответ или один учебный день' },
  { id: 'rune-changeling', name: 'Руна Подменыша', cost: 7, prep: 5, save: '8+', range: null, area: null, duration: 'постоянно' },
  { id: 'rune-tomorrow', name: 'Руна Завтрашнего дня', cost: 8, prep: 10, save: '8+', range: '18 м', area: 'участок 6 × 6 м', duration: 'туман 2 раунда, сон 24 часа' },
  { id: 'rune-invulnerability', name: 'Руна Неуязвимости', cost: 9, prep: 10, save: '9+', range: null, area: 'радиус 36 м вокруг исполнителя или постоянного узора', duration: '20 раундов' },
  { id: 'rune-astral-lord', name: 'Руна Астрального владыки', cost: 10, prep: 10, save: '9+', range: 'рядом с собой', area: null, duration: '6 раундов' },
  { id: 'rune-death', name: 'Руна Смерти', cost: 13, prep: 20, save: '10+', range: null, area: 'радиус 15 м вокруг исполнителя', duration: 'мгновенно' }
];

const SEQUENCES = {
  dwarf: {
    songs: ['song-shield', 'song-sword', 'song-arrow', 'song-path', 'song-shapes', 'song-darkness', 'song-vengeance', 'song-fire', 'song-battle', 'song-omen'],
    runes: ['rune-passage', 'rune-paralysis', 'rune-sea', 'rune-mirage', 'rune-traps', 'rune-treasure', 'rune-smith', 'rune-blade', 'rune-might', 'rune-bloodsight', 'rune-quick-return', 'rune-astral-night', 'rune-foreknowledge', 'rune-tomorrow', 'rune-invulnerability', 'rune-death']
  },
  troll: {
    songs: ['song-sword', 'song-forest', 'song-path', 'song-wind', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-battle', 'song-storm', 'song-omen'],
    runes: ['rune-passage', 'rune-glamour', 'rune-foresight', 'rune-might', 'rune-foreknowledge', 'rune-death']
  },
  elf: {
    songs: ['song-shield', 'song-sword', 'song-horse', 'song-arrow', 'song-forest', 'song-wind', 'song-shapes', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-fire', 'song-battle', 'song-storm', 'song-dead', 'song-corpse', 'song-omen', 'song-small-lords'],
    runes: ['rune-passage', 'rune-sea', 'rune-glamour', 'rune-foresight', 'rune-mirage', 'rune-traps', 'rune-smith', 'rune-bloodsight', 'rune-astral-night', 'rune-foreknowledge', 'rune-changeling', 'rune-tomorrow', 'rune-invulnerability', 'rune-astral-lord', 'rune-death']
  },
  fairy: {
    songs: ['song-horse', 'song-arrow', 'song-forest', 'song-shapes', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-fire', 'song-corpse', 'song-omen', 'song-small-lords', 'song-eternity'],
    runes: ['rune-passage', 'rune-paralysis', 'rune-glamour', 'rune-foresight', 'rune-mirage', 'rune-traps', 'rune-quick-return', 'rune-foreknowledge', 'rune-changeling']
  },
  goblin: { songs: [], runes: [] }
};

const CASTES = {
  'dwarf-rune-master': { people: 'dwarf', pn: 12, songs: 2, runes: 3, equipment: ['enchanted-armor'] },
  'dwarf-rune-lord': { people: 'dwarf', pn: 18, songs: 6, runes: 8, equipment: ['enchanted-armor', 'enchanted-weapon'] },
  'dwarf-king': { people: 'dwarf', pn: 24, songs: 10, runes: 16, equipment: ['enchanted-armor', 'enchanted-weapon'] },
  'troll-lord': { people: 'troll', pn: 18, tracks: true },
  'troll-king': { people: 'troll', pn: 24, refereeRepertoire: true, maxSongs: 11, maxRunes: 6 },
  'elf-hunting-mage': { people: 'elf', pn: 12, tracks: true },
  'elf-noble-hunting-mage': { people: 'elf', pn: 18, songs: 4, runes: 3 },
  'elf-raiding-mage': { people: 'elf', pn: 18, songs: 6, runes: 4 },
  'elf-prince': { people: 'elf', pn: 24, songs: 9, runes: 6, humanCommonMax: 6 },
  'elf-master': { people: 'elf', pn: 24, songs: 12, runes: 8, humanCommonMax: 6, extraMagicItems: 2 }
};

const TRACKS = {
  'troll-lord': [
    { id: 'song-sword-run', songs: ['song-sword'], runes: ['rune-passage', 'rune-glamour', 'rune-foresight'] },
    { id: 'four-songs-passage', songs: ['song-sword', 'song-forest', 'song-path', 'song-wind'], runes: ['rune-passage'] }
  ],
  'elf-hunting-mage': [
    { id: 'first-song-three-runes', songs: ['song-shield'], runes: ['rune-passage', 'rune-sea', 'rune-glamour'] },
    { id: 'four-songs-first-rune', songs: ['song-shield', 'song-sword', 'song-horse', 'song-arrow'], runes: ['rune-passage'] }
  ]
};

const PERMANENT_RUNES = [
  { id: 'rune-paralysis', carrier: 'item-or-structure', mode: 'renewable', duration: '10 раундов' },
  { id: 'rune-might', carrier: 'item-or-structure', mode: 'renewable', duration: '10 минут' },
  { id: 'rune-tomorrow', carrier: 'structure', mode: 'renewable', duration: 'туман 2 раунда; сон 24 местных часа цели' },
  { id: 'rune-invulnerability', carrier: 'item-or-structure', mode: 'renewable', duration: '20 раундов' },
  { id: 'rune-glamour', carrier: 'structure', mode: 'renewable', duration: '6 раундов' },
  { id: 'rune-mirage', carrier: 'structure', mode: 'renewable', duration: 'одни местные сутки' },
  { id: 'rune-foresight', carrier: 'item', mode: 'renewable', duration: '5 раундов' },
  { id: 'rune-bloodsight', carrier: 'item', mode: 'renewable', duration: '6 раундов; повтор только после полного восстановления' },
  { id: 'rune-quick-return', carrier: 'item', mode: 'renewable', duration: 'мгновенно' },
  { id: 'rune-traps', carrier: 'item-or-structure', mode: 'renewable', duration: 'скрытие до первого срабатывания; раскрытие и запуск однократны' },
  { id: 'rune-traps', carrier: 'item-or-structure', mode: 'permanent-property', duration: 'по описанию' },
  { id: 'rune-smith', carrier: 'weapon', mode: 'permanent-base', duration: 'по описанию' },
  { id: 'rune-blade', carrier: 'weapon', mode: 'permanent-base', duration: 'по описанию' }
];

const GUARD_RUNES = {
  dwarf: [
    { sum: '2-6', rune: 'rune-traps' },
    { sum: '7', rune: 'branch', branch: { '1-3': 'rune-traps', '4-6': 'rune-paralysis' } },
    { sum: '8', rune: 'rune-paralysis' },
    { sum: '9', rune: 'rune-tomorrow' },
    { sum: '10', rune: 'rune-might' },
    { sum: '11-12', rune: 'rune-invulnerability' }
  ],
  troll: [
    { sum: '2-7', rune: 'rune-traps' },
    { sum: '8', rune: 'rune-glamour' },
    { sum: '9', rune: 'rune-might' },
    { sum: '10', rune: 'rune-mirage' },
    { sum: '11', rune: 'rune-glamour' },
    { sum: '12', rune: 'rune-mirage' }
  ]
};

const LIGHT_IRON = {
  goblin: { daylightPenalty: true, canCastInDaylight: false, iron: 'double-wounds' },
  dwarf: { daylightPenalty: true, canCastInDaylight: false, iron: 'immune' },
  troll: { daylightPenalty: true, canCastInDaylight: false, iron: 'double-wounds' },
  elf: { daylightPenalty: true, canCastInDaylight: false, iron: 'double-wounds' },
  fairy: { daylightPenalty: true, canCastInDaylight: false, iron: 'double-wounds' },
  bugbear: { daylightPenalty: false, iron: 'double-wounds', searingLightSaveModifier: -1 },
  'dark-elf': { daylight: 'petrified-no-save', lightSpell: 'petrified-no-save', searingLight: 'petrified-no-save', artificialLight: 'none', iron: 'double-wounds' },
  'human-fae': { daylightPenalty: false, iron: 'none' }
};

const RELATIONS = {
  'elf-troll': { attitude: 'war', action: 'attack-on-sight', capturesNobles: '1-10 months of torture before death' },
  'elf-fairy': { attitude: 'ally', action: 'never-attack' },
  'dwarf-goblin': { attitude: 'hostile', action: 'attack', note: 'and anyone who prevents it' },
  'troll-dwarf': { attitude: 'no-dealings' },
  'troll-fairy': { attitude: 'hostile', action: 'attack' },
  'troll-goblin': { attitude: 'dominant', action: 'tolerate-while-they-acknowledge-supremacy' },
  'elf-elf': { attitude: 'kin', action: 'never-attack', magicAgainstKin: false },
  'fairy-fairy': { attitude: 'kin', action: 'never-attack-with-magic', magicAgainstKin: false }
};

const DWARF_PARTY = {
  2: 'hunt', 3: 'hunt', 4: 'hunt',
  5: 'noble-hunt', 6: 'noble-hunt',
  7: 'watch',
  8: 'guard', 9: 'guard',
  10: 'army', 11: 'army',
  12: 'great-army'
};

const TROLL_OUTSIDE = {
  2: 'hunt-one', 3: 'hunt-one', 4: 'hunt-one', 5: 'hunt-one', 6: 'hunt-one',
  7: 'hunt-many', 8: 'hunt-many',
  9: 'noble-hunt', 10: 'noble-hunt'
};

const TROLL_RAID = {
  1: 'small-raid', 2: 'small-raid', 3: 'small-raid',
  4: 'large-raid', 5: 'large-raid',
  6: 'royal-army'
};

const TROLL_LAIR = {
  2: 'small-raid', 3: 'small-raid', 4: 'small-raid', 5: 'small-raid', 6: 'small-raid',
  7: { '1-3': 'small-raid', '4-6': 'large-raid' },
  8: 'large-raid', 9: 'large-raid', 10: 'large-raid',
  11: 'royal-army', 12: 'royal-army'
};

const ELF_OUTSIDE = {
  2: 'hunting', 3: 'hunting', 4: 'hunting', 5: 'hunting', 6: 'hunting',
  7: 'noble-hunt', 8: 'noble-hunt', 9: 'noble-hunt',
  10: 'small-raid',
  11: { 1: 'noble-raiders', 2: 'noble-raiders', 3: 'noble-raiders', 4: 'small-army', 5: 'small-army', 6: 'royal-army' },
  12: { 1: 'noble-raiders', 2: 'noble-raiders', 3: 'noble-raiders', 4: 'small-army', 5: 'small-army', 6: 'royal-army' }
};

const ELF_CASTLE = {
  2: 'noble-hunt', 3: 'noble-hunt', 4: 'noble-hunt',
  5: 'small-raid',
  6: { 1: 'noble-raiders', 2: 'noble-raiders', 3: 'noble-raiders', 4: 'small-army', 5: 'small-army', 6: 'royal-army' },
  7: 'royal-army', 8: 'royal-army', 9: 'royal-army', 10: 'royal-army', 11: 'royal-army', 12: 'royal-army'
};

const FAIRY_ROWS = {
  2: { 1: [1, 10], 2: [1, 6] },
  3: { 1: [1, 10], 2: [1, 6] },
  4: { 1: [1, 10], 2: [1, 6] },
  5: { 1: [1, 10], 2: [1, 6] },
  6: { 1: [1, 10], 2: [1, 10], 4: [1, 4], 6: [1, 1] },
  7: {
    '1-3': { 1: [1, 10], 2: [1, 10], 4: [1, 4], 6: [1, 1] },
    '4-6': { 1: [2, 20], 2: [1, 10], 4: [1, 6], 6: [1, 1] }
  },
  8: { 1: [2, 20], 2: [1, 10], 4: [1, 6], 6: [1, 1] },
  9: { 1: [1, 100], 2: [2, 20], 4: [1, 10], 6: [1, 6], 10: [1, 1] },
  10: { 1: [1, 100], 2: [2, 20], 4: [1, 10], 6: [1, 6], 10: [1, 1] },
  11: { 1: [1, 100], 2: [2, 20], 4: [2, 20], 6: [1, 10], 10: [1, 1] },
  12: { 1: [1, 100], 2: [1, 100], 4: [2, 20], 6: [1, 10], 10: [1, 4], 15: [1, 1] }
};

module.exports = {
  SONGS,
  RUNES,
  SEQUENCES,
  CASTES,
  TRACKS,
  PERMANENT_RUNES,
  GUARD_RUNES,
  LIGHT_IRON,
  RELATIONS,
  DWARF_PARTY,
  TROLL_OUTSIDE,
  TROLL_RAID,
  TROLL_LAIR,
  ELF_OUTSIDE,
  ELF_CASTLE,
  FAIRY_ROWS
};
