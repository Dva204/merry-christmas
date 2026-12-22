import * as THREE from 'three';
import { helixPoint, TREE_SPIN } from './TreeParticles.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const GOLDEN_ANGLE = 2.399963229728653;
const TURN = Math.PI * 2;
const FLIP_SECONDS = 1.20;

/**
 * Tường treo ảnh 3D:
 * - Chạy trong photoScene post-composite riêng biệt, vật liệu toneMapped = false,
 *   không bị ảnh hưởng bởi Bloom và tone mapping của hạt, giữ màu sắc chân thực, trong trẻo.
 * - Khi không có ảnh hiển thị thì bỏ qua hoàn toàn việc render để không tốn hiệu năng.
 */
export class PhotoWall {
  constructor(renderer) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.items = [];
    this.visible = true;
    this.anyOpacityVisible = false;
    this.themeAccent = new THREE.Color('#f9dda0');

    this._camDir = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();
    this._lookDummy = new THREE.Object3D();
    this._projVec = new THREE.Vector3();
    this._worldPos = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._localRay = new THREE.Ray();
    this._inverse = new THREE.Matrix4();

    this.photoRadius = 0.46;
    this.frameSize = 1.24;
    this.sharedPhotoGeom = new THREE.CircleGeometry(this.photoRadius, 64);
    this.sharedBackGeom = this.sharedPhotoGeom.clone();
    const backUv = this.sharedBackGeom.getAttribute('uv');
    for (let i = 0; i < backUv.count; i++) backUv.setX(i, 1 - backUv.getX(i));
    this.sharedFrameGeom = new THREE.CircleGeometry(this.frameSize * 0.5, 64);
    this.sharedFrameTex = this._createLuminousRingTexture();
    this.sharedRimGeom = new THREE.CylinderGeometry(0.505, 0.505, 0.038, 64, 1, true);
    this.sharedRimGeom.rotateX(Math.PI / 2);
    this._sortList = [];
    this._layoutList = [];
  }

  hasVisiblePhotos() {
    return this.visible && this.items.length > 0;
  }

  shouldRender() {
    return this.hasVisiblePhotos() && this.anyOpacityVisible;
  }

  setVisible(val) {
    this.visible = Boolean(val);
    if (!this.visible) {
      this.anyOpacityVisible = false;
      this.group.visible = false;
    }
  }

  setThemeAccent(hexColor) {
    this.themeAccent.set(hexColor);
    const ringTint = new THREE.Color('#ffffff').lerp(this.themeAccent, 0.15);
    for (const item of this.items) {
      item.frameMat.color.copy(ringTint);
    }
  }

  _createLuminousRingTexture() {
    const size = 512;
    const cx = size / 2;
    const cy = size / 2;
    const rInner = this.photoRadius / this.frameSize * size - 2;
    const rOuter = 209;

    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { colorSpace: 'srgb' }) || c.getContext('2d');

    // Quầng sáng bắt đầu từ mép ngoài kim loại, phần trong dành cho ảnh.
    const halo = ctx.createRadialGradient(cx, cy, rOuter - 1, cx, cy, 246);
    halo.addColorStop(0, 'rgba(255, 220, 151, 0.18)');
    halo.addColorStop(0.45, 'rgba(255, 210, 125, 0.06)');
    halo.addColorStop(1, 'rgba(255, 190, 80, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 246, 0, TURN);
    ctx.arc(cx, cy, rOuter - 1, 0, TURN);
    ctx.fill('evenodd');

    // 2. Thân vòng tròn vàng kim loại nổi bật
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
    ctx.clip('evenodd');

    const goldGrad = ctx.createLinearGradient(cx - rOuter, cy - rOuter, cx + rOuter, cy + rOuter);
    goldGrad.addColorStop(0, '#f8dfaf');
    goldGrad.addColorStop(0.24, '#d9a85b');
    goldGrad.addColorStop(0.5, '#8f642f');
    goldGrad.addColorStop(0.76, '#ebc587');
    goldGrad.addColorStop(1, '#a27035');
    ctx.fillStyle = goldGrad;
    ctx.fillRect(0, 0, size, size);

    // Dải ánh sáng phản chiếu ở giữa vòng tròn
    const ringMid = (rInner + rOuter) * 0.5;
    const sheen = ctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
    sheen.addColorStop(0, 'rgba(255, 237, 194, 0.12)');
    sheen.addColorStop(0.58, 'rgba(255, 242, 215, 0.31)');
    sheen.addColorStop(1, 'rgba(255, 232, 188, 0.10)');
    ctx.strokeStyle = sheen;
    ctx.lineWidth = rOuter - rInner;
    ctx.beginPath();
    ctx.arc(cx, cy, ringMid, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Viền vàng mảnh sáng nổi bật bên trong và bên ngoài
    ctx.strokeStyle = 'rgba(255, 235, 190, 0.66)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 229, 179, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rInner + 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 242, 213, 0.58)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter - 5, -2.38, -1.72);
    ctx.stroke();

    const frameTex = new THREE.CanvasTexture(c);
    frameTex.colorSpace = THREE.SRGBColorSpace;
    frameTex.generateMipmaps = true;
    frameTex.minFilter = THREE.LinearMipmapLinearFilter;
    frameTex.magFilter = THREE.LinearFilter;
    frameTex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    return frameTex;
  }

  addPhoto({ id, dataUrl, videoUrl, keepsake = false }) {
    if (this.items.some((it) => it.id === id)) return;

    const cardGroup = new THREE.Group();
    cardGroup.scale.setScalar(0.001);
    cardGroup.visible = false;

    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);

    // Cắt giữa thành canvas hình vuông để mọi tỷ lệ ảnh đều lấp đầy đẹp trong huy hiệu tròn
    const img = new Image();
    if (/^https?:\/\//i.test(dataUrl)) img.crossOrigin = 'anonymous';
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) * 0.5;
      const sy = (img.height - side) * 0.5;
      const outSize = Math.min(768, Math.max(256, side));
      const sq = document.createElement('canvas');
      sq.width = outSize;
      sq.height = outSize;
      const sctx = sq.getContext('2d', { colorSpace: 'srgb' }) || sq.getContext('2d');
      if (sctx) {
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);
        if (videoUrl) {
          // The ornament stays a still texture until the viewer opens the clip.
          sctx.save();
          sctx.scale(outSize, outSize);
          sctx.fillStyle = 'rgba(20, 9, 4, 0.65)';
          sctx.beginPath();
          sctx.arc(0.5, 0.5, 0.2, 0, TURN);
          sctx.fill();
          sctx.fillStyle = '#fff3cd';
          sctx.beginPath();
          sctx.moveTo(0.45, 0.39);
          sctx.lineTo(0.61, 0.5);
          sctx.lineTo(0.45, 0.61);
          sctx.fill();
          sctx.restore();
        }
        tex.image = sq;
      } else {
        tex.image = img;
      }
      tex.needsUpdate = true;
      // Upload each ornament as it loads instead of all at the reveal.
      if (cardGroup.parent) this.renderer?.initTexture?.(tex);
    };
    img.src = dataUrl;

    const photoMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      toneMapped: false,
      depthWrite: false,
      depthTest: true,
    });
    const photoMesh = new THREE.Mesh(this.sharedPhotoGeom, photoMat);
    photoMesh.position.z = 0.020;
    const coin = new THREE.Group();
    const metal = new THREE.MeshBasicMaterial({
      color: '#a47944',
      transparent: true,
      toneMapped: false,
      depthWrite: false,
      depthTest: true,
    });
    const rim = new THREE.Mesh(this.sharedRimGeom, metal);
    const back = new THREE.Mesh(this.sharedBackGeom, photoMat);
    back.rotation.y = Math.PI;
    back.position.z = -photoMesh.position.z;

    const ringTint = new THREE.Color('#ffffff').lerp(this.themeAccent, 0.15);
    const frameMat = new THREE.MeshBasicMaterial({
      map: this.sharedFrameTex,
      color: ringTint,
      transparent: true,
      opacity: 0,
      toneMapped: false,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    const frameMesh = new THREE.Mesh(this.sharedFrameGeom, frameMat);

    coin.add(rim, frameMesh, back, photoMesh);
    cardGroup.add(coin);
    this.group.add(cardGroup);

    const seed = (this.items.length * 1.618 + 0.37) % 1;
    this.items.push({
      id,
      dataUrl, videoUrl, keepsake,
      cardW: 1.10,
      cardH: 1.10,
      cardGroup,
      coin,
      rim,
      back,
      metal,
      frameMesh,
      photoMesh,
      photoMat,
      frameMat,
      tex,
      treeBase: new THREE.Vector3(),
      scatterBase: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      screenPos: new THREE.Vector2(),
      baseScreenPos: new THREE.Vector2(),
      screenRadius: 0,
      depth: 0,
      phase: seed * Math.PI * 2,
      isFocused: false,
      flipTime: FLIP_SECONDS,
      flipStart: 0,
      currentOpacity: 0,
      sortDepth: 0,
    });

    this._relayout();
  }

  removePhoto(id) {
    const idx = this.items.findIndex((it) => it.id === id);
    if (idx === -1) return;
    const [item] = this.items.splice(idx, 1);
    this._disposeItem(item);
    this._relayout();
  }

  clear() {
    for (const item of this.items) {
      this._disposeItem(item);
    }
    this.items = [];
    this.anyOpacityVisible = false;
    this.hasKeepsakes = false;
  }

  _disposeItem(item) {
    this.group.remove(item.cardGroup);
    item.tex.dispose();
    item.photoMat.dispose();
    item.frameMat.dispose();
    item.metal.dispose();
  }

  _relayout() {
    const total = this.items.length;
    const keepsakes = this.items.filter(item => item.keepsake);
    this.hasKeepsakes = keepsakes.length > 0;
    if (!total) return;

    for (let i = 0; i < total; i++) {
      const item = this.items[i];
      // Bố cục treo trên cây: leo đều theo đường xoắn ngoài, tránh phần đế và ngôi sao đỉnh
      const rank = item.keepsake ? keepsakes.indexOf(item) : i;
      const count = item.keepsake ? keepsakes.length : total;
      const t = count === 1 ? 0.44 : 0.16 + (rank / (count - 1)) * 0.62;
      const [r0, , y0] = helixPoint(t);
      const r = r0 * 1.15 + 0.18;
      const a = rank * GOLDEN_ANGLE + 0.5;
      item.treeBase.set(r * Math.cos(a), y0, r * Math.sin(a));

      // Bố cục vòng phòng trưng bày ở chế độ tinh vân
      const sa = (i / total) * Math.PI * 2 + 0.4;
      const sr = 6.8 + (i % 3) * 1.5;
      const sy = 2.2 + ((i * 0.618) % 1) * 5.0;
      item.scatterBase.set(sr * Math.cos(sa), sy, sr * Math.sin(sa));
    }
  }

  pickNearestToScreenPoint(camera, ndcX = 0, ndcY = 0, excludeId = null, maxDist = Infinity) {
    if (!this.items.length) return null;
    let bestId = null;
    let bestDist = Infinity;

    for (const item of this.items) {
      if (this.items.length > 1 && item.id === excludeId) continue;
      if (Number.isFinite(maxDist) && !item.cardGroup.visible) continue;
      item.cardGroup.getWorldPosition(this._worldPos);
      this._projVec.copy(this._worldPos).project(camera);
      // Lọc bỏ các điểm nằm phía sau camera
      if (this._projVec.z < -1 || this._projVec.z > 1) continue;
      const d = Math.hypot(this._projVec.x - ndcX, this._projVec.y - ndcY);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        bestId = item.id;
      }
    }
    return bestId || (Number.isFinite(maxDist) ? null : this.items[0].id);
  }

  focusFlipRemaining(photoId) {
    const item = this.items.find((photo) => photo.id === photoId);
    if (!item) return 0;
    return item.isFocused ? FLIP_SECONDS - item.flipTime : FLIP_SECONDS;
  }

  pickAtScreenPoint(camera, ndcX, ndcY, viewportHeight, padding = 0, occlusionDepth = Infinity) {
    if (!this.shouldRender() || Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) return null;
    camera.updateMatrixWorld();
    this._raycaster.setFromCamera(this._pointer.set(ndcX, ndcY), camera);
    const focalHeight = camera.projectionMatrix.elements[5] * viewportHeight * 0.5;
    let directId = null;
    let nearest = Infinity;
    let edgeId = null;
    let ambiguousEdge = false;

    for (const item of this.items) {
      if (!item.cardGroup.visible || item.currentOpacity < 0.55) continue;
      item.photoMesh.updateWorldMatrix(true, false);
      const matrix = item.photoMesh.matrixWorld;
      const viewDepth = -this._worldPos.setFromMatrixPosition(matrix).applyMatrix4(camera.matrixWorldInverse).z;
      if (viewDepth <= camera.near || viewDepth >= camera.far) continue;

      // Đo bán kính ngay trong mặt phẳng của huy hiệu, bám theo tỉ lệ, góc và khoảng cách thực tế.
      const ray = this._localRay.copy(this._raycaster.ray).applyMatrix4(this._inverse.copy(matrix).invert());
      if (Math.abs(ray.direction.z) < 1e-5) continue;
      const t = -ray.origin.z / ray.direction.z;
      if (t <= 0) continue;
      ray.at(t, this._worldPos);
      const radius = Math.hypot(this._worldPos.x, this._worldPos.y);
      if (Number.isFinite(occlusionDepth)) {
        const hitDepth = -this._worldPos.applyMatrix4(matrix).applyMatrix4(camera.matrixWorldInverse).z;
        if (hitDepth > occlusionDepth) continue;
      }
      const scale = item.cardGroup.scale.x;
      const distance = t * scale;
      if (radius <= this.photoRadius && distance < nearest) {
        directId = item.id;
        nearest = distance;
      } else if (padding && radius > this.photoRadius &&
        radius <= this.photoRadius + (padding * viewDepth) / (focalHeight * scale)) {
        ambiguousEdge ||= edgeId !== null;
        edgeId = item.id;
      }
    }
    return directId || (ambiguousEdge ? null : edgeId);
  }

  _spaceCards(camera, morph, scale, tanHalfFov) {
    // Giữ độ sâu quỹ đạo 3D, dịch nhẹ trong mặt phẳng camera để tạo khoảng cách giữa các ảnh cạnh nhau.
    const layout = this._layoutList;
    layout.length = 0;
    const aspect = camera.aspect;
    const compact = aspect < 0.9;
    let fitX = 1;
    let fitY = compact ? 1.22 : 1;
    for (const item of this.items) {
      item.depth = -this._projVec.copy(item.targetPos).applyMatrix4(camera.matrixWorldInverse).z;
      if (item.depth <= camera.near) continue;
      const halfHeight = item.depth * tanHalfFov;
      this._projVec.copy(item.targetPos).project(camera);
      item.screenPos.set(this._projVec.x * aspect, this._projVec.y);
      item.screenRadius = Math.min(0.24, this.frameSize * 0.44 * scale / halfHeight);
      if (compact) {
        const margin = item.screenRadius + 0.025;
        fitX = Math.min(fitX, (aspect - margin) / Math.max(0.01, Math.abs(item.screenPos.x)));
        fitY = Math.min(fitY, (0.84 - margin) / Math.max(0.01, Math.abs(item.screenPos.y)));
      } else if (Math.abs(item.screenPos.x) > aspect || Math.abs(item.screenPos.y) > 1) {
        continue;
      }
      item.baseScreenPos.copy(item.screenPos);
      layout.push(item);
    }

    for (const item of layout) {
      item.screenPos.x *= Math.max(0, fitX);
      item.screenPos.y *= fitY;
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < layout.length; i++) {
        const a = layout[i];
        for (let j = i + 1; j < layout.length; j++) {
          const b = layout[j];
          const dx = b.screenPos.x - a.screenPos.x;
          const dy = b.screenPos.y - a.screenPos.y;
          const gap = a.screenRadius + b.screenRadius + 0.026;
          const distance = Math.hypot(dx, dy);
          if (distance >= gap) continue;
          const push = (gap - distance) * 0.5;
          const x = distance > 1e-6 ? dx / distance * push : push;
          const y = distance > 1e-6 ? dy / distance * push : 0;
          a.screenPos.x = clamp(a.screenPos.x - x, -aspect + a.screenRadius, aspect - a.screenRadius);
          a.screenPos.y = clamp(a.screenPos.y - y, -1 + a.screenRadius, 1 - a.screenRadius);
          b.screenPos.x = clamp(b.screenPos.x + x, -aspect + b.screenRadius, aspect - b.screenRadius);
          b.screenPos.y = clamp(b.screenPos.y + y, -1 + b.screenRadius, 1 - b.screenRadius);
        }
      }
    }

    this._camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    this._camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    for (const item of layout) {
      const worldFactor = item.depth * tanHalfFov * morph;
      item.targetPos.addScaledVector(this._camRight, (item.screenPos.x - item.baseScreenPos.x) * worldFactor);
      item.targetPos.addScaledVector(this._camUp, (item.screenPos.y - item.baseScreenPos.y) * worldFactor);
    }
  }

  update(dt, elapsed, camera, mode, focusedId, scatterFactor, introProgress, hoveredId = null, countdown = null) {
    if (!this.hasVisiblePhotos()) return;

    const countdownFade = countdown == null ? 1 : 1 - smoothstep(0, 0.38, countdown);
    if (countdownFade === 0) {
      if (this.anyOpacityVisible) {
        for (const item of this.items) {
          item.currentOpacity = item.frameMat.opacity = 0;
          item.cardGroup.visible = false;
        }
      }
      this.group.visible = this.anyOpacityVisible = false;
      return;
    }
    const introReveal = smoothstep(0.68, 0.96, introProgress);
    // Keep fading cards active until transparent, then skip hidden transforms.
    if (introReveal <= 0.001 ||
        (mode === 'TREE' && scatterFactor <= 0.18 && !this.hasKeepsakes && !this.anyOpacityVisible)) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const morph = smoothstep(0.0, 1.0, scatterFactor);
    const scatterReveal = smoothstep(0.18, 0.72, scatterFactor);
    const follow = 1 - Math.exp(-dt * 5.5);
    const focus = 1 - Math.exp(-dt * 6.2);
    const fade = 1 - Math.exp(-dt * 8);
    const frameFade = 1 - Math.exp(-dt * 12);
    // GLSL mat2(c, -s, s, c) is column-major: the tree rotates clockwise in XZ.
    const spinTree = -elapsed * TREE_SPIN;
    const cosT = Math.cos(spinTree);
    const sinT = Math.sin(spinTree);
    const spinScatter = elapsed * 0.025;
    const cosS = Math.cos(spinScatter);
    const sinS = Math.sin(spinScatter);

    camera.updateMatrixWorld();
    camera.getWorldDirection(this._camDir);
    const fovRad = (camera.fov * Math.PI) / 180;
    const tanHalfFov = Math.tan(fovRad * 0.5);
    let maxOpacity = 0;
    this._sortList.length = 0;
    const galleryScale = (0.05 + 1.15 * scatterReveal) * introReveal
      * Math.min(1, 0.80 + camera.aspect * 0.20)
      * clamp(Math.sqrt(14 / this.items.length), 0.76, 1);

    for (const item of this.items) {
      const tx = item.treeBase.x * cosT - item.treeBase.z * sinT;
      const tz = item.treeBase.x * sinT + item.treeBase.z * cosT;
      const floatPhase = elapsed * 0.65 + item.phase;
      const sx = item.scatterBase.x * cosS - item.scatterBase.z * sinS + Math.cos(floatPhase * 0.73) * 0.18;
      const sz = item.scatterBase.x * sinS + item.scatterBase.z * cosS;
      const sy = item.scatterBase.y + Math.sin(floatPhase) * 0.20;
      item.targetPos.set(tx + (sx - tx) * morph, item.treeBase.y + (sy - item.treeBase.y) * morph, tz + (sz - tz) * morph);
    }
    if (scatterReveal > 0.01) this._spaceCards(camera, morph, galleryScale, tanHalfFov);

    for (const item of this.items) {
      const isFocused = mode === 'FOCUS' && item.id === focusedId;
      const isHovered = mode !== 'FOCUS' && item.id === hoveredId;
      const onTree = item.keepsake && mode !== 'FOCUS';
      const baseScale = isFocused ? 1 : onTree
        ? THREE.MathUtils.lerp(1.5 * introReveal, galleryScale, scatterReveal)
        : galleryScale;
      const targetScale = isHovered ? baseScale * 1.18 : baseScale;
      const reveal = onTree ? 1 : scatterReveal;
      const targetOpacity = isFocused ? 1 : (mode === 'FOCUS' ? 0.16 : 1) * reveal * introReveal;
      const targetPos = this._targetPos.copy(item.targetPos);

      if (isFocused) {
        // Chỉnh kích thước ảnh khi phóng to bằng 80% ban đầu (khoảng 51% chiều cao / 59% chiều rộng màn hình)
        const fitW = (item.cardW * 0.5) / (0.59 * tanHalfFov * Math.max(0.55, camera.aspect));
        const fitH = (item.cardH * 0.5) / (0.51 * tanHalfFov);
        const focusDist = clamp(Math.max(fitW, fitH), 1.65, 5.8);

        targetPos.copy(camera.position).addScaledVector(this._camDir, focusDist);
        if (!item.isFocused) {
          item.flipTime = 0;
          item.flipStart = item.coin.rotation.y % TURN;
        }
      }
      item.isFocused = isFocused;
      if (item.flipTime < FLIP_SECONDS) {
        item.flipTime = Math.min(FLIP_SECONDS, item.flipTime + dt);
        const t = item.flipTime / FLIP_SECONDS;
        const end = (2 + Math.ceil(item.flipStart / TURN)) * TURN;
        item.coin.rotation.y = THREE.MathUtils.lerp(item.flipStart, end, smoothstep(0, 1, t));
        item.coin.rotation.z = 0.12 * Math.sin(Math.PI * t);
      }

      this._lookDummy.position.copy(targetPos);
      this._lookDummy.lookAt(camera.position);
      if (!isFocused) this._lookDummy.rotateZ(0.037 * Math.sin(elapsed * 0.65 + item.phase));

      const posSpeed = isFocused ? focus : follow;
      if (onTree && mode === 'TREE' && scatterFactor < 0.001) {
        item.cardGroup.position.copy(targetPos);
      } else {
        item.cardGroup.position.lerp(targetPos, posSpeed);
      }
      item.cardGroup.quaternion.slerp(this._lookDummy.quaternion, posSpeed);

      const curScale = item.cardGroup.scale.x;
      const nextScale = curScale + (targetScale - curScale) * posSpeed;
      item.cardGroup.scale.setScalar(nextScale);

      item.currentOpacity += (targetOpacity - item.currentOpacity) * fade;
      item.currentOpacity = Math.min(item.currentOpacity, countdownFade);
      if (targetOpacity === 0 && item.currentOpacity < 0.004) {
        item.currentOpacity = 0;
      }

      const visibleCard = item.currentOpacity > 0.004;
      item.cardGroup.visible = visibleCard;
      if (visibleCard) {
        item.photoMat.opacity = item.currentOpacity;
        item.metal.opacity = item.currentOpacity;
        item.frameMat.opacity += (item.currentOpacity * (isHovered ? 1 : 0.88) - item.frameMat.opacity) * frameFade;
        item.frameMat.opacity = Math.min(item.frameMat.opacity, countdownFade);
        item.sortDepth = isFocused ? -1 : -this._projVec.copy(item.cardGroup.position).applyMatrix4(camera.matrixWorldInverse).z;
        this._sortList.push(item);
        maxOpacity = Math.max(maxOpacity, item.currentOpacity);
      }
    }

    // Xếp chồng theo độ sâu camera từ xa đến gần; ảnh đang phóng to luôn ở lớp trên cùng.
    if (this._sortList.length > 0) {
      this._sortList.sort((a, b) => b.sortDepth - a.sortDepth);
      for (let i = 0; i < this._sortList.length; i++) {
        const it = this._sortList[i];
        const order = i * 4;
        it.rim.renderOrder = order;
        it.frameMesh.renderOrder = order + 1;
        it.back.renderOrder = order + 2;
        it.photoMesh.renderOrder = order + 3;
      }
    }

    this.anyOpacityVisible = maxOpacity > 0.004;
    this.group.visible = this.anyOpacityVisible;
  }

  dispose() {
    this.clear();
    this.sharedPhotoGeom.dispose();
    this.sharedBackGeom.dispose();
    this.sharedFrameGeom.dispose();
    this.sharedFrameTex.dispose();
    this.sharedRimGeom.dispose();
  }
}
