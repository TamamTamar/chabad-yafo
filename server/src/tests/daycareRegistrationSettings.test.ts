import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { DaycareFinanceSettings } from '../models/DaycareFinanceSettings';
import { DaycareRegistration } from '../models/DaycareRegistration';
import { daycareRegistrationSettingsAdminRoutes, daycarePublicSettingsRoutes } from '../routes/daycareRegistrationSettingsRoutes';
import { daycareRegistrationRoutes } from '../routes/daycareRegistrationRoutes';
import { daycareRegistrationAdminRoutes } from '../routes/admin/daycareRegistrationAdminRoutes';
import { DEFAULT_REGISTRATION_SETTINGS, validateRegistrationSettings } from '../services/daycareRegistrationSettingsService';
import { defaultFinanceSettings } from '../routes/admin/daycareDefaults';
import * as whatsapp from '../services/whatsapp';

type Row = Record<string, any>; // Isolated in-memory model fixtures; no database or providers.
const clone = <T>(x: T): T => structuredClone(x);
const query = (value: unknown): any => ({ select: () => query(value), lean: async () => clone(value) });
const wire = async () => {
    const app = express(); app.use(express.json());
    app.use('/api/admin', daycareRegistrationSettingsAdminRoutes, daycareRegistrationAdminRoutes);
    app.use('/api/daycare', daycarePublicSettingsRoutes); app.use('/api/daycare-registrations', daycareRegistrationRoutes);
    const server = app.listen(0, '127.0.0.1'); await new Promise<void>(r => server.once('listening', r));
    const request = (path: string, method = 'GET', body?: unknown, role = 'admin', origin = 'http://localhost:5173', contentType = 'application/json') => fetch(`http://127.0.0.1:${(server.address() as {port:number}).port}/api/${path}`, {
        method, headers: { Origin: origin, 'Content-Type': contentType, ...(role ? { Authorization: `Bearer ${jwt.sign({ role }, process.env.JWT_SECRET!)}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { request, close: () => new Promise<void>(r => server.close(() => r())) };
};
const admin = 'admin/daycare/registration-settings';
function fixture(t: TestContext, initial: Row | null) {
    let row = clone(initial); const updates: Row[] = [];
    t.mock.method(mongoose, 'connect', () => { throw Error('No DB connections allowed'); });
    t.mock.method(DaycareFinanceSettings, 'findOne', () => query(row));
    t.mock.method(DaycareFinanceSettings, 'findOneAndUpdate', (filter: Row, update: Row, options: Row) => ({ lean: async () => {
        updates.push(clone(update));
        if (row?.registration && filter['registration.revision'] !== row.registration.revision) return null;
        if (row?.registration && filter.registration?.$exists === false) throw Object.assign(Error('duplicate'), { code: 11000 });
        if (!row && !options.upsert) return null;
        if (!row) row = { _id: filter._id, ...clone(update.$setOnInsert) };
        for (const [path, value] of Object.entries(update.$set)) {
            const keys = path.split('.'); let cursor = row!;
            for (const key of keys.slice(0, -1)) cursor = cursor[key] ??= {};
            cursor[keys[keys.length - 1]] = clone(value);
        }
        return clone(row);
    } }) as never);
    return { row: () => clone(row), updates };
}

test('registration model is optional, validates settings and leaves legacy defaults intact', async () => {
    const old = new DaycareFinanceSettings(clone(defaultFinanceSettings)); await old.validate();
    assert.equal(old.registration, undefined); assert.equal(old.pricePerChild, 5500);
    const current = new DaycareFinanceSettings({ ...clone(defaultFinanceSettings), registration: clone(DEFAULT_REGISTRATION_SETTINGS) }); await current.validate();
    assert.equal(current.registration?.financialTerms.billingMonths, null);
    assert.equal(current.registration?.financialTerms.prorationFormula, null);
    assert.equal(current.registration?.monthlyPrice, 4200);
});

test('GET is read-only for empty and initialized settings and uses an explicit public whitelist', async t => {
    let row: Row | null = null;
    t.mock.method(DaycareFinanceSettings, 'findOne', () => query(row));
    for (const method of ['create','updateOne','findOneAndUpdate','findByIdAndUpdate','insertMany'] as const) t.mock.method(DaycareFinanceSettings, method, () => { throw Error('Forbidden GET write'); });
    const h = await wire();
    try {
        assert.equal((await h.request(admin, 'GET', undefined, '')).status, 401);
        assert.equal((await h.request(admin, 'GET', undefined, 'parent')).status, 403);
        for (let i=0;i<2;i++) {
            const a = await (await h.request(admin)).json() as Row; assert.equal(a.data.initialized, false); assert.equal(a.data.settings.revision, 0);
            assert.deepEqual((await (await h.request('daycare/public-settings', 'GET', undefined, '')).json() as Row).data, { initialized:false, registrationOpen:true });
        }
        row = { ...clone(defaultFinanceSettings), registration: { ...clone(DEFAULT_REGISTRATION_SETTINGS), revision:1 }, internalNote:'SECRET', rent:999 };
        const data = (await (await h.request('daycare/public-settings')).json() as Row).data;
        assert.equal(data.monthlyPrice,4200); for (const name of ['financialTerms','rent','pricePerChild','revision','schoolYear','internalNote','registration']) assert.ok(!(name in data));
        row.registration.showPrice = false;
        const hidden = await (await h.request('daycare/public-settings')).text(); assert.ok(!hidden.includes('4200')); assert.ok(!hidden.includes('monthlyPrice'));
    } finally { await h.close(); }
});

test('initial save is explicit, preserves existing financial fields and supports a truly empty database', async t => {
    const f = fixture(t, { _id:'existing', ...clone(defaultFinanceSettings), pricePerChild:5500, rent:789, monthlyCashflows:[{month:'2026-11',income:12345}] });
    const before = f.row(); const h = await wire();
    try {
        const res = await h.request(admin,'PATCH',{revision:0,changes:{}}); assert.equal(res.status,200);
        assert.deepEqual({ ...f.row(),registration:undefined }, { ...before,registration:undefined });
        assert.equal(f.row()?.registration.revision,1); assert.equal(f.row()?.registration.financialTerms.depositAmount,500);
        assert.deepEqual(Object.keys(f.updates[0]),['$set']);
    } finally { await h.close(); }
});

test('empty initial save coalesces concurrent creators using the existing _id key', async t => {
    const f=fixture(t,null),h=await wire();
    try { const responses=await Promise.all([h.request(admin,'PATCH',{revision:0,changes:{}}),h.request(admin,'PATCH',{revision:0,changes:{}})]); assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]); assert.equal(f.row()?.pricePerChild,5500);assert.equal(f.row()?.registration.revision,1); } finally {await h.close();}
});

test('partial updates preserve unrelated settings and reject stale revisions and invalid fields', async t => {
    const f=fixture(t,{_id:'existing',...clone(defaultFinanceSettings),rent:777,registration:{...clone(DEFAULT_REGISTRATION_SETTINGS),revision:3}}),h=await wire();
    try {
        assert.equal((await h.request(admin,'PATCH',{revision:3,changes:{showPrice:false}})).status,200);
        assert.deepEqual(f.updates[0].$set,{'registration.showPrice':false,'registration.revision':4});
        assert.equal(f.row()?.registration.monthlyPrice,4200); assert.equal(f.row()?.rent,777);
        assert.equal((await h.request(admin,'PATCH',{revision:3,changes:{monthlyPrice:4300}})).status,409);
        assert.equal((await h.request(admin,'PATCH',{revision:4,changes:{financialTerms:{billingMonths:10}}})).status,200);
        assert.equal(f.row()?.registration.financialTerms.depositAmount,500);
        const before=f.row();
        for(const changes of [{monthlyPrice:-1},{monthlyPrice:'4200'},{ageMinMonths:13},{licenseStatus:'bad'},{weeklyHours:[]},{whatsappE164:'0537700339'},{financialTerms:{billingMonths:0}},{financialTerms:{prorationFormula:'invented'}},{pricePerChild:4200},{'registration.showPrice':false},{revision:8},{showPrice:null},{expectedOpeningMonth:['2027-01']},{schoolYear:'2027-2030'}]) assert.equal((await h.request(admin,'PATCH',{revision:5,changes})).status,400,JSON.stringify(changes));
        assert.deepEqual(f.row(),before);
        assert.equal((await h.request(admin,'PATCH',{revision:5,changes:{showPrice:true}},'','')).status,401);
        assert.equal((await h.request(admin,'PATCH',{revision:5,changes:{showPrice:true}},'parent')).status,403);
        assert.equal((await h.request(admin,'PATCH',{revision:5,changes:{showPrice:true}},'admin','https://evil.example')).status,403);
        assert.equal((await h.request(admin,'PATCH',{revision:5,changes:{}},'admin','http://localhost:5173','text/plain')).status,415);
    } finally {await h.close();}
});

test('parallel edits cannot overwrite an already updated revision', async t => {
    const f=fixture(t,{_id:'existing',...clone(defaultFinanceSettings),registration:{...clone(DEFAULT_REGISTRATION_SETTINGS),revision:1}}),h=await wire();
    try { const rs=await Promise.all([h.request(admin,'PATCH',{revision:1,changes:{monthlyPrice:4300}}),h.request(admin,'PATCH',{revision:1,changes:{monthlyPrice:4400}})]);assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);assert.equal(f.row()?.registration.revision,2); } finally {await h.close();}
});

test('public closure blocks only public inquiries; reopening, legacy operation, dedup and notifications remain intact', async t => {
    const f=fixture(t,{_id:'existing',...clone(defaultFinanceSettings),registration:{...clone(DEFAULT_REGISTRATION_SETTINGS),revision:1}});
    const notify=t.mock.method(whatsapp,'sendDaycareRegistrationWhatsApp',async()=>{});
    const create=t.mock.method(DaycareRegistration,'create',async()=>({}));
    const edit=t.mock.method(DaycareRegistration,'findByIdAndUpdate',async()=>({status:'שיחה בוצעה'}));
    const h=await wire(),payload={parentName:'הורה בדוי',phone:'0500000000',childName:'תינוק בדוי',birthDate:'2026-07-01'};
    try {
        assert.equal((await h.request(admin,'PATCH',{revision:1,changes:{registrationOpen:false,whatsappE164:'+972501111111'}})).status,200);
        const closed=await h.request('daycare-registrations','POST',payload,'');assert.equal(closed.status,403);assert.equal((await closed.json() as Row).code,'REGISTRATION_CLOSED');assert.equal(create.mock.callCount(),0);assert.equal(notify.mock.callCount(),0);
        assert.equal((await h.request('admin/daycare/public-registrations/507f1f77bcf86cd799439011','PATCH',{status:'שיחה בוצעה'})).status,200);assert.equal(edit.mock.callCount(),1);
        assert.equal((await h.request(admin,'PATCH',{revision:2,changes:{registrationOpen:true}})).status,200);
        assert.equal((await h.request('daycare-registrations','POST',payload,'')).status,201);await new Promise(r=>setImmediate(r));assert.equal(notify.mock.callCount(),1);
        t.mock.method(DaycareRegistration,'create',async()=>{throw Object.assign(Error('duplicate'),{code:11000});});
        assert.equal((await h.request('daycare-registrations','POST',payload,'')).status,201);assert.equal(notify.mock.callCount(),1);
        t.mock.method(DaycareFinanceSettings,'findOne',()=>query(null));
        assert.equal((await h.request('daycare-registrations','POST',payload,'')).status,201);
        assert.equal(f.row()?.registration.monthlyPrice,4200);
    } finally {await h.close();}
});

test('validation rejects malformed schedules, types and unknown financial terms',()=>{
    for(const patch of [{expectedOpeningMonth:['2027-01']},{schoolYear:['2026-2027']},{weeklyHours:[null,null,null,null,null,null,null]},{weeklyHours:DEFAULT_REGISTRATION_SETTINGS.weeklyHours.map(h=>({...h,day:1}))},{financialTerms:{...DEFAULT_REGISTRATION_SETTINGS.financialTerms,billingMonths:1.5}}]) assert.throws(()=>validateRegistrationSettings({...clone(DEFAULT_REGISTRATION_SETTINGS),...patch} as never));
});
