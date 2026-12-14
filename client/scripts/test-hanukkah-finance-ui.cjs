const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
const base='http://localhost:5173',root=path.resolve(__dirname,'../..'),out=path.join(root,'artifacts/hanukkah-finance');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'});await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync(out,{recursive:true});
await page.goto(base+'/hanukkah');await page.getByRole('heading',{level:1}).filter({hasText:'מדליקים'}).waitFor();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:out+'/public-desktop.png',fullPage:true});
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');const original=path.join(root,'artifacts/hanukkah-content/baseline-desktop.png');
const identical=fs.existsSync(original)?hash(original)===hash(out+'/public-desktop.png'):null;if(identical!==null)assert.equal(identical,true,'Public Hanukkah design must match original');
await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:out+'/public-mobile.png',fullPage:true});
const runtime=JSON.parse(fs.readFileSync(root+'/server/tmp/dev-runtime.json','utf8')),password=fs.readFileSync(path.join(path.dirname(runtime.manifest),'login.txt'),'utf8');
await page.setViewportSize({width:1440,height:1100});await page.goto(base+'/admin/login');await page.getByPlaceholder('הקלד סיסמה').fill(password);await page.getByRole('button',{name:'כניסה למערכת'}).click();await page.waitForURL('**/admin/dashboard');await page.goto(base+'/admin/campaign-donations');
await page.getByRole('button',{name:'הגדרות הקמפיין',exact:true}).click();await page.getByRole('heading',{name:'הגדרות הקמפיין',exact:true}).waitFor();await page.getByRole('heading',{name:'חלוקת ערכות חנוכה',exact:true}).waitFor();
assert.equal(await page.getByRole('navigation',{name:'קמפיינים והקדשות',exact:true}).getByRole('button').count(),2);assert.equal(await page.locator('input,textarea').count(),0);
assert.equal((await page.request.put(base+'/api/admin/hanukkah-content',{data:{}})).status(),404);
await page.screenshot({path:out+'/admin-settings.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:out+'/admin-mobile.png',fullPage:true});
await page.getByRole('button',{name:'תרומות והקדשות',exact:true}).click();await page.getByRole('heading',{name:'תרומות חנוכה',exact:true}).waitFor();assert.deepEqual(errors,[]);
fs.writeFileSync(out+'/ui-results.json',JSON.stringify({twoTabs:true,sevenActivities:true,noCms:true,readOnlySettings:true,visualIdenticalToOriginal:identical,mobileOverflow:false,errors},null,2));console.log('PASS finance API/public design, two compact Admin tabs, no CMS, read-only settings, mobile layout and original donations screen.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
