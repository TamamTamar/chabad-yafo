import test from 'node:test';
import assert from 'node:assert/strict';
import {adminChange, campaignSummary, csvCell} from '../services/campaignDonationAdminService';
const row = {status: 'pending_review', activityId: 'hanukkah-general', amount: 180};
test('payment transitions require evidence and distinguish requests, dedications and actual refunds', () => {
    assert.throws(() => adminChange({...row, submittedAt: new Date()}, {action: 'cancel', reason: 'test'}, 'admin'));
    assert.throws(() => adminChange(row, {action: 'verify', reason: 'test', transactionId: 'txn'}, 'admin'));
    assert.throws(() => adminChange({...row, requestOnly: true}, {action: 'verify', reason: 'test', reference: 'checked', transactionId: 'txn'}, 'admin'));
    assert.throws(() => adminChange({...row, externalTransactionId: 'one'}, {action: 'verify', reason: 'test', reference: 'checked', transactionId: 'two'}, 'admin'));
    assert.equal(adminChange(row, {action: 'verify', reason: 'checked', reference: 'receipt', transactionId: 'txn'}, 'admin').status, 'confirmed');
    assert.throws(() => adminChange(row, {action: 'refund', refundAmount: 180, reason: 'test', reference: 'receipt'}, 'admin'));
    for (const refundAmount of [0, -1, 181, NaN, Infinity, 1.001]) assert.throws(() => adminChange({...row, status: 'confirmed'}, {action: 'refund', refundAmount, reason: 'test', reference: 'receipt'}, 'admin'));
    const refund = adminChange({...row, status: 'confirmed'}, {action: 'refund', refundAmount: 80, reason: 'test', reference: 'receipt'}, 'admin');
    assert.equal(refund.cancellation?.refundAmount, 80);
    assert.equal(adminChange({...row, dedicationText: 'test'}, {action: 'cancel_dedication', reason: 'test'}, 'admin').publishDedication, false);
    assert.throws(() => adminChange(row, {action: 'confirmed'}, 'admin'));
});
test('summary separates unverified, cancelled requests, gross and partial/full refunds', () => {
    const summary = campaignSummary([row, {...row, status: 'confirmed'}, {...row, status: 'refunded', cancellation: {refundAmount: 80}}, {...row, status: 'cancelled'}, {...row, requestOnly: true, activityId: 'hanukkah-port-children', optionId: 'main'}]);
    assert.equal(summary.received, 360); assert.equal(summary.net, 280); assert.equal(summary.pending, 180); assert.equal(summary.cancelled, 180); assert.equal(summary.refunded, 80); assert.equal(summary.count, 2); assert.equal(summary.sponsorships, 1);
});
test('CSV neutralizes formula prefixes and quotes embedded content', () => { assert.equal(csvCell('=1+2'), '"\'=1+2"'); assert.equal(csvCell('a"b'), '"a""b"'); });

