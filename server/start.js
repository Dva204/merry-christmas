import express from 'express';
import { existsSync } from 'node:fs';
import { giftGate } from './gate.js';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const app = express();
app.disable('x-powered-by');
app.use(giftGate(process.env.GIFT_PIN));
app.use(express.static('dist', { cacheControl: false }));
app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
