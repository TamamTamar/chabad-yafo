import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Exercise the loader's real effects with controlled requests, without a database.
function harness() {
    const requests = [];
    const state = [];
    let cursor = 0;
    let effect;
    let cleanup;
    let slug = 'dynamic-campaign';
    const source = readFileSync(new URL('../src/pages/Campaign/CampaignRoute.tsx', import.meta.url), 'utf8')
        + '\nexport { CampaignLoader };';
    const js = ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const jsx = (type, props, key) => key === undefined ? { type, props } : { type, props, key };
    const page = () => null;
    const dependencies = {
        react: {
            useState(initial) {
                const index = cursor++;
                if (!(index in state)) state[index] = initial;
                return [state[index], value => { state[index] = value; }];
            },
            useEffect(fn) { effect = fn; },
        },
        'react/jsx-runtime': { jsx, jsxs: jsx },
        'react-router-dom': { useParams: () => ({ slug }) },
        axios: { isAxiosError: error => error.isAxiosError === true },
        '../../services/campaignService': {
            getPublicCampaign(requestSlug, signal) {
                return new Promise((resolve, reject) => requests.push({ slug: requestSlug, signal, resolve, reject }));
            },
        },
        './DonationCampaignPage': { default: page, __esModule: true },
        './CampaignRoute.module.scss': {},
    };
    const exports = {};
    new Function('exports', 'require', js)(exports, name => {
        assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
        return dependencies[name];
    });
    return {
        requests, page,
        render() { cursor = 0; return exports.CampaignLoader({ slug }); },
        mount() { this.render(); cleanup = effect(); },
        unmount() { cleanup(); },
        route(fixedSlug) { return exports.default({ fixedSlug }); },
    };
}

const text = node => typeof node === 'string' ? node
    : Array.isArray(node) ? node.map(text).join('') : text(node?.props?.children ?? '');
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

test('fixed and dynamic slugs use keyed loaders', () => {
    const h = harness();
    assert.equal(h.route().props.slug, 'dynamic-campaign');
    assert.equal(h.route('hanukkah').props.slug, 'hanukkah');
    assert.equal(h.route().key, 'dynamic-campaign');
    assert.equal(h.route('hanukkah').key, 'hanukkah');
});

test('loading resolves into the shared activities page', async () => {
    const h = harness();
    assert.match(text(h.render()), /טוען את הקמפיין/);
    h.mount();
    const data = { campaign: { slug: 'dynamic-campaign' }, items: [] };
    h.requests[0].resolve(data);
    await settle();
    assert.deepEqual(h.render(), { type: h.page, props: { layout: 'activities', data } });
    h.unmount();
});

for (const [status, message] of [[404, 'הקמפיין אינו זמין כרגע.'], [500, 'טעינת הקמפיין נכשלה.']]) {
    test(`HTTP ${status} displays the appropriate error`, async () => {
        const h = harness();
        h.mount();
        h.requests[0].reject({ isAxiosError: true, response: { status } });
        await settle();
        assert.ok(text(h.render()).includes(message));
        h.unmount();
    });
}

test('network errors display a recoverable error', async () => {
    const h = harness();
    h.mount();
    h.requests[0].reject(new Error('Network unavailable'));
    await settle();
    assert.match(text(h.render()), /טעינת הקמפיין נכשלה/);
    h.unmount();
});

for (const outcome of ['resolve', 'reject']) {
    test(`unmount aborts the request and ignores a late ${outcome}`, async () => {
        const h = harness();
        h.mount();
        h.unmount();
        assert.equal(h.requests[0].signal.aborted, true);
        h.requests[0][outcome](outcome === 'resolve' ? { campaign: {}, items: [] } : new Error('Cancelled'));
        await settle();
        assert.match(text(h.render()), /טוען את הקמפיין/);
    });
}
