const BURST_SECONDS = 1.70;
const TEXT_SECONDS = 4.0;
const CENTER_BURST_START = 2.36;
const GOLD = '#ffd082';
const IVORY = '#fff7e2';

const unit = (value) => Math.max(0, Math.min(1, value));
const easeOut = (value) => 1 - (1 - unit(value)) ** 3;
const clean = (value, max) => Array.from((value || '').trim().replace(/\s+/g, ' ')).slice(0, max).join('');

function sparkSprite(color) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 48;
  const ctx = sprite.getContext('2d');
  const glow = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.10, IVORY);
  glow.addColorStop(0.23, color);
  glow.addColorStop(0.43, color + '38');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 48, 48);
  return sprite;
}

function paintSpark(ctx, sprite, x, y, radius) {
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

const textFont = (size, weight) => `${weight} ${size}px "Dancing Script", Georgia, serif`;

function wrapText(text, maxWidth, size, widthOf) {
  if (widthOf(text) <= maxWidth * 1.18) return [text];
  const chars = Array.from(text);
  let lines = [text];
  let best = Infinity;
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0, i).join('').trim();
    const right = chars.slice(i).join('').trim();
    if (!left || !right) continue;
    const penalty = /^[，、。！？；：,.!?;:]/.test(right)
      || (/[a-z0-9]$/i.test(chars[i - 1]) && /^[a-z0-9]/i.test(chars[i]));
    const score = Math.max(widthOf(left), widthOf(right)) + (penalty ? size * 1.35 : 0);
    if (score < best) {
      best = score;
      lines = [left, right];
    }
  }
  return lines;
}

// Vẽ chữ lên canvas nhỏ trước, sau đó lấy mẫu vị trí các tia lửa từ phần bên trong nét chữ.
function sampleText(mask, ctx, lines, size, width, weight) {
  const lineHeight = size * 1.18;
  const height = lineHeight * lines.length;
  mask.width = Math.ceil(width + 16);
  mask.height = Math.ceil(height + size * 0.36 + 16);
  ctx.font = textFont(size, weight);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Làm dày nét chữ chỉ để lấy mẫu, giúp cả các nét thanh mảnh vẫn giữ được tia lửa.
  ctx.lineWidth = Math.max(0.65, size * 0.009);
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const y = mask.height / 2 + (i - (lines.length - 1) / 2) * lineHeight;
    ctx.fillText(line, mask.width / 2, y);
    ctx.strokeText(line, mask.width / 2, y);
  });
  const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
  const points = [];
  const step = Math.max(1, Math.sqrt(mask.width * mask.height / 36000));
  for (let y = 0; y < mask.height; y += step) {
    for (let x = 0; x < mask.width; x += step) {
      if (pixels[(Math.floor(y) * mask.width + Math.floor(x)) * 4 + 3] > 120) {
        points.push([
          x - mask.width / 2 + (Math.random() - 0.5) * step,
          y - mask.height / 2 + (Math.random() - 0.5) * step,
          Math.random(),
        ]);
      }
    }
  }
  return { points, height };
}

function layoutText(sender, message, width, height) {
  const mask = document.createElement('canvas');
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  const widthOf = (text) => ctx.measureText(text).width;
  const preferred = Math.min(width * (width >= 820 ? 0.076 : 0.125), height * 0.132, 118);
  const maxWidth = width * 0.86;
  const groups = [{ text: sender, weight: 500 }, { text: message, weight: 700 }]
    .filter(({ text }) => text)
    .map(({ text, weight }) => {
      ctx.font = textFont(preferred, weight);
      const lines = wrapText(text, maxWidth, preferred, widthOf);
      return { lines, weight, width: Math.max(...lines.map(widthOf)) };
    });
  const widest = Math.max(...groups.map(group => group.width));
  const rowCount = groups.reduce((sum, group) => sum + group.lines.length, 0);
  const size = Math.min(preferred, preferred * maxWidth / widest, height * 0.65 / (1.18 * rowCount + 0.30));
  const labels = groups.map(({ lines, weight }) => {
    ctx.font = textFont(size, weight);
    return sampleText(mask, ctx, lines, size, Math.max(...lines.map(widthOf)), weight);
  });
  const gap = labels.length > 1 ? size * 0.30 : 0;
  const totalHeight = rowCount * size * 1.18 + gap;
  const centerY = height * 0.49;
  let top = centerY - totalHeight / 2;
  for (const label of labels) {
    label.y = top + label.height / 2;
    top += label.height + gap;
  }
  return labels;
}

