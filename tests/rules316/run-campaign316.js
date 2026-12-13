// Deterministic campaign adapter checks. No browser, storage or gameplay RNG required.
'use strict';
const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert'),
  path = require('path');
const html = fs.readFileSync(path.resolve(__dirname, '../../DaD_Hexcrawl.html'), 'utf8');
const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, performance });
for (const id of ['psiu316-rules', 'psiu316-campaign'])
  vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
const P = ctx.PSIU316,
  C = ctx.PSIUCampaign;
let passed = 0,
  failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.error('FAIL ' + name + '\n' + e.stack);
  }
}
function map(version = 4) {
  return {
    version,
    meta: { width: 5, height: 5, biome: 4, density: 6 },
    hexes: Array.from({ length: 25 }, (_, i) => ({
      col: i % 5,
      row: Math.floor(i / 5),
      terrain: { name: 'Открытая местность', kind: 'open' },
      objects:
        i === 0
          ? [{ id: 'o1', kind: 'note', q: 0, r: 0, ox: 1, oy: 2, u: 0.1, v: 0.2, km: 5, name: 'Дозор' }]
          : [],
    })),
    features: [
      {
        type: 'road',
        points: [
          [1, 2],
          [4, 5],
        ],
      },
    ],
    subhexOverrides: { '0.0': 'forest' },
  };
}
function storage() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) || null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
    m,
  };
}
function lair() {
  const rng = P.createRollSource(Array(200).fill(3));
  let l = P.lairs.start('goblin', { populationNumber: 90, lairType: 'cave-complex' }, rng);
  const ds = { mainGuard: 10 };
  (l.decisions || []).forEach((d) => (ds[d.id] = Math.max(1, d.min || 1)));
  let v = P.lairs.finish(l, ds, rng);
  assert.strictEqual(v.status, 'ready');
  return l;
}
function fixture() {
  const c = C.create(map()),
    l = lair(),
    g = C.entity(c, 'group', l.population),
    t = C.entity(c, 'treasure', l.treasure),
    le = C.entity(c, 'lair', l, { groupId: g.id, treasureId: t.id, saved: true });
  c.current = { lairId: le.id, lair: l, lairView: l, treasureBuyers: {} };
  return { c, l, g, t, le };
}
test('new campaign validates and round trips', () => {
  let c = C.create(map());
  assert.strictEqual(C.decode(C.encode(c)).id, c.id);
});
for (const v of [2, 3, 4])
  test('legacy map V' + v + ' retains canonical map data', () =>
    assert.strictEqual(JSON.stringify(C.validateMap(map(v))), JSON.stringify(map(v))),
  );
