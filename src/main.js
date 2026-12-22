import { Experience } from './scene/Experience.js';
import { HandController } from './interaction/HandController.js';
import { Controls } from './ui/Controls.js';
import { setupMobileLandscape } from './ui/MobileLandscape.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { PhotoStore } from './storage/PhotoStore.js';
import { readTreeShare, treeShareUrl } from './storage/TreeShare.js';

const gift = document.getElementById('gift');
const openGift = document.getElementById('open-gift');
const canvas = document.getElementById('scene');
const errorOverlay = document.getElementById('webgl-error');
const errorTitle = document.getElementById('webgl-error-title');
const errorText = document.getElementById('webgl-error-text');
const sharedId = new URL(location.href).searchParams.get('s');
let sharedTree;

function showFatalError(msg) {
  gift.close();
  errorText.textContent = msg;
  errorOverlay.classList.remove('hidden');
  if (sharedId === null) return;

  const fallback = document.getElementById('share-fallback');
  fallback.classList.remove('hidden');
  const makeTree = document.createElement('a');
  makeTree.href = treeShareUrl();
  makeTree.className = 'tool-btn';
  makeTree.textContent = 'Tạo cây của tôi';
  errorTitle.textContent = sharedTree?.greeting || 'Không mở được cây thông được chia sẻ';
  fallback.replaceChildren();
  if (sharedTree) {
    const blessing = document.createElement('p');
    blessing.textContent = [sharedTree.blessing?.to, ...(sharedTree.blessing?.lines || [])].filter(Boolean).join('\n');
    const grid = document.createElement('div');
    grid.className = 'photo-grid';
    for (const photo of sharedTree.photos) {
      const original = document.createElement('a');
      original.className = 'photo-thumb-card';
      original.href = photo.url;
      const img = document.createElement('img');
      img.src = photo.url;
      img.alt = 'Xem ảnh được chia sẻ';
      img.loading = 'lazy';
      original.append(img);
      grid.append(original);
    }
    fallback.append(blessing, grid);
  }
  fallback.append(makeTree);
}