function makeBurst(x, y, start, color, sprite, scale, outer = 104) {
  const inner = Math.round(outer * 0.52);
  const sparks = Array.from({ length: outer + inner }, (_, i) => {
    const core = i >= outer;
    const count = core ? inner : outer;
    const angle = ((i % outer) + Math.random()) * (2 * Math.PI / count);
    const seed = Math.random();
    const speed = core ? 0.27 + seed * 0.44 : 0.75 + seed * 0.35;
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.80 + Math.random() * (BURST_SECONDS - 0.80),
      size: core ? 2.5 + seed * 2.5 : 4 + seed * 3.5,
      seed,
      core,
    };
  });
  return { x, y, start, color, sprite, scale, sparks };
}

function makeSideBursts(palette, compact) {
  const sides = ['left', 'left', 'right', 'left', 'right', 'right', 'right', 'left', 'right', 'left'];
  return sides.slice(0, compact ? 8 : sides.length).map((direction, index) => {
    const offset = (index * 29 % 53) / 53;
    const tier = (index * 19 % 47) / 47;
    const side = compact ? 0.24 + 0.10 * offset : 0.18 + 0.16 * offset;
    const x = direction === 'left' ? side : 1 - side;
    const y = 0.19 + 0.37 * tier;
    const start = 0.48 + 0.5 * index;
    const [color, sprite] = palette[(index * 3 + Math.floor(index / 4)) % palette.length];
    const radius = (compact ? 0.72 : 0.86) + 0.31 * tier;
    return makeBurst(x, y, start, color, sprite, radius, compact ? 42 : 62);
  });
}

const burstRadius = (burst, width, height) => Math.min(width * 0.46, height * 0.34, 325) * burst.scale;
const burstTravel = (radius, age) => (1 - Math.exp(-Math.max(0, age) * 3.1)) * radius;

function drawLaunch(ctx, age, x, y, height, color, sprite) {
  const travel = easeOut(1 + age / 0.56);
  const rise = Math.min(height * 0.38, 285);
  const head = y + (1 - travel) * rise;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.35;
  ctx.globalAlpha = 0.8 * travel;
  ctx.beginPath();
  ctx.moveTo(x - 11 * (1 - travel), head);
  ctx.lineTo(x - 14 * (1 - travel), head + 20 * travel);
  ctx.stroke();
  for (let i = 4; i >= 0; i--) {
    ctx.globalAlpha = (1 - i * 0.18) * travel;
    paintSpark(ctx, sprite, x - 11 * (1 - travel), head + i * 5, 7 - i * 0.8);
  }
}

