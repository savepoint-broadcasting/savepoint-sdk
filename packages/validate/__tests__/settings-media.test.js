/**
 * Contract 0.7's settings additions: an asset drawn from the station's media library (first-party only), conditions
 * on the kind of media file picked, and numbers that may be left blank.
 *
 * Run: node --test packages/validate/__tests__/settings-media.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, fieldStates, MEDIA_KINDS, validateManifest, validateValues } from '../index.js';
import { valueProblem } from '../values.js';
import { kinds, loadFixture } from './helpers.js';

const PICTURE = 1;
const manifest = () => structuredClone(loadFixture('bundled-track-element').manifest);
const picture = (m) => m.elements[PICTURE];
const byExtension = (path) => ({ mp4: 'video', webm: 'video', gif: 'animated-image', webp: 'animated-image', png: 'image' })[path.split('.').pop()] ?? null;

test('the media kinds are image, animated image and video', () => {
  assert.deepEqual([...MEDIA_KINDS], ['image', 'animated-image', 'video']);
});

test('a media asset, a blank number and mediaKind conditions load in a bundled first-party 0.7 package', () => {
  assert.deepEqual(validateManifest(manifest(), { bundled: true }).failures, []);
});

test('the media library is for first-party elements only', () => {
  const m = manifest();
  m.id = 'com.example.track';
  m.publisher = 'com.example';
  m.elements.forEach((element) => { element.id = element.id.replace('fm.savepoint.example-track', 'com.example.track'); });
  const result = validateManifest(m, { bundled: true });
  const paths = result.failures.filter((f) => f.kind === 'first-party-only').map((f) => f.path);
  assert.ok(paths.includes('elements[1].settings.parameters[0].source'), paths.join(', '));
  assert.match(result.failures.find((f) => f.path.endsWith('.source')).message, /media library, which is for elements shipped inside SavePoint only/);
});

test('a package written before 0.7 may not use the media source or a blank number', () => {
  const m = manifest();
  m.sdk = '^0.6.0';
  const paths = validateManifest(m, { bundled: true }).failures.filter((f) => f.kind === 'field-not-allowed').map((f) => f.path);
  assert.ok(paths.includes('elements[1].settings.parameters[0].source'));
  assert.ok(paths.includes('elements[1].settings.parameters[1].nullable'));
});

test('mediaKind tests a single media asset and nothing else', () => {
  for (const [owner, target] of [[2, 'clip_end_seconds'], [1, 'loop']]) {
    const m = manifest();
    picture(m).settings.parameters[owner].visibleWhen = { param: target, mediaKind: ['video'] };
    assert.deepEqual(kinds(validateManifest(m, { bundled: true })), ['condition-value-invalid'], target);
  }
  const multiple = manifest();
  Object.assign(picture(multiple).settings.parameters[0], { multiple: true, nullable: undefined, default: [] });
  delete picture(multiple).settings.parameters[0].nullable;
  assert.ok(kinds(validateManifest(multiple, { bundled: true })).includes('condition-value-invalid'), 'a list of media is refused');
  const unknownKind = manifest();
  picture(unknownKind).settings.parameters[2].visibleWhen = { param: 'media_url', mediaKind: ['audio'] };
  assert.ok(!validateManifest(unknownKind, { bundled: true }).ok, 'audio is not a media kind');
});

test('a mediaKind condition holds by the host classifier, and never without one', () => {
  const video = { param: 'media_url', mediaKind: ['video'] };
  const moving = { param: 'media_url', mediaKind: ['video', 'animated-image'] };
  const host = { mediaKind: byExtension };
  assert.equal(evaluateCondition(video, { media_url: '/media/clip.mp4' }, host), true);
  assert.equal(evaluateCondition(video, { media_url: '/media/still.png' }, host), false);
  assert.equal(evaluateCondition(moving, { media_url: '/media/loop.gif' }, host), true);
  assert.equal(evaluateCondition(video, { media_url: '/media/odd.xyz' }, host), false, 'an unknown kind never matches');
  assert.equal(evaluateCondition(video, { media_url: null }, host), false, 'no media picked');
  assert.equal(evaluateCondition(video, { media_url: '/media/clip.mp4' }), false, 'no classifier');
  assert.equal(evaluateCondition({ not: video }, { media_url: '/media/still.png' }, host), true, 'combinators pass the host down');
});

test('fieldStates shows media-only controls once the picked file is of that kind', () => {
  const settings = picture(manifest()).settings;
  const host = { mediaKind: byExtension };
  const base = { media_url: null, clip_end_seconds: null, loop: false, loop_animation: true, loop_reverse: false };
  const shown = (values) => Object.entries(fieldStates(settings, { ...base, ...values }, host)).filter(([, s]) => s.visible).map(([id]) => id);
  assert.deepEqual(shown({}), ['media_url']);
  assert.deepEqual(shown({ media_url: '/media/clip.mp4' }), ['media_url', 'clip_end_seconds', 'loop']);
  assert.deepEqual(shown({ media_url: '/media/still.png' }), ['media_url']);
});

test('visibility chains only through the branch of an any that holds (contract 0.7)', () => {
  const settings = picture(manifest()).settings;
  const host = { mediaKind: byExtension };
  const base = { clip_end_seconds: null, loop: false, loop_animation: true, loop_reverse: false };
  const reverse = (values) => fieldStates(settings, { ...base, ...values }, host).loop_reverse.visible;
  // A looping video: the video branch holds and names loop, which shows; loop_animation is hidden but only named by
  // the other branch, so it does not hide loop in reverse.
  assert.equal(reverse({ media_url: '/media/clip.mp4', loop: true }), true);
  assert.equal(reverse({ media_url: '/media/clip.mp4', loop: false }), false);
  // A looping animated image: the other branch, the same way round.
  assert.equal(reverse({ media_url: '/media/loop.webp' }), true);
  assert.equal(reverse({ media_url: '/media/loop.webp', loop_animation: false }), false);
  assert.equal(reverse({ media_url: '/media/still.png', loop: true }), false);
});

test('a blank number is null only where the parameter allows it', () => {
  const settings = picture(manifest()).settings;
  assert.deepEqual(validateValues(settings, { media_url: null, clip_end_seconds: null, loop: false }).ok, true);
  assert.equal(valueProblem({ type: 'float', min: 0, max: 10 }, null), 'must be a number; set nullable to allow none');
  assert.equal(valueProblem({ type: 'int', min: 0, max: 10, nullable: true }, null), null);
  const strict = manifest();
  delete picture(strict).settings.parameters[1].nullable;
  assert.deepEqual(kinds(validateManifest(strict, { bundled: true })), ['param-default-invalid']);
});

test('a media path may run to 1024 characters, where a preset reference stops at 200', () => {
  const media = { type: 'asset', source: 'media', nullable: true };
  const presets = { type: 'asset', source: 'presets', nullable: true };
  assert.equal(valueProblem(media, `/media/${'a'.repeat(1017)}`), null);
  assert.match(valueProblem(media, `/media/${'a'.repeat(1018)}`), /1024 characters or fewer/);
  assert.match(valueProblem(presets, 'a'.repeat(201)), /200 characters or fewer/);
});
