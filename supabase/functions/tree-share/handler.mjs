import {
  MAX_PHOTOS,
  validId,
  validKey,
  validFileId,
  hash,
  sanitizeManifest,
  validateJpeg,
} from './validation.mjs';

export const BUCKET = 'tree-share-photos';

export class ShareError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const KNOWN_ERRORS = new Set([
  'Invalid anonymous credentials.',
  'Invalid share management credentials.',
  'Not authorized to update this share.',
  'Not authorized to manage this share.',
  'Upload session mismatch.',
  'This browser has exceeded the 20MB sharing limit.',
  'Global sharing storage has reached the 900MB limit.',
  'Daily poster share limit reached. Please try again tomorrow.',
  'Upload session has closed.',
  'Photo does not match upload manifest.',
  'Photo is currently uploading. Please try again later.',
  'Not all photos have finished uploading.',
  'Published shares cannot be cancelled.',
  'Cloud shares are currently being cleaned up. Please finish cleanup and retry.',
  'This share link has expired. Please share again.',
  'Photo is currently being cleaned up. Please try again later.',
]);

async function rpcTransaction(db, action, input) {
  const { data, error } = await db.rpc('tree_share_transaction', {
    p_action: action,
    p_input: input,
  });
  if (error) {
    const known = KNOWN_ERRORS.has(error.message);
    throw new ShareError(
      known ? error.message : 'Sharing service is temporarily unavailable. Please try again later.',
      known ? 400 : 503
    );
  }
  return data;
}

async function findExistingPaths(bucket, paths) {
  const unique = [...new Set((paths || []).filter((p) => typeof p === 'string' && p))];
  if (!unique.length) return new Set();
  const { data, error } = await bucket.createSignedUrls(unique, 60);
  if (error || !Array.isArray(data)) return new Set();
  return new Set(
    data.filter((item) => item && !item.error && item.signedUrl).map((item) => item.path)
  );
}