test('isolated admin HTTP: authorization, duplicate reference, audit, concurrency, refund and late browser reports', {timeout: 30000}, async () => {
    const {spawn} = await import('node:child_process');
    const {mkdtemp, rm} = await import('node:fs/promises');
    const {tmpdir} = await import('node:os');
    const {join} = await import('node:path');
    const mongoose = (await import('mongoose')).default;
    const express = (await import('express')).default;
    const jwt = (await import('jsonwebtoken')).default;
    const {CampaignDonationIntent: Intent} = await import('../models/CampaignDonationIntent');
    const {campaignDonationAdminRoutes} = await import('../routes/admin/campaignDonationAdminRoutes');
    const {campaignDonationRoutes} = await import('../routes/campaignDonationRoutes');
    const {createHash} = await import('node:crypto');
    const dir = await mkdtemp(join(tmpdir(), 'campaign-admin-unit-'));
    const child = spawn('mongod', ['--bind_ip','127.0.0.1','--port','27051','--dbpath',dir,'--logpath',join(dir,'mongo.log')], {env:{PATH:process.env.PATH}, stdio:'ignore'});
    let spawnError: Error | undefined; child.on('error', e => {spawnError = e;});
    const app = express(); app.use(express.json()); app.use('/admin', campaignDonationAdminRoutes); app.use('/public', campaignDonationRoutes);
    const server = app.listen(0, '127.0.0.1');
    try {
        for (let i = 0; i < 50; i++) {
            if (spawnError) throw spawnError;
            try {await mongoose.connect('mongodb://127.0.0.1:27051/campaign_admin_unit', {autoIndex:false,serverSelectionTimeoutMS:200}); break;} catch {await new Promise(r=>setTimeout(r,100));}
        }
        await Intent.createCollection(); await Intent.createIndexes();
        const address = server.address() as {port:number}; const base = `http://127.0.0.1:${address.port}`;
        const secret = process.env.JWT_SECRET || 'unit-admin-only'; process.env.JWT_SECRET = secret;
        const headers = {'Content-Type':'application/json', Authorization: `Bearer ${jwt.sign({role:'admin',sub:'unit-admin',label:'מנהל בדיקה'}, secret)}`};
        const call = (path:string, body?:any, auth=true) => fetch(base+path, {method:body?'POST':'GET', headers:auth?headers:{'Content-Type':'application/json'}, ...(body?{body:JSON.stringify(body)}:{})});
        assert.equal((await call('/admin', undefined, false)).status,401);
        const offline = {activityId:'hanukkah-general',source:'cash',amount:180,firstName:'ישראל',lastName:'בדיקה',phone:'0501234567',email:'unit@example.invalid',reason:'קבלה נבדקה',reference:'cash-001'};
        const created = await call('/admin',offline); assert.equal(created.status,201); const {id} = await created.json() as any;
        assert.equal((await call('/admin',offline)).status,409);
        const mutate=(body:any)=>call(`/admin/${id}/actions`,body);
        assert.equal((await mutate({action:'cancel',revision:0,reason:'test'})).status,400);
        assert.equal((await mutate({action:'edit',revision:0,...offline,firstName:'עדכון'})).status,200);
        assert.equal((await mutate({action:'thank_you',revision:0})).status,409);
        assert.equal((await mutate({action:'refund',revision:1,reason:'בוצע החזר',reference:'refund-receipt',refundAmount:80})).status,200);
        const stored = await Intent.findById(id).lean(); assert.equal(stored?.audit.length,3); assert.equal(stored?.cancellation?.actorId,'unit-admin'); assert.equal(stored?.status,'refunded');
        const list = await call('/admin'); const payload = await list.json() as any; assert.equal(payload.summary.net,100); assert.equal(payload.rows[0].accessHash,undefined); assert.equal(payload.rows[0].requestHash,undefined);
        const token = 'a'.repeat(64); const requestId='11111111-1111-4111-8111-111111111111';
        await Intent.create({_id:requestId,accessHash:createHash('sha256').update(token).digest('hex'),requestHash:'test',campaignId:'hanukkah',activityId:'hanukkah-general',amount:180,currency:'ILS',expiresAt:new Date(),submittedAt:new Date(),status:'refunded',cancellation:{refundAmount:180}});
        process.env.HANUKKAH_PAYMENTS_ENABLED='true';
        await call('/public/report',{requestId,accessToken:token,outcome:'success',transactionId:'late-report'},false);
        assert.equal((await Intent.findById(requestId))?.status,'refunded');
    } finally {
        await new Promise<void>(r=>server.close(()=>r())); await mongoose.disconnect(); child.kill('SIGTERM');
        await new Promise<void>(r=>{if(child.exitCode!==null || child.signalCode)r();else child.once('exit',()=>r());});
        await rm(dir,{recursive:true,force:true});
        delete process.env.HANUKKAH_PAYMENTS_ENABLED;
    }
});
