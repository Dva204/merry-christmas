import assert from 'node:assert/strict';
import test from 'node:test';
import { BlessingFinale } from '../src/ui/BlessingFinale.js';
import { Controls } from '../src/ui/Controls.js';
import { sanitizeManifest } from '../supabase/functions/tree-share/validation.mjs';

test('keeps optional firework text in shared blessings and bounds both fields', () => {
  const shareId = '12345678-1234-4123-8123-123456789abc';
  const blessing = { to: 'For You', lines: ['Merry Christmas'] };
  const manifest = { photos: [], files: [], blessing };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, blessing);

  manifest.blessing = {
    ...blessing,
    sender: '  Alex  ',
    fireworkText: '  Wishing you joy' + '!'.repeat(24),
  };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: 'Alex',
    fireworkText: ('Wishing you joy' + '!'.repeat(24)).slice(0, 24),
  });

  manifest.blessing = { ...blessing, sender: 'A'.repeat(20), fireworkText: ' ' };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: 'A'.repeat(16),
  });
});

test('the show without photos mixes single and consecutive bursts half a second apart', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const noop = () => {};
  let frame;
  globalThis.requestAnimationFrame = (render) => { frame = render; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  for (const [width, height, count, minRadius] of [[390, 844, 8, 90], [1280, 720, 10, 155]]) {
    let now = 0;
    let radius = 0;
    const flashes = new Map();
    const ctx = {
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 30 }),
      getImageData: () => ({ data: [] }),
      setTransform: noop, clearRect: noop, fillRect: noop, fillText: noop, strokeText: noop,
      beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
      drawImage(_sprite, left, top, diameter) {
        const x = Math.round(left + diameter / 2);
        const y = Math.round(top + diameter / 2);
        if (diameter >= 40 && !flashes.has(`${x},${y}`)) flashes.set(`${x},${y}`, { x, y, now });
        if (now === 1080 && this.strokeStyle === '#ffc877') {
          const first = flashes.values().next().value;
          radius = Math.max(radius, Math.hypot(x - first.x, y - first.y));
        }
      },
    };
    const canvas = { getContext: () => ctx, setAttribute: noop };
    globalThis.window = { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) };
    globalThis.document = { createElement: () => canvas };
    const finale = new BlessingFinale(canvas, () => ({ accent: '#ffd082', textColor: '#fff7e2' }));
    const complete = t.mock.fn();
    Controls.prototype.playFireworksWithoutPhotos.call({ finale, blessing: {} }, complete);

    for (; frame && now <= 15000; now += 40) frame(now);

    const sideBursts = [...flashes.values()].filter((flash) => flash.x !== width / 2);
    assert.equal(sideBursts.length, count);
    assert.ok(radius > minRadius, `Burst radius ${radius} should exceed ${minRadius}`);
    for (let index = 1; index < sideBursts.length; index++) {
      const gap = sideBursts[index].now - sideBursts[index - 1].now;
      assert.ok(gap >= 460 && gap <= 540, `Unexpected gap of ${gap} ms`);
    }
    const sides = sideBursts.map(({ x }) => x < width / 2 ? 'L' : 'R').join('');
    for (const pattern of ['LL', 'RR', 'LRL', 'RLR']) {
      assert.ok(sides.includes(pattern), `Missing ${pattern} in ${sides}`);
    }
    assert.equal(complete.mock.callCount(), 1);

    // Windows can request reduced motion even on a fast desktop.
    globalThis.window.matchMedia = () => ({ matches: true });
    flashes.clear();
    const events = [];
    const gentle = new BlessingFinale(canvas, finale.getTheme, sound => events.push(sound));
    let sparks = 0;
    ctx.drawImage = (_sprite, _x, _y, diameter) => {
      assert.ok(diameter < 40);
      sparks++;
    };
    gentle.play({}, noop);
    for (now = 0; now <= 2800; now += 40) frame(now);
    assert.ok(sparks > 0);
    assert.equal(events[0], 'launch');
    assert.equal(events.slice(0, events.indexOf('chime')).filter(s => s === 'burst').length, 7);
    assert.equal(events.at(-1), 'chime');
    gentle.cancel();
  }
});

function mockOpening(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const element = () => ({
    children: [],
    textContent: '',
    classList: { add: t.mock.fn(), remove() {}, toggle() {}, contains: () => true },
    appendChild(child) { this.children.push(child); },
    remove() {},
  });
  globalThis.document = { createElement: element };
  globalThis.localStorage = { getItem: () => null };
  globalThis.requestAnimationFrame = () => {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.requestAnimationFrame;
  });

  return Object.assign(Object.create(Controls.prototype), {
    blessing: { to: 'A', lines: ['Hi', ''] },
    blessingModal: element(),
    introPoetry: element(),
    poetryToEl: element(),
    poetryLinesEl: element(),
    poetryRunId: 0,
    poetryTimers: [],
    experience: {
      mode: 'TREE', photoFireworks: { playing: false }, cancelCountdown() {},
      photoWall: { items: [] },
      startCountdown: t.mock.fn(), startPhotoFireworks: t.mock.fn(),
    },
    finale: { cancel() {}, play: t.mock.fn() },
    _preloadBlessingFonts: async () => true,
    _waitForBlessingFonts: async () => true,
  });
}

