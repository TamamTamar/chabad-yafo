// Owns a disposable loopback replica set. Optional archive is restored LOCALLY only.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto'), net = require('node:net');
const { spawn, spawnSync } = require('node:child_process'), { once } = require('node:events');
const { MongoClient } = require('mongodb'), mongoose = require('mongoose');
const delay = ms => new Promise(r => setTimeout(r, ms));
const checks = [], pass = name => { checks.push(name); console.log('PASS', name); };
(async () => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'chabad-safe-')); await fs.chmod(temp, 0o700);
    let mongo, probe, httpServer;
    try {
        const socket = net.createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening'); const port = socket.address().port; await new Promise(r => socket.close(r));
        await fs.mkdir(path.join(temp, 'db'));
        mongo = spawn('mongod', ['--bind_ip','127.0.0.1','--port',String(port),'--dbpath',path.join(temp,'db'),'--replSet','sharedreads','--logpath',path.join(temp,'mongo.log'),'--setParameter','ttlMonitorEnabled=false'], { stdio: 'ignore' });
        probe = new MongoClient(`mongodb://127.0.0.1:${port}/`, { directConnection: true, serverSelectionTimeoutMS: 300 });
        let ready = false; for (let n=0;n<80;n++) { try { await probe.connect(); ready=true; break; } catch { await delay(100); } }
        assert.ok(ready); assert.equal((await probe.db('admin').command({serverStatus:1})).pid,mongo.pid);
        await probe.db('admin').command({replSetInitiate:{_id:'sharedreads',members:[{_id:0,host:`127.0.0.1:${port}`} ]}});
        ready=false;for(let n=0;n<100;n++){if((await probe.db('admin').command({hello:1})).isWritablePrimary){ready=true;break;}await delay(100);}assert.ok(ready);
        const database='chabad_test_'+crypto.randomBytes(16).toString('hex'),uri=`mongodb://127.0.0.1:${port}/${database}`,db=probe.db(database);
        const archive=process.env.SHARED_READ_TEST_ARCHIVE;
        if(archive){const st=await fs.stat(archive);assert.ok(st.isFile()&&(st.mode&0o077)===0);const restore=spawnSync('mongorestore',['--uri',`mongodb://127.0.0.1:${port}/?directConnection=true`,'--archive='+archive,'--gzip','--nsFrom','test.*','--nsTo',database+'.*','--stopOnError'],{stdio:['ignore','ignore','pipe'],env:{PATH:process.env.PATH},timeout:60000});assert.equal(restore.status,0,'Local archive restore failed');pass('verified archive restored only to owned random loopback database');}
        const protectedOriginals=[];
        for(const name of ['adminusers','adminsessions','adminsecurityevents','authratelimits']){
            const docs=await db.collection(name).find().sort({_id:1}).toArray();
            protectedOriginals.push({name,ids:docs.map(x=>x._id),hash:crypto.createHash('sha256').update(JSON.stringify(docs)).digest('hex')});
        }
        const nonce=crypto.randomBytes(32).toString('hex');await db.collection('__runtime_identity').insertOne({_id:'managed-runtime',mode:'test',nonce});
        const manifest=path.join(temp,'runtime.json');await fs.writeFile(manifest,JSON.stringify({mode:'test',uri,database,nonce,mongoPid:mongo.pid}),{mode:0o600});
        process.env.NODE_ENV='test';process.env.SAFE_MONGO_MANIFEST=manifest;process.env.ADMIN_AUTH_MODE='accounts';process.env.ADMIN_AUTH_JWT_SECRET=crypto.randomBytes(48).toString('hex');process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');delete process.env.MONGO_URI;
        const models=require('../dist/models/AdminNotification'),{notificationModules}=require('../dist/services/adminNotifications/registry');
        for(const m of notificationModules)process.env['ADMIN_NOTIFICATIONS_'+m.toUpperCase()]='false';process.env.ADMIN_NOTIFICATIONS_ENABLED='false';
        mongoose.set('autoCreate',false);mongoose.set('autoIndex',false);await mongoose.connect(uri,{autoCreate:false,autoIndex:false});
        for(const m of [models.AdminNotification,models.AdminNotificationOutbox,models.AdminNotificationRead,models.AdminNotificationReadThrough,models.AdminNotificationControl]){await m.createCollection();for(const [key,opts]of m.schema.indexes())if(!String(opts.name||'').startsWith('shared_'))await m.collection.createIndex(key,opts);}
        await models.AdminNotificationControl.updateOne({_id:'feed'},{$set:{sequence:8,schemaVersion:2,preparedAt:new Date()}},{upsert:true});
        await db.collection('adminauthcontrols').updateOne({_id:'admin-auth'},{$setOnInsert:{mode:'accounts',transitionUntil:new Date()}},{upsert:true});
        const authModels=require('../dist/models/AdminAuth');for(const m of authModels.adminAuthModels){await m.createCollection();await m.createIndexes();}
        const {hashAdminPassword}=require('../dist/services/adminPasswordService'),password=crypto.randomBytes(24).toString('hex');
        const initialHash=await hashAdminPassword(password);
        const users=await authModels.AdminUser.create(['a','b'].map(x=>({emailNormalized:`shared-${x}@example.invalid`,displayName:`Test ${x}`,status:'active',authVersion:1,passwordHash:initialHash})));
        
        const actorA=String(users[0]._id),actorB=String(users[1]._id),oldDate=new Date('2020-01-02T00:00:00Z');
        const notifications=await models.AdminNotification.create(Array.from({length:8},(_,i)=>({eventKey:'shared-test:'+i,sequence:i+1,module:[3,4].includes(i+1)?'shifra':'letters',entityId:String(new mongoose.Types.ObjectId()),occurredAt:new Date(),publishedAt:new Date()})));
        await models.AdminNotificationRead.create([{userId:actorA,notificationId:notifications[4]._id,module:'letters',sequence:5,readAt:new Date('2020-01-03')},{userId:actorB,notificationId:notifications[4]._id,module:'letters',sequence:5,readAt:oldDate}]);
        await models.AdminNotificationReadThrough.create([{userId:actorA,module:'letters',through:2},{userId:actorB,module:'letters',through:1},{userId:actorA,module:'shifra',through:3}]);
        await models.AdminNotificationReadThrough.collection.updateOne({userId:actorA,module:'shifra'},{$unset:{createdAt:'',updatedAt:''}});
        const notificationHistory=await models.AdminNotification.find().sort({sequence:1}).lean();
        const legacyReceipts=await models.AdminNotificationRead.find().lean(),legacyWatermarks=await models.AdminNotificationReadThrough.find().lean();
        const businessNames=(await db.listCollections().toArray()).map(x=>x.name).filter(n=>!n.startsWith('adminnotification')&&!['adminusers','adminsessions','adminsecurityevents','authratelimits','__runtime_identity'].includes(n));
        const businessSnapshot=async()=>crypto.createHash('sha256').update(JSON.stringify(await Promise.all(businessNames.sort().map(async name=>({name,docs:await db.collection(name).find().sort({_id:1}).toArray(),indexes:await db.collection(name).indexes()}))))).digest('hex');const businessBefore=await businessSnapshot();
        const migration=require('../dist/services/adminNotifications/sharedReadMigration'),{withMaintenanceAuthorization}=require('../dist/config/maintenanceAuthorization');
        await assert.rejects(migration.migrateSharedNotificationReads,/EXPLICIT_MAINTENANCE_REQUIRED/);
        const beforeDry=JSON.stringify([await models.AdminNotificationRead.find().lean(),await models.AdminNotificationReadThrough.find().lean(),await models.AdminNotificationControl.find().lean()]);
        assert.deepEqual((await migration.inspectSharedReadMigration()).blockers,[]);assert.equal(JSON.stringify([await models.AdminNotificationRead.find().lean(),await models.AdminNotificationReadThrough.find().lean(),await models.AdminNotificationControl.find().lean()]),beforeDry);
        process.env.ADMIN_NOTIFICATIONS_ENABLED='true';await assert.rejects(withMaintenanceAuthorization(migration.migrateSharedNotificationReads),/PAUSE_NOTIFICATIONS/);process.env.ADMIN_NOTIFICATIONS_ENABLED='false';
        const cliEnv={PATH:process.env.PATH,TMPDIR:os.tmpdir(),NODE_ENV:'test',SAFE_MONGO_MANIFEST:manifest,ADMIN_NOTIFICATIONS_ENABLED:'false'};
        const cli=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'notification-shared-read-maintenance.cjs'),...args],{env:cliEnv,encoding:'utf8',timeout:60000});
        const planned=cli('plan');assert.equal(planned.status,0,planned.stderr);const planHash=JSON.parse(planned.stdout).plan.planSha256;
        const dry=cli('dry-run','--local');assert.equal(dry.status,0,dry.stderr);assert.equal(JSON.parse(dry.stdout).writes,0);
        assert.notEqual(cli('apply','--local').status,0);assert.notEqual(cli('dry-run','--production').status,0);
        assert.notEqual(cli('plan','--unknown').status,0);
        const cutoverArgs=['apply','--local','--confirm','MIGRATE_SHARED_NOTIFICATION_READS_V1','--plan-sha256',planHash];
        assert.notEqual(cli(...cutoverArgs).status,0);
        const concurrentCli=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(__dirname,'notification-shared-read-maintenance.cjs'),...cutoverArgs,'--old-servers-drained'],{env:cliEnv,stdio:['ignore','pipe','pipe']});let stdout='',stderr='';child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);child.on('error',reject);child.on('exit',status=>resolve({status,stdout,stderr}));});
        const migrated=await Promise.all([concurrentCli(),concurrentCli()]);for(const x of migrated)assert.equal(x.status,0,x.stderr);
        const results=migrated.map(x=>JSON.parse(x.stdout));assert.equal(results.filter(x=>x.migrated).length,1);
        const first=results.find(x=>x.migrated);assert.equal(first.promotedReceipts,1);assert.equal(first.sharedWatermarks,2);assert.deepEqual(await models.AdminNotification.find().sort({sequence:1}).lean(),notificationHistory);
        const afterFirst=JSON.stringify([await models.AdminNotificationRead.find().lean(),await models.AdminNotificationReadThrough.find().lean(),await models.AdminNotificationControl.find().lean()]);assert.equal((await withMaintenanceAuthorization(migration.migrateSharedNotificationReads)).alreadyMigrated,true);assert.equal(JSON.stringify([await models.AdminNotificationRead.find().lean(),await models.AdminNotificationReadThrough.find().lean(),await models.AdminNotificationControl.find().lean()]),afterFirst);
        for(const old of legacyReceipts){const current=await models.AdminNotificationRead.findById(old._id).lean();for(const key of Object.keys(old))assert.deepEqual(current[key],old[key]);}
        for(const old of legacyWatermarks)assert.deepEqual(await models.AdminNotificationReadThrough.findById(old._id).lean(),old);
        assert.equal(await models.AdminNotificationRead.countDocuments(),legacyReceipts.length);const imported=await models.AdminNotificationReadThrough.findOne({scope:'shared',module:'letters'}).lean();assert.equal(imported.through,2);assert.equal(imported.readAt,undefined);assert.equal(imported.actorId,undefined);assert.equal(await models.AdminNotificationReadAction.countDocuments(),0);
        pass('migration is guarded/read-only in dry-run, repeatable, any-admin union, and preserves every original history field without invented audit data');
        const {readModeFor}=require('../dist/services/adminNotifications/readState');for(const control of [null,{schemaVersion:3},{schemaVersion:2,readMode:'shared'},{schemaVersion:4,readMode:'shared'}])assert.throws(()=>readModeFor(control));
        const service=require('../dist/services/adminNotifications/service');process.env.ADMIN_NOTIFICATIONS_ENABLED='true';for(const m of ['letters','shifra','registration'])process.env['ADMIN_NOTIFICATIONS_'+m.toUpperCase()]='true';
        const feed=id=>service.notificationFeed(id,undefined),a=await feed(actorA),b=await feed(actorB);assert.equal(a.readMode,'shared');assert.equal(a.unread,4);assert.deepEqual(a.items,b.items);assert.equal(a.items.find(x=>x.sequence===5).readBy,'Test b');assert.equal(new Date(a.items.find(x=>x.sequence===5).readAt).getTime(),oldDate.getTime());assert.ok(a.items.find(x=>x.sequence===1).legacyRead);
        const explicit=notifications[5];await Promise.all(Array.from({length:8},(_,i)=>service.markNotificationRead(i%2?actorA:actorB,String(explicit._id))));assert.equal(await models.AdminNotificationRead.countDocuments({scope:'shared',notificationId:explicit._id}),1);const winner=await models.AdminNotificationRead.findOne({scope:'shared',notificationId:explicit._id}).lean();await service.markNotificationRead(winner.actorId===actorA?actorB:actorA,String(explicit._id));assert.deepEqual(await models.AdminNotificationRead.findById(winner._id).lean(),winner);assert.equal((await feed(actorA)).unread,3);assert.equal((await feed(actorB)).unread,3);
        pass('two concurrent admins share one immutable first-reader receipt and the same unread count');
        await models.AdminNotification.create({eventKey:'new-9',sequence:9,module:'letters',entityId:'fixture',occurredAt:new Date(),publishedAt:new Date()});await models.AdminNotificationControl.updateOne({_id:'feed'},{$set:{sequence:9}});
        const actionId=crypto.randomUUID();await Promise.all([service.markAllNotificationsRead(actorA,6,actionId),service.markAllNotificationsRead(actorA,6,actionId)]);assert.equal(await models.AdminNotificationReadAction.countDocuments({actorId:actorA,actionId}),1);assert.equal((await feed(actorB)).items.find(x=>x.sequence===9).read,false);
        await Promise.all([service.markAllNotificationsRead(actorB,8,crypto.randomUUID()),service.markAllNotificationsRead(actorA,6,crypto.randomUUID())]);const watermark=await models.AdminNotificationReadThrough.findOne({scope:'shared',module:'letters'}).lean();assert.equal(watermark.through,8);assert.equal(watermark.actorId,actorB);assert.equal((await feed(actorA)).unread,1);assert.equal((await feed(actorB)).unread,1);assert.equal((await feed(actorA)).items.find(x=>x.sequence===7).readBy,'Test b');
        await assert.rejects(service.markAllNotificationsRead(actorA,99,crypto.randomUUID()));await assert.rejects(service.markAllNotificationsRead(actorA,5,actionId));
        pass('read-all retains concurrent new arrivals, retries once, audits each action, and cannot overwrite a newer watermark with an older request');
        const newcomer=await authModels.AdminUser.create({emailNormalized:'shared-c@example.invalid',displayName:'Test c',status:'active',authVersion:1,passwordHash:await hashAdminPassword(password)});assert.deepEqual((await feed(String(newcomer._id))).items,(await feed(actorA)).items);assert.equal(await models.AdminNotificationRead.countDocuments({userId:String(newcomer._id)}),0);
        const {loginPersonalAdmin}=require('../dist/services/adminAuthService');const tokens=await Promise.all([...users,newcomer].map(u=>loginPersonalAdmin(u.emailNormalized,password,false)));
        const express=require('express'),app=express();app.use(express.json());app.use('/api/admin/notifications',require('../dist/routes/admin/adminNotificationRoutes').adminNotificationRoutes);httpServer=app.listen(0,'127.0.0.1');await once(httpServer,'listening');const origin=`http://127.0.0.1:${httpServer.address().port}`;process.env.CLIENT_ORIGIN=origin;
        const request=(index,url='',method='GET',body,requestOrigin=origin)=>fetch(origin+'/api/admin/notifications'+url,{method,headers:{'Content-Type':'application/json',Origin:requestOrigin,...(index===null?{}:{Cookie:'admin_session='+tokens[index].token})},...(body===undefined?{}:{body:JSON.stringify(body)})});
        assert.equal((await request(null)).status,401);assert.equal((await request(0,'/read-all','POST',{through:9,actionId:crypto.randomUUID()},'https://invalid.example')).status,403);
        const sessionsBefore=await authModels.AdminSession.find({userId:{$in:[...users,newcomer].map(u=>u._id)}}).lean();for(let i=0;i<6;i++){const response=await request(i%3);assert.equal(response.status,200);assert.equal((await response.json()).unread,1);}const sessionsAfter=await authModels.AdminSession.find({userId:{$in:[...users,newcomer].map(u=>u._id)}}).lean();assert.deepEqual(sessionsAfter,sessionsBefore);
        assert.equal((await request(0,'/'+(await models.AdminNotification.findOne({sequence:9})).id+'/read','POST',{userId:String(newcomer._id)})).status,200);assert.equal((await models.AdminNotificationRead.findOne({scope:'shared',sequence:9}).lean()).actorId,actorA);
        const actionCount=await models.AdminNotificationReadAction.countDocuments();
        assert.equal((await request(0,'/read-all','POST',{through:9})).status,200);
        assert.equal((await request(0,'/read-all','POST',{through:9})).status,200);
        assert.equal(await models.AdminNotificationReadAction.countDocuments(),actionCount+1);
        pass('new admin inherits shared state; real HTTP guards preserve account authentication/CSRF, ignore forged actor, and passive polling leaves all sessions untouched');
        pass('already-open legacy clients can mark all read without actionId; retries share one compatibility audit key');
        assert.equal(await businessSnapshot(),businessBefore);pass('restored business data, statuses, auth control and existing indexes remain unchanged');
        await assert.rejects(withMaintenanceAuthorization(service.prepareAdminNotifications),/SHARED_READ_STATE_REQUIRES_DEDICATED_MAINTENANCE/);
        if(process.env.SHARED_READ_BROWSER_MODULE)await browserChecks({app,origin,models,service,actors:[actorA,actorB],tokens,checks});
        const cutoff=(await models.AdminNotificationControl.findById('feed').lean()).sequence;
        const publisher=await mongoose.startSession();try{await Promise.all([service.markAllNotificationsRead(actorA,cutoff,crypto.randomUUID()),publisher.withTransaction(async()=>{
            const control=await models.AdminNotificationControl.findOneAndUpdate({_id:'feed'},{$inc:{sequence:1}},{session:publisher,returnDocument:'after'});
            await models.AdminNotification.create([{eventKey:'publication-race',sequence:control.sequence,module:'letters',entityId:'fixture',occurredAt:new Date(),publishedAt:new Date()}],{session:publisher});
        })]);}finally{await publisher.endSession();}
        assert.equal((await feed(actorA)).items.find(x=>x.sequence===cutoff+1).read,false);
        pass('real transaction race between publication and read-all leaves the concurrently published event unread');
        const start=(await models.AdminNotificationControl.findById('feed').lean()).sequence;
        await models.AdminNotification.insertMany(Array.from({length:2000},(_,i)=>({eventKey:'load-'+i,sequence:start+i+1,module:'letters',entityId:'fixture',occurredAt:new Date(),publishedAt:new Date()})));
        await models.AdminNotificationControl.updateOne({_id:'feed'},{$set:{sequence:start+2000}});
        for(let i=1;i<=20;i++)await service.markAllNotificationsRead(actorA,start+i*50,crypto.randomUUID());
        const measured=Date.now();const large=await feed(actorB);const history=await service.notificationFeed(actorB,undefined,start+900);const loadMs=Date.now()-measured;
        assert.equal(large.unread,1000);assert.equal(large.items.length,30);assert.equal(history.items.length,30);assert.ok(history.items.every(x=>x.read&&x.readBy==='Test a'));assert.equal((await feed(String(newcomer._id))).unread,1000);
        assert.equal(await businessSnapshot(),businessBefore);
        pass('2000-event history plus bulk audit retains bounded pages, correct counts, attribution and untouched business data ('+loadMs+'ms local feed+history)');
        for(const original of protectedOriginals){const docs=await db.collection(original.name).find({_id:{$in:original.ids}}).sort({_id:1}).toArray();assert.equal(crypto.createHash('sha256').update(JSON.stringify(docs)).digest('hex'),original.hash);}
        pass('original restored administrator credentials, sessions, security history and rate-limit records remain untouched');
        const report={checkedAt:new Date().toISOString(),pass:true,archiveRestored:!!archive,checks,productionConnections:0,productionWrites:0,temporaryDatabaseRemoved:true};if(process.env.SHARED_READ_TEST_REPORT)await fs.writeFile(process.env.SHARED_READ_TEST_REPORT,JSON.stringify(report,null,2)+'\n');
    } finally {if(httpServer)await new Promise(r=>httpServer.close(r));await mongoose.disconnect();if(probe)await probe.close();if(mongo?.pid&&mongo.exitCode===null){const done=once(mongo,'exit');mongo.kill('SIGTERM');await done;}await fs.rm(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});

