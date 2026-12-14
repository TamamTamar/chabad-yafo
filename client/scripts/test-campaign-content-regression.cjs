const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('assert/strict'),fs=require('fs');const base='http://localhost:5173';const out=require('path').resolve(__dirname,'../../artifacts/hanukkah-finance');
fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'});const writes=[],external=[];
await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==base){external.push(u.hostname);return route.abort();}if(u.pathname.startsWith('/api/')&&req.method()!=='GET'){writes.push(u.pathname);return route.abort();}return route.continue();});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const results=[];
for(const slug of ['purim','taanit','machatzit-hashekel','kaparot','yizkor']){
await page.goto(base+'/'+slug);await page.locator('h1').waitFor();await page.evaluate(()=>document.fonts.ready);
const calculator=page.locator('#calculator-section');let calc=false;
if(await calculator.count()){
const input=calculator.locator('input[type=number]');await input.fill('3');await input.dispatchEvent('change');await calculator.getByRole('button',{name:'עדכן סכום זה בטופס התרומה',exact:true}).click();
assert.ok(Number(await page.locator('#donation-form-section input[name=amount]').inputValue())>0);calc=true;
}
const form=page.locator('#donation-form-section');
if(slug==='yizkor'){
await page.getByRole('button',{name:'לתשלום דמי יזכור',exact:true}).click();await page.locator('input[placeholder="0"]').fill('237');await page.getByRole('button',{name:'המשך לתשלום',exact:true}).waitFor();await page.getByRole('button',{name:'ביטול',exact:true}).click();
}else if(await form.count()){
if(!calc)await form.locator('input[name=amount]').fill('180');
for(const [name,value] of Object.entries({firstName:'ישראל',lastName:'ישראלי',phone:'0500000000',email:'regression@example.invalid'}))await form.locator(`[name="${name}"]`).fill(value);
await form.getByRole('button',{name:'אני רוצה לתרום',exact:true}).click();await page.getByRole('button',{name:'בצע תשלום',exact:true}).waitFor();
// Opening the frame is allowed; the provider is blocked and the payment button is never clicked.
await page.getByRole('button',{name:'חזרה',exact:true}).click();await page.getByRole('button',{name:'ביטול',exact:true}).click();
}else{
const amounts=page.getByRole('region',{name:'בחירת סכום לתרומה'});const preset=amounts.getByRole('button').first();await preset.click();await page.getByRole('button',{name:'המשך לתשלום',exact:true}).waitFor();await page.getByRole('button',{name:'ביטול',exact:true}).click();
await amounts.getByRole('button',{name:'סכום אחר',exact:true}).click();await page.locator('input[placeholder="0"]').fill('237');await page.getByRole('button',{name:'ביטול',exact:true}).click();
}
await page.screenshot({path:out+'/regression-'+slug+'.png',fullPage:true});results.push({slug,form:true,calculator:calc});
}
await page.goto(base+'/hanukkah');await page.locator('h1').waitFor();
const products=page.locator('article').filter({has:page.locator('h3')});assert.equal(await products.count(),7);
for(let i=0;i<7;i++){
await products.nth(i).locator('h3 button').click();const dialog=page.locator('dialog[open]');await dialog.waitFor();
if(await dialog.getByLabel('כמות לבחירתכם',{exact:true}).count()){
await dialog.getByLabel('כמות לבחירתכם',{exact:true}).fill('3');assert.match(await dialog.innerText(),/300/);
}else{
const options=dialog.locator('input[type=radio]');await options.first().check();
if(await dialog.getByLabel('מוקד ההדלקה',{exact:true}).count())await dialog.getByLabel('מוקד ההדלקה',{exact:true}).selectOption('נמל יפו');
}
await dialog.getByRole('button',{name:'המשך לפרטי ההקדשה',exact:true}).click();await dialog.getByRole('heading',{name:'פרטי התורם וההקדשה',exact:true}).waitFor();await dialog.getByRole('button',{name:'סגירת בחירת התרומה',exact:true}).click();
}
results.push({slug:'hanukkah',activities:7,unitCalculator:true});
// Delay, fail and retry the real public loader with no bundled content fallback.
let resolveDelay;await page.route('**/api/campaigns/hanukkah/settings',async route=>{await new Promise(r=>resolveDelay=r);await route.fulfill({status:500,json:{message:'test failure'}});});
await page.goto(base+'/hanukkah');await page.getByRole('status').filter({hasText:'טוען את קמפיין חנוכה'}).waitFor();await page.screenshot({path:out+'/loading.png',fullPage:true});resolveDelay();await page.getByRole('alert').filter({hasText:'טעינת אפשרויות התרומה לחנוכה נכשלה'}).waitFor();await page.screenshot({path:out+'/error.png',fullPage:true});await page.unroute('**/api/campaigns/hanukkah/settings');await page.getByRole('button',{name:'ניסיון טעינה מחדש',exact:true}).click();await page.locator('h1').filter({hasText:'מדליקים'}).waitFor();
assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/regression-results.json',JSON.stringify({results,errors,writes,externalBlocked:[...new Set(external)],loadingErrorRetry:true},null,2));console.log('PASS regression',JSON.stringify(results),'No payment writes; external providers blocked; loading/error/retry pass.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
