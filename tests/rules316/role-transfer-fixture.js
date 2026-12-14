'use strict';

// The party and its default ally come from faeTrollBuild via the actual encounter API.
// Later additions represent facts already recorded by the Referee, not new generation.
function encounter(P, custom = false, lair = false) {
  const rng = P.createRollSource(lair ? [1, 1] : [1]);
  const options = { mode: 'manual', articleId: 'troll', kind: 'small-raid', skipActivity: true,
    location: lair ? 'lair' : 'outside',
    fae: { lords: 2, rankPerLord: 10, lordMagic: [true, false] } };
  const state = P.encounters.run(options, rng);
  const gen = state.generation;
  const ally = gen.parts.find(p => p.key === 'allied-spellcaster');
  ally.equipment = { worn: 'Дорожная одежда', pack: ['Книга', 'Плащ'], itemIds: ['known-cup'] };
  ally.affiliation = { patron: 'Владыка у переправы', oath: ['Служба', 'Тайна'] };
  ally.recordedFacts = { names: ['Керн'], visits: 0, concealed: false, note: null };
  if (custom) ally.spells = ['Сон', 'Яд'];
  const lord = gen.parts.find(p => p.key === 'troll-lord-magi');
  lord.magic.status = 'known';
  lord.magic.repertoire = { songs: ['song-sword'], runes: ['rune-transition', 'rune-charm', 'rune-insight'], source: 'recorded' };
  lord.magic.tension = 4;
  lord.magic.recordedPreparation = { formula: 'song-sword', rounds: 1 };
  lord.affiliation = { house: 'Серый Камень' };
  gen.party.orders = { destination: 'Переправа', intention: 'Вернуть должника' };
  gen.party.recordedBanner = ['Серая ладонь'];
  gen.recordedWeather = { fog: true };
  return { state, rng };
}

function treasure(P, C, campaign, state) {
  const hoard = P.lairs.treasure.fromCounts({ gold: 7, other: 1, magic: 1 });
  const item = { kind: 'thing', name: 'Чаша Заклинателя', valueBronze: 250,
    campaignItemId: 'known-cup', ownerRoleKey: 'allied-spellcaster', campaignDisposition: 'collected' };
  hoard.items.other.push(item);
  const r = P.createRollSource([]); r.artifacts = C.randomAdapter(campaign);
  const artifact = P.treasures.magic.artifact({ id: '02' }, r);
  artifact.campaignItemId = 'known-artifact';
  hoard.items.magic.push(artifact);
  const loot = { status: 'resolved', final: true, entries: [{ id: 'known-party-cache', category: 'stored', hoard }],
    changes: [{ id: 'known-collection', itemId: item.campaignItemId, status: 'collected', destination: 'Заклинатель' }] };
  const t = C.entity(campaign, 'treasure', loot);
  const instance = campaign.artifacts.instances.find(i => i.id === artifact.instanceId);
  instance.treasureId = t.id; instance.owner = 'Владыка';
  state.generation.parts.find(p => p.key === 'troll-lord-magi').artifactInstanceIds = [instance.id];
  state.treasure = { status: 'prepared', treasure: loot, rng: false };
  return t;
}

module.exports = { encounter, treasure };
