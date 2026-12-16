import { DaycareFinanceSettings } from "../models/DaycareFinanceSettings";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import { DaycareRegistration } from "../models/DaycareRegistration";
import { daycareRegistrationRoutes } from "../routes/daycareRegistrationRoutes";
import { daycareRegistrationAdminRoutes } from "../routes/admin/daycareRegistrationAdminRoutes";
import { adminAuthRoutes } from "../routes/adminAuth";
import { createRequestRateLimit } from "../middleware/requestRateLimit";
import { DAYCARE_OPENING } from "../config/daycareOpening";
import { parseInitialRegistration, registrationId, validBirthDate, israelToday, daycareAgeLabel } from "../services/daycareRegistrationValidation";
import * as whatsapp from "../services/whatsapp";

const data = { parentName: "הורה בדוי", phone: "0500000000", childName: "תינוק בדוי", birthDate: "2026-07-01" };
let clientId = 0;
const wire = async () => {
    const app = express(); app.set("trust proxy", true); app.use(express.json());
    app.use("/public", daycareRegistrationRoutes); app.use("/admin", daycareRegistrationAdminRoutes); app.use("/auth", adminAuthRoutes);
    app.post("/limited", createRequestRateLimit(2, 1000), (_req, res) => res.json({ success: true }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const ip = `127.0.0.${++clientId}`;
    const request = (path: string, body: unknown, options: { method?: string; role?: string; origin?: string; contentType?: string; fetchSite?: string } = {}) => fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${path}`, {
        method: options.method ?? "POST",
        headers: { "Content-Type": options.contentType ?? "application/json", Origin: options.origin ?? "http://localhost:5173", "X-Forwarded-For": ip, ...(options.fetchSite ? { "Sec-Fetch-Site": options.fetchSite } : {}),
            ...(options.role ? { Authorization: `Bearer ${jwt.sign({ role: options.role }, process.env.JWT_SECRET!)}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { request, close: () => new Promise<void>(resolve => server.close(() => resolve())) };
};

test("birthdates use Israel calendar, reject impossible/future dates and accept all ages", () => {
    const now = new Date("2026-12-13T23:00:00Z");
    assert.equal(israelToday(now), "2026-12-14");
    for (const value of ["2026-02-30", "2026-13-01", "not-a-date", "2027-01-01", "2026-1-01", "0000-01-01", null]) assert.equal(validBirthDate(value, now), false);
    assert.equal(validBirthDate("2026-12-14", now), true);
    assert.equal(validBirthDate("2024-02-29", now), true);
    assert.equal(daycareAgeLabel("2026-07-14", now), "5 חודשים");
    assert.equal(daycareAgeLabel("2025-10-14", now), "שנה ו־2 חודשים");
    assert.equal(daycareAgeLabel("2026-12-14", now), "פחות מחודש");
    assert.doesNotThrow(() => parseInitialRegistration({ ...data, birthDate: "2020-01-01" }));
    for (const key of Object.keys(data)) assert.throws(() => parseInitialRegistration({ ...data, [key]: "" }));
    for (const phone of ["123", "0400000000", "abc0500000000", { $ne: null }]) assert.throws(() => parseInitialRegistration({ ...data, phone }));
});

test("identity deduplicates retries, distinguishes twins and cycles", () => {
    const id = registrationId(data, DAYCARE_OPENING.id);
    assert.equal(id, registrationId({ ...data, parentName: "הורה אחר" }, DAYCARE_OPENING.id));
    assert.notEqual(id, registrationId({ ...data, childName: "תאום בדוי" }, DAYCARE_OPENING.id));
    assert.notEqual(id, registrationId(data, "another-cycle"));
});

test("public HTTP whitelists fields, fixes cycle/status, returns no PII and survives notification failure", async t => {
    t.mock.method(DaycareFinanceSettings, "findOne", () => ({ select: () => ({ lean: async () => null }) }) as never);
    let saved: any;
    t.mock.method(DaycareRegistration, "create", async (payload: any) => { saved = payload; return new DaycareRegistration(payload); });
    const notification = t.mock.method(whatsapp, "sendDaycareRegistrationWhatsApp", async () => { throw new Error("PRIVATE_PROVIDER_PAYLOAD_MUST_NOT_BE_LOGGED"); });
    const http = await wire();
    try {
        const response = await http.request("/public", { ...data, status: "נרשם", openingCycle: "other", callNotes: "secret", daycareFamilyId: "bad", _id: "bad", $set: { status: "נרשם" } });
        assert.equal(response.status, 201); assert.deepEqual(await response.json(), { success: true });
        assert.deepEqual(Object.keys(saved).sort(), ["_id", "parentName", "phone", "childName", "birthDate", "openingCycle", "status"].sort());
        assert.equal(saved.status, "מתעניין"); assert.equal(saved.openingCycle, DAYCARE_OPENING.id);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(notification.mock.callCount(), 1);
        for (const body of [{}, { ...data, birthDate: "2030-01-01" }, { ...data, birthDate: "2026-02-30" }, { ...data, phone: "123" }]) assert.equal((await http.request("/public", body)).status, 400);
        assert.equal((await http.request("/public", data, { origin: "https://chabadyafo.org", fetchSite: "cross-site" })).status, 201);
        assert.equal((await http.request("/public", data, { origin: "https://evil.example", fetchSite: "cross-site" })).status, 403);
        assert.equal((await http.request("/public", data, { origin: "", fetchSite: "cross-site" })).status, 403);
        assert.equal((await http.request("/public", data, { contentType: "text/plain" })).status, 415);
        t.mock.method(DaycareRegistration, "create", async () => { throw Object.assign(new Error("duplicate"), { code: 11000 }); });
        assert.equal((await http.request("/public", data)).status, 201);
        assert.equal(notification.mock.callCount(), 2, "duplicates must not send another notification");
        t.mock.method(DaycareRegistration, "create", async () => { throw new Error("PRIVATE_DATABASE_ERROR"); });
        const failed = await http.request("/public", data); assert.equal(failed.status, 503); assert.doesNotMatch(await failed.text(), /PRIVATE|0500000000/);
    } finally { await http.close(); }
});

test("new and legacy models remain compatible; new records need child details", async () => {
    await new DaycareRegistration({ ...data, openingCycle: DAYCARE_OPENING.id }).validate();
    await new DaycareRegistration({ parentName: data.parentName, phone: data.phone, childAge: "שנתיים", requiredHours: "עד 15:30" }).validate();
    await assert.rejects(new DaycareRegistration({ parentName: data.parentName, phone: data.phone, openingCycle: DAYCARE_OPENING.id }).validate());
});

test("admin HTTP enforces role, origin, content-type and explicit editable fields", async t => {
    let update: any;
    t.mock.method(DaycareRegistration, "findByIdAndUpdate", async (_id: any, payload: any) => { update = payload; return { ...data, ...payload.$set }; });
    const http = await wire(); const path = "/admin/daycare/public-registrations/507f1f77bcf86cd799439011";
    try {
        assert.equal((await http.request(path, { status: "נרשם" }, { method: "PATCH" })).status, 401);
        assert.equal((await http.request(path, {}, { method: "PATCH", role: "parent" })).status, 403);
        const options = { method: "PATCH", role: "admin" };
        assert.equal((await http.request(path, { status: "נרשם" }, { ...options, origin: "https://evil.example" })).status, 403);
        assert.equal((await http.request(path, {}, { ...options, contentType: "text/plain" })).status, 415);
        for (const body of [{ openingCycle: "other" }, { $set: { status: "נרשם" } }, { phone: { $ne: null } }, { birthDate: "2026-02-30" }, { childName: "" }, { parentName: " " }]) assert.equal((await http.request(path, body, options)).status, 400);
        assert.equal((await http.request(path, { ...data, phone: "050-0000000", callNotes: "", status: "שיחה בוצעה" }, options)).status, 200);
        assert.equal(update.$set.phone, data.phone); assert.equal(update.$set.callNotes, "");
    } finally { await http.close(); }
});

test("rate limit and admin password retries return 429", async () => {
    const previousPassword = process.env.ADMIN_PASSWORD; process.env.ADMIN_PASSWORD = "unit-password-only";
    const http = await wire();
    try {
        assert.equal((await http.request("/limited", {})).status, 200);
        assert.equal((await http.request("/limited", {})).status, 200);
        const limited = await http.request("/limited", {}); assert.equal(limited.status, 429); assert.ok(limited.headers.get("retry-after"));
        assert.equal((await http.request("/auth/login", { password: "unit-password-only" }, { origin: "https://chabadyafo.org", fetchSite: "cross-site" })).status, 200);
        for (let i = 0; i < 9; i++) assert.equal((await http.request("/auth/login", { password: "wrong" })).status, 401);
        assert.equal((await http.request("/auth/login", { password: "wrong" })).status, 429);
    } finally { await http.close(); if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = previousPassword; }
});

test("notification has requested fields, computed age, admin link and no payment content", () => {
    const text = whatsapp.daycareRegistrationNotificationText(data, new Date("2026-12-13T10:00:00Z"));
    for (const expected of ["הרשמה ראשונית חדשה", data.parentName, data.phone, data.childName, "01/07/2026", "5 חודשים", "https://chabadyafo.org/admin/daycare"]) assert.ok(text.includes(expected));
    assert.doesNotMatch(text, /מקדמה|שעות מועדפות/);
});
