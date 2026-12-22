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

// Ревью ветки fix/xviii-audit-a01-a18: R01–R08 и согласованность вкладок.
{
    // R01. Изменение численности мирных жителей сохраняет вид, имущество и охрану.
    {
        const rng = dice([4,4,1,2,2]); // 2к6 вида = 8 (крестьяне), к6 = 1 → 10
        const st = E.run({mode:'manual',articleId:'human-peasants',skipActivity:false},rng);
        rng.assertExhausted();
        assert.equal(st.generation.civilians.kind,'peasants');
        assert.equal(st.generation.total,10);
        const fixed = E.advance(E.correct(st,{total:20,activity:'ambush'}),null,dice([]));
        assert.equal(fixed.generation.civilians.kind,'peasants');
        assert.equal(fixed.generation.civilians.peasants,20);
        assert.equal(fixed.generation.total,20);
        assert.equal(fixed.activity.activity.id,'ambush');
        assert.equal(manual('human-peasants',{total:20,civilianKind:'peasants'}).generation.civilians.peasants,20);
        assert.throws(()=>manual('human-peasants',{total:17,civilianKind:'peasants'}),/кратно 10/);
        assert.throws(()=>E.advance(E.correct(st,{total:17,activity:'ambush'}),null,dice([])),/кратно 10/);
        assert.throws(()=>manual('human-peasants',{total:20}),/нескольким видам/);
        // Купцы: изменённая численность сохраняет купцов и товар, охрана — остаток.
        const m = E.run({mode:'manual',articleId:'human-peasants',skipActivity:true,kind:'merchants'},dice(Array(200).fill(2)));
        assert.equal(m.status,'completed');
        const mc = m.generation.civilians;
        const mAfter = E.advance(E.correct(m,{total:mc.merchants+mc.guards+1}),null,dice(Array(200).fill(2)));
        assert.equal(mAfter.generation.civilians.merchants,mc.merchants);
        assert.deepEqual(mAfter.generation.civilians.tradePropertyGoldPerMerchant,mc.tradePropertyGoldPerMerchant);
        assert.equal(mAfter.generation.civilians.guards,mc.guards+1);
        // Обоз: груз и повозки сохраняются при изменении числа охраны.
        const c = E.run({mode:'manual',articleId:'human-caravan',skipActivity:true},dice(Array(200).fill(2)));
        const cc = c.generation.civilians;
        const cAfter = E.advance(E.correct(c,{total:cc.guards+10}),null,dice(Array(200).fill(2)));
        assert.equal(cAfter.generation.civilians.guards,cc.guards+10);
        assert.equal(cAfter.generation.civilians.wagons,cc.wagons);
        assert.deepEqual(cAfter.generation.civilians.cargo,cc.cargo);
        // Смена одного действия не трогает известные имущество и охрану.
        const mAct = E.advance(E.correct(m,{activity:'ambush'}),null,dice(Array(200).fill(2)));
        assert.deepEqual(mAct.generation.civilians.tradePropertyGoldPerMerchant,mc.tradePropertyGoldPerMerchant);
        assert.equal(mAct.generation.civilians.guardGroup.stage,'equipped');
        const cAct = E.advance(E.correct(c,{activity:'hiding'}),null,dice(Array(200).fill(2)));
        assert.deepEqual(cAct.generation.civilians.cargo,cc.cargo);
        assert.equal(cAct.generation.civilians.guards,cc.guards);
    }
    // R02. Правка численности семьи руха сохраняет пару, возраст и первого птенца.
    {
        const st = E.run({mode:'manual',articleId:'roc',terrain:'mountains'},dice([5,6]));
        const one = E.advance(st,{decisions:{chicks:1}},dice(Array(20).fill(2)));
        assert.equal(one.generation.total,3);
        const first = JSON.stringify(one.generation.result.chicks[0]);
        const fixed = E.advance(E.correct(one,{total:4,activity:'ambush'}),null,dice(Array(20).fill(2)));
        assert.equal(fixed.generation.total,4);
        assert.deepEqual(fixed.generation.result.adults.map(a=>a.sex),['female','male']);
        assert.equal(fixed.generation.result.chicks.length,2);
        assert.equal(JSON.stringify(fixed.generation.result.chicks[0]),first);
        assert.ok(fixed.generation.result.chicks.every(c=>c.stage==='fledged'));
        assert.equal(fixed.activity.activity.id,'ambush');
        assert.throws(()=>E.advance(E.correct(one,{total:5,activity:'ambush'}),null,dice([])),/численность семьи/);
        assert.throws(()=>E.advance(E.correct(one,{total:2,activity:'ambush'}),null,dice([])),/несовместима/);
        // Гнездо из встречи хранит ту же семью.
        const nest = L.fromEncounter(fixed,{deferTreasure:true,rng:dice(Array(100).fill(2))});
        assert.equal(nest.population.total,4);
        assert.equal(nest.popInfo.roc.chicks.length,2);
    }
    // R03. Предупреждение кошачьих не сохраняется после отмены засады.
    {
        const st = E.run({mode:'manual',articleId:'tigbanua',total:2,skipActivity:false,
            detection:{automatic:true},surprise:{sides:[{id:'party'},{id:'opponent'}]},catWarning:true},dice([1,1]));
        assert.equal(st.status,'avoided');
        const rng = dice([3,4]);
        const fixed = E.advance(E.correct(st,{activity:'marching'}),null,rng);
        rng.assertExhausted();
        assert.equal(fixed.status,'direct');
        assert.equal(fixed.detection.status,'automatic');
        assert.deepEqual(fixed.surprise.sides.map(s=>[s.id,s.roll,s.threshold,s.surprised]),
            [['party',3,2,false],['opponent',4,2,false]]);
        const back = E.advance(E.correct(fixed,{activity:'ambush'}),null,dice([]));
        assert.equal(back.status,'avoided');
        assert.equal(back.detection.status,'avoided');
        assert.equal(back.surprise,null);
        assert.equal(back.contact,null);
    }
    // R04. День оттепели относится к своей неделе и не дублирует неделю.
    {
        const w = (o,f)=>P.journey.weather(Object.assign({season:'winter',start:'Ясно',days:7},o),dice(f));
        assert.equal(w({freeze:2,thawDay:3},[1,3,3,3,3,3,3]).weeks[0].ice,0);
        assert.equal(w({freeze:2,thawWeek:1},[1,3,3,3,3,3,3]).weeks[0].ice,0);
        assert.equal(w({freeze:2,thawWeek:1,thawDay:3},[1,3,3,3,3,3,3]).weeks[0].ice,0);
        assert.throws(()=>w({freeze:2,thawWeek:2,thawDay:3},[1,1,1,1,1,1,1]),/неделя/);
        assert.equal(w({freeze:2,thawDay:7},[1,1,1,1,1,1,2]).weeks[0].ice,0);
        assert.deepEqual(w({freeze:2,thawDay:8,days:14},[1,1,1,1,1,1,2,1,1,1,1,1,1,1]).weeks.map(x=>x.ice),[3,1]);
    }
    // R05, R06. Явные ограничения ролей и оба варианта короля.
    {
        const dwarf = manual('dwarf',{total:6,fae:{masters:1}});
        assert.equal(dwarf.generation.total,6);
        assert.equal(dwarf.generation.party.rankAndFile,5);
        assert.equal(dwarf.generation.party.parts.filter(p=>p.key==='rune-masters')[0].count,1);
        assert.throws(()=>manual('dwarf',{total:6,fae:{masters:9}}),/Нет состава/);
        assert.equal(manual('dwarf',{total:6,fae:{masters:0}}).generation.party.rankAndFile,6);
        assert.equal(manual('troll',{total:6,fae:{alliedSpellcaster:false}}).generation.party.rankAndFile,6);
        assert.equal(manual('troll',{total:6,fae:{alliedSpellcaster:true}}).generation.party.rankAndFile,3);
        const troll = manual('troll',{total:6,fae:{lords:1,alliedSpellcaster:true}});
        assert.equal(troll.generation.total,6);
        assert.equal(troll.generation.party.rankAndFile,3);
        assert.equal(manual('troll',{total:697}).generation.total,697);
        assert.equal(manual('troll',{total:697,fae:{king:true}}).generation.total,697);
        assert.equal(manual('troll',{total:697}).generation.party.parts.filter(p=>p.key==='troll-king')[0].count,1);
        assert.throws(()=>manual('troll',{total:697,fae:{king:false}}),/Нет состава/);
        assert.throws(()=>manual('troll',{total:698}),/Нет состава/);
        assert.equal(manual('troll',{total:696,fae:{king:false}}).generation.total,696);
        assert.throws(()=>manual('troll',{total:6,fae:{king:true}}),/Нет состава/);
    }
    // R07. Обнаружение логова при известной численности наружной встречи не теряет проверки.
    {
        const st = E.run({mode:'prepared',prepared:{articleId:'troll'},articleId:'troll',total:1,terrain:'forest',
            column:'forest',discoverLair:true,askShore:true},dice([5,6,1]));
        assert.equal(st.generation.status,'referee');
        assert.match(st.generation.note,/логово/);
        assert.equal(st.discovery.inLair,true);
        assert.equal(st.rolls.length,3);
        // R07. До решения Рефери нельзя обойти конфликт через логово или обыск.
        function blocked(encounter) {
            const before = JSON.stringify(encounter);
            const rng = dice(Array(200).fill(2));
            assert.throws(()=>L.fromEncounter(encounter,{mode:'prepare',rng}),/состав отряда/);
            assert.throws(()=>E.prepareLair(encounter,{},rng),/состав отряда/);
            assert.throws(()=>E.prepareTreasure(encounter,{},rng),/состав отряда/);
            assert.equal(L.canSearchParty(encounter),false);
            assert.throws(()=>L.searchParty(encounter,rng),/обыск/);
            assert.deepEqual(rng.log(),[]);
            assert.equal(JSON.stringify(encounter),before);
        }
        blocked(st);
        blocked(E.advance(E.correct(st,{total:2}),null,dice([])));
        const pending = E.advance(E.correct(st,{total:10,activity:'ambush'}),null,dice([]));
        assert.equal(pending.paused,true);
        blocked(pending);
        const choice = pending.generation.needs[0].options[0];
        const fixed = E.advance(pending,{decisions:{composition:choice}},dice([]));
        assert.deepEqual(fixed.rolls,st.rolls);
        assert.deepEqual(fixed.discovery,st.discovery);
        assert.equal(L.canSearchParty(fixed),true);
        const site = L.fromEncounter(fixed,{mode:'prepare',deferTreasure:true,rng:dice(Array(200).fill(2))});
        assert.equal(site.generated.population,false);
        assert.equal(site.population.total,10);
        assert.ok(L.searchParty(fixed,dice(Array(200).fill(2))).entries.length);
        assert.throws(()=>manual('troll',{total:1,context:{lair:true}}),/Нет состава/);
        assert.equal(manual('troll',{total:1}).generation.total,1);
    }
    // Ревью: известная численность руха, кентавры и дварфы в логове, предупреждение егеря, время.
    {
        assert.equal(manual('roc',{total:2},[3]).generation.total,2);
        assert.equal(manual('roc',{total:2},[3]).generation.result.adults.length,2);
        assert.equal(manual('roc',{total:1},[3]).generation.total,1);
        assert.throws(()=>manual('roc',{total:5}),/1–4/);
        const rocSt = manual('roc',{total:3},[]);
        assert.equal(rocSt.status,'referee');
        const rocAge = E.advance(rocSt,{decisions:{rocStage:'Оперившиеся птенцы'}},dice(Array(40).fill(2)));
        assert.equal(rocAge.generation.total,3);
        assert.equal(rocAge.generation.result.chicks.length,1);
        assert.equal(rocAge.generation.result.chicks[0].stage,'fledged');
        // Результат 12: только подросшие птенцы — их численность тоже сохраняется.
        {
            const twelve = E.run({mode:'manual',articleId:'roc',terrain:'mountains'},dice([6,6]));
            assert.equal(twelve.generation.result.adults.length,0);
            const pair = E.advance(twelve,{decisions:{chicks:2}},dice(Array(20).fill(2)));
            assert.equal(pair.generation.total,2);
            const firstChick = JSON.stringify(pair.generation.result.chicks[0]);
            const lone = E.advance(E.correct(pair,{total:1}),null,dice([]));
            assert.equal(lone.generation.total,1);
            assert.equal(JSON.stringify(lone.generation.result.chicks[0]),firstChick);
            const back = E.advance(E.correct(lone,{total:2}),null,dice(Array(20).fill(2)));
            assert.equal(back.generation.total,2);
            assert.ok(back.generation.result.chicks.every(c=>c.stage==='grown'));
            // Правка во время ожидания решения о птенцах тоже сохраняет возраст.
            const waiting = E.advance(E.correct(twelve,{total:1}),null,dice(Array(20).fill(2)));
            assert.equal(waiting.generation.total,1);
            assert.equal(waiting.generation.result.chicks[0].stage,'grown');
            assert.throws(()=>E.advance(E.correct(pair,{total:3}),null,dice([])),/несовместима/);
        }
        // Дозор дварфов сохраняется как предпочтительный вариант при равных ролях.
        {
            const watch = manual('dwarf',{total:11});
            assert.equal(watch.generation.party.kind,'watch');
            assert.equal(watch.generation.party.rankAndFile,10);
            assert.equal(watch.generation.party.reinforcement.status,'not-created');
        }
        const camp = manual('centaur',{context:{lair:true}},[1,3,4,2,4,4,3,4,2,2,5]);
        const site = L.fromEncounter(camp,{deferTreasure:true,rng:dice(Array(200).fill(2))});
        assert.equal(site.population.total,camp.generation.total);
        assert.equal(site.population.allTotal,camp.generation.allTotal);
        const dw = manual('dwarf',{context:{lair:true},total:15});
        const dwSite = L.fromEncounter(dw,{deferTreasure:true,rng:dice(Array(200).fill(2))});
        assert.equal(dwSite.population.total,15);
        assert.equal(dwSite.population.byRole.dwarves,14);
        for(const rw of [false,true]) {
            const tiger = E.run({mode:'manual',articleId:'tiger',total:2,skipActivity:false,activity:'ambush',
                rollSurprise:true,confrontation:true,rangerWarning:rw},dice([2,2,3,3]));
            assert.equal(tiger.surprise.sides.filter(s=>s.id==='party')[0].threshold,rw?1:3);
        }
        const clock = E.run({mode:'additional',column:'open',terrain:'open',articleId:'goblin',total:10,
            skipActivity:true,skipPlacement:true,confrontation:true},dice(Array(12).fill(2)));
        const night = E.advance(E.correct(clock,{time:'night'}),null,dice([]));
        assert.equal(night.timePeriod,'eveningOrNight');
        assert.equal(night.timeRoll,null);
    }
    // R08. Незаконченный ввод в поле числа не принимается за пустое необязательное поле.
    {
        const ui = html.match(/<script id="psiu316-ui">([\s\S]*?)<\/script>/)[1];
        const readNumber = new Function(ui.match(/function readNumber\([\s\S]*?\n\}/)[0] + ';return readNumber;')();
        assert.throws(()=>readNumber({value:'', validity:{badInput:true}}, 'Численность', 1, 100000, true), /недопустимое число/);
        assert.equal(readNumber({value:'', validity:{badInput:false}}, 'Численность', 1, 100000, true), null);
        assert.equal(readNumber({value:'10', validity:{badInput:false}}, 'Численность', 1, 100000, true), 10);
    }
}
console.log('Сценарии аудита XVIII A01–A18 · логика A02–A18 проверена, импорт A01 проверяет tests/ui.js.');