function drawBurst(ctx, burst, time, width, height, reduced, radius = burstRadius(burst, width, height)) {
  const age = time - burst.start;
  if (age < -0.56 || age >= BURST_SECONDS) return;
  const x = burst.x * width;
  const y = burst.y * height;
  ctx.strokeStyle = burst.color;
  ctx.lineWidth = 1.35;
  if (age < 0) {
    drawLaunch(ctx, age, x, y, reduced ? Math.min(height, 100) : height, burst.color, burst.sprite);
    return;
  }

  if (reduced) radius = Math.min(radius * 0.45, 90);
  const travel = burstTravel(radius, age);
  const tail = burstTravel(radius, age - 0.11);
  const fall = reduced ? 0 : age * age * 44;
  const bloom = 1 - unit(age / 0.21);
  if (!reduced && bloom > 0) {
    ctx.globalAlpha = bloom * 0.9;
    paintSpark(ctx, burst.sprite, x, y, 20 + 42 * (1 - bloom));
  }
  for (const spark of burst.sparks) {
    if (age >= spark.life) continue;
    const px = x + spark.vx * travel;
    const py = y + spark.vy * travel + fall;
    const brightness = unit((spark.life - age) / 0.53)
      * (0.74 + 0.26 * Math.cos(spark.seed * 32 + age * 24));
    ctx.globalAlpha = brightness * 0.53;
    ctx.beginPath();
    ctx.moveTo(x + spark.vx * tail, y + spark.vy * tail + fall - age * 9);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.globalAlpha = brightness;
    paintSpark(ctx, burst.sprite, px, py, spark.size);
    if (spark.core && spark.seed > 0.65 && age > 0.27) {
      ctx.globalAlpha = brightness * 0.70;
      paintSpark(ctx, burst.sprite, px + spark.vx * 8, py + 9 + age * 10, 2.8);
    }
  }
}

function drawBlessing(ctx, labels, width, age, alpha, reduced, theme, sprite) {
  const release = reduced ? 0 : unit((age - TEXT_SECONDS + 1.05) / 1.05);
  const flash = reduced ? 0 : Math.exp(-age * 5);
  const expansion = 1 - 0.16 * flash;
  const centerY = (labels[0].y - labels[0].height / 2
    + labels.at(-1).y + labels.at(-1).height / 2) / 2;
  ctx.fillStyle = theme.textColor;
  for (const label of labels) {
    for (const [x, y, seed] of label.points) {
      const angle = seed * Math.PI * 2;
      const px = width / 2 + x * expansion + Math.cos(angle) * release * 38;
      const py = centerY + (label.y + y - centerY) * expansion + (16 + Math.sin(angle) * 31) * release;
      const size = 0.90 + seed * 0.80;
      const twinkle = reduced ? 0.94 : 0.72 + 0.27 * Math.cos(age * 5 + seed * 31);
      ctx.globalAlpha = Math.min(1, alpha * twinkle * (1 + 0.26 * flash));
      ctx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
      if (seed > 0.93) paintSpark(ctx, sprite, px, py, 3.8 + flash * 2);
    }
  }
}

function emitBurstSound(burst, elapsed, isCenter, onSound) {
  const age = elapsed - burst.start;
  if (age < -0.56 || age >= BURST_SECONDS) return;
  const pan = Math.max(-0.75, Math.min(0.75, (burst.x - 0.5) * 1.5));
  if (!burst.launched) {
    burst.launched = true;
    onSound('launch', { pan, big: isCenter });
  }
  if (age >= 0 && !burst.bursted) {
    burst.bursted = true;
    onSound('burst', { pan, big: isCenter });
  }
}

// Use a fixed mask so resizing the viewport never redistributes the particles.
function heartParticles(name, count) {
  const mask = document.createElement('canvas');
  mask.width = 900;
  mask.height = 360;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  ctx.font = textFont(222, 700);
  ctx.fillStyle = '#fff';
  const labelWidth = ctx.measureText(name).width;
  const left = (mask.width - labelWidth - 184) / 2;
  ctx.fillText(name, left, 240);

  const heartX = left + labelWidth + 110;
  ctx.beginPath();
  ctx.moveTo(heartX, 232);
  ctx.bezierCurveTo(heartX - 140, 140, heartX - 41, 69, heartX, 128);
  ctx.bezierCurveTo(heartX + 41, 69, heartX + 140, 140, heartX, 232);
  ctx.fill();
  const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
  const samples = [];
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] > 100) samples.push((i - 3) / 4);
  }

  return Array.from({ length: count }, (_, i) => {
    const index = samples[Math.floor((i + Math.random()) * samples.length / count)];
    const x = index % mask.width;
    const y = Math.floor(index / mask.width);
    const a = i * 2.399963229728653;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    // A bright rim and a translucent centre, with a few sparks beyond the edge.
    const seed = Math.random();
    const radius = seed < 0.38 ? 0.97 + Math.random() * 0.06 : Math.sqrt(Math.random());
    return {
      x: (x - 450) / 720, y: (y - 180) / 720, red: x > heartX - 84,
      hx: sin ** 3 * radius,
      hy: -(13 * cos - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) * radius / 16,
      dx: sin * (0.7 + seed), dy: cos * (0.7 + seed), seed, phase: a % (2 * Math.PI),
    };
  });
}

