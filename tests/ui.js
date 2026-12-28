const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = require('node:url').pathToFileURL(require('node:path').resolve(__dirname, '../DaD_Hexcrawl.html')).href;
const fixture = fs.readFileSync(__dirname+'/rules316/fixtures/campaign-ii6b.json','utf8');
const campaign = 'psiu316CampaignV1';
const key = 'psiu:map:XVIII';

async function testLairConflict(page) {
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','daily');
    await page.selectOption('#encTerrain','forest');
    await page.click('#encDetails summary');
    await page.selectOption('#preparedMode','article');
    await page.fill('#encArticle','Тролль');
    await page.fill('#encTotal','1');
    await page.evaluate(()=>{
        const faces = [5,6,1];
        Math.random = () => ((faces.shift() || 2)-0.5)/6;
    });
    await page.click('#encGenerate');
    const output = page.locator('#encOutput');
    const actions = output.locator('[data-act=lair-prepare], [data-act=treasure-prepare]');
    assert.match(await output.innerText(),/обнаружено логово/);
    assert.equal(await actions.count(),0);
    await output.locator('summary').filter({hasText:'Исправления'}).click();
    await page.fill('#encCorrectTotal','10');
    await page.selectOption('#encCorrectActivity','ambush');
    await page.click('[data-act=correct-apply]');
    assert.equal(await actions.count(),0);
    await page.click('[data-act=pending-continue]');
    assert.match(await output.innerText(),/Тролль × 10/);
    assert.equal(await actions.count(),2);
    await page.click('[data-act=treasure-prepare]');
    assert.match(await output.innerText(),/Общий клад троллей/);
    await page.click('[data-act=lair-prepare]');
    assert.equal(await page.inputValue('#lairPeople'),'troll');
    await page.click('[data-tab=encounter]');
    assert.match(await output.innerText(),/Тролль × 10[\s\S]*10 обитателей/);
}

async function testMapSix(page) {
    await page.click('[data-tab=map]');
    await page.evaluate(() => {
        Math.random = () => 0.01;
        const original = roll;
        roll = n => n === 6 ? 6 : original(n);
    });
    await page.click('button[onclick="initMap()"]');
    const map = JSON.parse(await page.evaluate(k => localStorage.getItem(k), key));
    const settlements = map.hexes.flatMap(h => h.objects);
    assert.ok(settlements.length);
    for (const o of settlements) assert.equal(o.km, 10);
}

async function testLairEdit(page) {
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','manual');
    await page.fill('#encArticle','Гоблин');
    await page.evaluate(() => { Math.random = () => 0.25; });
    await page.click('#encGenerate');
    await page.click('[data-act=lair-prepare]');
    await page.evaluate(() => { Math.random = () => { throw Error('Лишний бросок'); }; });
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','daily');
    await page.click('[data-tab=lair]');
    await page.getByText('Исправить первоначальное население',{exact:true}).click();
    const role = page.locator('[data-lair-role=unarmored]');
    assert.equal(await role.inputValue(), '48');
    await role.fill('49');
    await page.click('[data-act=lair-correct-population]');
    assert.match(await page.innerText('#lairOutput'), /76 обитателей/);
    await page.click('[data-act=lair-open-encounter]');
    assert.equal(await page.inputValue('#encMode'), 'manual');
    await page.click('[data-act=lair-open]');
    assert.equal(await role.inputValue(), '49');
}

