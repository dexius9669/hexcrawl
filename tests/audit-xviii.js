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

{
    const pending = E.generate('human-peasants',{terrain:'open'},dice([1,1,1,5,6,3,3]));
    const done = E.resumeGeneration(pending.partial,{infantry:1},twos());
    assert.equal(done.civilians.tradePropertyGoldTotal,60);
    assert.deepEqual([done.civilians.guardGroup.infantry,done.civilians.guardGroup.cavalry],[1,4]);
}

// A05–A08. Переход к логову не меняет обитателей и уже известные свойства.
const inside = {context:{lair:true}};
const visit = (st,faces=[])=>{
    const rng = dice(faces);
    const home = L.fromEncounter(E.deserialize(E.serialize(st)),{deferTreasure:true,rng});
    rng.assertExhausted();
    return home;
};
for (const [id,total] of [['ogre',11],['trau',3]]) {
    const st = manual(id,{...inside,total},[6,6]);
    const home = visit(st);
    L.finish(home,id==='ogre'?{ogreFemales:1}:{},twos());
    const rng = dice([...Array(2*(total-1)).fill(1),...(id==='trau'?[6]:[])]);
    const loot = L.resolvePartyLoot(L.loot(home,rng),rng);
    rng.assertExhausted();
    assert.equal(loot.entries[0].profileResolution.sources[0].qualifyingCount,1);
    st.lair = home;
    assert.deepEqual(L.searchParty(st,dice([])),loot);
}
assert.equal(manual('ifrit').generation.result.wounds,9);
for (const [faces,m] of [[[6,6,5],5],[[3,4],1]]) {
    const st = manual('ifrit',inside,faces);
    const home = visit(st,[1]);
    assert.equal(st.generation.result.wounds,9*m);
    assert.equal(home.population.roles[0].pn,40*m);
    const loot = L.loot(home,twos());
    assert.equal(loot.entries[0].hoard.countMultiplier,m);
    assert.deepEqual(L.loot(home,dice([])),loot);
}
for (const [opts,faces,n,vessel] of [
    [{},[2,3,4],1,true],[{},[1,1,3,3],1,false],[{},[1,6],6,false],
    [{total:4},[],4,false],[{total:1},[6,6],1,true]]) {
    const g = manual('djinn',opts,[...faces,2,2]).generation;
    assert.deepEqual([g.total,g.result.vessel],[n,vessel]);
}
assert.equal(visit(manual('djinn',inside,[1,1,5,3])).population.byRole.djinns,3);
{
    const castle = manual('djinn',inside,[2,2,1,1]);
    const st = E.advance(castle,{decisions:{ordinaryDjinn:4}},dice([]));
    assert.deepEqual(visit(st).population.byRole,{djinns:4,'djinn-lord':1});
    const rng = dice([3,3,1,3,4,6,2,2]);
    const nest = E.run({mode:'additional',column:'mountains',terrain:'mountains',time:'day',discoverLair:true,skipActivity:true},rng);
    rng.assertExhausted();
    assert.equal(nest.generation.total,6);
    assert.equal(nest.generation.result.inNest,true);
    assert.equal(visit(nest).popInfo.griffin.nestLocation,'mine-entrance');
    assert.equal(manual('griffin',{...inside,total:4}).generation.total,4);
    const camp = manual('centaur',inside,[1,3,4,2,4,4,3,4,2,2,5]);
    const site = visit(camp);
    assert.equal(camp.generation.total,10);
    assert.deepEqual(site.population.byRole,{men:1,women:7,children:2,satyrs:5});
    assert.deepEqual(site.popInfo.features,{grove:true,satyrs:5,nymphs:'поблизости'});
    assert.deepEqual(site.rolled,camp.generation.home.rolled);
}
for(const humanWoman of [false,true]) for(let sum=2;sum<=12;sum++) {
    for(const extra of humanWoman && sum===7 ? [3,4] : [null]) {
        const st = manual('centaur',{total:3,rollReaction:true,humanWoman},
            [Math.floor(sum/2),Math.ceil(sum/2),...(extra?[extra]:[])]);
        const expected = humanWoman ? sum<=3?'attack':sum<=6||extra===3?'pass':'invite' : sum<=5?'attack':sum<=8?'pass':'invite';
        assert.equal(st.reaction.reaction.id,expected);
    }
}
assert.equal(manual('centaur',{rollReaction:true,intentionsKnown:true},[6]).reaction.status,'not-required');

// A09, A10. Порог относится к жертве. Уточнение местности сохраняет строку.
for(const id of ['tiger','lion','tigbanua']) {
    const opts = {skipActivity:false,total:2,rollSurprise:true};
    const st = manual(id,opts,[1,1,3,3]);
    assert.deepEqual(st.surprise.sides.map(s=>s.surprised),[true,false]);
    const corrected = E.advance(E.correct(st,{activity:'marching'}),null,dice([]));
    assert.deepEqual(corrected.surprise.sides.map(s=>s.surprised),[false,false]);
    const ordinary = manual(id,{...opts,rangerWarning:true,activity:'marching'},[2,2]);
    assert.deepEqual(ordinary.surprise.sides.map(s=>s.surprised),[false,true]);
    if (id==='tigbanua') assert.equal(manual(id,{...opts,catWarning:true},[1,1]).status,'avoided');
}
{
    const pending = E.run({mode:'additional',column:'jungle',terrain:'jungle',time:'day',skipActivity:true},dice([3,3]));
    const dry = E.advance(pending,{context:{water:'none'}},dice([6]));
    assert.equal(dry.articleId,'python');
    assert.deepEqual(dry.table.dice,[3,3]);
}

