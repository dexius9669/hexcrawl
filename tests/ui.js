const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = require('node:url').pathToFileURL(require('node:path').resolve(__dirname, '../DaD_Hexcrawl.html')).href;
const fixture = fs.readFileSync(__dirname+'/rules316/fixtures/campaign-ii6b.json','utf8');
const campaign = 'psiu316CampaignV1';
const key = 'psiu:map:XVIII';

async function test(page) {
    const errors = [];
    page.on('pageerror', e => { errors.push(e); console.error(e); });
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(3000);
    await page.goto(url);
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
    assert.ok(!exported.entities && !exported.map);
    await page.setInputFiles('#importJson',file);
    await page.waitForFunction(()=>document.querySelector('#placementNote').textContent.includes('JSON'));
    await page.reload();
    const saved = await page.evaluate(()=>JSON.parse(JSON.stringify(serializeMapState())));
    assert.deepEqual(saved, exported);
    assert.equal(saved.hexes[0].objects[0].note,'Следы');
    assert.equal(await get(campaign),fixture);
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
    await page.click('[data-tab=encounter]');
    await page.click('#encNavTools summary');
    await page.click('#navWithin');
    assert.match(await page.innerText('#navResult'),/км/);
    assert.equal(await get(campaign),null);
    assert.equal(await page.evaluate(()=>window.mapCalls),0);
    await page.selectOption('#encMode','manual');
    await page.fill('#encArticle','Гоблин');
    await page.click('#encDetails summary');
    await page.selectOption('#encDetectMode','check');
    await page.fill('#encDetectHiding','10');
    await page.fill('#encDetectSearching','5');
    await page.check('#encDetectBoth');
    await page.click('#encGenerate');
    assert.match(await page.innerText("#encOutput"),/Отряд обнаруживает противника[\s\S]*Противник обнаруживает отряд/);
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
    assert.deepEqual(errors,[]);
}
(async()=>{
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium', args:['--no-sandbox']});
    try { await test(await browser.newPage()); console.log('UI OK'); }
    finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
