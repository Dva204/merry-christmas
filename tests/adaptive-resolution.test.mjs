import { Experience } from '../src/scene/Experience.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveResolution } from '../src/scene/AdaptiveResolution.js';

test('isolated dips and background pauses do not trigger resizing', () => {
  const resolution = new AdaptiveResolution();
  for (const fps of [30, 30, 55, 30, 30]) assert.equal(resolution.sample(fps, 500), false);
  assert.equal(resolution.sample(1, 5000), false);
  assert.equal(resolution.sample(30, 500), false);
  assert.equal(resolution.scale, 1);
});

test('resolution drops quickly, recovers slowly and stays within bounds', () => {
  const resolution = new AdaptiveResolution();
  const feed = (fps, n) => {
    for (let i = 0; i < n; i++) resolution.sample(fps, 500);
  };
  feed(35, 3);
  assert.equal(resolution.scale, 0.9);
  feed(35, 30);
  assert.equal(resolution.scale, 0.6);
  feed(60, 11);
  assert.equal(resolution.scale, 0.6);
  assert.equal(resolution.sample(60, 500), true);
  assert.equal(resolution.scale, 0.7);
  feed(60, 60);
  assert.equal(resolution.scale, 1);
});

test('adaptive resizing never clears the frame after rendering', (t) => {
  const original = globalThis.requestAnimationFrame;
  t.after(() => {
    if (original) globalThis.requestAnimationFrame = original;
    else delete globalThis.requestAnimationFrame;
  });
  let tick;
  globalThis.requestAnimationFrame = callback => { tick = callback; };
  const events = [];
  const noop = () => {};
  const scene = {
    active: true, adaptive: new AdaptiveResolution(), fpsFrames: 0, fpsWindowStart: 0,
    elapsed: 0, introProgress: 1, dragging: new Map(), scatterFactor: 0, mode: 'TREE',
    _advanceCountdown: noop, photoFireworks: { update: noop }, targetTheme: {},
    _lerpTheme: noop, _updateCamera: noop, _updateTree: noop, renderH: 720,
    compositeMat: { uniforms: { u_time: {} } }, sparkBurst: { update: noop },
    shootingStars: [], photoWall: { update: noop }, onFirstFrame: noop, _emitStatus: noop,
    _resize: () => events.push('resize'), _renderFrame: () => events.push('draw'),
  };
  Experience.prototype._startLoop.call(scene);
  for (let ms = 40; ms <= 1560; ms += 40) tick(ms);
  assert.deepEqual(events.slice(-2), ['resize', 'draw']);
});