// A12, A13. Яйца не участвуют во встрече.
assert.equal(manual('roc',{},[3]).generation.total,1);
for(const [sum,n] of [[7,1],[8,2],[10,4],[11,4],[12,2]]) {
    const st = manual('roc',{terrain:'mountains'},[Math.floor(sum/2),Math.ceil(sum/2),...(sum<10?[6]:[])]);
    if (sum>=10) assert.throws(()=>E.advance(st,{decisions:{chicks:3}},dice([])),/1–2/);
    const done = sum<10 ? st : E.advance(st,{decisions:{chicks:2}},dice([1,1,6,4]));
    assert.equal(done.generation.total,n);
    assert.equal(done.generation.result.eggs.length,sum===8?3:0);
    if(sum>=8) {
        const nest = visit(done);
        assert.equal(nest.population.total,n);
        assert.deepEqual(nest.popInfo.roc,done.generation.result);
    }
    if(sum>=10) assert.equal(done.generation.result.chicks[0].stage,({10:'newborn',11:'fledged',12:'grown'})[sum]);
}
assert.equal(manual('ghost').generation.total,1);
assert.equal(manual('ghost',{context:{graveyard:true}},[6,6]).generation.total,12);
assert.equal(manual('ghost',{context:{massDeath:true},total:4}).generation.total,4);
assert.throws(()=>manual('ghost',{total:4}),/1–1/);
assert.equal(manual('changeling',{},[1,1,1,1]).generation.total,1);
for(const form of ['wolf','bear','lion','human']){
    const id = 'lycanthrope-'+form;
    assert.throws(()=>manual(id,{total:42}),/1–20/);
    const st = manual(id,{total:20});
    assert.equal(E.advance(E.correct(st,{total:42}),null,dice([])).generation.total,42);
}

// A15. Обе стороны имеют свои условия. Поиск учитывается отдельно.
for(const rangerEvasion of [false,true]) for(const smugglerEvasion of [false,true]) {
    const common = {terrain:'open',hiding:5,searching:5,activeSearch:true,smugglerFamiliar:true,rangerFamiliar:true};
    const checks = P.detection.independentChecks([{...common,smugglerEvasion,rangerEvasion},
        {...common,rangerSearch:true,smugglerEvasion,rangerEvasion}],dice([3,3,3,3]));
    const base = P.detection.check(common,dice([3,3])).modifier;
    const m = rangerEvasion || smugglerEvasion ? -1 : 0;
    assert.deepEqual(checks.map(c=>c.modifier-base),[m,m+1]);
}

// A16. Порядок переноса дней не меняет последствия уже выпавшей погоды.
const winter = (faces,opts={}) => P.journey.weather({season:'winter',start:'Дождливо',days:faces.length,...opts},dice(faces)).days;
{
    const days = winter([3,3,2]);
    assert.equal(days[0].snowUnknown,true);
    assert.deepEqual(days.map(d=>d.snow),['','pass','pass']);
    assert.deepEqual(winter([6,2,2]).map(d=>d.snow),['stop','pass','pass']);
    assert.deepEqual(winter([3,2],{snowStart:'snow'}).map(d=>d.snow),['pass','pass']);
    assert.deepEqual(winter([2,2,2],{snowStart:'closed',thawDay:2}).map(d=>d.snow),['pass','thaw','']);
    assert.deepEqual(winter([1,3],{season:'spring',start:'Ясно',snowStart:'closed'}).map(d=>d.snow),['pass','thaw']);
    assert.deepEqual(winter([3,3],{season:'spring',snowStart:'closed'}).map(d=>d.snow),['thaw','']);
    const distance = (snow,mountainPass)=>P.travel.planDay({method:'foot',terrain:'mountains',snow,mountainPass}).travelled;
    for(const state of ['pass','thaw']){
        assert.equal(distance(state,true),0);
        assert.equal(distance(state,false),0.5);
    }
    assert.equal(distance('',true),1);
    assert.equal(distance('stop',false),0);
}

// A17, A18. Стоимость и Нагрузка считаются на одинаковом наборе находок.
{
    const T = P.treasures;
    const cache = T.cache.roll({},dice([6,5,1,1,1,1]));
    assert.equal(cache.load,1);
    assert.equal(T.cache.totals(cache).valueBronze,60);
    assert.equal(T.cache.totals(cache,false).valueBronze,0);
    assert.equal(T.cache.totals(cache,false).load,0);
    const sale = T.coins.sale;
    for (const [buyer,a,b] of [['settlement',29,28],['merchant',43,43],['customer',58,57]]) {
        assert.equal(sale(200,buyer,0.29),a);
        assert.equal(sale(199,buyer,'0.29'),b);
        assert.equal(sale(200,buyer,'2.9e-1'),a);
    }
    assert.equal(sale(200,'settlement','0.289999999999999999'),28);
    assert.equal(sale(400,'merchant','0,29'),87);
    for(const bad of ['','.',NaN,Infinity,'0.19999999999999999999','5.000000000000000001'])
        assert.throws(()=>sale(100,'customer',bad));
}
console.log('Сценарии аудита XVIII A01–A18 · логика A02–A18 проверена, импорт A01 проверяет tests/ui.js.');
