import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function compile(path, deps) {
    const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true}}).outputText;
    const exports = {};
    new Function('exports', 'require', js)(exports, name => { if (!(name in deps)) throw Error(name); return deps[name]; });
    return exports;
}
function hooks() {
    const values = []; let cursor = 0; const effects = [];
    return {begin() { cursor = 0; }, effects, react: {
        useState(initial) { const i = cursor++; if (!(i in values)) values[i] = initial; return [values[i], v => { values[i] = v; }]; },
        useRef(initial) { const i = cursor++; if (!(i in values)) values[i] = {current: initial}; return values[i]; },
        useCallback(fn) { return fn; }, useEffect(fn) { effects.push(fn); },
    }};
}
test('strict iframe handler filters origin/source, distinguishes unknown responses and times out without a retry', () => {
    const h = hooks(); const listeners = {}; const timers = []; const sent = [];
    const oldWindow = globalThis.window;
    globalThis.window = {addEventListener: (key, fn) => { listeners[key] = fn; }, removeEventListener() {}, setTimeout: fn => {timers.push(fn); return timers.length;}, clearTimeout() {}};
    try {
        const iframe = {current: {src: 'https://matara.pro/nedarimplus/iframe?language=he', contentWindow: {postMessage: (...args) => sent.push(args)}, style: {}, addEventListener() {}, removeEventListener() {}}};
        const responses = []; let unknown = 0, legacySuccess = 0;
        const {useNedarimIframe} = compile('../src/shared/donations/useNedarimIframe.ts', {react: h.react});
        const hook = useNedarimIframe({enabled: true, iframeRef: iframe, onResponse: value => responses.push(value), onUnknown: () => unknown++, onSuccess: () => legacySuccess++});
        h.effects[0]();
        const message = (origin, source, value) => listeners.message({origin, source, data: {Name: 'TransactionResponse', Value: value}});
        message('https://evil.test', iframe.current.contentWindow, {Status: 'OK'});
        message('https://matara.pro', {}, {Status: 'OK'});
        assert.equal(responses.length, 0);
        for (const Status of ['Ok', 'Error', 'Unexpected', undefined]) message('https://matara.pro', iframe.current.contentWindow, {Status, TransactionId: '123', CardNumber: 'never-forward'});
        assert.deepEqual(responses.map(r => r.Status), ['Ok', 'Error', 'Unexpected', undefined]);
        assert.ok(responses.every(r => !('CardNumber' in r)));
        assert.equal(legacySuccess, 0);
        hook.startPayment({Amount: 180}); timers.at(-1)();
        assert.equal(unknown, 1); assert.equal(sent.length, 1);
        assert.equal(sent[0][0].Name, 'FinishTransaction2');
    } finally {globalThis.window = oldWindow;}
});
function nodes(tree, predicate) {
    if (Array.isArray(tree)) return tree.flatMap(t => nodes(t, predicate));
    if (!tree || typeof tree !== 'object') return [];
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}
test('payment submits once, uses server amount, disables repeat and reports success only for review', async () => {
    const h = hooks(); const calls = []; const sent = []; let iframeHandlers;
    const oldStorage = globalThis.sessionStorage;
    globalThis.sessionStorage = {getItem: () => JSON.stringify({requestId: 'test', accessToken: 'test-token'})};
    try {
        const jsx = (type, props) => ({type, props});
        const request = {activityId: 'hanukkah-general', amount: 999};
        const {default: Payment} = compile('../src/pages/Campaign/components/CampaignDonationModal/CampaignIntentPayment.tsx', {
            react: h.react, 'react/jsx-runtime': {jsx, jsxs: jsx},
            axios: {get: async () => ({data: {enabled: true}}), post: async (url, data) => {
                calls.push({url, data});
                return {data: url.endsWith('/intents') ? {requestId: 'test', amount: 180, status: 'pending', submitted: false} : {Amount: 180, Tashlumim: 1, PaymentType: 'Ragil'}};
            }},
            '../../../../services/http': {apiBaseUrl: '/api'},
            '../../../../shared/donations/nedarimPayload': {buildNedarimPayload: data => data},
            '../../../../shared/donations/useNedarimIframe': {useNedarimIframe: args => {iframeHandlers = args; return {isReady: true, isPaying: false, errorText: '', startPayment: p => sent.push(p)};}},
            './CampaignPaymentFrame': {default: 'iframe-test'},
        });
        const render = () => {h.begin(); return Payment({request});};
        render(); h.effects.shift()(); await new Promise(r => setImmediate(r));
        const pay = nodes(render(), n => n.type === 'button')[0];
        await Promise.all([pay.props.onClick(), pay.props.onClick()]);
        await new Promise(r => setImmediate(r));
        assert.equal(calls.filter(c => c.url.endsWith('/submit')).length, 1);
        assert.equal(sent[0].Amount, 180);
        assert.equal(nodes(render(), n => n.type === 'button')[0].props.disabled, true);
        iframeHandlers.onResponse({Status: 'Ok', TransactionId: 'tx'}); await new Promise(r => setImmediate(r));
        assert.equal(calls.at(-1).data.outcome, 'success');
        assert.ok(nodes(render(), n => n.props?.role === 'status')[0].props.children.includes('ממתין לאישור'));
        iframeHandlers.onUnknown(); await new Promise(r => setImmediate(r));
        assert.equal(calls.filter(c => c.url.endsWith('/submit')).length, 1);
    } finally {globalThis.sessionStorage = oldStorage;}
});
