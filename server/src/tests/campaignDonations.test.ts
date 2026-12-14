import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';
import express from 'express';
import { CampaignDonationIntent as Intent } from '../models/CampaignDonationIntent';
import { validateCampaignDonation as validateFromCatalog } from '../services/campaignDonationValidation';
import { campaignDonationRoutes } from '../routes/campaignDonationRoutes';
import {buildFinancialCatalog} from '../services/hanukkahFinanceService';
import {CampaignFinancialSettings} from '../models/CampaignFinancialSettings';
const financialSnapshot = require('../../migrations/hanukkah-finance-v1.json');
const choices = buildFinancialCatalog(financialSnapshot).choices;
const validate = (body: any) => validateFromCatalog(body, choices);
const body = () => ({campaignId: 'hanukkah', activityId: 'hanukkah-general', optionId: 'amount-180', amount: 180, currency: 'ILS', donor: {firstName: 'ישראל', lastName: 'ישראלי', phone: '0501234567', email: 'donor@example.org'}, dedicationType: 'לזכות', dedicationText: 'משפחת ישראלי', anonymous: true, publishName: true, publishDedication: false});
test('server catalog rejects manipulated amounts, currency, options, quantities, locations and dedication', () => {
    for (const patch of [{amount: 1}, {currency: 'USD'}, {activityId: '__proto__'}, {optionId: 'fake'}, {dedicationText: ''}, {dedicationText: 'א'.repeat(251)}, {publishName: 'true'}, {activityId: 'hanukkah-kits', quantity: 1.5, amount: 150}, {activityId: 'hanukkah-central-lightings', optionId: 'evening', amount: 180, locationId: 'נמל יפו', candleId: 'invented'}]) assert.throws(() => validate({...body(), ...patch}));
    for (const amount of [0.99, NaN, Infinity, 1.001, 100001]) assert.throws(() => validate({...body(), optionId: 'custom', amount}));
    assert.equal(validate({...body(), optionId: 'custom', amount: 12.5}).amount, 12.5);
    assert.equal(validate({...body(), activityId: 'hanukkah-kits', quantity: 3, amount: 300}).amount, 300);
    const result = validate(body());
    assert.equal(result.publishName, false); assert.equal(result.publishDedication, false);
    assert.equal(result.dedicationText, 'משפחת ישראלי');
    assert.equal(validate({...body(), dedicationType: 'ללא הקדשה', publishDedication: true}).dedicationText, '');
    assert.equal(validate({...body(), activityId: 'hanukkah-port-children', optionId: 'main', amount: 10200}).requestOnly, true);
});

