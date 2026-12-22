import express from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const lifetime = 8 * 60 * 60 * 1000;
const cooldown = 5 * 60 * 1000;

export function giftGate(pin, { root = process.cwd(), now = Date.now } = {}) {
  if (!/^\d{4}$/.test(pin ?? '')) throw new Error('Cần cấu hình GIFT_PIN gồm 4 chữ số.');
  const router = express.Router();
  const login = readFileSync(resolve(root, 'server/login.html'), 'utf8');
  const folder = resolve(root, 'src/memories');
  const sessions = new Map();
  const failures = new Map();
  const filenames = () => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^\d+\.(?:jpg|png)$/.test(entry.name))
    .map(entry => entry.name).sort();

  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.url === '/fonts/DancingScript.ttf' && req.method === 'GET') return next();
    const token = req.headers.cookie?.match(/(?:^|;\s*)gift_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (sessions.get(token) > now()) return next();

    if (req.method === 'POST' && req.url.split('?')[0] === '/') {
      if (req.headers['sec-fetch-site'] === 'cross-site') return render(403, 'Vui lòng mở lại trang.');
      return express.urlencoded({ extended: false, limit: '1kb', parameterLimit: 2 })(req, res, err => {
        if (err) return render(400, 'Vui lòng nhập 4 chữ số.');
        const time = now();
        for (const [key, expiry] of sessions) if (expiry <= time) sessions.delete(key);
        for (const [key, row] of failures) if (row.until <= time) failures.delete(key);
        const address = req.socket.remoteAddress;
        const row = failures.get(address) || { count: 0, until: time + cooldown };
        if (row.count >= 5) {
          const seconds = Math.ceil((row.until - time) / 1000);
          res.setHeader('Retry-After', seconds);
          return render(429, 'Thử lại sau ' + seconds + ' giây nhé.');
        }
        const input = req.body?.pin;
        if (typeof input !== 'string' || !/^\d{4}$/.test(input) ||
            !timingSafeEqual(Buffer.from(input), Buffer.from(pin))) {
          row.count++;
          failures.set(address, row);
          return render(401, 'Mật mã chưa đúng, em thử lại nhé.');
        }
        failures.delete(address);
        const id = randomBytes(32).toString('hex');
        sessions.set(id, time + lifetime);
        const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host || '');
        res.setHeader('Set-Cookie', 'gift_session=' + id + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800' +
          (local && !req.socket.encrypted ? '' : '; Secure'));
        res.writeHead(303, { Location: '/' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '') });
        return res.end();
      });
    }
    if (req.method === 'GET' && req.url.split('?')[0] === '/') return render(200, '');
    res.statusCode = 401;
    res.end();

    function render(status, message) {
      res.statusCode = status;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'");
      res.end(login.replace('<!--message-->', message));
    }
  });

  router.get('/api/memories', (req, res) => {
    const memories = filenames().map(name => ({
      id: 'memory-' + name, dataUrl: '/api/memories/' + name, keepsake: true,
    }));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(memories));
  });
  router.use('/api/memories', express.static(folder, { index: false, redirect: false, cacheControl: false }));
  return router;
}