test('canonical group and treasure are referenced once', () => {
  const { c, le, g, t } = fixture();
  const raw = C.encode(c),
    wire = JSON.parse(raw);
  assert.strictEqual(wire.entities.find((e) => e.id === le.id).data.population.$entity, g.id);
  const r = C.decode(raw);
  assert.strictEqual(C.find(r, le.id).data.population, C.find(r, g.id).data);
  assert.strictEqual(C.find(r, le.id).data.treasure, C.find(r, t.id).data);
});
test('paused encounter preserves completed outcomes', () => {
  const c = C.create(map()),
    rng = P.createRollSource([3, 3]);
  const enc = P.encounters.run({ mode: 'manual', articleId: 'wolf' }, rng);
  const e = C.entity(c, 'encounter', enc);
  c.current = { encounterId: e.id, encounter: enc };
  assert.strictEqual(C.encode(C.decode(C.encode(c))), C.encode(c));
  assert.ok(enc.pending);
});
test('population losses preserve structures treasure magic and history', () => {
  const { c, l, g, t, le } = fixture();
  const original = JSON.stringify(l.structure),
    treasure = JSON.stringify(l.treasure),
    magic = JSON.stringify(l.magic);
  let out = C.changePopulation(l, 'unarmored', 'loss', 30);
  assert.strictEqual(out.population.total, 75);
  assert.strictEqual(out.population.byRole.unarmored + out.population.byRole.armored, 60);
  assert.strictEqual(out.structure.tunnelLengthM, l.structure.tunnelLengthM);
  assert.strictEqual(out.structure.chambers, l.structure.chambers);
  assert.strictEqual(JSON.stringify(out.treasure), treasure);
  assert.strictEqual(JSON.stringify(out.magic), magic);
  assert.strictEqual(l.population.total, 105);
  C.validatePopulation(out.population);
  le.data = out;
  g.data = out.population;
  out.treasure = t.data;
  c.current.lair = out;
  c.current.lairView = out;
  C.decode(C.encode(c));
});
test('departure and return conserve inhabitants', () => {
  const l = lair();
  let out = C.changePopulation(l, 'unarmored', 'departure', 20);
  assert.strictEqual(out.population.total, l.population.total);
  assert.strictEqual(out.population.conservation.absent, 20);
  out = C.changePopulation(out, 'unarmored', 'return', 20);
  assert.strictEqual(out.population.conservation.absent, 0);
  assert.strictEqual(out.population.total, l.population.total);
  assert.throws(() => C.changePopulation(out, 'unarmored', 'return', 1));
});
test('new arrivals are explicit and cannot produce negative quantities', () => {
  let l = lair(),
    out = C.changePopulation(l, 'unarmored', 'arrival', 5);
  assert.strictEqual(out.population.total, l.population.total + 5);
  assert.throws(() => C.changePopulation(l, 'unarmored', 'loss', 10000));
  assert.throws(() => C.changePopulation(l, 'unarmored', 'arrival', -1));
});
test('one atomic transaction reserves unique artifacts before next roll', () => {
  const c = C.create(map()),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  const a = P.treasures.magic.artifact({ id: '02' }, rng),
    b = P.treasures.magic.artifact({ id: '02' }, rng);
  assert.strictEqual(a.status, 'present');
  assert.strictEqual(b.status, 'unavailable');
  assert.strictEqual(c.artifacts.instances.length, 1);
  assert.strictEqual(c.artifacts.traces.length, 1);
});
test('two cups have different instance IDs; one occupied leaves one available', () => {
  const c = C.create(map()),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  const a = P.treasures.magic.artifact({ id: '19' }, rng);
  assert.strictEqual(C.artifactAdapter(c)['19'].copies, 1);
  const b = P.treasures.magic.artifact({ id: '19' }, rng);
  assert.notStrictEqual(a.instanceId, b.instanceId);
  assert.strictEqual(P.treasures.magic.artifact({ id: '19' }, rng).status, 'unavailable');
});
test('destroyed unique artifacts stay occupied across restoration', () => {
  const c = C.create(map()),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  let a = P.treasures.magic.artifact({ id: '02' }, rng);
  c.artifacts.instances[0].status = 'destroyed';
  C.entity(c, 'treasure', a);
  let r = C.decode(C.encode(c));
  assert.strictEqual(
    P.treasures.magic.artifact({ id: '02', state: C.artifactAdapter(r) }, P.createRollSource([])).status,
    'unavailable',
  );
  assert.strictEqual(r.artifacts.instances.length, 1);
});
test('multiple artifact references and historical snapshots do not increment counts', () => {
  const c = C.create(map()),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  let a = P.treasures.magic.artifact({ id: '02' }, rng);
  C.entity(c, 'treasure', { items: [a, C.clone(a)] });
  const raw = C.encode(c);
  for (let n = 0; n < 3; n++) assert.strictEqual(C.decode(raw).artifacts.instances.length, 1);
});
test('invalid finite-copy counts duplicate identities and missing references rejected', () => {
  let c = C.create(map());
  C.reserve(c, { id: '02' });
  C.reserve(c, { id: '02' });
  assert.throws(() => C.decode(C.encode(c)));
  c = C.create(map());
  let e = C.entity(c, 'treasure', { kind: 'book' });
  c.entities.push(C.clone(e));
  assert.throws(() => C.decode(C.encode(c)));
  c = C.create(map());
  c.current.lairId = 'missing';
  assert.throws(() => C.decode(C.encode(c)));
});
test('unsafe keys malformed JSON unsupported schema and incomplete maps rejected', () => {
  for (const text of [
    '{',
    '{"__proto__":{}}',
    JSON.stringify({ schemaVersion: 2 }),
    JSON.stringify({
      ...C.create(map()),
      map: { id: 'm', data: { version: 4, meta: { width: 5, height: 5 }, hexes: [] } },
    }),
  ])
    assert.throws(() => C.decode(text));
});
test('map-scoped references survive map ID reuse without accidental match', () => {
  let { c, le } = fixture();
  le.location = { mapId: c.map.id, col: 0, row: 0, objectId: 'o1', q: 0, r: 0 };
  C.validate(c);
  c.map.id = C.id();
  delete le.location.objectId;
  C.validate(c);
  assert.notStrictEqual(le.location.mapId, c.map.id);
});
test('missing object and population over-allocation rejected', () => {
  let { c, le, l } = fixture();
  le.location = { mapId: c.map.id, col: 0, row: 0, objectId: 'missing' };
  assert.throws(() => C.validate(c));
  le.location = null;
  l.population.assigned.push({ roleKey: 'unarmored', count: 10000 });
  assert.throws(() => C.validate(c));
});
test('successful save and backup preserve last valid snapshot', () => {
  const s = storage(),
    c = C.create(map());
  C.write(s, c);
  const first = s.getItem(C.key);
  c.name = 'После';
  c.revision++;
  C.write(s, c);
  assert.strictEqual(s.getItem(C.backupKey), first);
  assert.strictEqual(C.read(s).campaign.name, 'После');
});
test('corrupt primary recovers backup without changing original bytes', () => {
  const s = storage(),
    c = C.create(map());
  C.write(s, c);
  c.revision++;
  C.write(s, c);
  s.setItem(C.key, 'corrupt');
  const read = C.read(s);
  assert.ok(read.campaign);
  assert.ok(read.blocked);
  assert.strictEqual(s.getItem(C.key), 'corrupt');
});
test('interrupted save exposes pending recovery', () => {
  const s = storage(),
    c = C.create(map());
  s.setItem(C.pendingKey, C.encode(c));
  assert.strictEqual(C.read(s).campaign.id, c.id);
  assert.ok(C.read(s).blocked);
});
test('quota and access restrictions are explicit failures', () => {
  const c = C.create(map());
  assert.throws(() =>
    C.write(
      {
        setItem() {
          throw Error('quota');
        },
      },
      c,
    ),
  );
  assert.ok(
    C.read({
      getItem() {
        throw Error('denied');
      },
    }).blocked,
  );
});
test('failed generation can roll back all artifact reservations', () => {
  const c = C.create(map()),
    before = C.encode(c),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  P.treasures.magic.artifact({ id: '02' }, rng);
  assert.throws(() => P.treasures.magic.artifact({}, rng));
  const rollback = C.decode(before);
  assert.strictEqual(rollback.artifacts.instances.length, 0);
});
test('save export restore validation and stable IDs consume no gameplay RNG', () => {
  const { c } = fixture();
  ctx.Math = Object.create(Math);
  ctx.Math.random = () => {
    throw Error('RNG');
  };
  for (let n = 0; n < 3; n++) {
    C.id();
    C.decode(C.encode(c));
    C.validate(c);
  }
});
test('newer interrupted snapshot wins over older primary without overwriting it', () => {
  const s = storage(),
    c = C.create(map());
  C.write(s, c);
  const original = s.getItem(C.key);
  c.revision = 2;
  c.name = 'Pending';
  s.setItem(C.pendingKey, C.encode(c));
  const read = C.read(s);
  assert.strictEqual(read.campaign.name, 'Pending');
  assert.ok(read.blocked);
  assert.strictEqual(s.getItem(C.key), original);
});
test('artifact instance conflicts and empty engine states are rejected', () => {
  const c = C.create(map()),
    rng = P.createRollSource([]);
  rng.artifacts = C.randomAdapter(c);
  const a = P.treasures.magic.artifact({ id: '02' }, rng);
  C.entity(c, 'treasure', a);
  let w = JSON.parse(C.encode(c));
  w.entities[0].data = { ...w.artifacts.instances[0].data, name: 'Conflicting' };
  assert.throws(() => C.decode(JSON.stringify(w)));
  const invalid = C.create(map());
  C.entity(invalid, 'lair', { version: '3.3.16', kind: 'lair' });
  assert.throws(() => C.decode(C.encode(invalid)));
});
test('nonunique artifacts are not limited to one instance', () => {
  const id = Object.keys(P.treasures.magic.artifacts).find(
    (id) => !P.treasures.magic.artifacts[id].unique && !P.treasures.magic.artifacts[id].copies,
  );
  assert.ok(id);
  const c = C.create(map()),
    rng = P.createRollSource(Array(50).fill(3));
  rng.artifacts = C.randomAdapter(c);
  for (let n = 0; n < 3; n++) assert.strictEqual(P.treasures.magic.artifact({ id }, rng).status, 'present');
  assert.strictEqual(C.decode(C.encode(c)).artifacts.instances.length, 3);
});
test('remaining treasure totals exclude collected items without changing lazy slots', () => {
  const h = P.hoards.fromCounts({ gold: 2, gems: 2, jewelry: 1 });
  h.items.gems = [
    { kind: 'gem', valueBronze: 100, campaignDisposition: 'collected' },
    { kind: 'gem', valueBronze: 200 },
  ];
  h.items.jewelry = [{ kind: 'jewelry', valueBronze: 500, campaignDisposition: 'destroyed' }];
  const totals = C.treasureTotals(h);
  assert.strictEqual(totals.ordinaryValueBronze, 20200);
  assert.strictEqual(totals.coinCount, 2);
  assert.strictEqual(h.slots.gems, 2);
  assert.strictEqual(h.items.gems.length, 2);
});
test('malformed current preferences and record metadata are rejected before restore', () => {
  for (const patch of [
    { treasureBuyers: 'broken' },
    { lairView: 'broken' },
    { treasureBuyers: { owner: {} } },
  ]) {
    const c = C.create(map());
    c.current = patch;
    assert.throws(() => C.decode(C.encode(c)));
  }
  const c = C.create(map());
  C.entity(c, 'treasure', { kind: 'book' }, { notes: {} });
  assert.throws(() => C.decode(C.encode(c)));
});
test('stale tab cannot overwrite a newer primary or even create pending data', () => {
  const s = storage(), c = C.create(map()); C.write(s,c);
  const token = C.storageToken(s), other = C.decode(C.encode(c));
  other.revision++; other.notes = 'New work'; C.write(s,other,token);
  const before = Array.from(s.m.entries());
  c.revision += 5;
  assert.throws(() => C.write(s,c,token), e => e.code === 'STALE_CAMPAIGN');
  assert.deepStrictEqual(Array.from(s.m.entries()), before);
});
test('new imported campaign beats a prior campaign backup with a higher revision', () => {
  const s = storage(), old = C.create(map()); old.revision = 100; C.write(s,old);
  const incoming = C.create(map()); incoming.revision = 1; C.write(s,incoming,C.storageToken(s));
  const restored = C.read(s); assert.strictEqual(restored.campaign.id,incoming.id); assert.strictEqual(restored.blocked,false);
});
test('foreign pending snapshot cannot silently replace the valid primary campaign', () => {
  const s=storage(), c=C.create(map()), foreign=C.create(map()); C.write(s,c); foreign.revision=999;
  s.setItem(C.pendingKey,C.encode(foreign)); const result=C.read(s);
  assert.strictEqual(result.campaign.id,c.id); assert.strictEqual(result.blocked,true);
  assert.strictEqual(s.getItem(C.pendingKey),C.encode(foreign));
});
test('stale token rejects newer interrupted pending snapshot before any write', () => {
  const s=storage(), c=C.create(map()); C.write(s,c); const token=C.storageToken(s);
  const newer=C.decode(C.encode(c)); newer.revision=2; s.setItem(C.pendingKey,C.encode(newer));
  assert.throws(() => C.write(s,c,token),e=>e.code==='STALE_CAMPAIGN');
  assert.strictEqual(C.read(s).campaign.revision,2);
});
test('partial write receipt permits retry without concealing the storage error', () => {
  const s=storage(), c=C.create(map()); C.write(s,c); let deny=true, receipt;
  const remove=s.removeItem; s.removeItem=k=>{if(deny)throw new Error('Storage failure');return remove(k);};
  c.revision++; try { C.write(s,c,C.storageToken(s)); } catch(e) { receipt=e.storageToken; }
  assert.ok(receipt); deny=false; C.write(s,c,receipt); assert.strictEqual(s.getItem(C.pendingKey),null);
});
test('structured treasure decisions survive restoration and reject corrupted bounds', () => {
  const c=C.create(map()), entry={count:2,profile:{coins:[{metal:'silver',min:1,max:10}]}};
  P.hoards.profiles.prepare(entry,P.createRollSource([])); const t=C.entity(c,'treasure',{entries:[entry]});
  c.current={treasureId:t.id,treasure:t.data}; const restored=C.decode(C.encode(c));
  assert.strictEqual(C.find(restored,t.id).data.entries[0].profileResolution.components[0].qualifyingCount,2);
  entry.profileResolution.components[0].max=-1; assert.throws(()=>C.decode(C.encode(c)));
});
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