test('isolated Mongo/HTTP flow: idempotence, atomic claim, expiry, unknown, late success, duplicate transaction and flags', {timeout: 30000}, async () => {
    // Own disposable process, empty environment, random dbpath and loopback port. Never reads .env.
    const dir = await mkdtemp(join(tmpdir(), 'hanukkah-unit-'));
    const child = spawn('mongod', ['--bind_ip', '127.0.0.1', '--port', '27049', '--dbpath', dir, '--logpath', join(dir, 'mongo.log')], {env: {PATH: process.env.PATH}, stdio: 'ignore'});
    let spawnError: Error | undefined; child.on('error', e => { spawnError = e; });
    const app = express(); app.use(express.json()); app.use(campaignDonationRoutes);
    const server = app.listen(0, '127.0.0.1');
    try {
        for (let i = 0; i < 40; i++) {
            if (spawnError) throw spawnError;
            try { await mongoose.connect('mongodb://127.0.0.1:27049/hanukkah_unit', {serverSelectionTimeoutMS: 200, autoIndex: false}); break; }
            catch { await new Promise(r => setTimeout(r, 100)); }
        }
        const info = await mongoose.connection.db!.admin().command({serverStatus: 1});
        assert.equal(info.pid, child.pid, 'Only connect to Mongo owned by this test');
        const address = server.address() as {port: number};
        const post = async (path: string, data: any) => {
            const res = await fetch(`http://127.0.0.1:${address.port}${path}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
            return {code: res.status, data: await res.json() as any};
        };
        const auth = {requestId: '11111111-1111-4111-a111-111111111111', accessToken: 'a'.repeat(64)};
        delete process.env.HANUKKAH_PAYMENTS_ENABLED;
        assert.equal((await post('/intents', {...body(), ...auth})).code, 503);
        process.env.HANUKKAH_PAYMENTS_ENABLED = 'true';
        assert.equal((await post('/intents', {...body(), ...auth})).code, 503, 'missing indexes fails closed');
        await Intent.createCollection(); await Intent.createIndexes();
        await CampaignFinancialSettings.create(financialSnapshot);
        process.env.HANUKKAH_NEDARIM_MOSAD = 'unit-only'; process.env.HANUKKAH_NEDARIM_API_VALID = 'unit-only';
        process.env.DAYCARE_DONATION_CALLBACK_SECRET = 'unit-only-callback-secret';
        const created = await Promise.all([post('/intents', {...body(), ...auth}), post('/intents', {...body(), ...auth})]);
        assert.ok(created.every(r => r.code === 201 || r.code === 200));
        assert.equal(await Intent.countDocuments(), 1);
        assert.equal(JSON.stringify(created).includes('donor@example.org'), false);
        const saved = await Intent.findById(auth.requestId);
        assert.equal(saved?.dedicationText, 'משפחת ישראלי'); assert.equal(saved?.publishName, false);
        assert.ok(saved?.createdAt); assert.ok(saved?.expiresAt);
        assert.equal((await post('/intents', {...body(), ...auth, dedicationText: 'different'})).code, 409);
        assert.equal((await post('/intents', {...body(), ...auth, amount: 1})).code, 400);
        assert.equal((await Intent.findById(auth.requestId))?.amount, 180);
        const claims = await Promise.all([post('/submit', auth), post('/submit', auth)]);
        assert.deepEqual(claims.map(r => r.code).sort(), [200, 409]);
        const payload = claims.find(r => r.code === 200)!.data;
        assert.equal(payload.Amount, 180); assert.equal(payload.PaymentType, 'Ragil'); assert.equal(payload.Tashlumim, 1);
        assert.ok(payload.CallBack.includes('/campaigns/hanukkah/donations/nedarim-callback/'));
        assert.ok(payload.Param2); assert.equal(payload.Param1, auth.requestId);
        assert.equal((await Intent.findById(auth.requestId))?.status, 'pending_review');
        await post('/report', {...auth, outcome: 'unknown'});
        const callbackPath = `/nedarim-callback/${auth.requestId}/${payload.Param2}`;
        const callback = async (path: string, data: any) => fetch(`http://127.0.0.1:${address.port}${path}`, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(data)});
        assert.equal((await callback(`/nedarim-callback/${auth.requestId}/bad`, {Status: 'OK', Amount: 180})).status, 401);
        assert.equal((await callback(callbackPath, {Status: 'OK', Amount: 1, TransactionId: 'WRONG-AMOUNT'})).status, 200);
        assert.equal((await Intent.findById(auth.requestId))?.externalTransactionId, undefined);
        delete process.env.HANUKKAH_PAYMENTS_ENABLED;
        assert.equal((await callback(callbackPath, {Status: 'OK', Amount: 180, TransactionId: 'TX-1', CardNumber: 'DO-NOT-STORE'})).status, 200);
        assert.equal((await Intent.findById(auth.requestId))?.status, 'pending_review');
        assert.equal((await callback(callbackPath, {Status: 'OK', Amount: 180, TransactionId: 'TX-1'})).status, 200);
        process.env.HANUKKAH_PAYMENTS_ENABLED = 'true';
        assert.equal((await post('/submit', auth)).code, 409);
        await post('/report', {...auth, outcome: 'success', transactionId: 'TX-1', cardNumber: 'DO-NOT-STORE'});
        assert.equal((await post('/report', {...auth, outcome: 'success', transactionId: 'TX-2'})).code, 409, 'one intent cannot replace its transaction reference');
        await post('/report', {...auth, outcome: 'failed'});
        assert.equal((await Intent.findById(auth.requestId))?.status, 'pending_review');
        assert.equal(JSON.stringify(await Intent.findById(auth.requestId)).includes('DO-NOT-STORE'), false);
        const second = {...auth, requestId: '22222222-2222-4222-a222-222222222222'};
        await post('/intents', {...body(), ...second}); await post('/submit', second);
        assert.equal((await post('/report', {...second, outcome: 'success', transactionId: 'TX-1'})).code, 409);
        assert.equal(await Intent.countDocuments({externalTransactionId: 'TX-1'}), 1);
        await post('/report', {...second, outcome: 'failed'});
        assert.equal((await Intent.findById(second.requestId))?.status, 'failed');
        assert.equal((await post('/submit', second)).code, 409);
        const third = {...auth, requestId: '33333333-3333-4333-a333-333333333333'};
        await post('/intents', {...body(), ...third});
        await Intent.updateOne({_id: third.requestId}, {$set: {expiresAt: new Date(0)}});
        assert.equal((await post('/submit', third)).code, 409);
        await post('/report', {...third, outcome: 'cancelled'});
        assert.equal((await Intent.findById(third.requestId))?.status, 'cancelled');
        const sponsor = {...auth, requestId: '44444444-4444-4444-a444-444444444444'};
        const sponsorship = await post('/intents', {...body(), ...sponsor, activityId: 'hanukkah-port-children', optionId: 'main', amount: 10200});
        assert.equal(sponsorship.data.requestOnly, true); assert.equal((await post('/submit', sponsor)).code, 409);
        assert.equal((await post('/submit', {...auth, accessToken: 'b'.repeat(64)})).code, 409);
        assert.equal(await Intent.countDocuments({status: 'confirmed'}), 0);
    } finally {
        await mongoose.disconnect(); await new Promise<void>(r => server.close(() => r()));
        if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise(r => child.once('exit', r)); }
        await rm(dir, {recursive: true, force: true});
        delete process.env.HANUKKAH_PAYMENTS_ENABLED; delete process.env.HANUKKAH_NEDARIM_MOSAD; delete process.env.HANUKKAH_NEDARIM_API_VALID; delete process.env.DAYCARE_DONATION_CALLBACK_SECRET;
    }
});
