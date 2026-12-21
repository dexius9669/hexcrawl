// Independent normative fixture for the 3.3.22 XVIII human procedures.
// Transcribed from «Поиски Славы и Удачи» 3.3.22 XVIII (19.12.2026):
// «Люди» (Солдаты, Разбойники, Мирные жители, Заклинатель),
// «Принадлежность Заклинателя», Приложение II (таблицы Чар),
// Приложение III, «Что при человеке».
// This file must not be generated from the application data.

module.exports = {
  compositionTerrain: ['open', 'city', 'mountains', 'forest', 'swamp', 'desert', 'other'],

  composition: {
    open: { name: 'Открытая', cavalry: [[7, 12]], infantry: [[2, 5]], mixed: [[6, 6]], share: [5, 20] },
    city: { name: 'Город', cavalry: [[12, 12]], infantry: [[2, 3]], mixed: [[4, 11]], share: [45, 95] },
    mountains: { name: 'Горы', cavalry: [[11, 12]], infantry: [[2, 3]], mixed: [[4, 10]], share: [45, 75] },
    forest: { name: 'Лес', cavalry: [[10, 12]], infantry: [[2, 3]], mixed: [[4, 9]], share: [10, 90] },
    swamp: { name: 'Болото', cavalry: [[12, 12]], infantry: [[2, 2]], mixed: [[3, 11]], share: [65, 95] },
    desert: { name: 'Пустыня', cavalry: [[4, 12]], infantry: [[2, 2]], mixed: [[3, 3]], share: [5, 10] },
    other: { name: 'Прочая', cavalry: [[10, 12]], infantry: [[2, 4]], mixed: [[5, 9]], share: [10, 60] }
  },

  // Bands are [minSum, maxSum, value].
  weapons: {
    cavalry: [[2, 4, 'bow'], [5, 5, 'sword'], [6, 6, 'sword'], [7, 8, 'sword'], [9, 10, 'spear'], [11, 12, 'spear']],
    cavalryPlain: [[2, 4, 'spear'], [5, 5, 'sword'], [6, 6, 'sword'], [7, 8, 'bow'], [9, 10, 'bow'], [11, 12, 'bow']],
    infantry: [[2, 4, 'missile'], [5, 5, 'missile'], [6, 6, 'sword'], [7, 8, 'sword'], [9, 10, 'spear'], [11, 12, 'longSpear']]
  },

  missile: [[1, 2, 'shortBow'], [3, 5, 'crossbow'], [6, 6, 'longBow']],

  armor: {
    horseArchers: [[2, 12, 'light']],
    cavalrySwords: [[2, 7, 'light'], [8, 9, 'medium'], [10, 12, 'superheavy']],
    cavalrySpears: [[2, 2, 'light'], [3, 5, 'medium'], [6, 12, 'superheavy']],
    footShooters: [[2, 12, 'light']],
    footSwords: [[2, 6, 'light'], [7, 9, 'medium'], [10, 12, 'superheavy']],
    footSpears: [[2, 6, 'light'], [7, 10, 'medium'], [11, 12, 'superheavy']],
    footLongSpears: [[2, 5, 'light'], [6, 9, 'medium'], [10, 12, 'superheavy']]
  },

  shields: {
    light: { infantry: 8, cavalry: 10 },
    medium: { infantry: 7, cavalry: 8 },
    superheavy: { infantry: 'always', cavalry: 6 }
  },

  civilians: [[2, 5, 'merchants'], [6, 7, 'caravan'], [8, 12, 'peasants']],

  humanStatus: [
    { id: 'poor', name: 'Бедное', range: [2, 5], monthlySilver: 6, magicThreshold: 12 },
    { id: 'common', name: 'Простонародное', range: [6, 8], monthlySilver: 18, magicThreshold: 12 },
    { id: 'wellOff', name: 'Состоятельное', range: [9, 11], monthlySilver: 60, magicThreshold: 11 },
    { id: 'noble', name: 'Знатное', range: [12, 12], monthlySilver: 300, magicThreshold: 10 }
  ],

  // Effective cost multiplier: [group][path], with the independent
  // tradition handled separately in the implementation.
  spellMultipliers: {
    common: { light: 1, independent: 1, dark: 1, undefined: 1 },
    special: { light: 2, independent: 1, dark: 2, undefined: null },
    light: { light: 1, independent: 2, dark: null, undefined: null },
    dark: { light: null, independent: 2, dark: 1, undefined: null }
  },

  formulaGroups: { common: 29, special: 24, light: 19, dark: 19 }
};
