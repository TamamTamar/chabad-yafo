// Called only by the runner after its owned Mongo PID, database nonce and empty
// startup assertions. All browser requests are confined to the isolated origin.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { DaycareRegistration } = require('../dist/models/DaycareRegistration');
const { DaycareOnboarding } = require('../dist/models/DaycareOnboarding');
const { DaycareFinanceSettings } = require('../dist/models/DaycareFinanceSettings');
const output = '/tmp/daycare-registration-results';
module.exports = async ({api,vite,token,browser,mongoose}) => {
 const manifest = JSON.parse(await fs.readFile(process.env.SAFE_MONGO_MANIFEST,'utf8'));
 assert.equal(manifest.mode,'test'); assert.equal(mongoose.connection.name,manifest.database);
 assert.match(manifest.database,/^chabad_test_[a-f0-9]+$/);
 await fs.mkdir(output,{recursive:true});
 const headers = {'Content-Type':'application/json', Origin:vite};
 const request = async(path,method='GET',body,admin=false) => {
  const res=await fetch(api+'/api/'+path,{method,headers:{...headers,...(admin?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:res.status,body:await res.json()};
 };
 const data = {parentName:'הורה הדגמה בלבד',phone:'0500000111',childName:'תינוקת הדגמה',birthDate:'2026-07-01'};
 const original = await DaycareRegistration.countDocuments();
 const malformed=await fetch(api+'/api/daycare-registrations/',{method:'POST',headers,body:'{"parentName":"PRIVATE_MALFORMED_PAYLOAD"'});
 assert.equal(malformed.status,400);assert.doesNotMatch(await malformed.text(),/PRIVATE_MALFORMED_PAYLOAD|SyntaxError|stack/);
 // Public validation and concurrency exercise the real API and actual unique _id.
 for(const bad of [{},{...data,birthDate:'2030-01-01'},{...data,birthDate:'2026-02-30'},{...data,phone:'123'}]) assert.equal((await request('daycare-registrations','POST',bad)).status,400);
 const responses=await Promise.all(Array.from({length:4},()=>request('daycare-registrations','POST',{...data,status:'נרשם',openingCycle:'other',callNotes:'untrusted'})));
 responses.forEach(r=>{assert.equal(r.status,201);assert.deepEqual(r.body,{success:true});});
 assert.equal(await DaycareRegistration.countDocuments(),original+1);
 let row=await DaycareRegistration.findOne({phone:data.phone,childName:data.childName});
 assert.equal(row.status,'מתעניין');assert.equal(row.openingCycle,'2027-01');assert.equal(row.callNotes,undefined);
 assert.equal((await request('daycare-registrations','POST',{...data,childName:'תאום הדגמה'})).status,201);
 assert.equal(await DaycareRegistration.countDocuments({phone:data.phone}),2);
 const linkedFamilyId=new mongoose.Types.ObjectId();
 const demoRows=[
  {parentName:'משפחת אורן (דמה)',phone:'0500000501',childName:'אורן (דמה)',status:'מתעניין'},
  ...[1,2,3].map(i=>({parentName:`משפחה רשומה ${i} (דמה)`,phone:`050000060${i}`,childName:`תינוק רשום ${i} (דמה)`,status:'נרשם'})),
  ...[1,2].map(i=>({parentName:'משפחת תאומים (דמה)',phone:'0500000700',childName:`תאום ${i} (דמה)`,status:'רוצה להירשם'})),
  ...[1,2].map(i=>({parentName:'משפחה מקושרת (דמה)',phone:`050000080${i}`,childName:`אח ${i} (דמה)`,status:'רוצה להירשם',daycareFamilyId:linkedFamilyId})),
 ];
 await DaycareRegistration.insertMany(demoRows.map(r=>({...r,birthDate:'2026-06-01',openingCycle:'2027-01'})));
 const legacy=await DaycareRegistration.create({parentName:'הורה מפנייה קודמת',phone:'0500000222',childAge:'שנה וחצי',requiredHours:'עד 16:00',status:'מתעניין'});
 const legacyBefore=legacy.toObject();
 assert.equal(legacy.openingCycle,undefined);
 assert.equal((await request('admin/daycare/registrations')).status,401);
 assert.equal((await request('admin/daycare/public-registrations/'+row.id,'PATCH',{status:'נרשם'})).status,401);
 assert.equal((await request('admin/daycare/public-registrations/'+row.id,'PATCH',{openingCycle:'other'},true)).status,400);
 const financeFixture=await DaycareFinanceSettings.create({pricePerChild:1234,currentChildren:4,targetChildren:20,rent:99,monthlyCashflows:[]});
 const overviewBefore=(await request('admin/daycare/overview','GET',undefined,true)).body.data;
 assert.equal(overviewBefore.targetOpeningDate,'ינואר 2027');
 assert.equal(overviewBefore.openingTargetChildren,12);
 assert.equal((await DaycareFinanceSettings.findById(financeFixture.id)).openingTargetChildren,undefined,'reading overview must not backfill legacy settings');
 assert.equal(overviewBefore.newInquiriesCount,3);
 assert.equal(overviewBefore.readyToRegisterFamiliesCount,2,'twins and linked siblings count as families, not individual children');
 assert.equal((await request('admin/daycare/public-registrations/'+row.id,'PATCH',{status:'לא רלוונטי'},true)).status,200);
 assert.equal((await request('admin/daycare/overview','GET',undefined,true)).body.data.interestedCount,overviewBefore.interestedCount-1);
 await request('admin/daycare/public-registrations/'+row.id,'PATCH',{status:'מתעניין',callNotes:'נתוני הדגמה בלבד — לתאם שיחת היכרות'},true);
 const storedCount=await DaycareRegistration.countDocuments();
 // No external providers can be reached: safe-network-preload is installed by runner.
 for(const width of [1440,390]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===vite?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(12000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(vite+'/daycare-registration');
  await page.getByRole('heading',{name:'נפתחת קבוצת תינוקות במעון חב״ד יפו',exact:true}).waitFor();
  assert.equal(await page.locator('form input').count(),4);
  assert.equal(await page.locator('main img').count(),1,'logo appears once');
  const publicLayout=await page.evaluate(()=>{
   const hero=document.querySelector('#daycare-title').closest('section');
   const form=document.querySelector('#daycare-form');
   const advantages=document.querySelector('main article');
   return {heroHeight:hero.getBoundingClientRect().height,formTop:form.getBoundingClientRect().top,advantagesTop:advantages.getBoundingClientRect().top,background:getComputedStyle(hero).backgroundImage};
  });
  assert.ok(publicLayout.formTop<publicLayout.advantagesTop,'form precedes advantages');
  assert.equal(publicLayout.background,'none');
  if(width===390) assert.ok(publicLayout.heroHeight<490,'mobile intro stays compact');
  const assistant=page.getByRole('button',{name:'פתיחת עוזר דיגיטלי בית חב״ד יפו',exact:true});
  assert.equal(await assistant.evaluate(el=>getComputedStyle(el.parentElement).position),'relative');
  assert.equal(await page.getByRole('link',{name:'שליחת הודעה בוואטסאפ',exact:true}).count(),0,'no floating WhatsApp on registration page');
  assert.equal(await page.locator('form textarea, form select').count(),0);
  assert.equal(await page.evaluate(()=>innerWidth),width);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const publicText=await page.locator('main').innerText();
  assert.doesNotMatch(publicText,/נותרו מספר|המעון פעיל|שנה עד שלוש|ספטמבר|₪/);
  const cards=await page.locator('main article').evaluateAll(elements=>elements.map(el=>({top:el.getBoundingClientRect().top,font:parseFloat(getComputedStyle(el.querySelector('p')).fontSize)})));
  if(width===390) { assert.equal(cards[0].top,cards[1].top);assert.ok(cards[2].top>cards[0].top);assert.ok(cards.every(card=>card.font>=15));assert.ok(publicLayout.formTop<650); }
  await page.screenshot({path:output+`/public-${width}.png`,fullPage:true});
  await assistant.click();
  const chat=page.getByRole('dialog',{name:'עוזר דיגיטלי בית חב״ד יפו'});
  await chat.waitFor();assert.equal(await chat.evaluate(el=>getComputedStyle(el).position),'relative');
  await chat.getByRole('button',{name:'סגירה',exact:true}).click();
  await page.getByRole('link',{name:'להרשמה ראשונית',exact:true}).click();
  await page.getByRole('button',{name:'שליחת הרשמה ראשונית',exact:true}).click();
  await page.getByText('יש למלא שם ההורה',{exact:true}).waitFor();
  await page.locator('#parentName').fill(data.parentName);
  await page.locator('#phone').fill('123');
  await page.locator('#childName').fill(data.childName);
  await page.locator('#birthDate').fill('2030-01-01');
  await page.getByRole('button',{name:'שליחת הרשמה ראשונית',exact:true}).click();
  await page.getByText('יש להזין תאריך לידה תקין שאינו בעתיד',{exact:true}).waitFor();
  await page.getByText('מספר נייד ישראלי צריך להתחיל ב-05 ולהכיל 10 ספרות',{exact:true}).waitFor();
  await page.locator('#phone').fill(data.phone);
  await page.locator('#birthDate').fill(data.birthDate);
  let sent=0;page.on('request',r=>{if(r.url().endsWith('/api/daycare-registrations')&&r.method()==='POST')sent++;});
  await page.getByRole('button',{name:'שליחת הרשמה ראשונית',exact:true}).dblclick();
  await page.getByRole('dialog').waitFor();
  await page.getByText('תודה על ההתעניינות במעון חב״ד יפו! הפרטים התקבלו וניצור איתכם קשר בהקדם.',{exact:true}).waitFor();
  assert.equal(sent,1);assert.equal(await DaycareRegistration.countDocuments(),storedCount);
  const telemetry=await page.evaluate(()=>JSON.stringify(window.dataLayer??[]));
  assert.doesNotMatch(telemetry,/0500000111|הורה הדגמה בלבד|תינוקת הדגמה|2026-07-01/);
  await page.screenshot({path:output+`/success-${width}.png`,fullPage:false});
  // Admin with synthetic data only. No names or phone numbers are sent to analytics.
  await context.addInitScript(token=>sessionStorage.setItem('local_admin_token',token),token);
  await page.goto(vite+'/admin/daycare');
  await page.getByRole('searchbox').waitFor();
  await page.getByRole('progressbar',{name:'התקדמות ליעד ההרשמות'}).waitFor();
  assert.equal(await page.getByRole('progressbar').getAttribute('max'),'12');
  assert.equal(await page.getByText('משימות פתוחות',{exact:true}).count(),0);
  await page.getByRole('button',{name:'עריכת יעד ההרשמות',exact:true}).click();
  const targetDialog=page.getByRole('dialog');
  await targetDialog.getByRole('spinbutton',{name:'מספר תינוקות ליעד הפתיחה'}).fill('0');
  await targetDialog.getByRole('button',{name:'שמירת יעד ההרשמות',exact:true}).click();
  await targetDialog.getByRole('alert').waitFor();
  await targetDialog.getByRole('spinbutton').fill('14');
  await targetDialog.getByRole('button',{name:'שמירת יעד ההרשמות',exact:true}).click();
  await page.getByRole('status').filter({hasText:'יעד ההרשמות נשמר'}).waitFor();
  assert.equal(await page.getByRole('progressbar').getAttribute('max'),'14');
  await page.reload();await page.getByRole('progressbar').waitFor();
  assert.equal(await page.getByRole('progressbar').getAttribute('max'),'14','edited target survives reload');
  await page.getByRole('button',{name:'עריכת יעד ההרשמות',exact:true}).click();
  await page.getByRole('dialog').getByRole('spinbutton').fill('12');
  await page.getByRole('dialog').getByRole('button',{name:'שמירת יעד ההרשמות',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('status').filter({hasText:'יעד ההרשמות נשמר'}).waitFor();
  assert.equal(await page.getByRole('progressbar').getAttribute('max'),'12');
  await page.getByRole('searchbox').fill('הדגמה');
  await page.getByRole('status').filter({hasText:'2 תוצאות'}).waitFor();
  assert.equal(await page.getByRole('combobox',{name:'מחזור הרשמה'}).inputValue(),'current');
  assert.equal(await page.getByText('הורה מפנייה קודמת',{exact:true}).filter({visible:true}).count(),0);
  assert.ok(await page.locator('a[href="tel:0500000111"]').filter({visible:true}).count());
  assert.ok(await page.locator('a[href="https://wa.me/972500000111"]').filter({visible:true}).count());
  await page.screenshot({path:output+`/admin-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'עריכת פרטים',exact:true}).filter({visible:true}).first().click();
  const dialog=page.getByRole('dialog');
  const initialValues={parentName:await dialog.getByRole('textbox',{name:'שם ההורה',exact:true}).inputValue(),phone:await dialog.getByRole('textbox',{name:'מספר טלפון',exact:true}).inputValue(),childName:await dialog.getByRole('textbox',{name:'שם התינוק/ת',exact:true}).inputValue(),birthDate:await dialog.getByLabel('תאריך לידה',{exact:true}).inputValue()};
  const editedPhone=width===1440?'0500000333':'0500000444';
  await dialog.getByRole('textbox',{name:'מספר טלפון',exact:true}).fill(editedPhone);
  await dialog.getByRole('textbox',{name:'שם ההורה',exact:true}).fill('הורה הדגמה מעודכן');
  await dialog.getByRole('textbox',{name:'שם התינוק/ת',exact:true}).fill('תינוקת הדגמה מעודכנת');
  await dialog.getByLabel('תאריך לידה',{exact:true}).fill('2026-08-01');
  await dialog.getByRole('button',{name:'שמירת פרטים',exact:true}).click();
  await page.getByRole('status').filter({hasText:'פרטי הפנייה נשמרו'}).waitFor();
  const edited=await DaycareRegistration.findOne({phone:editedPhone,childName:'תינוקת הדגמה מעודכנת'});assert.ok(edited);
  assert.equal(edited.birthDate.toISOString().slice(0,10),'2026-08-01');
  const target=width===1440?page.locator('tbody').filter({hasText:'תינוקת הדגמה מעודכנת'}):page.locator('article').filter({hasText:'תינוקת הדגמה מעודכנת'});
  if(width===390) await target.getByRole('button',{name:'הצגת פרטים',exact:true}).click();
  await target.getByRole('combobox').selectOption('שיחה בוצעה');
  await page.getByRole('status').filter({hasText:'סטטוס הפנייה נשמר'}).waitFor();
  assert.equal((await DaycareRegistration.findById(edited.id)).status,'שיחה בוצעה');
  await page.getByRole('combobox',{name:'מחזור הרשמה'}).selectOption('previous');
  await page.getByRole('searchbox').fill('מפנייה קודמת');
  await page.getByText('הורה מפנייה קודמת',{exact:true}).filter({visible:true}).waitFor();
  await page.screenshot({path:output+`/admin-previous-${width}.png`,fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  await context.close();
  // Restore only our synthetic sample for the next viewport.
  await request('admin/daycare/public-registrations/'+edited.id,'PATCH',{...initialValues,status:'מתעניין'},true);
 }
 assert.deepEqual((await DaycareRegistration.findById(legacy.id)).toObject(),legacyBefore,'viewing old cycle must not migrate legacy records');
 row=await DaycareRegistration.findById(row.id);
 await request('admin/daycare/public-registrations/'+row.id,'PATCH',{status:'רוצה להירשם'},true);
 const created=await request('admin/daycare/onboarding/from-registration/'+row.id,'POST',{schoolYear:'2026-2027'},true);
 assert.equal(created.status,201);assert.ok(created.body.data.id);
 assert.ok(await DaycareOnboarding.findOne({'origin.recordId':row._id}));
 // Raw HTML fetch with WhatsApp crawler UA, without running JavaScript.
 const html=await (await fetch(vite+'/daycare-registration',{headers:{'User-Agent':'WhatsApp/2.24.1'}})).text();
 const checkSharingMetadata = markup => {
  const tags = [...markup.matchAll(/<meta property="(og:[^"]+)"\s+content="([^"]*)"/g)];
  const expected = {
   'og:title': 'מעון חב״ד יפו | נפתחת קבוצת תינוקות',
   'og:description': 'מעון בעל רישיון בצפון יפו, מגיל 3 חודשים עד שנה. פתיחה צפויה בינואר 2027.',
   'og:image': 'https://chabadyafo.org/daycare/daycare-registration-infants-og.jpg',
   'og:image:width': '1200',
   'og:image:height': '630',
   'og:url': 'https://chabadyafo.org/daycare-registration',
   'og:type': 'website',
   'og:locale': 'he_IL',
  };
  for (const [key, value] of Object.entries(expected)) {
   assert.deepEqual(tags.filter(tag => tag[1] === key).map(tag => tag[2]), [value], key);
  }
 };
 checkSharingMetadata(html);
 const rootHtml=await (await fetch(vite+'/')).text();assert.match(rootHtml,/<meta property="og:title" content="בית חב״ד יפו"/);
 const img=await fetch(vite+'/daycare/daycare-registration-infants-og.jpg');assert.equal(img.status,200);assert.match(img.headers.get('content-type'),/image\/jpeg/);
 const financeAfter=(await request('admin/daycare/finance','GET',undefined,true)).body.data;
 assert.equal(financeAfter.openingTargetChildren,12);
 for(const key of ['pricePerChild','currentChildren','targetChildren','rent','monthlyCashflows']) assert.deepEqual(financeAfter[key],financeFixture.toObject()[key],`target edits preserve ${key}`);
 const legacyFinancePayload={...financeAfter};delete legacyFinancePayload.openingTargetChildren;
 assert.equal((await request('admin/daycare/finance','PATCH',legacyFinancePayload,true)).status,200);
 assert.equal((await request('admin/daycare/finance','GET',undefined,true)).body.data.openingTargetChildren,12,'legacy finance saves keep the registration target');
 await fs.writeFile(output+'/crawler.html',html);
 const builtHtml=await fs.readFile(require('node:path').resolve(__dirname,'../../client/dist/daycare-registration.html'),'utf8');
 checkSharingMetadata(builtHtml);
 const redirects=await fs.readFile(require('node:path').resolve(__dirname,'../../client/dist/_redirects'),'utf8');
 for (const route of ['/daycare-registration', '/daycare-registration/']) {
  const rule = redirects.indexOf(route+' /daycare-registration.html 200!');
  assert.ok(rule >= 0 && rule < redirects.indexOf('/* /index.html 200'));
 }
 const serverLog=await fs.readFile(require('node:path').join(require('node:path').dirname(process.env.SAFE_MONGO_MANIFEST),'server.log'),'utf8');
 assert.doesNotMatch(serverLog,/0500000111|הורה הדגמה בלבד|תינוקת הדגמה/);
 // Every notification fails locally because external network is denied; the records
 // and successful UI above prove those failures never roll back saved inquiries.
 assert.match(serverLog,/Daycare registration notification failed/);
 console.log('PASS infant registration: validation, retries/concurrent duplicates, twins, protected internal fields, cycle filters, counters, edits, status, legacy unchanged, onboarding, 1440/390, raw crawler metadata. Screenshots: '+output);
};
