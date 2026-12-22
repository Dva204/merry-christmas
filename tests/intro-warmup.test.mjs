import test from 'node:test';
import assert from 'node:assert/strict';
import { Experience } from '../src/scene/Experience.js';
import { PhotoFireworks } from '../src/scene/PhotoFireworks.js';

test('warming the first draw restores hidden objects even if the photo pass fails', async () => {
  const card = { visible: false };
  const group = { visible: false };
  const meteor = { visible: false };
  const photoFireworks = new PhotoFireworks();
  let target;
  const experience = Object.assign(Object.create(Experience.prototype), {
    active: true, rafId: null, renderH: 900, mainTarget: {}, quadMesh: {}, compositeMat: {},
    photoFireworks, shootingStars: [{ mesh: meteor }],
    photoWall: { group, items: [{ tex: { image: {} }, cardGroup: card }] },
    _resize() {}, _updateCamera() {}, _updateTree() {},
    _renderFrame() { assert.equal(meteor.visible, true); },
    renderer: {
      setRenderTarget(value) { target = value; },
      async compileAsync() {},
      clearDepth() {},
      render() {
        assert.ok(group.visible && card.visible);
        throw new Error('draw failed');
      },
    },
  });
  await assert.rejects(experience.prepareIntro(), /draw failed/);
  assert.equal(target, null);
  assert.equal(experience.quadMesh.material, experience.compositeMat);
  assert.deepEqual([card.visible, group.visible, meteor.visible], [false, false, false]);
  assert.equal(photoFireworks.playing, false);
  assert.equal(photoFireworks.slots.length, 1);
  photoFireworks.dispose();
});
