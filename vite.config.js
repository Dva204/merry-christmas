import { defineConfig, loadEnv } from 'vite';
import { giftGate } from './server/gate.js';

export default defineConfig(({ mode }) => {
  const { GIFT_PIN, GIFT_HOST } = loadEnv(mode, process.cwd(), 'GIFT_');
  const mount = server => {
    server.middlewares.use(giftGate(GIFT_PIN));
  };
  return {
    base: './',
    plugins: [{ name: 'gift-gate', configureServer: mount, configurePreviewServer: mount }],
    server: {
      host: '127.0.0.1',
      port: 5173,
      allowedHosts: GIFT_HOST ? [GIFT_HOST] : [],
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/src/memories/**'] },
    },
  };
});
