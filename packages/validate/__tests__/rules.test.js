/**
 * One failing case for every failure kind the conformance corpus does not already reach, and a check that the
 * corpus and this table together reach every kind in ERROR_KINDS, so no rule ships without a failing fixture.
 *
 * Run: node --test packages/validate/__tests__/rules.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ERROR_KINDS, LIMITS, validateDeclaration, validateManifest, validatePackage, validatePresetFile } from '../index.js';
import { applyOps, bytes, CORPUS, kinds, loadFixture, makeJpegHeader, makePng } from './helpers.js';

const visualizer = () => loadFixture('bundled-visualizer');
const vendorPack = () => loadFixture('vendor-preset-pack');

function packageWith(fixture, ops, options = {}) {
  const changed = applyOps(fixture, ops);
  return validatePackage(changed.manifest, changed.files, { ...fixture.options, ...options });
}

function manifestWith(fixture, ops, options = {}) {
  const changed = applyOps(fixture, ops);
  return validateManifest(changed.manifest, { ...fixture.options, ...options });
}

function settingsWith(change) {
  const settings = structuredClone(visualizer().manifest.elements[0].settings);
  change(settings);
  return validateDeclaration(settings);
}

const set = (pathKeys, value) => ({ op: 'set', path: pathKeys, value });
const el = (...keys) => ['elements', 0, ...keys];
const param = (index, ...keys) => el('settings', 'parameters', index, ...keys);

function bigPng(width, height) {
  const png = makePng(1, 1);
  const view = new DataView(png.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return png;
}

const CASES = [
  ['field-type', () => manifestWith(vendorPack(), [set(['sdk'], 5)])],
  ['field-type', () => validateManifest({ sdk: '^0.1.0', id: () => 1 })],
  ['field-length', () => manifestWith(vendorPack(), [set(['rights', 'terms', 'version'], '')])],
  ['field-range', () => manifestWith(vendorPack(), [set(el('requires', 'minCores'), 0)])],
  ['field-count', () => manifestWith(vendorPack(), [set(['elements'], [])])],
  ['field-duplicate', () => manifestWith(vendorPack(), [set(el('tags'), ['ambient', 'ambient'])])],
  ['field-name', () => manifestWith(vendorPack(), [set(['rights', 'terms', 'files', 'xx'], 'terms/xx.md')])],
  ['field-not-allowed', () => manifestWith(vendorPack(), [set(el('watermark'), { applies: false })])],
  ['field-not-allowed', () => settingsWith((s) => { s.parameters[2].min = 1; })],
  ['engine-retired', () => manifestWith(visualizer(), [set(['engines'], ['butterchurn@2']), set(el('runtime', 'engine'), 'butterchurn@2')])],
  ['runtime-tier-mismatch', () => manifestWith(vendorPack(), [set(el('runtime', 'tier'), 0)])],
  ['output-not-allowed', () => manifestWith(visualizer(), [set(el('surfaces'), ['track-components']), set(el('outputs'), ['audio'])])],
  ['element-id-duplicate', () => {
    const fixture = visualizer();
    const second = { ...structuredClone(fixture.manifest.elements[0]) };
    return manifestWith(fixture, [set(['elements', 1], second)]);
  }],
  ['entitlement-fields', () => manifestWith(vendorPack(), [set(['rights', 'entitlement'], { source: 'vendor-signed' })])],
  ['preset-id-duplicate', () => manifestWith(vendorPack(), [set(el('presets', 1, 'id'), 'slow-tide')])],
  ['preset-file-duplicate', () => manifestWith(vendorPack(), [set(el('presets', 1, 'file'), 'presets/Slow-Tide.json')])],
  ['param-id-duplicate', () => settingsWith((s) => { s.parameters[3].id = 'order'; })],
  ['group-id-duplicate', () => settingsWith((s) => { s.groups.push({ id: 'motion' }); })],
  ['group-missing', () => settingsWith((s) => { delete s.parameters[0].group; })],
  ['group-empty', () => settingsWith((s) => { s.groups.push({ id: 'colors' }); })],
  ['param-range-invalid', () => settingsWith((s) => { s.parameters[4].min = 400; })],
  ['param-range-invalid', () => settingsWith((s) => { s.parameters.push({ id: 'count', type: 'int', min: 0, max: 10, step: 0.5, default: 1, group: 'motion' }); })],
  ['param-replaced-by-unknown', () => settingsWith((s) => { s.parameters[7].deprecated = { replacedBy: 'missing' }; })],
  ['condition-shape', () => settingsWith((s) => { s.parameters[4].visibleWhen = { param: 'advance', eq: 'auto', neq: 'manual' }; })],
  ['condition-shape', () => settingsWith((s) => { s.parameters[4].visibleWhen = { all: [{ param: 'advance', eq: 'auto' }], any: [{ param: 'order', eq: 'random' }] }; })],
  ['condition-value-invalid', () => settingsWith((s) => { s.parameters[4].visibleWhen = { param: 'advance', eq: 'sometimes' }; })],
  ['condition-value-invalid', () => settingsWith((s) => { s.parameters[4].visibleWhen = { param: 'advance', in: ['auto', 3] }; })],
  ['condition-cycle', () => settingsWith((s) => {
    s.parameters[2].visibleWhen = { param: 'advance', eq: 'auto' };
    s.parameters[3].enabledWhen = { param: 'order', eq: 'random' };
  })],
  ['condition-too-deep', () => settingsWith((s) => {
    s.parameters[4].visibleWhen = { not: { not: { not: { not: { param: 'advance', eq: 'auto' } } } } };
  })],
  ['key-modifier-only', () => settingsWith((s) => { s.parameters[9].defaultKeys = [{ code: 'ShiftLeft', ctrl: true }]; })],
  ['key-reserved', () => settingsWith((s) => { s.parameters[9].defaultKeys = [{ code: 'KeyK', meta: true }]; })],
  ['effect-invalid', () => settingsWith((s) => { s.parameters[14].effect = { kind: 'randomize', params: ['order'] }; })],
  ['effect-invalid', () => settingsWith((s) => { s.parameters[14].effect = { kind: 'reset', params: ['order'], group: 'motion' }; })],
  ['field-not-allowed', () => settingsWith((s) => { s.parameters[14].defaultKeys = [{ code: 'KeyR', ctrl: true, shift: true, alt: false }]; })],
  ['migration-id-unknown', () => settingsWith((s) => {
    s.settingsVersion = 2;
    s.migrations = [{ from: 1, to: 2, steps: [{ fill: { id: 'speed', value: 1 } }] }];
  })],
  ['migration-step-invalid', () => settingsWith((s) => {
    s.settingsVersion = 2;
    s.migrations = [{ from: 1, to: 2, steps: [{ remove: { id: 'order' } }] }];
  })],
  ['migration-step-invalid', () => settingsWith((s) => {
    s.settingsVersion = 2;
    s.migrations = [{ from: 1, to: 2, steps: [{ coerceBool: { id: 'order' } }] }];
  })],
  ['migration-value-invalid', () => settingsWith((s) => {
    s.settingsVersion = 2;
    s.migrations = [{ from: 1, to: 2, steps: [{ mapValues: { id: 'order', map: { shuffle: 'sometimes' } } }] }];
  })],
  ['migration-value-invalid', () => settingsWith((s) => {
    s.settingsVersion = 2;
    s.migrations = [{ from: 1, to: 2, steps: [{ fill: { id: 'interval_seconds', value: 1000 } }] }];
  })],
  ['factory-preset-duplicate', () => settingsWith((s) => { s.factoryPresets.push({ id: 'slow', values: { order: 'random' } }); })],
  ['factory-preset-invalid', () => settingsWith((s) => { s.factoryPresets[0].values.cut_next = true; })],
  ['factory-preset-invalid', () => settingsWith((s) => { s.factoryPresets[0].values.order = 'shuffle'; })],
  ['settings-too-large', () => settingsWith((s) => {
    s.parameters[1].default = Array.from({ length: 1000 }, (_, i) => `example-preset-${String(i).padStart(4, '0')}`);
  })],
  ['listing-invalid', () => validatePackage(vendorPack().manifest, 'not a list', {})],
  ['listing-invalid', () => validatePackage(vendorPack().manifest, [{ path: 'icon.png', content: 42 }], {})],
  ['file-extension-not-allowed', () => manifestWith(vendorPack(), [set(el('presets', 0, 'file'), 'presets/slow-tide.txt')])],
  ['file-content-missing', () => {
    const fixture = vendorPack();
    const files = fixture.files.map((file) => (file.path === 'icon.png' ? { path: 'icon.png' } : file));
    return validatePackage(fixture.manifest, files, fixture.options);
  }],
  ['file-size-mismatch', () => {
    const fixture = vendorPack();
    const files = fixture.files.map((file) => (file.path === 'icon.png' ? { ...file, size: 1 } : file));
    return validatePackage(fixture.manifest, files, fixture.options);
  }],
  ['file-too-large', () => {
    const fixture = vendorPack();
    const big = new Uint8Array(LIMITS.maxFileBytes + 1);
    big.set(makePng(256, 256));
    const files = fixture.files.map((file) => (file.path === 'icon.png' ? { path: 'icon.png', content: big } : file));
    return validatePackage(fixture.manifest, files, fixture.options);
  }],
  ['package-too-large', () => {
    const fixture = vendorPack();
    const extra = Array.from({ length: 17 }, (_, i) => ({ path: `presets/padding-${i}.json`, size: LIMITS.maxFileBytes }));
    return validatePackage(fixture.manifest, [...fixture.files, ...extra], fixture.options);
  }],
  ['package-too-many-files', () => {
    const fixture = vendorPack();
    const extra = Array.from({ length: LIMITS.maxFiles }, (_, i) => ({ path: `presets/padding-${i}.json`, size: 0 }));
    return validatePackage(fixture.manifest, [...fixture.files, ...extra], fixture.options);
  }],
  ['image-too-large', () => packageWith(vendorPack(), [{ op: 'setFile', file: 'presets/textures/noise.png', base64: Buffer.from(bigPng(5000, 5000)).toString('base64') }])],
  ['preset-too-large', () => validatePresetFile('x'.repeat(LIMITS.maxPresetBytes + 1), 'big.json')],
];

for (const [kind, run] of CASES) {
  test(`reports ${kind}`, () => {
    const result = run();
    assert.equal(result.ok, false);
    assert.ok(kinds(result).includes(kind), `expected ${kind}, got ${kinds(result).join(', ') || 'nothing'}`);
  });
}

// The archive and release record kinds come from packages/archive, whose own suites prove they reach each one.
const ARCHIVE_KIND = /^(archive|record)-/;

test('the corpus and this table reach every failure kind', () => {
  const { cases } = JSON.parse(readFileSync(path.join(CORPUS, 'invalid.json'), 'utf8'));
  const reached = new Set([...cases.flatMap((item) => item.expect), ...CASES.map(([kind]) => kind)]);
  const missing = ERROR_KINDS.filter((kind) => !ARCHIVE_KIND.test(kind) && !reached.has(kind));
  assert.deepEqual(missing, []);
});

test('a JPEG thumbnail is read by its header', () => {
  const result = packageWith(loadFixture('bundled-preset-pack'), [
    set(el('presets', 1, 'thumbnail'), 'presets/grid-pulse.jpg'),
    { op: 'addFile', file: 'presets/grid-pulse.jpg', base64: Buffer.from(makeJpegHeader(160, 90)).toString('base64') },
  ]);
  assert.deepEqual(result.failures, []);
});

test('a host-standard watermark names no file', () => {
  const result = packageWith(visualizer(), [set(el('watermark', 'mark'), 'host-standard'), { op: 'removeFile', file: 'elements/reactive/mark.png' }]);
  assert.deepEqual(result.failures, []);
});

test('a pre-release version passes in developer mode', () => {
  const result = manifestWith(vendorPack(), [set(['version'], '1.1.0-beta.2')], { developerMode: true });
  assert.deepEqual(result.failures, []);
});

test('the host engine list passes when it ships the engine', () => {
  const result = manifestWith(visualizer(), [], { hostEngines: ['butterchurn@3'] });
  assert.deepEqual(result.failures, []);
});

test('unknown options are a programming error', () => {
  assert.throws(() => validateManifest(vendorPack().manifest, { strict: true }), TypeError);
});

test('a manifest failure still reports a stray script in the listing', () => {
  const fixture = vendorPack();
  const changed = applyOps(fixture, [set(['price'], 1), { op: 'addFile', file: 'run.sh', text: 'echo' }]);
  const result = validatePackage(changed.manifest, changed.files, fixture.options);
  assert.ok(kinds(result).includes('field-unknown'));
  assert.ok(kinds(result).includes('file-type-refused'));
});

test('failures are frozen and carry plain messages without dashes', () => {
  const result = manifestWith(vendorPack(), [set(['price'], 1), set(['sdk'], '^0.9.0')]);
  for (const item of result.failures) {
    assert.ok(Object.isFrozen(item));
    assert.ok(!/[\u2013\u2014]/.test(item.message));
    assert.ok(!/^(No|Never|Don't|Nothing)\b/.test(item.message));
  }
  assert.ok(Object.isFrozen(result.failures));
  assert.equal(bytes('a').length, 1);
});

test('a first-party element may draw its own periodic title as its watermark (contract 0.2)', () => {
  const fixture = visualizer();
  const changed = applyOps(fixture, [
    set(['elements', 0, 'watermark'], { applies: true, removedBy: 'watermark_off', mark: 'element-title' }),
    { op: 'removeFile', file: 'elements/reactive/mark.png' },
  ]);
  const result = validatePackage(changed.manifest, changed.files, fixture.options);
  assert.deepEqual(result.failures, []);
  // The title names no file, so nothing is looked up for it.
  assert.ok(!kinds(result).includes('file-missing'));
});

test('the studio\'s own keys are refused as defaults, each with its reason (SDK 0.3.1)', () => {
  const chords = [
    [{ code: 'KeyS', ctrl: true }, 'saving the scene'],
    [{ code: 'KeyS', ctrl: true, shift: true }, 'saving the scene'],
    [{ code: 'KeyM' }, 'talking while held'],
    [{ code: 'KeyM', shift: true }, 'talking while held'],
    [{ code: 'KeyM', ctrl: true, shift: true }, 'talking while held'],
    [{ code: 'KeyM', alt: true, shift: true }, 'talking while held'],
    [{ code: 'Digit3' }, 'showing a scene'],
    [{ code: 'Numpad9' }, 'showing a scene'],
  ];
  for (const [chord, why] of chords) {
    const result = settingsWith((s) => { s.parameters[9].defaultKeys = [chord]; });
    const failure = result.failures.find((f) => f.kind === 'key-reserved');
    assert.ok(failure, `${JSON.stringify(chord)} is refused`);
    assert.match(failure.message, new RegExp(`the studio keeps it for ${why}`));
  }
  // A scene key with a modifier, and Ctrl M (kept by the desktop app already), are judged on their own terms.
  const shifted = settingsWith((s) => { s.parameters[9].defaultKeys = [{ code: 'Digit3', shift: true }]; });
  assert.ok(!kinds(shifted).includes('key-reserved'));
});
