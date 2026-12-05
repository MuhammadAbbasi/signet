/**
 * Signet Local Express + Vite Server (Port 3000)
 *
 * Wraps the shared `createApiApp()` with Vite dev middleware in development
 * and static `dist/` serving in production. On Vercel, `api/index.ts` is used directly.
 */

import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp } from './app.js';
import { signetStore } from './store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function startServer() {
  const app = createApiApp();

  // Frontend serving: Vite dev middleware in dev, static `dist/` in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: ROOT_DIR,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    const snap = signetStore.getSnapshot();
    console.log(`\n  Signet Studio running at http://localhost:${port}`);
    console.log(`  Stripe Mode : ${snap.stripeMode}`);
    console.log(`  Gemini Mode : ${snap.geminiMode}\n`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start Signet server:', err);
    process.exit(1);
  });
}
