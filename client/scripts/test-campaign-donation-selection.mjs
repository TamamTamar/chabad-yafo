import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function compile(relativePath, extraSource = '', dependencies = {}) {
    const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8').replaceAll('import.meta.env.DEV', 'false') + extraSource;
    const js = ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const exports = {};
    new Function('exports', 'require', js)(exports, name => {
        if (name in dependencies) return dependencies[name];
        if (name.endsWith('/CampaignIntentPayment')) return {};
        if (name === 'react' || name === 'react/jsx-runtime' || name === 'react-hook-form' || name.endsWith('/CampaignDonorFields') || /\.(scss|webp|png)$/.test(name)) return {};
        throw new Error(`Unexpected runtime dependency: ${name}`);
    });
    return exports;
}

const mapLocations = compile('../src/pages/Hanukkah/map/lightingLocations.ts');
const {hanukkahContent} = compile('../src/pages/Hanukkah/hanukkahConfig.ts', '', {'./map/lightingLocations': mapLocations});
const metadata = compile('../../server/src/config/hanukkahDonations.ts');
const {buildFinancialCatalog} = compile('../../server/src/services/hanukkahFinanceService.ts', '', {'../models/CampaignFinancialSettings': {}, '../config/hanukkahDonations': metadata});
const snapshot = JSON.parse(readFileSync(new URL('../../server/migrations/hanukkah-finance-v1.json', import.meta.url), 'utf8'));
const {toHanukkahPage} = compile('../src/pages/Hanukkah/hanukkahFinance.ts', '', {'./hanukkahConfig': {hanukkahContent}});
const hanukkahConfig = toHanukkahPage(buildFinancialCatalog(snapshot));
// Expose only for the isolated calculation test; production exports stay components only.
const { resolveSelection } = compile('../src/pages/Campaign/components/CampaignDonationSelection.tsx', '\nexport { resolveSelection };');
const configFor = id => hanukkahConfig.items.find(item => item._id === `hanukkah-${id}`).donation;

test('all seven contribution menus use the requested prices', () => {
    for (const [id, amounts] of [
        ['new-menorahs', [3500, 1800, 770, 360]],
        ['central-lightings', [1000, 180, 100]],
        ['port-children', [10200, 5000, 770, 500, 200, 180]],
        ['buildings-businesses', [300, 100]],
        ['light-parade', [300, 100]],
        ['general', [180, 360, 770, 1800, 5000, 10000]],
    ]) {
        const config = configFor(id);
        assert.deepEqual(config.options.map(option => option.amount), amounts);
        for (const option of config.options) {
            assert.equal(resolveSelection(config, option.id, '999999', '').amount, option.amount);
        }
        assert.equal(resolveSelection(config, 'unknown-option', '', '').amount, null);
        assert.ok(config.options.some(option => option.id === config.initialOptionId));
    }
    assert.equal(hanukkahConfig.items.length, 7);
    assert.equal(configFor('new-menorahs').plannedQuantity, 2);
});

test('all quick unit choices and a manual quantity calculate the total', () => {
    const config = configFor('kits');
    assert.deepEqual(config.quickQuantities, [1, 3, 5, 10, 18, 50, 100]);
    assert.equal(config.plannedQuantity, 300);
    for (const quantity of [...config.quickQuantities, 7, 301]) {
        const selection = resolveSelection(config, '', '', String(quantity));
        assert.equal(selection.quantity, quantity);
        assert.equal(selection.amount, quantity * 100);
    }
    // Planned distribution is not stock availability or a purchase limit.
    assert.equal(resolveSelection(config, '', '', '301').amount, 30100);
});

test('invalid, fractional and unsafe quantities never produce a valid total', () => {
    for (const quantity of ['', '0', '-1', '1.5', '1e2', '1,000', 'abc', '9007199254740991']) {
        assert.equal(resolveSelection(configFor('kits'), '', '', quantity).amount, null, quantity);
    }
});

test('free amounts accept agorot without silently truncating malformed input', () => {
    const config = configFor('general');
    for (const [raw, amount] of [['180', 180], ['12.50', 12.5], ['12,50', 12.5], [' 1.01 ', 1.01]]) {
        assert.equal(resolveSelection(config, 'custom', raw, '').amount, amount);
    }
    for (const raw of ['', '0', '-1', '0.99', '12.345', '1e3', 'Infinity', 'NaN', '12abc', '1,800', '900719925474099100']) {
        assert.equal(resolveSelection(config, 'custom', raw, '').amount, null, raw);
    }
});

test('each location has its own schedule with no invented candle availability', () => {
    const config = configFor('central-lightings');
    assert.deepEqual(config.locations.map(location => location.label), ['שוק הפשפשים', 'נמל יפו', 'תיאטרון גשר', 'בית חב״ד', 'פארק החורשות']);
    assert.ok(config.locations.every(location => location.candles.length === 0));
    assert.deepEqual(config.options.filter(option => option.requiresCandle).map(option => option.amount), [180]);
});

function nodes(tree, match) {
    if (Array.isArray(tree)) return tree.flatMap(node => nodes(node, match));
    if (!tree || typeof tree !== 'object') return [];
    return [...(match(tree) ? [tree] : []), ...nodes(tree.props?.children, match)];
}
function selectionHarness(item, initialLocation) {
    const slots = []; let cursor = 0;
    const jsx = (type, props) => ({ type, props });
    const { default: Selection } = compile('../src/pages/Campaign/components/CampaignDonationSelection.tsx', '', {
        react: { useId: () => 'test', useEffect() {}, useRef: () => ({ current: null }),
            useState(initial) { const id = cursor++; if (!(id in slots)) slots[id] = typeof initial === 'function' ? initial() : initial;
                return [slots[id], value => { slots[id] = typeof value === 'function' ? value(slots[id]) : value; }]; } },
        'react/jsx-runtime': { jsx, jsxs: jsx },
        'react-hook-form': { useForm: () => ({ register() {}, trigger() {}, formState: { errors: {}, isValid: false } }) },
    });
    return () => { cursor = 0; return Selection({ item, initialLocation, onClose() {} }); };
}
const button = (tree, text) => nodes(tree, node => node.type === 'button' && node.props.children === text)[0];

