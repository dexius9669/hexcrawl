'use strict';
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(__dirname+'/../DaD_Hexcrawl.html','utf8');
const P = new Function(html.match(/<script id="psiu316-rules">([\s\S]*?)<\/script>/)[1]+';return PSIU316')();
const {encounters:E, lairs:L, createRollSource:dice} = P;
function manual(articleId, opts={}, faces=[]) {
    const rng = dice(faces);
    const st = E.run({mode:'manual',articleId,skipActivity:true,...opts},rng);
    rng.assertExhausted();
    return st;
}

// A02, A11. Поправки применяются к копии. Обыск сохраняется и при поздних проверках.
{
    const st = manual('goblin',{total:10,skipActivity:false,activity:'foraging'},[2,2]);
    st.treasure = L.searchParty(st,dice(Array(10).fill(2)));
    const snapshot = JSON.stringify(st);
    for(const patch of [{activity:'ambush'}, {reaction:{intentionsKnown:true}},
        {reinforcements:{notified:false,groups:[{id:'patrol'}]}}]) {
        const updated = E.advance(E.correct(st,patch),null,dice([]));
        assert.deepEqual(updated.generation,st.generation);
        assert.deepEqual(L.searchParty(updated,dice([])),st.treasure);
    }
    const both = E.advance(E.correct(st,{total:15,activity:'ambush',terrain:'mountains',time:'night'}),null,dice([]));
    assert.deepEqual([both.generation.total,both.activity.activity.id,both.terrain,both.context.time],[15,'ambush','mountains','night']);
    assert.throws(()=>E.correct(st,{total:15,activity:'wrong'}));
    assert.throws(()=>E.correct(st,{activity:'ambush',total:2.5}));
    assert.equal(JSON.stringify(st),snapshot);
}

// A14. Первое решение о наличии сохраняется, для остальных владельцев бросаем отдельно.
for (const [id,total,faces] of [['ogre',1,[]],['trau',3,[1,1,1,1,6]]]) {
    const st = manual(id,{total},[6,6]);
    const rng = dice(faces);
    const loot = L.searchParty(st,rng);
    rng.assertExhausted();
    const res = loot.entries[0].profileResolution;
    assert.equal(res.sources[0].presenceChecks.length,total);
    assert.equal(res.sources[0].qualifyingCount,1);
    if (id==='ogre') assert.deepEqual([res.components[0].status,res.components[0].min,res.components[0].max],['pending',1,10]);
    else {
        assert.equal(res.components[0].amount,3);
        assert.deepEqual(st.generation.result.group.map(p=>p.wounds),[12,12,9]);
    }
    const empty = manual(id,{total:1},[1,1]);
    assert.equal(L.searchParty(empty,dice([])).entries[0].profileResolution.sources[0].qualifyingCount,0);
}

// A03. Известно общее число участников.
for (const [id,total,rank] of [['dwarf',6,6],['dwarf',15,14],['dwarf',202,200],['troll',10,10]]) {
    const g = manual(id,{total}).generation;
    assert.equal(g.total,total);
    assert.equal(g.party.rankAndFile,rank);
    assert.equal(g.parts.reduce((n,p)=>n+p.count,0),total);
}
assert.throws(()=>manual('dwarf',{total:22}),/Нет состава/);
assert.throws(()=>manual('troll',{total:10,kind:'royal-army'}),/Нет состава/);
{
    const pending = manual('troll',{total:15});
    for (const composition of pending.generation.needs[0].options) {
        const done = E.advance(pending,{decisions:{composition}},dice([]));
        assert.equal(done.generation.party.total,15);
    }
}

// A04. Все суммы подтаблицы, отдельный выбор и переход из открытой местности.
const twos = (...faces)=>dice(faces.concat(Array(1500).fill(2)));
for(let n=2;n<=12;n++){
    const st = E.run({mode:'additional',terrain:'open',column:'open',time:'day',skipActivity:true},
        twos(3,4,1,Math.floor(n/2),Math.ceil(n/2)));
    const g = st.generation, c = g.civilians;
    assert.equal(c.kind,n<=5?'merchants':n<=7?'caravan':'peasants');
    assert.equal(g.total,n<=5?4:20);
    if(n<=7) {
        assert.equal(c.guardGroup.infantry+c.guardGroup.cavalry,c.guards);
        assert.equal(c.guardGroup.stage,'equipped');
        assert.equal(c.tradePropertyGoldTotal,n<=5?40:200);
        if(n>=6) assert.equal(c.wagons,2);
    }
}
assert.equal(manual('human-peasants',{kind:'peasants'},[4]).generation.total,40);
assert.equal(E.generate('human-caravan',{},twos(5)).civilians.wagons,5);