// @ac-rules-ui — браузерные сценарии страницы через file:// после выноса правил.
async function test(page) {
    const errors = [];
    page.on('pageerror', e => { errors.push(e); console.error(e); });
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(3000);
    await page.goto(url);
    await testMapSix(page);
    await page.reload();
    await testLairEdit(page);
    await page.reload();
    await testLairConflict(page);
    async function load(data) {
        await page.evaluate(data => {localStorage.clear(); Object.assign(localStorage, data);}, data);
        await page.reload();
        await page.click('#tabMapBtn');
    }
    const get = k => page.evaluate(k=>localStorage.getItem(k),k);
    await load({[campaign]: fixture});
    await page.evaluate(()=>selectObject(hexes[0],hexes[0].objects[0]));
    assert.equal(await page.inputValue('#objNameInput'),'Дозор');
    await page.fill('#objNoteInput','Следы');
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#exportJson')]);
    const file = await download.path();
    const exported = JSON.parse(fs.readFileSync(file));
    assert.deepEqual(exported.features,JSON.parse(fixture).map.data.features);
    assert.deepEqual(exported.subhexOverrides,JSON.parse(fixture).map.data.subhexOverrides);
    for(const k of ['q','r','ox','oy','km']) assert.equal(exported.hexes[0].objects[0][k],JSON.parse(fixture).map.data.hexes[0].objects[0][k]);
    assert.ok(!exported.entities && !exported.map);
    await page.setInputFiles('#importJson',file);
    await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
    await page.reload();
    await page.click('[data-tab=map]');
    const [original] = await Promise.all([page.waitForEvent('download'),(async()=>{
        await page.locator('#sources summary').click();
        await page.locator('#sources a[download]').first().click();
    })()]);
    assert.equal(fs.readFileSync(await original.path(),'utf8'),fixture);
    const saved = await page.evaluate(()=>JSON.parse(JSON.stringify(serializeMapState())));
    assert.deepEqual(saved, exported);
    assert.equal(saved.hexes[0].objects[0].note,'Следы');
    assert.equal(await get(campaign),fixture);
    const beforeImport = await get(key);
    const brokenV2 = [{u:undefined,v:0},{u:0,v:undefined},{u:null,v:0},{u:0,v:null},{u:undefined,v:undefined}];
    function legacyMap(coords) {
        const map = JSON.parse(fixture).map.data;
        map.version = 2;
        const obj = map.hexes[0].objects[0];
        for (const k of ['q','r','ox','oy']) delete obj[k];
        Object.assign(obj, coords);
        return map;
    }
    for (const [version, q, r, coords] of [[4, 999, 999], [3, 9, 5], [4, -1, 2],
        ...brokenV2.map(c=>[2,undefined,undefined,c])]) {
        // 9.5 is a real cell of a different parent hex.
        const bad = coords ? legacyMap(coords) : JSON.parse(fixture).map.data;
        bad.version = version;
        Object.assign(bad.hexes[0].objects[0], {q, r, note:'Повреждённая карта'});
        await page.setInputFiles('#importJson', {
            name:'damaged.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(bad))
        });
        await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
        assert.match(await page.innerText('#placementNote'), /Не удалось/);
        assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(serializeMapState()))), saved);
        assert.equal(await get(key), beforeImport);
        assert.equal(await get(campaign), fixture);
        await page.reload();
        await page.click('#tabMapBtn');
        assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(serializeMapState()))), saved);
    }
    await page.evaluate(()=>selectObject(hexes[0],hexes[0].objects[0]));
    await page.click('[data-tab=path]');
    await page.selectOption('#pathTask','nav');
    await page.click('#navWithin');
    await page.locator('#pathTab').getByRole('button',{name:'Вставить в заметку'}).click();
    await page.click('[data-tab=map]');
    assert.match(await page.inputValue('#objNoteInput'),/^Следы\n[\s\S]*км/);
    assert.equal(await get(campaign),fixture);
    await page.setInputFiles('#importJson',{name:'campaign.json',mimeType:'application/json',buffer:Buffer.from(fixture)});
    await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
    assert.equal(await get(campaign),fixture);

    for (const coords of brokenV2) {
        const raw = JSON.stringify(legacyMap(coords));
        await load({dadMapStateV2:raw});
        assert.equal(await get(key),null);
        assert.equal(await get('dadMapStateV2'),raw);
        assert.match(await page.innerText('#mapStatus'),/остановлено/);
    }
    const zero = JSON.stringify(legacyMap({u:0,v:0}));
    await load({dadMapStateV2:zero});
    const migrated = await get(key);
    assert.equal(JSON.parse(migrated).hexes[0].objects[0].name,'Дозор');
    await load({[campaign]:fixture});
    await page.setInputFiles('#importJson',{name:'v2.json',mimeType:'application/json',buffer:Buffer.from(zero)});
    await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
    assert.deepEqual(JSON.parse(await get(key)),JSON.parse(migrated));
    for(const version of [2,3,4]){
        const data = JSON.parse(fixture).map.data;
        data.version = version;
        const obj = data.hexes[0].objects[0];
        delete obj.km;
        obj.miles = 3;
        await load({['dadMapStateV'+version]:JSON.stringify(data)});
        assert.equal(JSON.parse(await get(key)).hexes[0].objects[0].km,5);
    }
    const doc = JSON.parse(fixture);
    doc.revision++;
    doc.map.data.hexes[0].objects[0].note = 'новее';
    await load({[campaign]:fixture,[campaign+':pending']:JSON.stringify(doc)});
    assert.equal(JSON.parse(await get(key)).hexes[0].objects[0].note,'новее');
    const damaged = JSON.parse(JSON.stringify(doc));
    damaged.map.data.hexes[0].objects[0].q = 999;
    await load({[campaign]:fixture,[campaign+':pending']:JSON.stringify(damaged)});
    assert.equal(await get(key),null);
    assert.equal(await get(campaign),fixture);
    assert.equal(await get(campaign+':pending'),JSON.stringify(damaged));
    assert.match(await page.innerText('#mapStatus'),/остановлено/);
    const brokenMap = JSON.stringify(damaged.map.data);
    await load({[key]:brokenMap});
    assert.equal(await get(key),brokenMap);
    assert.match(await page.innerText('#mapStatus'),/остановлено/);
    doc.id = 'other';
    await load({[campaign]:fixture,[campaign+':backup']:JSON.stringify(doc)});
    assert.equal(await get(key),null);
    await load({[key]:'{'});
    await page.reload();
    assert.equal(await get(key),'{');
    await load({[campaign]:fixture});
    await page.evaluate(k=>{localStorage.setItem(k,'other');saveMapState()},key);
    assert.equal(await get(key),'other');
    await load({});
    await page.evaluate(()=>{
        window.mapCalls = 0;
        const serialize = serializeMapState;
        serializeMapState = () => { window.mapCalls++; return serialize(); };
        Math.random = () => 0.2;
    });
    await page.click('[data-tab=treasure]');
    await page.selectOption('#treasureKind','human');
    await page.click('#treasureButton');
    assert.doesNotMatch(await page.innerText('#treasureOutput'),/ошибка|undefined|not defined/i);
    await page.click('[data-tab=path]');
    await page.selectOption('#pathTask','nav');
    await page.click('#navWithin');
    assert.match(await page.innerText('#navResult'),/км/);
    assert.equal(await get(campaign),null);
    assert.equal(await page.evaluate(()=>window.mapCalls),0);
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','manual');
    await page.fill('#encArticle','Гоблин');
    await page.click('#encDetails summary');
    await page.selectOption('#encDetectMode','check');
    await page.fill('#encDetectHiding','10');
    await page.fill('#encDetectSearching','5');
    await page.check('#encDetectBoth');
    await page.click('#encGenerate');
    assert.match(await page.innerText("#encOutput"),/Отряд обнаруживает противника[\s\S]*Противник обнаруживает отряд/);
    if(!await page.locator('#encDetectMode').isVisible())await page.click('#encDetails summary');
    await page.selectOption('#encDetectMode','none');
    await page.check('#encLairContext');
    await page.click('#encGenerate');
    const inside = await page.innerText("#encOutput");
    for (const row of ["48 × Гоблины","12 × Гоблины","15 × Багбиры","1 × Гоблинский король"]) assert.ok(inside.includes(row),inside);
    await page.click('[data-act=lair-prepare]');
    assert.match(await page.innerText('#lairOutput'),/48 × Гоблины[\s\S]*12 × Гоблины[\s\S]*15 × Багбиры/);
    await page.click('[data-tab=encounter]');
    await page.uncheck('#encLairContext');
    await page.click('#encGenerate');
    assert.match(await page.innerText('#encOutput'),/10 × Гоблины/);
    await page.click('[data-act=treasure-prepare]');
    assert.match(await page.innerText('#encOutput'),/20 бронзовых/);
    assert.doesNotMatch(await page.innerText('#encOutput'),/Стража главного входа/);
    await page.click('[data-act=lair-prepare]');
    assert.match(await page.innerText('#lairOutput'),/48 × Гоблины[\s\S]*12 × Гоблины[\s\S]*15 × Багбиры/);
    const dice = async faces=>page.evaluate(faces=>{
        Math.random = () => ((faces.shift() || 2)-0.5)/6;
    },faces);
    await page.click('[data-tab=treasure]');
    async function treasure(kind,faces) {
        await page.selectOption('#treasureKind',kind);
        await dice(faces);
        await page.click('#treasureButton');
        assert.equal(await page.locator('#treasureOutput [role=alert]').count(),0,await page.innerText('#treasureOutput'));
        return page.innerText('#treasureOutput');
    }
    const silver = await treasure('cache',[5,4,1,1]);
    assert.match(silver,/600 серебряных/);
    assert.doesNotMatch(silver,/\b6 серебряных/);
    assert.match(await treasure('cache',[1,6,5,6,5,3,4,6]),/Бирюза/);
    await treasure('book',[3,4]);
    await page.click('[data-act=verify]');
    assert.equal(await page.locator('[data-act=verify]').count(),0);
    for(const kind of ['document','map','artifact','material','naga','djinn','hoard','sale','sword','armor','gems']) await treasure(kind,[]);
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','town');
    await page.selectOption('#district','2');
    await page.selectOption('#townTime','night');
    await page.check('#townKnown');
    for(const choice of ['Сторожа','Преступники']) {
        await dice([2,3,1]);
        await page.click('#encGenerate');
        await page.getByRole('button',{name:choice,exact:true}).click();
        assert.match(await page.innerText('#encOutput'),choice==='Сторожа' ? /Сторожа/ : /Наёмный убийца/);
    }
    await page.selectOption('#encMode','outskirts');
    await page.uncheck('#townKnown');
    await dice([1,6,3,4,3,4,5,6]);
    await page.click('#encGenerate');
    assert.match(await page.innerText('#encOutput'),/Работники × 11/);
    await page.click('[data-tab=path]');
    const path=key=>page.selectOption('#pathTask',key);
    const field=(key,name)=>page.locator('[data-task="'+key+'"] [name="'+name+'"]');
    async function run(key,faces){
        await dice(faces);
        await page.click('[data-task="'+key+'"] button[type=submit]');
        return page.innerText('#'+key+'Result');
    }
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','daily');
    await page.selectOption('#encTerrain','changing');
    await dice([1,1]);
    await page.click('#encGenerate');
    assert.match(await page.innerText('#encOutput'),/Утро/);
    await page.selectOption('#encPendingTerrain','open');
    await page.click('[data-act=pending-continue]');
    assert.match(await page.innerText('#encOutput'),/Утро.*Встречи нет/);
    await page.selectOption('#encMode','manual');
    assert.match(await page.innerText('#encOutput'),/20 бронзовых/);
    await page.selectOption('#encMode','daily');
    await page.selectOption('#encTerrain','open');
    await page.selectOption('#preparedMode','text');
    await page.fill('#preparedText','Следы волков');
    await dice([2,6]);
    await page.click('#encGenerate');
    assert.match(await page.innerText('#encOutput'),/Следы волков/);
    await page.click('[data-tab=path]');
    await path('weather');
    await field('weather','days').fill('2');
    await field('weather','start').selectOption('Облачно');
    assert.match(await run('weather',[6,5]),/Небо затягивается[\s\S]*Сильный дождь/);
    await path('supplies');
    await field('supplies','food').check();
    assert.match(await run('supplies',[3,3,4,2,3,2,6]),/Бурдюков воды · 6/);
    await path('sail');
    await field('sail','ship').selectOption('2');
    await field('sail','zone').selectOption('1');
    await field('sail','current').selectOption('1');
    assert.match(await run('sail',[]),/30 км/);
    await path('wind');
    assert.match(await run('wind',[2,6,6]),/Шквал/);
    await path('storm');
    await field('storm','count').fill('2');
    assert.match(await run('storm',[1,1,6]),/Скалы[\s\S]*разбито[\s\S]*спасены/);
    await path('crossing');
    assert.match(await run('crossing',[]),/Брод открыт/);
    await path('travel');
    await page.selectOption('#trMethod','horse');
    await page.fill('#trHours','6');
    await page.click('#trButton');
    assert.match(await page.innerText('#trResult'),/20 км/);
    await page.click('[data-tab=roll]');
    await page.click('#rollBattle');
    await page.selectOption('#battlePen','building');
    await page.click('#battleCanvas');
    await page.click('#battleRoll');
    assert.match(await page.innerText('#battleMarks'),/1/);
    const [png] = await Promise.all([page.waitForEvent('download'),page.click('#battlePng')]);
    assert.equal(fs.readFileSync(await png.path()).readUInt32BE(16),4000);
    await page.click('#battleClose');
    await page.click('[data-tab=map]');
    await page.click('#hexCanvas');
    await page.click('#mapBattle');
    await page.click('#battleClose');
    await page.selectOption('#objectType','bridge');
    await page.click('#addObjectButton');
    await page.fill('#objNumber','42');
    await page.locator('#objNumber').blur();
    for(const id of ['toolTrail','toolRiver']){
        await page.selectOption('#riverSize','riverLarge');
        await page.click('#'+id);
        const box=await page.locator('#hexCanvas').boundingBox();
        await page.mouse.move(box.x+80,box.y+80);
        await page.mouse.down();
        await page.mouse.move(box.x+180,box.y+130,{steps:10});
        await page.mouse.up();
    }
    const [area]=await Promise.all([page.waitForEvent('download'),page.click('#exportJson')]);
    const drawn=JSON.parse(fs.readFileSync(await area.path(),'utf8'));
    assert.ok(drawn.hexes.some(h=>h.objects.some(o=>o.kind==='bridge' && o.poi===42)));
    assert.deepEqual(drawn.features.slice(-2).map(f=>f.type),['trail','riverLarge']);
    const [md]=await Promise.all([page.waitForEvent('download'),page.click('#exportMd')]);
    const markdown = fs.readFileSync(await md.path(),'utf8');
    for(const label of ['Мост №42','Крупная река','Тропа','Dragons at Dawn']) assert.ok(markdown.includes(label),label);
    await page.setInputFiles('#importJson',await area.path());
    await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
    await page.reload();
    await page.click('[data-tab=map]');
    const loaded=JSON.parse(await get(key));
    assert.deepEqual(loaded.features,drawn.features);
    assert.ok(loaded.hexes.some(h=>h.objects.some(o=>o.kind==='bridge' && o.poi===42)));
    for(const width of [360,1440]){
        await page.setViewportSize({width,height:820});
        await page.click('#themeToggle');
        for(const tab of ['map','roll','encounter','path','treasure','lair']){
            await page.click('[data-tab='+tab+']');
            if(tab==='path')await path('sail');
            const excess=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
            assert.ok(excess<=1,tab+' '+width+'px excess '+excess);
        }
    }
    await page.click('[data-tab=encounter]');
    await page.selectOption('#encMode','manual');
    if(!await page.locator('#encDetectMode').isVisible())await page.click('#encDetails summary');
    await page.selectOption('#encDetectMode','none');
    await page.locator('#encArticle').fill('');
    await page.locator('#encArticle').pressSequentially('Вирм');
    await page.click('#encGenerate');
    assert.doesNotMatch(await page.innerText('#encOutput'),/не найдена/);
    const articles=await page.locator('#encCreatureList option').evaluateAll(nodes=>nodes.map(el=>el.value));
    await page.evaluate(()=>{
        let n=142;
        Math.random=()=>((n=16807*n%2147483647)/2147483647);
    });
    for(const article of articles){
        await page.fill('#encArticle',article);
        await page.click('#encGenerate');
        const result=await page.innerText('#encOutput');
        assert.equal(await page.locator('#encOutput [role=alert]').count(),0,article+' '+result);
        assert.doesNotMatch(result,/undefined|NaN|\[object Object\]/,article);
    }
    console.log('Вариантов в поле статьи · '+articles.length);
    // Аудит XVIII. От формы до результата и открытия уже известного логова.
    const output = ()=>page.innerText('#encOutput');
    async function generate(name,total,faces) {
        await page.fill('#encArticle',name);
        await page.fill('#encTotal',total ? String(total) : '');
        await dice(faces);
        await page.click('#encGenerate');
        assert.equal(await page.locator('#encOutput [role=alert]').count(),0,await output());
        return output();
    }
    await generate('Гоблин',10,[]);
    await page.click('[data-act=treasure-prepare]');
    const edit = async (count,activity)=>{
        await page.locator('#encOutput summary').filter({hasText:'Исправления'}).click();
        await page.fill('#encCorrectTotal',count);
        await page.selectOption('#encCorrectActivity',activity);
        await page.click('[data-act=correct-apply]');
    };
    await edit('','ambush');
    assert.match(await output(),/Засада[\s\S]*20 бронзовых/);
    await edit('15','foraging');
    assert.match(await output(),/15[\s\S]*Добывает припасы/);
    await edit('100001','ambush');
    assert.equal(await page.locator('#encOutput [role=alert]').count(),1);
    assert.match(await output(),/15[\s\S]*Добывает припасы/);
    assert.match(await generate('Дварф',15,[6,6,6]),/14 × Дварфы/);
    assert.match(await generate('Тролль',10,[]),/10 × Рядовые тролли/);
    await generate('Тролль',15,[]);
    await page.click('[data-act=pending-continue]');
    assert.match(await output(),/Тролль × 15/);
    assert.match(await generate('Крестьяне',null,[3,3]),/30 × Крестьяне/);
    assert.match(await generate('Мирные жители',null,[3,3]),/Груз[\s\S]*200 золотых/);
    assert.match(await generate('Джинн',1,[6,6]),/Заточён в сосуде/);
    assert.match(await generate('Трау',3,[6,6]),/детёныш.*9/);
    await page.check('#encGraveyard');
    assert.match(await generate('Призрак',4,[]),/Призрак × 4/);
    await page.uncheck('#encGraveyard');
    await page.check('#encLairContext');
    assert.match(await generate('Ифрит',null,[6,6,5]),/45[\s\S]*200/);
    await page.click('[data-act=lair-prepare]');
    assert.match(await page.innerText('#lairOutput'),/200[\s\S]*×5/);
    await page.click('[data-tab=encounter]');
    assert.match(await generate('Кентавр',null,[]),/Кентавры-женщины[\s\S]*Роща гамадриад/);
    await page.uncheck('#encLairContext');
    await page.check('#encRollReaction');
    await page.check('#encHumanWoman');
    assert.match(await generate('Кентавр',3,[]),/Пропускают путников/);
    await page.uncheck('#encRollReaction');
    await page.check('#encRollSurprise');
    assert.match(await generate('Тигр',1,[1,1,3,5]),/порог 3/);
    await page.uncheck('#encRollSurprise');
    await page.fill('#encTotal','');
    await page.selectOption('#encTime','day');
    await page.selectOption('#encMode','additional');
    async function wild(terrain,faces) {
        await page.selectOption('#encTerrain',terrain);
        await dice(faces);
        await page.click('#encGenerate');
        return output();
    }
    assert.match(await wild('mountains',[3,3,1,3,4,6,2,2]),/Грифон × 6[\s\S]*рудник/);
    assert.match(await wild('mountains',[2,2,1,4,4,5]),/Рух × 2[\s\S]*Яиц в кладке · 3/);
    await page.click('[data-act=lair-prepare]');
    assert.equal(await page.locator('#lairOutput').getByText(/1 × Яйцо руха/).count(),3);
    await page.click('[data-tab=encounter]');
    assert.match(await wild('mountains',[2,2,1,5,6]),/Оперившиеся птенцы/);
    await page.fill('[data-decision-id=chicks]','2');
    await page.click('[data-act=pending-continue]');
    assert.match(await output(),/Рух × 4/);
    assert.match(await wild('jungle',[1,1]),/без уточнения места/);
    await wild('jungle',[3,3]);
    await page.selectOption('#encPendingWater','none');
    await page.click('[data-act=pending-continue]');
    assert.match(await output(),/Питон/);
    await page.click('[data-tab=treasure]');
    assert.match(await treasure('cache',[6,5,1,1,1,1]),/Вместе с вложенными тайниками[\s\S]*60 бронзовых[\s\S]*одного носильщика\s*1/);
    await page.selectOption('#treasureKind','sale');
    await page.fill('#tAppraisal','200');
    await page.fill('#market','0.29');
    await page.click('#treasureButton');
    assert.match(await page.innerText('#treasureOutput'),/Выручка\s*29 бронзовых/);
    await page.click('[data-tab=path]');
    await path('weather');
    await field('weather','season').selectOption('winter');
    await field('weather','start').selectOption('Дождливо');
    await field('weather','days').fill('3');
    await run('weather',[3,3,2]);
    await path('travel');
    await page.selectOption('#trMethod','foot');
    await page.fill('#trHours','12');
    await page.selectOption('#trTerrain','mountains');
    await page.selectOption('#forecastDay','3');
    assert.equal(await page.inputValue('#trSnow'),'pass');
    await page.click('#trButton');
    assert.match(await page.innerText('#trResult'),/5 км/);
    await page.selectOption('#forecastDay','1');
    assert.equal(await page.inputValue('#trSnow'),'');
    assert.ok(await page.locator('#snowHint').isVisible());
    await page.selectOption('#forecastDay','3');
    await page.check('#trMountainPass');
    await page.click('#trButton');
    assert.match(await page.innerText('#trResult'),/Перевалы закрыты/);

    const readonly=await page.context().newPage();
    readonly.on('pageerror',err=>errors.push(err));
    await readonly.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Недоступно')}}));
    await readonly.goto(url);
    await readonly.click('#tabMapBtn');
    assert.match(await readonly.innerText('#mapStatus'),/остановлено/);
    const [emergency]=await Promise.all([readonly.waitForEvent('download'),readonly.click('#exportJson')]);
    assert.equal(JSON.parse(fs.readFileSync(await emergency.path())).hexes.length,25);
    await readonly.close();
    await testUxOptimization(page);
    assert.deepEqual(errors,[]);
}
async function testUxOptimization(page) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // Ширина канваса карты после перехода на вкладку.
    await page.click('[data-tab=map]');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const widths = await page.evaluate(() => {
        const c = document.getElementById('hexCanvas').getBoundingClientRect();
        const b = document.querySelector('.canvas-container').getBoundingClientRect();
        return { canvas: c.width, box: b.width };
    });
    assert.ok(Math.abs(widths.canvas - widths.box) < 2, JSON.stringify(widths));
    // Цель записи в результате и выбор объекта с карты.
    await page.click('[data-tab=path]');
    await page.selectOption('#pathTask', 'nav');
    await page.click('#navWithin');
    const tools = page.locator('#navResult + .psiu-actions');
    assert.match(await tools.innerText(), /не выбрана/);
    await tools.locator('[data-copy-pick]').click();
    assert.equal(await page.evaluate(() => document.querySelector('.tab-btn.active').dataset.tab), 'map');
    assert.ok(await page.locator('#copyPickBanner').isVisible());
    assert.match(await page.evaluate(() => document.activeElement.className), /canvas-container/);
    await page.evaluate(() => selectHex(hexes[Math.floor(hexes.length / 2)]));
    await page.click('#addObjectButton');
    assert.equal(await page.evaluate(() => document.querySelector('.tab-btn.active').dataset.tab), 'path');
    assert.match(await tools.innerText(), /Гекс \d{4}/);
    assert.match(await tools.innerText(), /Мост/);
    assert.equal(await tools.locator('[data-copy-append]').isDisabled(), false);
    // Клавиатурный выбор гекса.
    await page.click('[data-tab=map]');
    await page.evaluate(() => selectHex(hexes[Math.floor(hexes.length / 2)]));
    const beforeKey = await page.evaluate(() => selectedHex.num);
    await page.focus('.canvas-container');
    await page.keyboard.press('ArrowDown');
    const afterKey = await page.evaluate(() => selectedHex.num);
    assert.ok(afterKey && afterKey !== beforeKey, `${beforeKey} -> ${afterKey}`);
    // «Сокровища»: значения формы переживают смену процедуры, а смена поля
    // сбрасывает устаревший результат.
    await page.click('[data-tab=treasure]');
    await page.selectOption('#treasureKind', 'hoard');
    await page.fill('#tHoardAge', '5');
    await page.locator('[data-hoard-interest=magic]').check();
    await page.click('#treasureButton');
    await page.selectOption('#treasureKind', 'djinn');
    assert.equal(await page.evaluate(() => hasSessionResults()), true);
    await page.selectOption('#treasureKind', 'hoard');
    assert.equal(await page.inputValue('#tHoardAge'), '5');
    assert.equal(await page.locator('[data-hoard-interest=magic]').isChecked(), true);
    await page.fill('#tHoardAge', '6');
    assert.ok(!/Клад · вирма/.test(await page.innerText('#treasureOutput')));
    // «Путь»: Enter в поле формы запускает расчёт.
    await page.click('[data-tab=path]');
    await page.selectOption('#pathTask', 'travel');
    await page.focus('#trDistance');
    await page.keyboard.press('Enter');
    assert.match(await page.innerText('#trResult'), /Переход рассчитан/);
}

(async()=>{
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium', args:['--no-sandbox']});
    try { const context = await browser.newContext(); await test(await context.newPage()); console.log('UI OK'); }
    finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
