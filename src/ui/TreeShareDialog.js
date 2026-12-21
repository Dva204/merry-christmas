import {
  MAX_SHARE_PHOTOS, createTreeShare, requestTreeShare, treeShareIdentity, treeShareUrl,
} from '../storage/TreeShare.js';
import { renderTreeSharePoster } from './TreeSharePoster.js';

const SHARER_NAME_KEY = 'galaxy_tree_sharer_name';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function createUploadNoticeCard() {
  const card = element('div', '', 'tree-share-uploading-card');
  const head = element('div', '', 'tree-share-uploading-head');
  const spinner = element('span', '', 'tree-share-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  const progress = element('span', 'Preparing upload…', 'tree-share-uploading-progress');
  head.append(spinner, progress);

  const notice = element('section', '', 'tree-share-notice');
  notice.append(
    element('strong', 'Open Source & Copyright Notice', 'tree-share-notice-title'),
    element('p', 'Thanks for trying this open-source project! If you enjoy it, please give it a Star ⭐ to support!'),
  );

  const tutorial = element('p');
  tutorial.append(
    'For demos and detailed tutorials, follow the author on Douyin: ',
    element('strong', 'Vvxxx1223', 'tree-share-notice-accent'),
    '.',
  );

  const copyright = element('p');
  copyright.append(
    element('strong', 'Attribution: ', 'tree-share-notice-accent'),
    'This code and visual/interaction design are originally created by the author. If you remix, repost, feature in videos, or reuse it elsewhere, please credit the original source (this GitHub repo and Douyin Vvxxx1223). Removing attribution, reselling, or unauthorized commercial use is strictly prohibited.',
  );

  notice.append(tutorial, copyright);
  card.append(head, notice);
  return { card, progress };
}

function button(text, onClick, className = 'tool-btn') {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function loadSharerName() {
  try {
    return localStorage.getItem(SHARER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function saveSharerName(name) {
  try {
    if (name) localStorage.setItem(SHARER_NAME_KEY, name);
    else localStorage.removeItem(SHARER_NAME_KEY);
  } catch {
    // Bỏ qua lỗi lưu trữ cục bộ (localStorage)
  }
}

export function isMobileDevice(win = globalThis.window, nav = globalThis.navigator) {
  const ua = nav?.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua)) return true;
  return Boolean(win?.matchMedia?.('(pointer: coarse)')?.matches);
}

function canvasToBlob(canvas, type, quality) {
  if (!canvas?.toBlob) return Promise.resolve(null);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || null), type, quality);
  });
}

