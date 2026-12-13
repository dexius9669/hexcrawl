'use strict';

// Synthetic recorded campaign facts, not a population-generation oracle.
function population(P) {
  let pop = P.lairs.population.known([
    { key: 'unarmored', label: 'Гоблины без доспехов', count: 90, creatureId: 'goblin', category: 'rankAndFile' },
    { key: 'king', label: 'Гоблинский король', count: 1, creatureId: 'goblin', category: 'separate', includedInTotal: false }
  ]);
  pop = P.lairs.population.allocate(pop, [{ id: 'known-post', roleKey: 'unarmored', count: 10 }]).population;
  pop = P.lairs.population.markAbsent(pop, [{ roleKey: 'unarmored', count: 5, reason: 'Посланы к переправе' }]);
  pop.id = 'known-population';
  pop.meta = { source: 'recorded-campaign', rng: false, note: 'Факты Рефери', custom: { day: 12 } };
  pop.roles[0].id = 'resident-role';
  pop.roles[0].details = { names: ['Грах', 'Уз'] };
  pop.assigned[0].id = 'assignment-10';
  pop.assigned[0].metadata = { watch: 'night' };
  pop.absent[0].id = 'absence-5';
  pop.absent[0].metadata = { destination: 'Переправа' };
  // Casualties are historical facts; role.count already records the survivors.
  pop.casualties = [{ id: 'loss-3', roleKey: 'unarmored', count: 3, reason: 'Предыдущая схватка' }];
  pop.history = [{ id: 'population-event', text: 'Учёт сверён' }];
  return pop;
}

function lair(P) {
  const pop = population(P);
  const hoard = P.lairs.treasure.fromCounts({ bronze: 8, other: 1 });
  hoard.items.other.push({ campaignItemId: 'collected-item', name: 'Чаша', campaignDisposition: 'collected' });
  const l = P.lairs.create('goblin', {
    population: pop.roles, lairType: 'cave',
    treasure: { status: 'resolved', final: true, entries: [{ id: 'known-cache', category: 'stored', hoard }] }
  }, P.createRollSource([]));
  delete l.knownTreasure; // only the canonical treasure owner is part of this fixture
  l.population = pop;
  l.structure.guards = [{ id: 'assignment-10', postId: 'known-post', roleKey: 'unarmored', count: 10 }];
  l.magic = {
    status: 'ready', masters: [{ id: 'known-maintainer', role: 'guest', limit: 12, tension: 2, knownRunes: ['rune-traps'] }],
    patterns: [{ id: 'known-pattern', runeId: 'rune-traps', name: 'Руна Ловушек', cost: 3, status: 'spent', focus: 'known-post', lastChargingMaster: 'known-maintainer', history: ['activated'] }]
  };
  l.reinforcements = [{ roleKey: 'unarmored', label: pop.roles[0].label, count: 75 }];
  l.removedTreasure = [{ id: 'collection-event', itemId: 'collected-item' }];
  l.history = [{ id: 'lair-history', text: 'Известная пещера' }];
  return l;
}

module.exports = { population, lair };