test('all seven activities enter details inside the same flow and keep payment disabled', () => {
    for (const item of hanukkahConfig.items) {
        const render = selectionHarness(item, 'נמל יפו');
        const next = button(render(), 'המשך לפרטי ההקדשה');
        assert.equal(next.props.disabled, false, item.title);
        next.props.onClick();
        assert.ok(nodes(render(), node => node.type === 'form').length, item.title);
        assert.equal(button(render(), 'המשך לתשלום').props.disabled, true);
        button(render(), 'חזרה לבחירת התרומה').props.onClick();
        assert.ok(button(render(), 'המשך לפרטי ההקדשה'));
    }
});

test('location and actual candle selection are mandatory when required', () => {
    const item = hanukkahConfig.items.find(item => item.donation?.locations);
    const render = selectionHarness(item);
    assert.equal(button(render(), 'המשך לפרטי ההקדשה').props.disabled, true);
    const selected = selectionHarness(item, 'נמל יפו');
    nodes(selected(), node => node.type === 'input' && node.props.value === 'evening')[0].props.onChange();
    assert.equal(button(selected(), 'המשך לפרטי ההקדשה').props.disabled, true, 'no invented schedule');
    // Only a candle explicitly supplied for the chosen location enables this choice.
    const scheduled = structuredClone(item);
    scheduled.donation.locations[1].candles = [{ id: 'configured', label: 'נר שהוגדר לבדיקה' }];
    const available = selectionHarness(scheduled, 'נמל יפו');
    nodes(available(), node => node.type === 'input' && node.props.value === 'evening')[0].props.onChange();
    assert.equal(button(available(), 'המשך לפרטי ההקדשה').props.disabled, true);
    nodes(available(), node => node.type === 'select' && node.props.id.endsWith('-candle'))[0].props.onChange({ target: { value: 'configured' } });
    assert.equal(button(available(), 'המשך לפרטי ההקדשה').props.disabled, false);
});

test('privacy opt-ins default off, anonymity revokes name consent, and back preserves dedication', () => {
    const render = selectionHarness(hanukkahConfig.items.find(item => item._id === 'hanukkah-port-children'));
    button(render(), 'המשך לפרטי ההקדשה').props.onClick();
    const checks = () => nodes(render(), node => node.type === 'input' && node.props.type === 'checkbox');
    assert.ok(checks().every(node => node.props.checked === false));
    checks()[1].props.onChange({ target: { checked: true } });
    checks()[0].props.onChange({ target: { checked: true } });
    assert.equal(checks()[1].props.checked, false);
    assert.equal(checks()[1].props.disabled, true);
    nodes(render(), node => node.type === 'select')[0].props.onChange({ target: { value: 'לזכות' } });
    nodes(render(), node => node.type === 'textarea')[0].props.onChange({ target: { value: 'בדיקת הקדשה' } });
    checks()[2].props.onChange({ target: { checked: true } });
    button(render(), 'חזרה לבחירת התרומה').props.onClick();
    button(render(), 'המשך לפרטי ההקדשה').props.onClick();
    assert.equal(nodes(render(), node => node.type === 'textarea')[0].props.value, 'בדיקת הקדשה');
    assert.equal(checks()[0].props.checked, true);
    assert.equal(checks()[2].props.checked, true);
    nodes(render(), node => node.type === 'textarea')[0].props.onChange({ target: { value: '   ' } });
    assert.equal(checks()[2].props.checked, false);
    assert.equal(checks()[2].props.disabled, true);
});

test('reused donor fields keep legacy rules and validate the details-only variant accessibly', () => {
    const jsx = (type, props) => ({ type, props });
    const { default: DonorFields } = compile('../src/pages/Campaign/components/CampaignDonationModal/CampaignDonorFields.tsx', '', {
        react: { useId: () => 'donor' }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    });
    const rules = {};
    const tree = DonorFields({ detailsOnly: true, errors: {}, register: (name, options) => { rules[name] = options; return { name }; } });
    assert.equal(nodes(tree, node => node.type === 'input').length, 4);
    for (const name of ['firstName', 'lastName']) {
        assert.equal(rules[name].setValueAs('   '), '');
        assert.equal(rules[name].minLength.value, 2);
        assert.equal(rules[name].pattern.value.test('123'), false);
        assert.equal(rules[name].pattern.value.test('ישראל'), true);
    }
    assert.equal(rules.phone.pattern.value.test('0501234567'), true);
    assert.equal(rules.phone.pattern.value.test('123'), false);
    assert.equal(rules.email.pattern.value.test('donor@example.com'), true);
    assert.equal(rules.email.pattern.value.test('bad'), false);
    for (const input of nodes(tree, node => node.type === 'input')) {
        assert.ok(nodes(tree, node => node.type === 'label' && node.props.htmlFor === input.props.id).length);
        assert.ok(input.props['aria-describedby']);
    }
    const legacy = {};
    DonorFields({ errors: {}, register: (name, options) => { legacy[name] = options; return { name }; } });
    assert.equal(legacy.firstName.setValueAs, undefined);
    assert.equal(legacy.firstName.pattern, undefined);
    assert.equal(legacy.phone.pattern.value.source, rules.phone.pattern.value.source);
});