export function canShareImageFile(file, nav = globalThis.navigator) {
  if (!file || typeof nav?.share !== 'function') return false;
  if (typeof nav.canShare !== 'function') return true;
  try {
    return Boolean(nav.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

export function savePosterImage({
  blob,
  file,
  filename,
  mobile = isMobileDevice(),
  nav = globalThis.navigator,
  doc = globalThis.document,
  urlApi = globalThis.URL,
}) {
  if (mobile) {
    if (canShareImageFile(file, nav)) {
      const sharePromise = nav.share({ files: [file] });
      return Promise.resolve(sharePromise).then(
        () => ({ outcome: 'shared', message: 'System share opened. Check your photo album to view the poster.' }),
        (err) =>
          err?.name === 'AbortError'
            ? { outcome: 'cancelled', message: 'Saving cancelled. You can also press and hold the poster above to save it to Photos.' }
            : { outcome: 'long-press', message: 'This browser does not support one-tap saving. Please press and hold the poster above and choose "Save Image / Save to Photos".' }
      );
    }
    return Promise.resolve({
      outcome: 'long-press',
      message: 'Please press and hold the poster image above and choose "Save to Photos / Save Image".',
    });
  }

  if (!blob) {
    return Promise.resolve({ outcome: 'error', message: 'Failed to export poster. Please right-click the poster to save it.' });
  }
  const href = urlApi.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = href;
  a.download = filename;
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => urlApi.revokeObjectURL(href), 15000);
  return Promise.resolve({ outcome: 'downloaded', message: 'Poster download started.' });
}

export class TreeShareDialog {
  constructor(getTree) {
    this.getTree = getTree;
    this.dialog = document.getElementById('tree-share-dialog');
    this.title = document.getElementById('tree-share-title');
    this.content = document.getElementById('tree-share-content');
    this.status = document.getElementById('tree-share-status');
    this.closeButton = document.getElementById('tree-share-close');
    this.dialog.addEventListener('cancel', (event) => {
      if (this.closeButton.disabled) event.preventDefault();
    });
    document.getElementById('btn-tree-share').addEventListener('click', () => this.selectPhotos());
    document.getElementById('btn-tree-share-manage').addEventListener('click', () => {
      this.open('Manage Shares');
      this.manage();
    });
  }

  open(title) {
    this.title.textContent = title;
    this.content.replaceChildren();
    this.status.textContent = '';
    if (!this.dialog.open) this.dialog.showModal();
  }

  selectPhotos() {
    this.open('Share Christmas Tree');
    const tree = this.getTree();
    const note = element('p', 'The current theme, wishes, and selected photos (optional) will be included in a shareable poster. Anyone with the link or QR code can view it.', 'photo-modal-tip');
    const sharerField = element('label', '', 'blessing-field');
    sharerField.append(element('span', 'Your Name (optional, shown on poster)'));
    const sharerInput = element('input', '', 'blessing-input');
    sharerInput.type = 'text';
    sharerInput.maxLength = 24;
    sharerInput.placeholder = 'e.g. Your name / Alex';
    sharerInput.value = loadSharerName();
    sharerField.append(sharerInput);

    const grid = element('div', '', 'photo-grid tree-share-selection');
    const choices = tree.photos.map((src, index) => {
      const card = element('label', '', 'photo-thumb-card');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.setAttribute('aria-label', 'Select photo ' + (index + 1));
      checkbox.checked = index < MAX_SHARE_PHOTOS;
      const img = element('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      card.append(img, checkbox);
      grid.append(card);
      return checkbox;
    });
    const form = element('div', '', 'tree-share-form');
    const actions = element('div', '', 'photo-modal-actions');
    const submit = button('Upload & Generate Poster', async () => {
      const photos = tree.photos.filter((_, index) => choices[index].checked);
      const sharerName = sharerInput.value.trim();
      saveSharerName(sharerName);
      submit.disabled = this.closeButton.disabled = sharerInput.disabled = true;
      choices.forEach((choice) => { choice.disabled = true; });
      const { card, progress } = createUploadNoticeCard();
      form.classList.add('hidden');
      this.content.append(card);
      this.status.textContent = '';
      try {
        const treeCanvas = tree.captureTree?.();
        const id = await createTreeShare({ ...tree, photos }, {
          onProgress: (message) => { progress.textContent = message; },
        });
        await this.showLink(id, {
          greeting: tree.greeting,
          blessing: tree.blessing,
          sharerName,
          themeId: tree.themeId,
          photoCount: photos.length,
          treeCanvas,
        });
      } catch (error) {
        card.remove();
        form.classList.remove('hidden');
        this.status.textContent = error.message;
      } finally {
        this.closeButton.disabled = sharerInput.disabled = false;
        choices.forEach((choice) => { choice.disabled = false; });
        submit.disabled = false;
      }
    }, 'tool-btn active');
    const update = () => {
      const count = choices.filter((choice) => choice.checked).length;
      if (!tree.photos.length) {
        this.status.textContent = 'No photos uploaded · Share your Christmas tree and wishes directly';
      } else if (!count) {
        this.status.textContent = '0 photos selected · Only the Christmas tree and wishes will be shared';
      } else {
        this.status.textContent = count + ' selected · Max ' + MAX_SHARE_PHOTOS + ' per share';
      }
      submit.textContent = count > 0 ? 'Upload & Generate Poster' : 'Generate Share Poster';
      submit.disabled = count > MAX_SHARE_PHOTOS;
    };
    grid.addEventListener('change', update);
    actions.append(submit);
    if (tree.photos.length) {
      form.append(note, sharerField, grid, actions);
    } else {
      form.append(note, sharerField, actions);
    }
    this.content.append(form);
    update();
  }

  async showLink(shareId, meta = {}) {
    this.open('Christmas Tree Share Poster');
    const url = treeShareUrl(shareId);
    const note = element('p', 'Save and share this poster. Friends can scan the QR code to view your tree and photos.', 'photo-modal-tip');
    const field = element('input', '', 'blessing-input tree-share-link');
    field.readOnly = true;
    field.value = url;
    field.setAttribute('aria-label', 'Share link');
    field.addEventListener('focus', () => field.select());
    const actions = element('div', '', 'photo-modal-actions');
    const open = element('a', 'Open Share', 'tool-btn');
    open.href = url;
    open.target = '_blank';
    open.rel = 'noopener';
    actions.append(button('Copy Link', async () => {
      try {
        await navigator.clipboard.writeText(url);
        this.status.textContent = 'Link copied';
      } catch {
        field.focus();
        this.status.textContent = 'Please copy the selected link manually';
      }
    }), open);
    this.content.append(note, field, actions);
    this.status.textContent = 'Generating share poster…';
    try {
      const tree = this.getTree();
      const canvas = await renderTreeSharePoster({
        treeCanvas: meta.treeCanvas ?? tree.captureTree?.(),
        greeting: meta.greeting ?? tree.greeting,
        blessing: meta.blessing ?? tree.blessing,
        sharerName: meta.sharerName ?? loadSharerName(),
        themeId: meta.themeId ?? tree.themeId,
        photoCount: meta.photoCount ?? tree.photos.length,
        shareUrl: url,
      });
      const mobile = isMobileDevice();
      const mimeType = mobile ? 'image/jpeg' : 'image/png';
      const quality = mobile ? 0.95 : undefined;
      const filename = mobile ? 'galaxy-christmas-tree-poster.jpg' : 'galaxy-christmas-tree-poster.png';

      const image = element('img', '', 'tree-share-poster');
      image.src = canvas.toDataURL(mimeType, quality);
      image.alt = 'Galaxy Christmas Tree Share Poster';

      const posterBlob = await canvasToBlob(canvas, mimeType, quality);
      const posterFile =
        posterBlob && typeof File !== 'undefined'
          ? new File([posterBlob], filename, { type: mimeType })
          : null;
      const mobileCanShare = mobile && canShareImageFile(posterFile);
      const saveLabel = !mobile ? 'Save Poster' : mobileCanShare ? 'Save to Photos' : 'Long-press to Save';

      const saveBtn = button(saveLabel, async () => {
        const result = await savePosterImage({
          blob: posterBlob,
          file: posterFile,
          filename,
          mobile,
        });
        this.status.textContent = result.message;
        if (result.outcome === 'long-press') {
          image.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        }
      }, 'tool-btn active');

      note.after(image);
      actions.prepend(saveBtn);
      if (mobile) {
        note.textContent = mobileCanShare
          ? 'Tap "Save to Photos" and choose "Save Image" in the share sheet, or press and hold the poster.'
          : 'Please press and hold the poster image above and choose "Save to Photos / Save Image".';
        this.status.textContent = mobileCanShare
          ? 'Poster ready. Tap "Save to Photos" or press and hold the image to save.'
          : 'Poster ready. Press and hold the image above to save it to Photos.';
      } else {
        this.status.textContent = 'Poster ready. Save it and send it to friends to scan the QR code.';
      }
    } catch {
      this.status.textContent = 'Poster generation failed. You can still copy the link below to share.';
    }
  }

  async manage() {
    const identity = treeShareIdentity();
    if (!identity) {
      this.status.textContent = 'There are no shares managed by this browser yet.';
      return;
    }
    this.status.textContent = 'Loading share history…';
    this.closeButton.disabled = true;
    try {
      const result = await requestTreeShare({ action: 'list', ...identity });
      const list = element('div', '', 'tree-share-history');
      const actions = element('div', '', 'photo-modal-actions');
      const update = async (action, shareId) => {
        if (action === 'revoke' && !window.confirm('Revoke this share or draft? The original QR code will stop working.')) return;
        [...list.querySelectorAll('button'), ...actions.querySelectorAll('button')]
          .forEach((node) => { node.disabled = true; });
        this.closeButton.disabled = true;
        try {
          await requestTreeShare({ action, ...identity, shareId });
          await this.manage();
        } catch (error) {
          this.status.textContent = error.message;
          [...list.querySelectorAll('button'), ...actions.querySelectorAll('button')]
            .forEach((node) => { node.disabled = false; });
        } finally {
          this.closeButton.disabled = false;
        }
      };
      for (const share of result.shares) {
        const row = element('section', '', 'tree-share-history-row');
        const rowActions = element('div', '', 'photo-modal-actions');
        const published = share.kind === 'published';
        row.append(element('strong', share.greeting), element('p',
          (published ? 'Published' : 'Draft') + ' · ' + share.photoCount + ' photos · ' +
          new Date(share.updatedAt).toLocaleString(), 'photo-modal-tip'));
        if (published) {
          rowActions.append(button('View Poster', () => this.showLink(share.shareId, {
            greeting: share.greeting,
            themeId: share.themeId,
            photoCount: share.photoCount,
          })));
        }
        rowActions.append(button(published ? 'Revoke Share' : 'Delete Draft',
          () => update('revoke', share.shareId)));
        row.append(rowActions);
        list.append(row);
      }
      if (result.cleanupPending) {
        actions.append(button('Retry Cleanup', () => update('retry-cleanup')));
      }
      this.content.replaceChildren(list, actions);
      this.status.textContent = result.shares.length ? '' : 'There are no shares managed by this browser.';
    } catch (error) {
      this.status.textContent = error.message;
    } finally {
      this.closeButton.disabled = false;
    }
  }
}
