// Local browser check: APIs mocked, external requests blocked, no payment submissions.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');const fs=require('fs');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{fs.mkdirSync('artifacts/hanukkah-map',{recursive:true});for(const width of [320,390,768,1440]){const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://127.0.0.1:5199')return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{enabled:false}});return r.continue();});await page.goto('http://127.0.0.1:5199/hanukkah');const map=page.getByRole('group',{name:'מפת מוקדי ההדלקה ביפו'});await map.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(700);assert.equal(await map.getByRole('button').count(),5);assert.deepEqual(await page.locator('span[class*="activityNumber"]').allTextContents(),['01','02','03','04','05','06','07']);assert.equal(await page.locator('[class*="locationCounter"], [class*="sectionEyebrow"]').count(),0);const layout = await map.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const boxes = [...element.querySelectorAll('button')].map(label => label.getBoundingClientRect().toJSON());
    return { height: bounds.height, boxes, bounds: bounds.toJSON() };
});
assert.equal(layout.height, width <= 700 ? 145 : 210);
for (let i = 0; i < layout.boxes.length; i++) {
    const a = layout.boxes[i];
    assert.ok(a.left >= layout.bounds.left && a.right <= layout.bounds.right && a.top >= layout.bounds.top && a.bottom <= layout.bounds.bottom - 19, 'complete marker stays inside map and above attribution');
    for (const b of layout.boxes.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'complete markers never overlap');
}
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);for(let i=0;i<5;i++){const point=map.getByRole('button').nth(i);const before = await point.boundingBox();
await point.locator('span').first().click();assert.equal(await point.getAttribute('aria-pressed'),'true');
await point.locator('span').last().click();
await point.click({position:{x:2,y:2}});
assert.deepEqual(await point.boundingBox(), before, 'selection does not resize or move the marker');
const alignment = await point.evaluate(button => {
    const flame = button.children[0].getBoundingClientRect();
    const label = button.children[1].getBoundingClientRect();
    return { center: Math.abs((flame.left + flame.width / 2) - (label.left + label.width / 2)), gap: button.children[1].offsetTop - button.children[0].offsetTop - button.children[0].offsetHeight };
});
assert.ok(alignment.center < 1, 'flame is centered over caption');
assert.ok(Math.abs(alignment.gap - 4) < 1, 'consistent flame-caption gap');}await page.waitForTimeout(350);await page.locator('section').filter({has:map}).screenshot({path:`artifacts/hanukkah-map/map-${width}.png`});await page.getByRole('button',{name:'הקדישו הדלקה כאן'}).click();await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('list',{name:'שלבי התרומה'}).locator('li').count(),3);assert.ok((await page.getByRole('dialog').innerText()).includes('פארק החורשות'));assert.deepEqual(errors,[]);console.log(`PASS ${width}: five selectable markers, donation dialog, no overflow or runtime errors`);await page.close();}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