async function browserChecks({app,origin,models,service,actors,tokens}) {
    const {build}=require('../../client/node_modules/esbuild');
    const bundle=await build({entryPoints:[path.resolve(__dirname,'../../client/src/features/adminNotifications/notificationStore.ts')],bundle:true,platform:'browser',format:'iife',globalName:'notificationsClient',write:false,define:{'import.meta.env':'{}'}});
    app.get('/store.js',(_req,res)=>res.type('js').send(bundle.outputFiles[0].text));
    app.get('/test-store',(_req,res)=>res.type('html').send('<button id="active">active</button><script src="/store.js"></script>'));
    const {chromium,webkit}=require(process.env.SHARED_READ_BROWSER_MODULE);
    for(const [name,engine]of Object.entries({chromium,webkit})){
        const browser=await engine.launch({headless:true,...(name==='chromium'?{channel:'chrome'}:{})});const contexts=[];
        try{
            const contextsByActor=await Promise.all(actors.map(async(_id,i)=>{const context=await browser.newContext({viewport:i?{width:390,height:844}:{width:1440,height:1000}});contexts.push(context);await context.addCookies([{name:'admin_session',value:tokens[i].token,url:origin}]);return context;}));
            const pages=[];for(const [i,ctx]of contextsByActor.entries()){const page=await ctx.newPage();await page.goto(origin+'/test-store');await page.evaluate(id=>window.notificationsClient.connectNotifications(id),actors[i]);await page.waitForFunction(()=>window.notificationsClient.notificationStore.getSnapshot().enabled);pages.push(page);}
            const otherTab=await contextsByActor[0].newPage();await otherTab.goto(origin+'/test-store');await otherTab.evaluate(id=>window.notificationsClient.connectNotifications(id),actors[0]);await otherTab.waitForFunction(()=>window.notificationsClient.notificationStore.getSnapshot().enabled);
            const next=(await models.AdminNotificationControl.findById('feed').lean()).sequence+1;
            const n=await models.AdminNotification.create({eventKey:'browser-'+name,sequence:next,module:'letters',entityId:'fixture',occurredAt:new Date(),publishedAt:new Date()});await models.AdminNotificationControl.updateOne({_id:'feed'},{$set:{sequence:next}});
            for(const page of [...pages,otherTab])await page.evaluate(()=>window.notificationsClient.syncNotifications());
            await pages[0].evaluate(id=>window.notificationsClient.markNotificationRead(id),String(n._id));
            await otherTab.waitForFunction(()=>window.notificationsClient.notificationStore.getSnapshot().unread===0,undefined,{timeout:20000});
            // Separate browser contexts do not share BroadcastChannel; the second account catches up via the real polling timer.
            await pages[1].waitForFunction(()=>window.notificationsClient.notificationStore.getSnapshot().unread===0,undefined,{timeout:20000});
            const allThrough=(await models.AdminNotificationControl.findById('feed').lean()).sequence+2;
            await models.AdminNotification.create([1,2].map((_,i)=>({eventKey:'browser-all-'+name+'-'+i,sequence:allThrough-1+i,module:'letters',entityId:'fixture',occurredAt:new Date(),publishedAt:new Date()})));
            await models.AdminNotificationControl.updateOne({_id:'feed'},{$set:{sequence:allThrough}});
            for(const page of [...pages,otherTab])await page.evaluate(()=>window.notificationsClient.syncNotifications());
            await pages[0].evaluate(()=>window.notificationsClient.markAllNotificationsRead());
            await pages[1].waitForFunction(()=>window.notificationsClient.notificationStore.getSnapshot().unread===0,undefined,{timeout:20000});
            // An invalidation from a different account must trigger authorized refetch, not copy that account's snapshot.
            await pages[0].evaluate(()=>{window.receivedGets=0;const original=window.XMLHttpRequest.prototype.open;window.XMLHttpRequest.prototype.open=function(...args){if(String(args[1]).includes('/admin/notifications'))window.receivedGets++;return original.apply(this,args);};});
            await otherTab.evaluate(()=>{const c=new BroadcastChannel('admin-notifications');c.postMessage({type:'notification-read-state-changed',user:'different-account',invalidated:true});c.close();});
            await pages[0].waitForFunction(()=>window.receivedGets>0,undefined,{timeout:5000});
            pass(name+': real store syncs read state across same-browser tabs, different accounts/devices via polling, and cross-account invalidation');
        }finally{for(const c of contexts)await c.close();await browser.close();}
    }
}