async function start() {
  const response = await fetch('/api/memories', { cache: 'no-store' });
  if (response.status === 401) {
    location.reload();
    return;
  }
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Trang này cần máy chủ bảo vệ bằng mật mã. Hãy mở bằng npm start hoặc npm run dev.');
  }
  const memories = sharedId === null ? await response.json() : [];
  const sound = new SoundEngine({ deferStart: true });
  const tryUnlockAudio = (e) => {
    if (e.target?.closest?.('#btn-sound, #btn-music-next')) return;
    if (!gift.open) sound.unlock({ fromGesture: true });
  };
  for (const evt of ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown']) {
    window.addEventListener(evt, tryUnlockAudio, { capture: true, passive: true });
  }
  const unlockInWeChat = () => sound.unlock({ fromGesture: true });
  if (typeof window.WeixinJSBridge?.invoke === 'function') {
    window.WeixinJSBridge.invoke('getNetworkType', {}, unlockInWeChat);
  } else {
    document.addEventListener('WeixinJSBridgeReady', unlockInWeChat, { once: true });
  }
  document.addEventListener('visibilitychange', () => sound.setPageHidden(document.hidden));

  if (sharedId !== null) {
    errorTitle.textContent = 'Đang mở cây thông được chia sẻ';
    errorText.textContent = 'Đang tải ảnh và lời chúc…';
    errorOverlay.classList.remove('hidden');
    sharedTree = await readTreeShare(sharedId);
    errorOverlay.classList.add('hidden');
  }
  gift.showModal();
  gift.addEventListener('cancel', event => event.preventDefault());
  gift.addEventListener('keydown', event => event.stopPropagation());
  const sky = gift.querySelector('.gift-sky');
  for (let i = 0; i < 125; i++) {
    const star = document.createElement('i');
    star.className = i < 35 ? 'snow' : 'star';
    star.style.left = Math.random() * 100 + '%';
    star.style.top = Math.random() * 100 + '%';
    star.style.animationDelay = -Math.random() * 16 + 's';
    star.style.animationDuration = (i < 35 ? 9 + Math.random() * 10 : 2 + Math.random() * 4) + 's';
    sky.appendChild(star);
  }
  let controls = null;
  let landscape;
  const syncPlayback = () => landscape?.setPlaying(
    !experience.introCompleted || Boolean(controls?.openingPlaying) || experience.photoFireworks.playing
  );

  const photoStore = sharedTree ? null : new PhotoStore();

  const experience = new Experience(canvas, {
    deferIntro: true,
    onStatus: (info) => controls?.updateStatus(info),
    onError: (msg) => showFatalError(msg),
    onSpark: () => sound.playSpark((experience._ndc?.x || 0) * 0.65),
    onFireworkSound: (type, detail) => sound.playFireworkEvent(type, detail),
    onFirstFrame: () => {
      sound.markSceneReady();
      setTimeout(() => {
        if (sound.isPendingUnlock) controls?.showAutoplayHint();
      }, 180);
    },
    onIntroStart: () => {
      document.body.classList.add('intro-pending');
      controls?.cancelIntroPoetry();
      syncPlayback();
    },
    onIntroReveal: () => document.body.classList.remove('intro-pending'),
    onIntroComplete: () => {
      controls?.playIntroPoetry();
      syncPlayback();
      if (!document.getElementById('btn-cam')?.hidden) handController.schedulePreload();
    },
    onFocusChange: (photoId) => {
      controls?.syncModeUI();
      if (photoId) sound.playSfx('flip');
    },
    onReticleUpdate: (st) => controls?.updateReticle(st),
    onCanvasTap: () => landscape?.toggleControls(),
    onPhotoFireworksChange: (playing, failed) => {
      controls?.syncPhotoFireworksUI(playing, failed);
      syncPlayback();
    },
    playPhotoFinale: complete => controls.playPhotoFinale(complete),
    playFireworksWithoutPhotos: (complete) => controls.playFireworksWithoutPhotos(complete),
  });

  const handController = new HandController({
    video: document.getElementById('webcam-video'),
    previewCanvas: document.getElementById('webcam-canvas'),
    onStateChange: (st) => controls?.handleCamState(st),
    onGestureLabel: (text, active) => controls?.handleGestureLabel(text, active),
    onFireworksGesture: () => controls?.startFireworks(),
    onModeCommand: (mode) => {
      if (experience.photoFireworks.playing) return;
      if (mode === 'SCATTER' && experience.mode === 'FOCUS') return;
      if (experience.mode !== mode) {
        experience.setMode(mode);
        controls?.syncModeUI();
        sound.playSfx(mode === 'SCATTER' ? 'explode' : 'gather');
      }
    },
    hasPhotos: () =>
      experience.photoWall.hasVisiblePhotos() &&
      (experience.mode === 'SCATTER' || experience.mode === 'FOCUS'),
    onPinchGrab: (ndcX, ndcY) => {
      experience.grabNearestPhoto(ndcX, ndcY, true);
    },
    onPinchRelease: () => experience.releasePinchedPhoto(),
    onPinchSpark: (ndcX, ndcY) => {
      experience.triggerSparkAtNDC(ndcX, ndcY);
    },
    onFrame: (handState, dt) => {
      experience.applyHandInput(handState, dt);
    },
  });

  controls = new Controls({
    memories,
    experience,
    handController,
    photoStore,
    sharedTree,
    sound,
    onOpeningPlaybackChange: syncPlayback,
  });

  landscape = setupMobileLandscape(
    document.getElementById('btn-landscape'),
    document.getElementById('btn-toolbar-landscape'),
    experience.mobile,
    () => controls.setToolbarHidden(true)
  );
  const action = openGift.querySelector('.gift-action');
  const label = action.textContent;
  action.textContent = 'Đang chuẩn bị quà…';
  await experience.prepareIntro().catch(error => console.warn('WebGL warmup', error));
  action.textContent = label;
  openGift.disabled = false;
  openGift.focus({ preventScroll: true });
  openGift.addEventListener('click', () => {
    // Unlock Web Audio synchronously inside the user's gesture, including on iOS.
    sound.unlock({ fromGesture: true }).catch(() => {});
    openGift.disabled = true;
    gift.classList.add('opening');
    syncPlayback();
    experience.startIntro();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      gift.close();
      gift.remove();
      canvas.focus({ preventScroll: true });
    }, reduced ? 0 : 920);
  }, { once: true });
  controls.updateStatus({
    count: experience.treeParticles.particleCount,
    mode: experience.mode,
    theme: experience.targetTheme.name,
  });
}

start().catch((err) => {
  console.error(err);
  showFatalError(err?.message || 'Không thể khởi động WebGL. Hãy kiểm tra cài đặt tăng tốc phần cứng của trình duyệt.');
});