const smooth = t => unit(t) ** 2 * (3 - 2 * unit(t));

function drawHeart(ctx, particles, sprites, w, h, time, reduced) {
  const size = Math.min(w * 0.88, h * 0.88, 840);
  const fade = smooth((8.8 - time) / 1.5);
  const pulse = reduced ? 1 : 1 + 0.045 * Math.sin((time - 5) * 5.2);
  const radius = size * 0.42 * pulse;
  ctx.clearRect(0, 0, w, h);
  ctx.globalAlpha = fade * smooth(time / 0.6);
  ctx.fillStyle = 'rgba(8, 3, 14, 0.64)';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    const gather = reduced ? 1 : easeOut(unit((time - p.seed * 0.4) / 1.3));
    const morph = reduced ? Number(time >= 4.4) : smooth((time - 3.5 - p.seed * 0.45) / 1.55);
    const drift = reduced ? 0 : smooth((time - 6.8 - p.seed * 0.48) / 1.65);
    const travel = (1 - gather + drift) * Math.max(w, h) * 0.65;
    const x = w / 2 + p.x * size * (1 - morph) + p.hx * radius * morph + p.dx * travel;
    const y = h / 2 + p.y * size * (1 - morph) + p.hy * radius * morph + p.dy * travel;
    const brightness = reduced ? 0.9 : 0.78 + 0.22 * Math.sin(time * 4 + p.phase);
    ctx.globalAlpha = fade * gather * brightness * (reduced ? 1 - 0.95 * (1 - unit(Math.abs(time - 4.4) * 3)) : 1);
    const rose = p.red || morph > p.seed;
    const dot = Math.max(0.85, size / 400) * (0.75 + p.seed);
    ctx.fillStyle = rose ? '#ff4566' : '#ffdc91';
    ctx.fillRect(x, y, dot, dot);
    if (p.seed < 0.18 || p.seed > 0.94) {
      paintSpark(ctx, sprites[rose ? 1 : 0], x, y, dot * (p.seed > 0.94 ? 5 : 3));
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

export class BlessingFinale {
  constructor(canvas, getTheme, onSound = () => {}) {
    this.canvas = canvas;
    this.getTheme = getTheme;
    this.onSound = onSound;
    this.frame = 0;
  }

  cancel() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.canvas.hidden = true;
  }

  prepareText(blessing, width, height) {
    const sender = clean(blessing.sender, 16);
    const message = clean(blessing.fireworkText, 24) || 'Merry Christmas';
    const cache = this.preparedText;
    if (cache && cache.sender === sender && cache.message === message &&
        cache.width === width && cache.height === height) return cache.labels;
    const labels = layoutText(sender, message, width, height);
    this.preparedText = { sender, message, width, height, labels };
    return labels;
  }

  playHeart(name, complete) {
    this.cancel();
    const canvas = this.canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return complete();
    canvas.hidden = false;
    canvas.setAttribute('aria-label', name + ' ❤️');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particles = heartParticles(name, canvas.clientWidth < 650 ? 3200 : 5600);
    const sprites = [sparkSprite(GOLD), sparkSprite('#ff315d')];
    let previous, elapsed = 0, chimed = false;
    const render = now => {
      if (previous !== undefined) elapsed += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      if (elapsed >= 8.8) {
        this.cancel();
        complete();
        return;
      }
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!chimed && elapsed >= 1.5) {
        chimed = true;
        this.onSound('chime');
      }
      drawHeart(ctx, particles, sprites, w, h, elapsed, reduced);
      this.frame = requestAnimationFrame(render);
    };
    this.frame = requestAnimationFrame(render);
  }

  play(blessing, complete, { standalone = false } = {}) {
    this.cancel();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      complete();
      return;
    }
    const sender = clean(blessing.sender, 16);
    const message = clean(blessing.fireworkText, 24) || 'Merry Christmas';
    this.canvas.setAttribute('aria-label', [sender, message].filter(Boolean).join(' · '));
    this.canvas.hidden = false;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const amber = sparkSprite('#ffb54b');
    const rose = sparkSprite('#ff826f');
    const blue = sparkSprite('#a2bbff');
    const pearl = sparkSprite('#e9a9ff');
    const bursts = standalone ? makeSideBursts(
      [['#ffc877', amber], ['#ffad92', rose], ['#b9caff', blue], ['#f2bdff', pearl]],
      (this.canvas.clientWidth || window.innerWidth) <= 820
    ) : [
      makeBurst(0.17, 0.25, 0.54, '#ffc877', amber, 1.03),
      makeBurst(0.80, 0.21, 0.72, '#b9caff', blue, 0.94),
      makeBurst(0.31, 0.40, 0.94, '#ffad92', rose, 0.85),
      makeBurst(0.71, 0.43, 1.14, GOLD, amber, 1.06),
      makeBurst(0.105, 0.51, 1.47, '#b9caff', blue, 0.69),
      makeBurst(0.89, 0.55, 1.67, '#f2bdff', pearl, 0.81),
    ];
    const centerBurst = makeBurst(
      0.5, 0.49, standalone ? bursts.at(-1).start + 0.95 : CENTER_BURST_START, GOLD, amber, 1, 304
    );
    const textStart = centerBurst.start + 0.30;
    let width = 0;
    let height = 0;
    let labels, previous, theme, letterSpark;
    let elapsed = 0;
    let textChimed = false;
    const render = (now) => {
      if (previous !== undefined) elapsed += Math.min(0.12, (now - previous) / 1000);
      previous = now;
      if (elapsed >= textStart + TEXT_SECONDS) {
        this.cancel();
        complete();
        return;
      }
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      if (w !== width || h !== height) {
        width = w;
        height = h;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        labels = this.prepareText(blessing, w, h);
      }
      const selected = this.getTheme();
      if (selected !== theme) {
        theme = selected;
        letterSpark = sparkSprite(theme.accent);
        centerBurst.color = theme.accent;
        centerBurst.sprite = letterSpark;
      }
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      const age = elapsed - textStart;
      ctx.globalCompositeOperation = reduced ? 'source-over' : 'lighter';
      for (const burst of bursts) {
        emitBurstSound(burst, elapsed, false, this.onSound);
        drawBurst(ctx, burst, elapsed, width, height, reduced);
      }
      const radius = Math.min(width * 0.47, height * 0.59, 460);
      emitBurstSound(centerBurst, elapsed, true, this.onSound);
      drawBurst(ctx, centerBurst, elapsed, width, height, reduced, radius);
      if (age >= 0) {
        if (!textChimed) {
          textChimed = true;
          this.onSound('chime');
        }
        const ignition = reduced ? 1 : 0.48 + 0.52 * unit(age / 0.22);
        const alpha = ignition * unit((TEXT_SECONDS - age) / 1.05);
        drawBlessing(ctx, labels, width, age, alpha, reduced, theme, letterSpark);
      }
      this.frame = requestAnimationFrame(render);
    };
    this.frame = requestAnimationFrame(render);
  }
}
