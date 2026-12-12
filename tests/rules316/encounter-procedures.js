// Нормативная фикстура II.5. Переписана из книги 3.3.16
// («Исследование Дикой Местности», «Встречи», «Укрытия»), не из PSIU316.
'use strict';

module.exports = {
  travel: {
    methods: [
      { id: 'foot', name: 'Пешком', speed: 2 },
      { id: 'pony', name: 'На пони или муле', speed: 3 },
      { id: 'horse', name: 'На лошади / верблюде', speed: 4 },
      { id: 'elephant', name: 'На слоне', speed: 2 },
      { id: 'cart', name: 'Телега / повозка', speed: 3 },
      { id: 'boat-down', name: 'Лодка по реке', speed: 4 },
      { id: 'boat-up', name: 'Лодка против течения', speed: 2 }
    ],
    day: { travelHours: 12, sleepHours: 8, campHours: 4 },
    activities: { normal: 1, search: 0.5, stealth: 0.5, cover: 0 },
    load: { normal: 1, encumbered: 0.5, overloaded: 0.25 },
    condition: { rested: 1, fatigued: 0.5, exhausted: 0.25 },
    difficult: ['thickets', 'jungle', 'mountains', 'swamp'],
    terrainClass: {
      open: 'open', desert: 'open', coast: 'open', rivers: 'open',
      forest: 'broken', woodedHills: 'broken', hills: 'broken',
      thickets: 'difficult', jungle: 'difficult', mountains: 'difficult', swamp: 'difficult'
    },
    driving: { speed: 6, deathFaces: [1, 2] }
  },
  navigation: {
    directions: ['Север', 'Северо-Восток', 'Юго-Восток', 'Юг', 'Юго-Запад', 'Северо-Запад'],
    ordinaryThreshold: 2,
    desertThreshold: 3,
    swampThreshold: 3
  },
  encounters: {
    time: { morning: [1, 2], day: [3, 4], eveningOrNight: [5, 6] },
    probability: { open: [6], broken: [5, 6], difficult: [4, 5, 6] },
    activity: {
      2: 'ambush', 3: 'hiding', 4: 'foraging', 5: 'marching', 6: 'positioned',
      7: 'positioned', 8: 'positioned', 9: 'marching', 10: 'foraging', 11: 'searching', 12: 'ambush'
    }
  },
  detection: {
    brackets: [
      { min: 1, max: 5, threshold: 10, modifier: -1 },
      { min: 6, max: 15, threshold: 9, modifier: 0 },
      { min: 16, max: 30, threshold: 8, modifier: 1 },
      { min: 31, max: 60, threshold: 7, modifier: 2 },
      { min: 61, max: 100, threshold: 6, modifier: 3 },
      { min: 101, max: 300, threshold: 5, modifier: 4 },
      { min: 301, max: 1000, threshold: 4, modifier: 5 },
      { min: 1001, max: Infinity, threshold: 3, modifier: 6 }
    ],
    terrain: { open: 0, broken: -1, forest: -2, swamp: -3 },
    equivalents: { human: 1, horse: 3, wagon: 15, airborneSearch: 1000 }
  },
  surprise: { faces: [1, 2] },
  reaction: [
    { max: 2, id: 'worst' },
    { min: 3, max: 5, id: 'negative' },
    { min: 6, max: 8, id: 'ambiguous' },
    { min: 9, max: 11, id: 'positive' },
    { min: 12, max: Infinity, id: 'best' }
  ],
  cover: { partial: -1, significant: -2, 'almost-full': -3, full: null },
  distances: { near: 25, close: 50, nearby: 150 }
};
