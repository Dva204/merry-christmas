export const FILE_LIMIT = 300 * 1024;
export const BROWSER_LIMIT = 20_000_000;
export const GLOBAL_LIMIT = 900_000_000;
export const MAX_PHOTOS = 25;
export const ALLOWED_THEMES = new Set([
  'pinkGold',
  'auroraIce',
  'classicEmerald',
  'violetNebula',
]);

export const validId = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export const validKey = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export const validFileId = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);

const text = (value, max) => String(value || '').slice(0, max);

export async function hash(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function sanitizeManifest(value, shareId) {
  if (
    !validId(shareId) ||
    !value ||
    typeof value !== 'object' ||
    !Array.isArray(value.photos) ||
    value.photos.length > MAX_PHOTOS ||
    !Array.isArray(value.files) ||
    value.files.length > MAX_PHOTOS
  ) {
    throw new Error(`Invalid photo manifest or exceeds ${MAX_PHOTOS} photo limit.`);
  }

  const ids = new Set();
  const used = new Set();
  const aliases = new Map();
  const hashes = new Map();
  let totalBytes = 0;

  const files = value.files
    .map((file) => {
      if (
        !file ||
        !validFileId(file.fileId) ||
        ids.has(file.fileId) ||
        !Number.isInteger(file.bytes) ||
        file.bytes < 1 ||
        file.bytes > FILE_LIMIT ||
        !validKey(file.sha256)
      ) {
        throw new Error('Invalid photo manifest or single photo exceeds 300KB.');
      }
      ids.add(file.fileId);
      const previous = hashes.get(file.sha256);
      if (previous) {
        if (previous.bytes !== file.bytes) {
          throw new Error('Photo manifest has mismatched byte length for the same hash.');
        }
        aliases.set(file.fileId, previous.fileId);
        return null;
      }
      const clean = { fileId: file.fileId, bytes: file.bytes, sha256: file.sha256 };
      hashes.set(file.sha256, clean);
      totalBytes += file.bytes;
      return clean;
    })
    .filter(Boolean);

  const photos = value.photos.map((photo) => {
    if (!photo || !validFileId(photo.fileId) || !ids.has(photo.fileId)) {
      throw new Error('Invalid photo manifest reference.');
    }
    used.add(photo.fileId);
    return { fileId: aliases.get(photo.fileId) || photo.fileId };
  });

  if (used.size !== ids.size || totalBytes > BROWSER_LIMIT) {
    throw new Error('Invalid photo count, reference, or exceeds 20MB quota.');
  }

  const greeting = text(value.greeting, 60).replace(/\s+/g, ' ').trim() || 'Merry Christmas';
  const rawBlessing = value.blessing && typeof value.blessing === 'object' ? value.blessing : {};
  const blessing = {
    to: text(rawBlessing.to, 40),
    lines: (Array.isArray(rawBlessing.lines) ? rawBlessing.lines : [])
      .slice(0, 12)
      .map((line) => text(line, 80)),
  };
  for (const [key, max] of [['sender', 16], ['fireworkText', 24]]) {
    const value = rawBlessing[key];
    if (typeof value !== 'string') continue;
    const line = Array.from(value.trim().replace(/\s+/g, ' ')).slice(0, max).join('');
    if (line) blessing[key] = line;
  }
  const themeId = ALLOWED_THEMES.has(value.themeId) ? value.themeId : 'pinkGold';

  return {
    version: 1,
    greeting,
    blessing,
    themeId,
    photos,
    files,
    totalBytes,
  };
}

export async function validateJpeg(dataUrl) {
  if (
    typeof dataUrl !== 'string' ||
    dataUrl.length > (FILE_LIMIT * 4) / 3 + 40 ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl)
  ) {
    throw new Error('Only JPEG photos under 300KB are supported.');
  }

  let bytes;
  try {
    bytes = Uint8Array.from(atob(dataUrl.slice(23)), (c) => c.charCodeAt(0));
  } catch {
    throw new Error('Invalid photo encoding.');
  }

  if (
    bytes.length > FILE_LIMIT ||
    bytes.length < 4 ||
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes.at(-2) !== 255 ||
    bytes.at(-1) !== 217
  ) {
    throw new Error('Invalid or truncated JPEG photo.');
  }

  let offset = 2;
  let frame = 0;
  let scan = false;
  const components = new Map();
  const quantizers = new Set();
  const huffman = new Set();

  while (offset < bytes.length - 2) {
    if (bytes[offset++] !== 255) throw new Error('Invalid JPEG segment.');
    while (offset < bytes.length && bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 217 && offset === bytes.length) break;
    if (marker === 0 || marker === 216 || marker === 217 || marker === undefined) {
      throw new Error('Invalid JPEG segment.');
    }
    if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
    if (offset + 2 > bytes.length - 2) throw new Error('Truncated JPEG segment.');
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length - 2) throw new Error('Truncated JPEG segment.');

    if (marker === 219) {
      let position = offset + 2;
      while (position < offset + length) {
        const table = bytes[position++];
        const precision = table >> 4;
        if (precision > 1 || (table & 15) > 3) throw new Error('Invalid JPEG quantization table.');
        quantizers.add(table & 15);
        position += precision ? 128 : 64;
      }
      if (position !== offset + length) throw new Error('Truncated JPEG quantization table.');
    }

    if (marker === 196) {
      let position = offset + 2;
      while (position < offset + length) {
        const table = bytes[position++];
        if ((table >> 4) > 1 || (table & 15) > 3 || position + 16 > offset + length) {
          throw new Error('Invalid JPEG Huffman table.');
        }
        let symbols = 0;
        let slots = 1;
        for (let i = 0; i < 16; i++) {
          const count = bytes[position++];
          symbols += count;
          slots = slots * 2 - count;
          if (slots < 0) throw new Error('Invalid JPEG Huffman table.');
        }
        if (!symbols || symbols > 256 || position + symbols > offset + length) {
          throw new Error('Truncated JPEG Huffman table.');
        }
        position += symbols;
        huffman.add(table);
      }
    }

    if ([192, 193, 194].includes(marker)) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const count = bytes[offset + 7];
      if (frame || bytes[offset + 2] !== 8 || ![1, 3].includes(count) || length !== 8 + 3 * count) {
        throw new Error('Invalid JPEG frame component.');
      }
      if (!height || !width || height > 900 || width > 900) {
        throw new Error('Image dimensions must be within 900px.');
      }
      for (let i = 0; i < count; i++) {
        const start = offset + 8 + i * 3;
        const id = bytes[start];
        const sampling = bytes[start + 1];
        const quantizer = bytes[start + 2];
        if (
          components.has(id) ||
          !(sampling >> 4) ||
          (sampling >> 4) > 4 ||
          !(sampling & 15) ||
          (sampling & 15) > 4 ||
          quantizer > 3
        ) {
          throw new Error('Invalid JPEG frame component.');
        }
        components.set(id, quantizer);
      }
      frame = marker;
    }

    if (marker === 218) {
      const count = bytes[offset + 2];
      const seen = new Set();
      if (!frame || !count || count > components.size || length !== 6 + 2 * count) {
        throw new Error('Invalid JPEG scan segment.');
      }
      const ss = bytes[offset + 3 + count * 2];
      const se = bytes[offset + 4 + count * 2];
      const ah = bytes[offset + 5 + count * 2] >> 4;
      if (ss > se || se > 63) throw new Error('Invalid JPEG scan segment.');
      const needsDc = frame !== 194 || (ss === 0 && ah === 0);
      const needsAc = frame !== 194 || se > 0;
      for (let i = 0; i < count; i++) {
        const id = bytes[offset + 3 + i * 2];
        const table = bytes[offset + 4 + i * 2];
        const quantizer = components.get(id);
        if (
          quantizer === undefined ||
          !quantizers.has(quantizer) ||
          seen.has(id) ||
          (needsDc && !huffman.has(table >> 4)) ||
          (needsAc && !huffman.has(16 + (table & 15)))
        ) {
          throw new Error('Invalid JPEG scan component.');
        }
        seen.add(id);
      }
      scan = true;
      offset += length;
      while (offset < bytes.length - 2) {
        if (bytes[offset] === 255) {
          let nextIndex = offset + 1;
          while (nextIndex < bytes.length && bytes[nextIndex] === 255) nextIndex++;
          const next = bytes[nextIndex];
          if (next === 0 && nextIndex === offset + 1) {
            offset += 2;
            continue;
          }
          if (next >= 208 && next <= 215) {
            offset = nextIndex + 1;
            continue;
          }
          if (next === 217 && nextIndex === bytes.length - 1) {
            offset = bytes.length - 2;
            break;
          }
          break;
        }
        offset++;
      }
      continue;
    }

    offset += length;
  }

  if (!frame || !scan) throw new Error('JPEG is missing image data.');
  for (const quantizer of components.values()) {
    if (!quantizers.has(quantizer)) throw new Error('Invalid JPEG frame component.');
  }
  return { bytes, sha256: await hash(bytes) };
}