test('fades the blessing for three seconds after the last character before starting fireworks', async (t) => {
  const controls = mockOpening(t);
  await controls.playIntroPoetry();

  const line = controls.poetryLinesEl.children[0];
  const startedFading = () => controls.introPoetry.classList.add.mock.calls
    .some((call) => call.arguments[0] === 'is-fading');
  t.mock.timers.tick(313);
  assert.equal(line.textContent, 'H');
  assert.equal(startedFading(), false);
  t.mock.timers.tick(1);
  assert.equal(line.textContent, 'Hi');
  assert.equal(startedFading(), true);
  t.mock.timers.tick(2999);
  assert.equal(controls.finale.play.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(controls.finale.play.mock.callCount(), 1);
  const completeOpening = controls.finale.play.mock.calls[0].arguments[1];
  assert.equal(controls.experience.startPhotoFireworks.mock.callCount(), 0);
  completeOpening();
  assert.equal(controls.experience.startPhotoFireworks.mock.callCount(), 1);
  assert.equal(controls.experience.startCountdown.mock.callCount(), 0);
});

test('keeps the default opening blessing and skips automatic fireworks on an empty first visit', async (t) => {
  const controls = mockOpening(t);
  controls.blessing = controls._loadBlessing();
  const playback = [];
  controls.onOpeningPlaybackChange = () => playback.push(controls.openingPlaying);
  await controls.playIntroPoetry();
  t.mock.timers.tick(3000);
  assert.ok(controls.poetryLinesEl.children[0].textContent.length > 0);
  t.mock.timers.tick(6000);
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.equal(controls.finale.play.mock.callCount(), 0);
  assert.deepEqual(playback, [true, false]);
});

test('cancelling the opening stops its playback and pending fireworks', async (t) => {
  const controls = mockOpening(t);
  const playback = [];
  controls.onOpeningPlaybackChange = () => playback.push(controls.openingPlaying);
  await controls.playIntroPoetry();
  controls.cancelIntroPoetry();
  t.mock.timers.tick(5000);
  assert.deepEqual(playback, [true, false]);
  assert.equal(controls.finale.play.mock.callCount(), 0);
});

test('automatic fireworks still play with a saved signer, firework text, or uploaded photo', async (t) => {
  const controls = mockOpening(t);
  const playOpening = async () => {
    await controls.playIntroPoetry();
    t.mock.timers.tick(9000);
    t.mock.timers.tick(3000);
  };
  for (const field of ['sender', 'fireworkText']) {
    controls.blessing = { ...controls._loadBlessing(), [field]: 'Alex' };
    controls.finale.play.mock.resetCalls();
    await playOpening();
    assert.equal(controls.finale.play.mock.callCount(), 1);
  }
  controls.blessing = controls._loadBlessing();
  controls.finale.play.mock.resetCalls();
  let finishLoading;
  controls.storedPhotosReady = new Promise(resolve => { finishLoading = resolve; });
  await playOpening();
  assert.equal(controls.finale.play.mock.callCount(), 0);
  controls.experience.photoWall.items.push({ dataUrl: 'uploaded-photo' });
  finishLoading();
  await Promise.resolve();
  assert.equal(controls.finale.play.mock.callCount(), 1);
});

const previous = {
  to: 'Gửi bạn thân yêu',
  lines: [
    'Merry Christmas!',
    'Chúc bạn một mùa đông đầy yêu thương và may mắn.',
    'Dẫu ngày mai có bao điều bất ngờ,',
    'mong chúng ta luôn bình an và ấm áp.',
    'Chúc bạn những ngày tươi sáng, tràn đầy niềm vui.',
  ],
};

test('refreshes the old saved greeting without changing custom messages or signatures', (t) => {
  const saved = { ...previous, sender: 'Minh', fireworkText: 'Noël' };
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: () => JSON.stringify(saved) },
  });
  const result = Controls.prototype._loadBlessing();
  assert.equal(result.to, 'Gửi Hạnh,');
  assert.ok(result.lines.includes('mỗi khi thấy tin nhắn của em.'));
  assert.equal(result.sender, saved.sender);
  assert.equal(result.fireworkText, saved.fireworkText);
  saved.lines = ['Lời chúc riêng'];
  assert.deepEqual(Controls.prototype._loadBlessing(), saved);
});
