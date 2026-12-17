// Own disposable MongoDB/API only; never reads .env or an existing database URI.
const {spawn}=require('node:child_process'),{once}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const playwrightModule=process.env.PLAYWRIGHT_MODULE,artifacts=process.env.DAYCARE_5D_ARTIFACTS;
const mongoose=require('mongoose'),{MongoClient}=require('mongodb');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const s=net.createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p}
(async()=>{let mongo,server,dir,probe;try{
 dir=await fs.mkdtemp(path.join(os.tmpdir(),'daycare-infant-5d-'));const p=await port();mongo=spawn(process.env.MONGOD_BINARY||'mongod',['--bind_ip','127.0.0.1','--port',String(p),'--dbpath',dir,'--logpath',path.join(dir,'mongo.log')],{stdio:'ignore'});let spawnError;mongo.on('error',e=>spawnError=e);
 probe=new MongoClient(`mongodb://127.0.0.1:${p}/`,{serverSelectionTimeoutMS:300});let ready=false;for(let i=0;i<60;i++){if(spawnError)throw spawnError;if(mongo.exitCode!==null)throw Error('Owned Mongo exited');try{await probe.connect();ready=true;break}catch{await delay(100)}}assert.ok(ready);assert.equal((await probe.db('admin').command({serverStatus:1})).pid,mongo.pid);
 const database='chabad_test_infant_'+crypto.randomBytes(12).toString('hex');assert.equal((await probe.db(database).listCollections().toArray()).length,0);await probe.close();probe=null;
 for(const key of Object.keys(process.env))if(!['PATH','HOME','TMPDIR','SYSTEMROOT'].includes(key))delete process.env[key];
 Object.assign(process.env,{NODE_ENV:'test',JWT_SECRET:crypto.randomBytes(24).toString('hex'),CLIENT_ORIGIN:'http://localhost:5173',DAYCARE_DONATIONS_PAYMENT_ENABLED:'true',DAYCARE_DONATIONS_ACCEPT_UNSIGNED_NEDARIM_CALLBACKS:'true',DAYCARE_DONATION_CALLBACK_SECRET:crypto.randomBytes(24).toString('hex'),NEDARIM_CALLBACK_ALLOWED_IPS:'127.0.0.1',TWILIO_ACCOUNT_SID:'AC'+'0'.repeat(32),TWILIO_AUTH_TOKEN:'isolated-only',TWILIO_WHATSAPP_FROM:'whatsapp:+10000000000',ADMIN_WHATSAPP_TO:'whatsapp:+10000000001'});
 mongoose.set('autoIndex',false);mongoose.set('autoCreate',false);await mongoose.connect(`mongodb://127.0.0.1:${p}/${database}`);
 const {DaycareOnboarding:O}=require('../dist/models/DaycareOnboarding'),{DaycareRegistration:R}=require('../dist/models/DaycareRegistration'),{DaycarePayment:LegacyPayment}=require('../dist/models/DaycarePayment'),{DaycareAgreement:Agreement}=require('../dist/models/DaycareAgreement'),{DaycareInfantPayment:Payment}=require('../dist/models/DaycareInfantPayment');
 const {withMaintenanceAuthorization}=require('../dist/config/maintenanceAuthorization');await withMaintenanceAuthorization(()=>require('../dist/services/daycareOnboardingIndexService').ensureDaycareOnboardingIndexes());
 const {saveRegistrationSettings, getRegistrationSettings}=require('../dist/services/daycareRegistrationSettingsService');await saveRegistrationSettings({revision:0,changes:{}});
 const {createDaycareOnboardingFromInquiry:create}=require('../dist/services/daycareOnboardingCreationService');
 const {prepareInfantCollection}=require('../dist/services/daycareInfantCollection');
 const origin=()=>({type:'daycareRegistration',recordId:new mongoose.Types.ObjectId()});const common={schoolYear:'2026-2027',temporaryParentName:'משפחת בדיקה',temporaryParentPhone:'0501234567'};
 const legacy=await create({...common,origin:origin()});const legacyId=legacy.data.id;
 await LegacyPayment.collection.insertOne({onboardingId:new mongoose.Types.ObjectId(legacyId),publicId:'legacy-payment',requestedAmount:5500,status:'confirmed'});
 await Agreement.collection.insertOne({onboardingId:new mongoose.Types.ObjectId(legacyId),contentSnapshot:{original:'unchanged'},status:'completed'});
 const oldBefore={case:await O.collection.findOne({_id:new mongoose.Types.ObjectId(legacyId)}),payments:await LegacyPayment.collection.find().toArray(),agreements:await Agreement.collection.find().toArray()};
 const infantOrigin=async()=>({type:'daycareRegistration',recordId:(await R.create({
  parentName:'משפחת בדיקה',phone:'0501234567',childName:'תינוק בדיקה',birthDate:'2026-08-01',openingCycle:'2027-01',status:'רוצה להירשם',
 }))._id});
 const blockedOrigin=await infantOrigin();
 const inquiryBefore=await R.findById(blockedOrigin.recordId).lean();
 await assert.rejects(create({...common,origin:blockedOrigin,joinMode:'beforeOpening'}),e=>e.code==='INFANT_ONBOARDING_NOT_AVAILABLE');
 assert.equal(await O.countDocuments({'origin.recordId':blockedOrigin.recordId}),0);
 assert.deepEqual(await R.findById(blockedOrigin.recordId).lean(),inquiryBefore);
 process.env.DAYCARE_INFANT_ONBOARDING_ENABLED='true';
 const before=await create({...common,joinMode:'beforeOpening',entryDate:'2027-01-16',origin:await infantOrigin()});const beforeId=before.data.id;assert.equal(before.data.infantTerms.depositAmount,500);assert.equal(before.data.tuitionPayment.monthlyTuitionAmount,4200);assert.equal(before.data.billingPlan[0].balance,1667.74);
 const active=await create({...common,joinMode:'activeGroup',entryDate:'2027-04-30',origin:await infantOrigin()});assert.equal(active.data.infantTerms.depositAmount,0);assert.equal(active.data.billingPlan[0].balance,140);
 const excessOrigin=await infantOrigin();await assert.rejects(create({...common,joinMode:'beforeOpening',entryDate:'2027-04-30',origin:excessOrigin}),e=>e.code==='DEPOSIT_EXCEEDS_FIRST_MONTH');assert.equal(await O.countDocuments({'origin.recordId':excessOrigin.recordId}),0);
 const raceOrigin=await infantOrigin();const races=await Promise.all([create({...common,joinMode:'beforeOpening',entryDate:'2027-01-16',origin:raceOrigin}),create({...common,joinMode:'activeGroup',entryDate:'2027-01-16',origin:raceOrigin})]);assert.equal(races.filter(r=>r.created).length,1);assert.equal(await O.countDocuments({'origin.recordId':raceOrigin.recordId}),1);
 const snapshot=structuredClone((await O.findById(beforeId).lean()).infantTerms);
 let current=await getRegistrationSettings();await saveRegistrationSettings({revision:current.settings.revision,changes:{monthlyPrice:4300,exactOpeningDate:'2027-01-20',financialTerms:{depositAmount:600}}});
 assert.deepEqual((await O.findById(beforeId).lean()).infantTerms,snapshot);
 const reused=await create({...common,joinMode:'activeGroup',entryDate:'2027-04-01',origin:(await O.findById(beforeId).lean()).origin});assert.equal(reused.created,false);assert.deepEqual(reused.data.infantTerms,snapshot);
 const next=await create({...common,joinMode:'beforeOpening',entryDate:'2027-01-16',origin:await infantOrigin()});assert.equal(next.data.infantTerms.monthlyPrice,4300);assert.equal(next.data.infantTerms.depositAmount,600);
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());app.use('/api/daycare-payments',require('../dist/routes/daycarePaymentRoutes').daycarePaymentPublicRoutes);app.use('/api/admin/daycare/payments',require('../dist/routes/daycarePaymentRoutes').daycarePaymentAdminRoutes);app.use('/api/public',require('../dist/routes/daycareOnboardingRoutes').daycareOnboardingPublicRoutes);app.use('/api/agreement',require('../dist/routes/daycareAgreementRoutes').daycareAgreementPublicRoutes);
 server=app.listen(0,'127.0.0.1');await once(server,'listening');const api=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_API_URL=api+'/api';
 app.use('/api/admin',require('../dist/routes/daycareRegistrationSettingsRoutes').daycareRegistrationSettingsAdminRoutes);app.use('/api/admin/daycare/onboarding',require('../dist/routes/daycareOnboardingRoutes').daycareOnboardingAdminRoutes);
 const adminToken=jwt.sign({role:'admin'},process.env.JWT_SECRET);const request=(url,method='GET',body,admin=false)=>fetch(api+url,{method,headers:{'Content-Type':'application/json',Origin:'http://localhost:5173',...(admin?{Authorization:'Bearer '+adminToken}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const personal=before.rawToken;let response=await request(`/api/daycare-payments/onboarding/${personal}/intents`,'POST',{});assert.equal(response.status,409);
 response=await request(`/api/admin/daycare/payments/onboarding/${beforeId}/settings`,'PATCH',{monthlyTuitionAmount:1},true);assert.equal(response.status,409);assert.equal((await O.findById(beforeId)).monthlyTuitionAmount,4200);
 response=await request(`/api/daycare-payments/onboarding/${personal}/infant-intents`,'POST',{});
 assert.equal(response.status,409);
 assert.equal((await response.json()).code,'INFANT_COLLECTION_NOT_AVAILABLE');
 assert.equal(require('../dist/config/daycareDonationSecurity').areDaycareDonationPaymentsEnabled(),true);
 assert.equal(await Payment.countDocuments(),0);
 process.env.DAYCARE_INFANT_COLLECTION_ENABLED='true';
 response=await request(`/api/daycare-payments/onboarding/${personal}/infant-intents`,'POST',{amount:1,installments:12});assert.equal(response.status,503,'unprepared unique indexes block collection');assert.equal(await Payment.countDocuments(),0);
 await withMaintenanceAuthorization(()=>require('../dist/services/daycarePaymentIndexService').ensureDaycareInfantPaymentStorage());
 response=await request(`/api/daycare-payments/onboarding/${personal}/infant-intents`,'POST',{amount:1,installments:12});assert.equal(response.status,201);let deposit=(await response.json()).data;assert.equal(deposit.amount,500);assert.equal(deposit.paymentType,'Ragil');assert.equal(deposit.installments,1);
 const callback=async(intent,amount,transaction,extra={})=>request(new URL(intent.callbackUrl).pathname,'POST',{Status:'OK',Amount:amount,Currency:'1',TransactionId:transaction,...extra});
 assert.equal((await request(`/api/daycare-payments/infant-callback/${deposit.intentId}/wrong`,'POST',{})).status,403);
 delete process.env.DAYCARE_INFANT_COLLECTION_ENABLED;
 assert.equal((await callback(deposit,499,'dep')).status,409);assert.equal((await callback(deposit,500,'dep')).status,200);assert.equal((await callback(deposit,500,'dep')).status,200);
 process.env.DAYCARE_INFANT_COLLECTION_ENABLED='true';
 const doc=await O.findById(beforeId);const first=await prepareInfantCollection(doc,new Date('2027-01-16T10:00:00Z'));assert.equal(first.amount,1667.74);assert.equal(first.paymentType,'Ragil');
 const {buildSignedDaycareCallbackUrl}=require('../dist/services/daycareDonationCallbackSecurity');const signed=payment=>({intentId:payment.publicId,...buildSignedDaycareCallbackUrl({get:()=>'',protocol:'http'},payment.publicId,'daycare-payments/infant-callback')});
 assert.equal((await callback(signed(first),1667.74,'first')).status,200);
 const hk=await prepareInfantCollection(await O.findById(beforeId),new Date('2027-01-16T11:00:00Z'));assert.equal(hk.amount,4200);assert.equal(hk.installments,7);assert.equal(hk.startFrom,'2027-02-07');
 assert.equal((await callback(signed(hk),4200,'hk',{Tashloumim:12})).status,409);assert.equal((await callback(signed(hk),4200,'hk',{Tashloumim:7})).status,200);
 const state=await(await request(`/api/daycare-payments/onboarding/${personal}/infant-collection`)).json();assert.equal(state.data.ready,true);assert.equal(await Payment.countDocuments({onboardingId:beforeId}),3);assert.equal((await O.findById(beforeId)).standingOrderStatus,'active');
 await assert.rejects(require('../dist/services/daycareOnboarding/adminMutations').updateAdminOnboardingStep(beforeId,'agreementSigned',{status:'completed'}),e=>e.code==='INFANT_AGREEMENT_NOT_APPROVED');
 const {getPublicAgreement,downloadAgreementPdfForParent}=require('../dist/services/daycareAgreementService');assert.equal((await getPublicAgreement(personal)).reason,'infantAgreementAwaitingApproval');await assert.rejects(downloadAgreementPdfForParent(personal),e=>e.code==='INFANT_AGREEMENT_NOT_APPROVED');
 const blank=await create({...common,joinMode:'activeGroup',origin:await infantOrigin()});response=await request(`/api/admin/daycare/payments/onboarding/${blank.data.id}/infant-entry-date`,'POST',{entryDate:'2027-05-01'},true);assert.equal(response.status,200);response=await request(`/api/admin/daycare/payments/onboarding/${blank.data.id}/infant-entry-date`,'POST',{entryDate:'2027-06-01'},true);assert.equal(response.status,409);
 assert.deepEqual({case:await O.collection.findOne({_id:new mongoose.Types.ObjectId(legacyId)}),payments:await LegacyPayment.collection.find().toArray(),agreements:await Agreement.collection.find().toArray()},oldBefore,'legacy case/agreement/payment are byte-for-byte unchanged');
 if(playwrightModule){
  const {chromium}=require(playwrightModule);const browser=await chromium.launch({channel:'chrome',headless:true});
  try{const registration=await R.create({parentName:'משפחת ממשק',phone:'0505555555',childName:'תינוק בדיקה',birthDate:'2026-08-01',openingCycle:'2027-01',status:'רוצה להירשם'});const context=await browser.newContext({reducedMotion:'reduce'});await context.addInitScript(t=>sessionStorage.setItem('local_admin_token',t),adminToken);await context.route('**/*',async route=>{
   const url=new URL(route.request().url());if(!['localhost','127.0.0.1'].includes(url.hostname))return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   if(url.pathname==='/api/auth/me')return route.fulfill({json:{user:{role:'admin',label:'בדיקה'}}});
   if(url.pathname==='/api/admin/daycare/registration-settings'||url.pathname.startsWith('/api/admin/daycare/onboarding/'))return route.fulfill({response:await route.fetch({url:api+url.pathname,headers:{...route.request().headers(),origin:'http://localhost:5173',authorization:'Bearer '+adminToken}})});
   if(url.pathname==='/api/admin/daycare/registrations')return route.fulfill({json:{success:true,data:{registrations:[registration.toObject()],enrollments:[],leads:[]}}});
   if(url.pathname==='/api/admin/daycare/overview')return route.fulfill({json:{success:true,data:{openingTargetChildren:12,actualRegistrations:0,interestedCount:1,newInquiriesCount:0,readyToRegisterFamiliesCount:1,openTasks:0,completedTasks:0,targetOpeningDate:'ינואר 2027'}}});
   if(url.pathname.startsWith('/api/daycare/onboarding/public/'))return route.fulfill({response:await route.fetch({url:api+'/api/public/'+url.pathname.split('/').at(-1)})});
   if(url.pathname.startsWith('/api/daycare-payments/'))return route.fulfill({response:await route.fetch({url:api+url.pathname})});
   return route.fulfill({json:{success:true,data:[]}});
  });const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const width of [320,390,820,1440]){await page.setViewportSize({width,height:1000});await page.goto('http://localhost:5173/daycare/onboarding/'+active.rawToken);await page.getByRole('heading',{name:'מסלול קבוצת התינוקות',exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no horizontal overflow');assert.equal(await page.getByText('4,200 ₪',{exact:true}).count()>0,true);assert.equal(await page.getByText('ללא מקדמה.',{exact:false}).isVisible(),true);assert.equal(await page.getByText('12 חיובים חודשיים',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'אישור וחתימה על ההסכם',exact:true}).count(),0);
   if(width===390&&artifacts){await fs.mkdir(artifacts,{recursive:true});await page.screenshot({path:path.join(artifacts,'infant-parent-390.png'),fullPage:true});}
  }
  await page.setViewportSize({width:1440,height:1000});await page.goto('http://localhost:5173/admin/daycare?tab=registrations');await page.getByRole('button',{name:'פתיחת תיק',exact:true}).click();
  await page.getByLabel('תאריך כניסה מתוכנן · אופציונלי',{exact:true}).fill('2027-01-19');await page.waitForFunction(()=>document.querySelector('select[name="joinMode"]').value==='beforeOpening');
  await page.getByLabel('סוג הצטרפות לקבוצת התינוקות',{exact:true}).selectOption('activeGroup');await page.getByLabel('תאריך כניסה מתוכנן · אופציונלי',{exact:true}).fill('2027-01-10');assert.equal(await page.getByLabel('סוג הצטרפות לקבוצת התינוקות',{exact:true}).inputValue(),'activeGroup','manual override survives a changed entry date');
  await page.getByRole('button',{name:'יצירת תיק וקישור להורה',exact:true}).click();await page.waitForURL(/admin\/daycare-onboarding\//);
  const uiCase=await O.findOne({'origin.recordId':registration._id}).lean();assert.equal(uiCase.infantTerms.joinMode,'activeGroup');assert.equal(uiCase.infantTerms.depositAmount,0);assert.equal(uiCase.infantTerms.monthlyPrice,4300);
  assert.deepEqual(errors,[]);await context.close();
  }finally{await browser.close()}
 }
 console.log('PASS infant 5d: immutable snapshots, optional exact date, explicit deposit override, calendar schedule, excess-deposit stop, concurrent creation, three-stage collection and callbacks, index gate, signature gate, entry date, unchanged legacy documents.');
 }finally{if(server)await new Promise(r=>server.close(r));if(probe)await probe.close();await mongoose.disconnect();if(mongo&&mongo.exitCode===null){const done=once(mongo,'exit');mongo.kill('SIGTERM');await done}if(dir)await fs.rm(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});