async function uploadOrVerifyExisting(bucket, path, bytes, sha256) {
  const { error } = await bucket.upload(path, bytes, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  const status = Number(error?.statusCode);
  const settled = !error || (status >= 400 && status < 500 && status !== 408);

  if (error) {
    if (
      !['400', '409'].includes(String(error.statusCode)) &&
      !/already exists|duplicate/i.test(error.message || '')
    ) {
      const err = new ShareError('Photo upload failed. Please try again.', 503);
      err.settled = settled;
      throw err;
    }
    const existing = await bucket.download(path);
    if (existing.error || !existing.data) {
      const err = new ShareError('Could not verify existing photo. Please try again.', 503);
      err.settled = settled;
      throw err;
    }
    const actual = new Uint8Array(await existing.data.arrayBuffer());
    if (actual.length !== bytes.length || (await hash(actual)) !== sha256) {
      const err = new ShareError('Existing photo does not match manifest and cannot be overwritten.');
      err.settled = settled;
      throw err;
    }
  }
}

export async function cleanSharedFiles(db, auth) {
  const bucket = db.storage.from(BUCKET);
  const pending = await rpcTransaction(db, 'cleanup-list', auth);
  let freedBytes = 0;
  let cleanupPending = false;

  for (const file of pending.files || []) {
    try {
      const { error } = await bucket.remove([file.path]);
      if (error) throw error;
      const result = await rpcTransaction(db, 'cleanup-done', {
        ...auth,
        cleanupId: file.id,
      });
      freedBytes += result.freedBytes || 0;
    } catch {
      cleanupPending = true;
    }
  }

  const quota = await rpcTransaction(db, 'quota', auth);
  return {
    freedBytes,
    cleanupPending: cleanupPending || !!quota.clearing || !!quota.cleanupPending,
    quota,
  };
}

export async function handleTreeShareAction(input, db, sourceHash = '') {
  if (!input || typeof input !== 'object') {
    throw new ShareError('Invalid request format.');
  }

  if (input.action === 'read') {
    if (!validId(input.shareId)) throw new ShareError('Invalid share link.');
    const { data, error } = await db
      .from('tree_shares')
      .select('snapshot, updated_at')
      .eq('share_id', input.shareId)
      .maybeSingle();

    if (error) throw new ShareError('Sharing service is temporarily unavailable.', 503);
    if (!data) throw new ShareError('This Galaxy Christmas Tree share does not exist or has expired.', 404);

    const snapshot = data.snapshot;
    const objects = snapshot?.objects || {};
    const photoRefs = Array.isArray(snapshot?.photos) ? snapshot.photos : [];
    let photos = [];
    if (photoRefs.length > 0) {
      const paths = [...new Set(photoRefs.map((p) => objects[p.fileId]))];
      if (paths.some((p) => typeof p !== 'string')) {
        throw new ShareError('Photos are temporarily unavailable. Please try again.', 503);
      }

      const bucket = db.storage.from(BUCKET);
      const { data: urls, error: signError } = await bucket.createSignedUrls(paths, 3600);
      if (signError || !urls || urls.some((u) => u.error || !u.signedUrl)) {
        throw new ShareError('Photos are temporarily unavailable. Please try again.', 503);
      }

      const urlMap = new Map(urls.map((u) => [u.path, u.signedUrl]));
      photos = photoRefs.map((p, index) => ({
        id: `${p.fileId}-${index}`,
        url: urlMap.get(objects[p.fileId]),
      }));
    }

    return {
      updatedAt: data.updated_at,
      snapshot: {
        version: 1,
        greeting: snapshot.greeting || 'Merry Christmas',
        blessing: snapshot.blessing || { to: '', lines: [] },
        themeId: snapshot.themeId || 'pinkGold',
        photos,
      },
    };
  }

  if (input.protocolVersion !== 1) {
    throw new ShareError('Please refresh the page and try again.');
  }
  if (!validId(input.browserId) || !validKey(input.browserKey)) {
    throw new ShareError('Invalid anonymous credentials.');
  }

  const auth = {
    browserId: input.browserId,
    browserHash: await hash(input.browserKey),
  };

  if (
    ![
      'quota',
      'list',
      'begin',
      'upload',
      'finish',
      'cancel',
      'revoke',
      'clear',
      'retry-cleanup',
    ].includes(input.action)
  ) {
    throw new ShareError('Unsupported request.');
  }

  if (['begin', 'upload', 'finish', 'cancel'].includes(input.action)) {
    if (!validId(input.shareId) || !validKey(input.managementKey)) {
      throw new ShareError('Invalid share management credentials.');
    }
    auth.shareId = input.shareId;
    auth.managementHash = await hash(input.managementKey);
  }

  if (input.action === 'revoke') {
    if (!validId(input.shareId)) throw new ShareError('Invalid share link.');
    auth.shareId = input.shareId;
  }

  if (['quota', 'list'].includes(input.action)) {
    return rpcTransaction(db, input.action, auth);
  }

  if (input.action === 'begin') {
    if (input.targetId && !validId(input.targetId)) {
      throw new ShareError('Invalid share link.');
    }
    if (!validKey(sourceHash)) {
      throw new ShareError('Sharing service is temporarily unavailable.', 503);
    }
    const cleanManifest = sanitizeManifest(input.manifest, input.shareId);
    if (cleanManifest.files.length > 0) {
      const { data: ownedObjects, error: ownedError } = await db
        .from('tree_share_objects')
        .select('sha256')
        .eq('owner_id', input.browserId)
        .in('state', ['pending', 'ready']);
      if (ownedError) {
        throw new ShareError('Sharing service is temporarily unavailable. Please try again later.', 503);
      }
      const existingHashes = new Set(
        (ownedObjects || []).map((row) => row?.sha256).filter(Boolean)
      );
      const newCount = cleanManifest.files.filter(
        (file) => !existingHashes.has(file.sha256)
      ).length;
      if (existingHashes.size + newCount > MAX_PHOTOS) {
        throw new ShareError(
          `Maximum of ${MAX_PHOTOS} photos allowed per user. Please clean up old shares in "Manage Shares" first.`,
          400
        );
      }
    }
    const result = await rpcTransaction(db, 'begin', {
      ...auth,
      targetId: input.targetId || input.shareId,
      // Tương thích ràng buộc tree_share_sessions.total_bytes >= 1 trên DB cũ (hạn mức trừ theo files, 0 ảnh thực tế chiếm 0 byte)
      manifest: { ...cleanManifest, totalBytes: cleanManifest.totalBytes || 1 },
      sourceHash,
    });

    if (Array.isArray(result?.uploadedIds) && result.uploadedIds.length > 0) {
      const { data: refs, error: refsError } = await db
        .from('tree_share_object_refs')
        .select('file_id, object_id')
        .eq('session_id', input.shareId)
        .in('file_id', result.uploadedIds);

      if (!refsError && Array.isArray(refs) && refs.length > 0) {
        const objectIds = [...new Set(refs.map((r) => r.object_id).filter(Boolean))];
        const { data: objs, error: objsError } = await db
          .from('tree_share_objects')
          .select('id, storage_path')
          .in('id', objectIds);

        if (!objsError && Array.isArray(objs)) {
          const pathByObj = new Map(objs.map((o) => [o.id, o.storage_path]));
          const pathByFile = new Map(
            refs.map((r) => [r.file_id, pathByObj.get(r.object_id)]).filter(([, p]) => Boolean(p))
          );
          const existing = await findExistingPaths(
            db.storage.from(BUCKET),
            [...pathByFile.values()]
          );
          const verifiedIds = result.uploadedIds.filter((id) =>
            existing.has(pathByFile.get(id))
          );
          result.uploadedIds = verifiedIds;
          if (Array.isArray(result.reusedIds)) {
            result.reusedIds = result.reusedIds.filter((id) =>
              existing.has(pathByFile.get(id))
            );
          }
        }
      }
    }

    return result;
  }

  if (input.action === 'upload') {
    if (!validFileId(input.fileId)) {
      throw new ShareError('Invalid photo ID.');
    }
    const { bytes, sha256 } = await validateJpeg(input.dataUrl);
    const file = {
      ...auth,
      fileId: input.fileId,
      bytes: bytes.length,
      sha256,
    };

    const start = await rpcTransaction(db, 'upload-start', file);
    const bucket = db.storage.from(BUCKET);
    if (start.ready) {
      const existing = await findExistingPaths(bucket, [start.path]);
      if (existing.has(start.path)) {
        return { fileId: input.fileId, bytes: bytes.length, reused: true };
      }
      await uploadOrVerifyExisting(bucket, start.path, bytes, sha256);
      return { fileId: input.fileId, bytes: bytes.length, repaired: true };
    }

    try {
      await uploadOrVerifyExisting(bucket, start.path, bytes, sha256);
      await rpcTransaction(db, 'upload-done', file);
    } catch (error) {
      if (error?.settled) {
        await rpcTransaction(db, 'upload-failed', file).catch(() => {});
      }
      throw error;
    }

    return { fileId: input.fileId, bytes: bytes.length };
  }

  const result =
    input.action === 'retry-cleanup'
      ? {}
      : await rpcTransaction(db, input.action, auth);
  const cleaned = await cleanSharedFiles(db, auth);
  return {
    ...result,
    ...cleaned,
    freedBytes: (result.freedBytes || 0) + cleaned.freedBytes,
  };
}
