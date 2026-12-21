// Public pages and real admin saves against the owned disposable settings API.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const api=process.env.SAFE_SETTINGS_API,token=process.env.SAFE_SETTINGS_TOKEN;assert.match(api||'',/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(token);
const out=process.env.DAYCARE_SETTINGS_ARTIFACTS||path.join(os.tmpdir(),'daycare-public-settings-ui');
const overview={openingTargetChildren:12,actualRegistrations:0,interestedCount:0,newInquiriesCount:0,readyToRegisterFamiliesCount:0,targetOpeningDate:'ינואר 2027'};
const headers={Origin:'http://localhost:5173',Authorization:'Bearer '+token,'Content-Type':'application/json'};
(async()=>{await fs.mkdir(out,{recursive:true});const b=await chromium.launch({channel:'chrome',headless:true}),context=await b.newContext({reducedMotion:'reduce'});await context.addInitScript(t=>sessionStorage.setItem('local_admin_token',t),token);
let mode='normal',release,publicReads=0,waveOneList=false;const errors=[];
const routeHandler=async r=>{const req=r.request(),u=new URL(req.url());if(!['localhost','127.0.0.1'].includes(u.hostname))return r.abort();if(!u.pathname.startsWith('/api/'))return r.continue();
 if(u.pathname==='/api/daycare/public-settings') {publicReads++;if(mode==='error')return r.fulfill({status:503,json:{success:false}});if(mode==='loading')await new Promise(resolve=>release=resolve);}
 if(['/api/daycare/public-settings','/api/admin/daycare/registration-settings','/api/daycare-registrations'].includes(u.pathname))return r.fulfill({response:await r.fetch({url:api+u.pathname,headers:{...req.headers(),origin:'http://localhost:5173',...(u.pathname.includes('/admin/')?{authorization:'Bearer '+token}:{})}})});
 if(u.pathname==='/api/auth/me')return r.fulfill({json:{user:{role:'admin',label:'בדיקה מבודדת'}}});if(u.pathname==='/api/admin/daycare/overview')return r.fulfill({json:{success:true,data:overview}});if(u.pathname==='/api/admin/daycare/registrations')return r.fulfill({json:{success:true,data:{registrations:waveOneList?[{_id:'111111111111111111111111',parentName:'פנייה חדשה ללא תיק',phone:'0501111111',childName:'תינוק חדש',birthDate:'2026-07-01',openingCycle:'2027-01',status:'רוצה להירשם'},{_id:'222222222222222222222222',parentName:'פנייה עם תיק קיים',phone:'0502222222',childName:'תינוק קיים',openingCycle:'2027-01',status:'רוצה להירשם',onboardingSummary:{id:'case-existing',overallStatus:'inProgress',schoolYear:'2026-2027',progress:{percentage:40}}},{_id:'333333333333333333333333',parentName:'פנייה היסטורית',phone:'0503333333',childName:'ילד קודם',status:'רוצה להירשם'}]:[],enrollments:[],leads:[]}}});return r.fulfill({json:{success:true,data:[]}});
};await context.route('**/*',routeHandler);
const page=await context.newPage(),admin=await context.newPage();for(const p of [page,admin])p.on('pageerror',e=>errors.push(e.message));
const refresh=async()=>{await page.bringToFront();await page.evaluate(()=>window.dispatchEvent(new Event('focus')))};
const waitData=async()=>{await page.locator('main section[aria-busy="false"]').waitFor();await page.evaluate(()=>document.fonts.ready)};
async function openAdmin(){await admin.goto('http://localhost:5173/admin/daycare?tab=registrations');await admin.getByText('פרטי המעון וההרשמה באתר',{exact:true}).click();await admin.getByLabel('מחיר חודשי · ₪',{exact:true}).waitFor();}
async function save(){await admin.bringToFront();await admin.getByRole('button',{name:'שמירת הגדרות',exact:true}).click();await admin.getByText('ההגדרות נשמרו.',{exact:false}).waitFor();await refresh();}
const cases=[];
async function snapshot(name,width,height=1000){await page.setViewportSize({width,height});await page.bringToFront();await page.waitForFunction(expected=>getComputedStyle(document.querySelector('main h1').closest('section').parentElement).maxWidth===expected,width<768?'1120px':width<960?'576px':'1100px');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.evaluate(()=>document.fonts.ready);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await page.getByText('לגדול באהבה, בקצב שלהם',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'פתיחת עוזר דיגיטלי בית חב״ד יפו'}).count(),0);const m=await page.evaluate(()=>({width:innerWidth,gap:document.querySelector('footer').getBoundingClientRect().top-document.querySelector('main').getBoundingClientRect().bottom,hoursFont:document.querySelector('[aria-label="פרטי המעון"] li:nth-child(3) bdi')?getComputedStyle(document.querySelector('[aria-label="פרטי המעון"] li:nth-child(3) bdi')).fontSize:null}));assert.equal(m.gap,0);if(m.hoursFont!==null)assert.ok(parseFloat(m.hoursFont)>=14);assert.equal(await page.locator('[aria-label="פרטי המעון"] li').evaluateAll(es=>es.some(e=>e.scrollWidth>e.clientWidth+1)),false,'no clipping inside information cards');if(width<768){const cards=await page.locator('[aria-label="פרטי המעון"] li').evaluateAll(es=>es.map(e=>({top:e.getBoundingClientRect().top,height:e.getBoundingClientRect().height,text:e.innerText,priceLines:(()=>{const p=e.querySelector('bdi');if(!p)return null;const r=document.createRange();r.selectNodeContents(p);return new Set([...r.getClientRects()].map(x=>x.y)).size})()})));if(cards.length){assert.equal(new Set(cards.map(c=>c.top)).size,1,'mobile cards stay in one row');assert.equal(new Set(cards.map(c=>c.height)).size,1,'mobile cards have equal height');assert.ok(cards.every(c=>!['מחיר','כתובת','שעות פעילות'].includes(c.text.split('\n')[0])));if(cards.length===4)assert.equal(cards[3].priceLines,1,'mobile price stays on one line')}}if(process.env.DAYCARE_SETTINGS_SCREENSHOTS==='true')await page.screenshot({path:path.join(out,`${name}-${width}.png`),fullPage:true});cases.push({state:name,...m})}
try{
 await page.setViewportSize({width:390,height:844});await page.goto('http://localhost:5173/daycare-registration');await waitData();await page.getByText('4,200 ₪',{exact:true}).waitFor();assert.equal(await page.locator('main input').count(),4);assert.equal(await page.getByText('ראשון עד שישי',{exact:true}).count(),0);await page.getByText('07:30–11:45',{exact:true}).waitFor();
 for(const width of [320,375,390,430,768,820,1024,1180,1280,1440,1920])await snapshot('open',width);
 await openAdmin();await admin.getByLabel('מחיר חודשי · ₪',{exact:true}).fill('4300');await save();await page.getByText('4,300 ₪',{exact:true}).waitFor();
 await admin.getByLabel('מחיר חודשי · ₪',{exact:true}).fill('1000000');await admin.getByLabel('גיל מינימלי · חודשים',{exact:true}).fill('6');await admin.getByLabel('גיל מרבי · חודשים',{exact:true}).fill('18');await admin.getByLabel('סטטוס רישיון').selectOption('pending');const address='רחוב הנמל והגנים הארוך במיוחד מספר 123, כניסה צפונית, קומה ראשונה, צפון יפו';await admin.getByLabel('כתובת',{exact:true}).fill(address);await admin.getByLabel('חודש פתיחה צפוי').fill('2027-02');await admin.getByLabel('וואטסאפ ציבורי · פורמט בינלאומי').fill('+972501112233');
 for(const day of ['ראשון','שני','שלישי','רביעי','חמישי']){await admin.getByLabel('תחילת פעילות '+day,{exact:true}).fill('08:00');await admin.getByLabel('סיום פעילות '+day,{exact:true}).fill('15:45')}
 await admin.getByLabel('תחילת פעילות שישי',{exact:true}).fill('08:15');await admin.getByLabel('סיום פעילות שישי',{exact:true}).fill('12:15');await save();await page.getByText('מגיל 6 חודשים עד 18 חודשים',{exact:true}).waitFor();assert.equal(await page.getByText('מעון בעל רישיון',{exact:true}).count(),0);await page.getByText(address,{exact:true}).waitFor();await page.getByText('פברואר 2027',{exact:true}).waitFor();await page.getByText('08:00–15:45',{exact:true}).waitFor();await page.getByText('08:15–12:15',{exact:true}).waitFor();assert.ok((await page.getByRole('link',{name:'לשיחה בוואטסאפ'}).getAttribute('href')).startsWith('https://wa.me/972501112233?'));
 for(const width of [320,390,768,1440])await snapshot('long-content',width);
 await page.getByText('1,000,000 ₪',{exact:true}).waitFor();await admin.getByLabel('מחיר חודשי · ₪',{exact:true}).fill('4300');await save();await page.getByText('4,300 ₪',{exact:true}).waitFor();
 // Same cohort's home-page promotion must use this same public source.
 await page.goto('http://localhost:5173/');const promo=page.getByRole('region',{name:'נפתחת קבוצת תינוקות במעון חב״ד יפו',exact:true});await promo.getByText('מגיל 6 חודשים עד 18 חודשים.',{exact:true}).waitFor();assert.ok((await promo.innerText()).includes(address));assert.equal(await promo.getByText('מעון בעל רישיון',{exact:false}).count(),0);
 await page.goto('http://localhost:5173/daycare-registration');await page.getByText('4,300 ₪',{exact:true}).waitFor();await admin.getByLabel('הצגת המחיר באתר').uncheck();await save();await page.getByRole('list',{name:'פרטי המעון'}).locator('li').nth(2).waitFor();await page.waitForFunction(()=>document.querySelector('[aria-label="פרטי המעון"]').children.length===3);assert.equal(await page.getByText('4,300 ₪',{exact:true}).count(),0);
 for(const width of [390,768,1440])await snapshot('hidden-price',width);
 await admin.getByLabel('ההרשמה פתוחה לפניות חדשות').uncheck();await admin.getByRole('button',{name:'שמירת הגדרות',exact:true}).click();await admin.getByRole('button',{name:'סגירת הרשמה ושמירה'}).click();await admin.getByText('ההגדרות נשמרו.',{exact:false}).waitFor();await refresh();await page.getByRole('heading',{name:'ההרשמה סגורה כרגע לפניות חדשות'}).waitFor();assert.equal(await page.locator('main form').count(),0);await page.getByRole('link',{name:'לשיחה בוואטסאפ'}).waitFor();for(const width of [390,768,1440])await snapshot('closed',width);
 await admin.getByLabel('ההרשמה פתוחה לפניות חדשות').check();await save();await page.locator('main form').waitFor();
 // Restore approved values through the editor before final screenshots.
 await admin.getByLabel('מחיר חודשי · ₪',{exact:true}).fill('4200');await admin.getByLabel('הצגת המחיר באתר').check();await admin.getByLabel('גיל מינימלי · חודשים',{exact:true}).fill('3');await admin.getByLabel('גיל מרבי · חודשים',{exact:true}).fill('12');await admin.getByLabel('סטטוס רישיון').selectOption('licensed');await admin.getByLabel('כתובת',{exact:true}).fill('רחוב יוסי בן יוסי 1, צפון יפו');await admin.getByLabel('חודש פתיחה צפוי').fill('2027-01');await admin.getByLabel('וואטסאפ ציבורי · פורמט בינלאומי').fill('+972537700339');for(const day of ['ראשון','שני','שלישי','רביעי','חמישי']){await admin.getByLabel('תחילת פעילות '+day,{exact:true}).fill('07:30');await admin.getByLabel('סיום פעילות '+day,{exact:true}).fill('16:00')}await admin.getByLabel('תחילת פעילות שישי',{exact:true}).fill('07:30');await admin.getByLabel('סיום פעילות שישי',{exact:true}).fill('11:45');await save();await page.getByText('4,200 ₪',{exact:true}).waitFor();
 // Capture closed and hidden-price states with the approved default content as well.
 await admin.getByLabel('ההרשמה פתוחה לפניות חדשות').uncheck();await admin.getByRole('button',{name:'שמירת הגדרות',exact:true}).click();await admin.getByRole('button',{name:'סגירת הרשמה ושמירה'}).click();await admin.getByText('ההגדרות נשמרו.',{exact:false}).waitFor();await refresh();await page.getByRole('heading',{name:'ההרשמה סגורה כרגע לפניות חדשות'}).waitFor();for(const width of [390,768,1440])await snapshot('closed-default',width);
 await admin.getByLabel('ההרשמה פתוחה לפניות חדשות').check();await save();await page.locator('main form').waitFor();await admin.getByLabel('הצגת המחיר באתר').uncheck();await save();await page.waitForFunction(()=>document.querySelector('[aria-label="פרטי המעון"]').children.length===3);for(const width of [390,768,1440])await snapshot('hidden-price-default',width);await admin.getByLabel('הצגת המחיר באתר').check();await save();await page.getByText('4,200 ₪',{exact:true}).waitFor();
 // Validate and submit the unchanged four-field form against the actual test API.
 await page.getByRole('button',{name:'שליחת פרטים להרשמה'}).click();assert.equal(await page.locator('main input[aria-invalid="true"]').count(),4);await page.locator('#parentName').fill('הורה ציבורי בדיקה');await page.locator('#phone').fill('0501234567');await page.locator('#childName').fill('תינוק ציבורי בדיקה');await page.locator('#birthDate').fill('2026-07-01');await page.getByRole('button',{name:'שליחת פרטים להרשמה'}).click();await page.waitForFunction(()=>document.querySelector('#parentName').value==='');
 await page.goto('http://localhost:5173/daycare-registration');await waitData();for(const width of [390,768,1440])await snapshot('open',width);
 // A stale open page must handle an authoritative closure response during submit.
 let latest=(await(await fetch(api+'/api/admin/daycare/registration-settings',{headers})).json()).data.settings;await fetch(api+'/api/admin/daycare/registration-settings',{method:'PATCH',headers,body:JSON.stringify({revision:latest.revision,changes:{registrationOpen:false}})});await page.locator('#parentName').fill('הורה בדיקה בעת סגירה');await page.locator('#phone').fill('0501234567');await page.locator('#childName').fill('תינוק בדיקה בעת סגירה');await page.locator('#birthDate').fill('2026-07-01');const denied=page.waitForResponse(r=>r.url().includes('/api/daycare-registrations')&&r.request().method()==='POST');await page.getByRole('button',{name:'שליחת פרטים להרשמה'}).click();assert.equal((await denied).status(),403);await page.getByRole('heading',{name:'ההרשמה סגורה כרגע לפניות חדשות'}).waitFor();latest=(await(await fetch(api+'/api/admin/daycare/registration-settings',{headers})).json()).data.settings;await fetch(api+'/api/admin/daycare/registration-settings',{method:'PATCH',headers,body:JSON.stringify({revision:latest.revision,changes:{registrationOpen:true}})});await refresh();await page.locator('main form').waitFor();
 const safari = await webkit.launch({headless:true});
 try {
  const sc = await safari.newContext({isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await sc.route('**/*',routeHandler);
  const sp = await sc.newPage();
  const date = sp.locator('#birthDate');
  for (const width of [320, 375, 390, 414, 430, 768, 1440]) {
   await sp.setViewportSize({width,height:1000});
   await sp.goto('http://localhost:5173/daycare-registration');
   await sp.getByText('4,200 ₪',{exact:true}).waitFor();
   await sp.getByText('07:30–11:45',{exact:true}).waitFor();
   await sp.evaluate(()=>document.fonts.ready);
   const checkFields = async (state) => {
    const layout = await sp.locator('main form').evaluate(form => {
     const bounds = form.getBoundingClientRect();
     const fields = [...form.querySelectorAll('input')].map(input => {
      const rect = input.getBoundingClientRect();
      const column = input.parentElement.getBoundingClientRect();
      return {width:rect.width, height:rect.height, fillsColumn:
       Math.abs(rect.left-column.left)<1 && Math.abs(rect.right-column.right)<1,
       withinForm:rect.left>=bounds.left-1 && rect.right<=bounds.right+1};
     });
     return {fields, overflow:document.documentElement.scrollWidth>innerWidth};
    });
    const label = `WebKit ${width}px ${state}`;
    assert.equal(layout.overflow,false,label);
    assert.equal(layout.fields.length,4,label);
    assert.ok(layout.fields.every(f=>f.fillsColumn && f.withinForm &&
     Math.abs(f.width-layout.fields[0].width)<1 && f.height===layout.fields[0].height),label);
   };
   await checkFields('empty');
   if (width===375) {
    await sp.getByRole('button',{name:'שליחת פרטים להרשמה'}).click();
    assert.equal(await date.getAttribute('aria-invalid'),'true');
    await checkFields('invalid');
   }
   await date.focus();
   await checkFields('focused');
   await date.fill('2026-07-01');
   assert.equal(await date.inputValue(),'2026-07-01');
   await checkFields('filled');
   if(process.env.DAYCARE_SETTINGS_SCREENSHOTS==='true')await sp.screenshot({path:path.join(out,`webkit-open-${width}.png`),fullPage:true});
  }
  console.log('PASS WebKit: four equal fields within form bounds at 320–430px, tablet and desktop; empty, invalid, focused and filled date.');
  await sc.close();
 } finally { await safari.close(); }
 // Wave one hides only new infant creation; existing links and historical creation stay usable.
 if(process.env.DAYCARE_WAVE1_TEST==='true'){
  waveOneList=true;
  for(const width of [390,1440]){
   await admin.setViewportSize({width,height:1000});await admin.goto('http://localhost:5173/admin/daycare?tab=registrations');await admin.getByText('פנייה חדשה ללא תיק',{exact:true}).filter({visible:true}).first().waitFor();
   assert.equal(await admin.getByRole('button',{name:'פתיחת תיק',exact:true}).count(),0,'no creation action for the new infant cohort');
   assert.ok((await Promise.all((await admin.getByRole('button',{name:'פתיחת התיק',exact:true}).all()).map(b=>b.isVisible()))).some(Boolean),'existing case action remains visible');
   await admin.getByRole('combobox',{name:'מחזור הרשמה',exact:true}).selectOption('previous');
   const open=await admin.getByRole('button',{name:'פתיחת תיק',exact:true}).all();assert.ok((await Promise.all(open.map(b=>b.isVisible()))).some(Boolean),'historical creation remains available');
  }
  waveOneList=false;
 }
 // Network failure must remove price/license but not close registration.
 mode='error';await refresh();await page.getByText('לא ניתן לטעון כרגע את פרטי המעון.',{exact:false}).waitFor();assert.equal(await page.getByText('מעון בעל רישיון',{exact:true}).count(),0);assert.equal(await page.getByText('4,200 ₪',{exact:true}).count(),0);assert.equal(await page.locator('main input').count(),4);assert.equal(await page.getByRole('list',{name:'פרטי המעון'}).count(),0,'no empty cards on error');assert.equal(await page.locator('main [class*=mobileBadges]').count(),0,'no empty badge reservation on error');await snapshot('error',390);mode='normal';await page.getByRole('button',{name:'לנסות שוב'}).click();await page.getByText('4,200 ₪',{exact:true}).waitFor();
 // Fresh module state exercises the real initial-loading presentation.
 mode='loading';await page.goto('http://localhost:5173/daycare-registration');await page.locator('main section[aria-busy="true"]').waitFor();await snapshot('loading',390);mode='normal';release();await page.getByText('4,200 ₪',{exact:true}).waitFor();
 await fetch(api+'/__settings-test/uninitialize',{method:'POST',headers});await refresh();await page.getByText('פרטי המעון יעודכנו בהמשך.',{exact:false}).waitFor();assert.equal(await page.locator('main input').count(),4);assert.equal(await page.getByText('מעון בעל רישיון',{exact:true}).count(),0);assert.equal(await page.getByText('4,200 ₪',{exact:true}).count(),0);assert.equal(await page.getByRole('list',{name:'פרטי המעון'}).count(),0,'no empty cards without initialized data');await snapshot('uninitialized',390);
 assert.deepEqual(errors,[]);await fs.writeFile(path.join(out,'verification.json'),JSON.stringify({cases,publicReads,adminToPublicLiveUpdates:true,homePromoConsistent:true,formValidationAndSubmission:true,errors},null,2));console.log('PASS public pages: live admin updates of all public fields, closed/reopen, hidden price, long content, four load states, footer gap zero, real four-field submission.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
