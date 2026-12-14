import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function compile(path, dependencies = {}) {
    const exports = {}; const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    new Function('exports', 'require', ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}}).outputText)(exports, name => {
        if (name in dependencies) return dependencies[name]; if (/\.(webp|png)$/.test(name)) return {default: name}; throw new Error(name);
    }); return exports;
}
const map = compile('../src/pages/Hanukkah/map/lightingLocations.ts');
const config = compile('../src/pages/Hanukkah/hanukkahConfig.ts', {'./map/lightingLocations': map});
const metadata = compile('../../server/src/config/hanukkahDonations.ts');
const {buildFinancialCatalog} = compile('../../server/src/services/hanukkahFinanceService.ts', {'../models/CampaignFinancialSettings': {}, '../config/hanukkahDonations': metadata});
const snapshot = JSON.parse(readFileSync(new URL('../../server/migrations/hanukkah-finance-v1.json', import.meta.url)));
const {toHanukkahPage} = compile('../src/pages/Hanukkah/hanukkahFinance.ts', {'./hanukkahConfig': config});
const catalog = () => buildFinancialCatalog(structuredClone(snapshot));
test('content stays in code while prices, quantities, availability and schedules come from one catalog', () => {
    const data = catalog(); const units = data.choices['hanukkah-kits']; units.unitPrice = 123; units.plannedQuantity = 12;
    const options = data.choices['hanukkah-central-lightings']; options.locations[0].candles = [{id: 'stable-candle', label: 'מועד מהמסד'}]; options.options[0].enabled = false;
    const page = toHanukkahPage(data);
    assert.equal(page.campaign.heroTitle, config.hanukkahContent.campaign.heroTitle);
    assert.equal(page.items.find(i => i._id === 'hanukkah-kits').donation.unitPrice, 123);
    const lighting = page.items.find(i => i._id === 'hanukkah-central-lightings'); assert.deepEqual(lighting.lightingLocations[0].schedule, ['מועד מהמסד']); assert.ok(lighting.donation.options.every(o => o.id !== 'location'));
    units.enabled = false; assert.equal(toHanukkahPage(data).items.find(i => i._id === 'hanukkah-kits').available, false);
});
test('missing prices never fall back to hard-coded content or a local financial catalog', () => {
    const data = catalog(); delete data.choices['hanukkah-kits']; assert.throws(() => toHanukkahPage(data));
    assert.ok(config.hanukkahContent.items.every(i => i.donation === undefined));
    assert.equal(/unitPrice:|amount:|plannedQuantity:/.test(readFileSync(new URL('../src/pages/Hanukkah/hanukkahConfig.ts', import.meta.url), 'utf8')), false);
});
function harness() {
    const slots = [], requests = []; let cursor = 0, effect, cleanup;
    const jsx = (type, props) => ({type, props}); const page = () => null;
    const {default: Hanukkah} = compile('../src/pages/Hanukkah/Hanukkah.tsx', {
        react: {useState(initial) {const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => {slots[index] = typeof value === 'function' ? value(slots[index]) : value;}];}, useEffect(fn) {effect = fn;}},
        'react/jsx-runtime': {jsx, jsxs: jsx}, '../Campaign/DonationCampaignPage': {default: page},
        '../Campaign/CampaignRoute.module.scss': {default: {}}, './hanukkahFinance': {toHanukkahPage},
        '../../services/hanukkahFinanceService': {getHanukkahFinance(signal) {return new Promise((resolve, reject) => requests.push({signal, resolve, reject}));}},
    });
    return {requests, page, render() {cursor = 0; return Hanukkah();}, effect() {cleanup?.(); cleanup = effect();}, unmount() {cleanup?.();}};
}
const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const settle = async () => {for (let i = 0; i < 6; i++) await Promise.resolve();};
test('loader shows loading/failure, retries and resolves database prices', async () => {
    const h = harness(); assert.ok(nodes(h.render()).some(n => n.props?.role === 'status')); h.effect(); h.requests[0].reject(Error('offline')); await settle();
    const tree = h.render(); assert.ok(nodes(tree).some(n => n.props?.role === 'alert')); nodes(tree).find(n => n.type === 'button').props.onClick(); h.render(); h.effect();
    assert.ok(h.requests[0].signal.aborted); h.requests[1].resolve(catalog()); await settle(); assert.equal(h.render().type, h.page); h.unmount();
});
test('loader ignores an unmounted request', async () => {const h = harness(); h.render(); h.effect(); h.unmount(); h.requests[0].resolve(catalog()); await settle(); assert.ok(nodes(h.render()).some(n => n.props?.role === 'status'));});
