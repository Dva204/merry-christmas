import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const url = 'https://merry-christmas-hanhiu.up.railway.app';
const target = ['--project', '5a4d2ba9-9dce-42e6-8b1c-ebdb54e5089b',
  '--environment', 'production', '--service', 'christmas'];
const release = randomUUID();

function railway(args, cwd = root, capture = false) {
  // Arguments are fixed constants. Windows installs the CLI as a .cmd shim.
  const win = process.platform === 'win32';
  return execFileSync(win ? 'cmd.exe' : 'railway', win ? ['/d', '/c', 'railway.cmd', ...args] : args, {
    cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
}

function status() {
  const service = JSON.parse(railway(['service', 'status', ...target, '--json'], root, true));
  if (service.id !== 'e0b05a50-3065-49f5-8a50-f4374aca8a0c') {
    throw new Error('Service Railway không đúng với cây thông đã cấu hình.');
  }
  return service;
}

function prepare(folder) {
  const photos = readdirSync('src/memories', { withFileTypes: true })
    .filter(entry => entry.isFile() && /^\d+\.(jpg|png)$/.test(entry.name));
  if (!photos.length) throw new Error('Không tìm thấy ảnh trong src/memories.');
  mkdirSync(join(folder, 'src/memories'), { recursive: true });
  for (const photo of photos) {
    const path = join('src/memories', photo.name);
    copyFileSync(path, join(folder, path));
  }
  mkdirSync(join(folder, 'server'));
  for (const file of ['package.json', 'package-lock.json', 'server/start.js', 'server/gate.js']) {
    copyFileSync(file, join(folder, file));
  }
  copyFileSync('scripts/Dockerfile', join(folder, 'Dockerfile'));
  cpSync('dist', join(folder, 'dist'), { recursive: true });
  const login = readFileSync('server/login.html', 'utf8');
  writeFileSync(join(folder, 'server/login.html'), login.replace('</head>', '<meta name="gift-release" content="' + release + '"></head>'));
  console.log('Đã đóng gói website, máy chủ và ' + photos.length + ' ảnh. Không kèm .env.local.');
  return photos[0].name;
}

async function verify(previousId, photo) {
  for (let i = 0; i < 90; i++) {
    await wait(5000);
    const current = status();
    if (!current.deploymentId || current.deploymentId === previousId) continue;
    if (['FAILED', 'CRASHED', 'REMOVED'].includes(current.status)) {
      throw new Error('Railway báo ' + current.status + '. Kiểm tra Deploy Logs.');
    }
    if (current.status !== 'SUCCESS' || current.stopped) continue;
    const request = path => fetch(url + path, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    try {
      const page = await request('/');
      if (!page.ok) continue;
      const html = await page.text();
      if (!html.includes(release)) continue;
      if (!html.includes('name="pin"')) throw new Error('Không thấy màn nhập mã.');
      for (const path of ['/api/memories', '/api/memories/' + photo]) {
        const response = await request(path);
        await response.body?.cancel();
        if (response.status !== 401) throw new Error('Không xác nhận được bảo vệ ảnh tại ' + path);
      }
      console.log('Đã xác nhận bản mới và màn khóa tại ' + url);
      return;
    } catch (error) {
      if (error.name !== 'TimeoutError' && !(error instanceof TypeError)) throw error;
    }
  }
  throw new Error('Chưa xác nhận được bản mới. Kiểm tra Railway trước khi chạy lại.');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--dry-run')) {
    throw new Error('Chỉ hỗ trợ npm run deploy hoặc npm run deploy -- --dry-run');
  }
  process.chdir(root);
  const dryRun = args.includes('--dry-run') || process.env.npm_config_dry_run === 'true';
  for (const task of ['test', 'build']) {
    execFileSync(process.execPath, [process.env.npm_execpath, 'run', task], { stdio: 'inherit' });
  }
  const folder = mkdtempSync(join(tmpdir(), 'hanhiu-deploy-'));
  try {
    const photo = prepare(folder);
    if (dryRun) {
      console.log('Chạy thử hoàn tất. Không tải dữ liệu lên Railway.');
      return;
    }
    const current = status();
    console.log('Đang triển khai christmas / production...');
    railway(['up', ...target, '--detach'], folder);
    await verify(current.deploymentId, photo);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch(error => {
  console.error('Lỗi triển khai:', error.message);
  process.exitCode = 1;
});
