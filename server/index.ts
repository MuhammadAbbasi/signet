/**
 * Signet Express + Vite Server (Port 3000)
 *
 * Mounts all `/api/*` REST routes for:
 *  - SRHP/1.0 Mutual Handshakes & Revocation
 *  - 4-Stage Checkout Defense & Stripe Step-Up Resolution
 *  - Historical Payment Pattern Learning & Standing Auto-Approval Amendments
 *  - Live Stripe Radar DSL Generation & Dispute Evidence Bundles
 *  - Routing Policy & Demo Reset
 */

import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError, signetStore } from './store.js';
import {
  buildDisputeEvidenceBundle,
  generateStripeRadarRules,
} from './services/radarRules.js';
import {
  JWKS_DIRECTORY_PATH,
  getPublicJwksDirectory,
} from './services/crypto.js';
import { verifyAndParseStripeWebhook } from './services/stripeService.js';
import type {
  CreateHandshakeRequest,
  ExecuteCheckoutRequest,
  MerchantCategory,
  RoutingPolicy,
} from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function startServer() {
  const app = express();

  // Real Stripe Webhook receiver (must be mounted BEFORE express.json so raw body is preserved for signature verification)
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '1mb' }),
    (req, res) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
        const sigHeader = req.headers['stripe-signature'] as string | undefined;
        const parsed = verifyAndParseStripeWebhook(rawBody, sigHeader);
        signetStore.recordLiveWebhook(parsed);
        res.json({ received: true, event: parsed });
      } catch (err) {
        console.warn('[POST /api/webhooks/stripe] Rejected:', (err as Error).message);
        res.status(400).json({ error: (err as Error).message || 'Invalid Stripe webhook payload.' });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'signet',
      timestamp: new Date().toISOString(),
    });
  });

  // Cloudflare Web Bot Auth / Visa TAP (IETF RFC 9421) Public Key Directory (JWKS)
  app.get(JWKS_DIRECTORY_PATH, (_req, res) => {
    res.setHeader('Content-Type', 'application/http-message-signatures-directory+json');
    res.json(getPublicJwksDirectory());
  });

  // Full studio snapshot
  app.get('/api/state', (_req, res) => {
    res.json(signetStore.getSnapshot());
  });

  // Live Stripe Radar DSL rules derived from current policy + active handshake
  app.get('/api/radar-rules', (_req, res) => {
    const rules = generateStripeRadarRules(
      signetStore.getRoutingPolicy(),
      signetStore.getActiveHandshake()
    );
    res.json({ rules });
  });

  // 4-step SRHP/1.0 Mutual Handshake Ceremony
  app.post('/api/handshakes', async (req, res) => {
    try {
      const body = req.body as CreateHandshakeRequest;
      if (!body || !body.rules) {
        return res.status(400).json({ error: 'Missing handshake rules payload.' });
      }
      const handshake = await signetStore.createHandshake(body);
      res.status(201).json({
        handshake,
        state: signetStore.getSnapshot(),
      });
    } catch (err) {
      if (err instanceof ValidationError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[POST /api/handshakes]', err);
      res.status(500).json({ error: (err as Error).message || 'Failed to create handshake.' });
    }
  });

  // Revoke an active handshake & deactivate its Stripe ACP SPT
  app.post('/api/handshakes/:id/revoke', (req, res) => {
    const updated = signetStore.revokeHandshake(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Handshake not found.' });
    }
    res.json({
      handshake: updated,
      state: signetStore.getSnapshot(),
    });
  });

  // Execute 4-Stage Checkout Defense & Stripe PaymentIntent lifecycle
  app.post('/api/checkout/execute', async (req, res) => {
    try {
      const body = req.body as ExecuteCheckoutRequest;
      if (!body || !body.merchantName || typeof body.visiblePriceCents !== 'number') {
        return res.status(400).json({ error: 'Invalid checkout payload.' });
      }
      const trace = await signetStore.executeCheckout(body);
      res.json({
        trace,
        state: signetStore.getSnapshot(),
      });
    } catch (err) {
      console.error('[POST /api/checkout/execute]', err);
      res.status(500).json({ error: (err as Error).message || 'Checkout execution failed.' });
    }
  });

  // Resolve a held_step_up Stripe PaymentIntent (capture or cancel)
  app.post('/api/checkout/:txId/step-up', async (req, res) => {
    try {
      const decision = req.body?.decision;
      if (decision !== 'approve' && decision !== 'reject') {
        return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
      }
      const updated = await signetStore.resolveStepUp(req.params.txId, decision);
      if (!updated) {
        return res.status(404).json({ error: 'Held step-up transaction not found.' });
      }
      res.json({
        trace: updated,
        state: signetStore.getSnapshot(),
      });
    } catch (err) {
      console.error('[POST /api/checkout/:txId/step-up]', err);
      res.status(500).json({ error: (err as Error).message || 'Failed to resolve step-up.' });
    }
  });

  // Export Stripe Dispute Evidence Bundle for a transaction
  app.get('/api/transactions/:txId/dispute-evidence', (req, res) => {
    const tx = signetStore.getTransactionById(req.params.txId);
    if (!tx) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    const hs = signetStore.getHandshakeById(tx.handshakeId);
    const bundle = buildDisputeEvidenceBundle(tx, hs);
    res.json(bundle);
  });

  // Scan historical Stripe payments for repeating habits
  app.post('/api/patterns/scan', async (_req, res) => {
    try {
      const proposals = await signetStore.scanPatterns();
      res.json({
        proposals,
        state: signetStore.getSnapshot(),
      });
    } catch (err) {
      console.error('[POST /api/patterns/scan]', err);
      res.status(500).json({ error: (err as Error).message || 'Pattern scan failed.' });
    }
  });

  // Add a simulated historical charge (for live pattern discovery demos)
  app.post('/api/patterns/history', (req, res) => {
    const { merchantName, merchantCategory, amountCents, date } = req.body as {
      merchantName: string;
      merchantCategory: MerchantCategory;
      amountCents: number;
      date: string;
    };
    if (!merchantName || !merchantCategory || !amountCents || !date) {
      return res.status(400).json({ error: 'Missing required historical charge fields.' });
    }
    const record = signetStore.addHistoricalCharge({
      merchantName,
      merchantCategory,
      amountCents: Number(amountCents),
      date,
    });
    res.status(201).json({
      record,
      state: signetStore.getSnapshot(),
    });
  });

  // Approve (co-sign rule amendment) or dismiss a pattern proposal
  app.post('/api/patterns/:proposalId/decide', (req, res) => {
    try {
      const decision = req.body?.decision;
      if (decision !== 'approve' && decision !== 'dismiss') {
        return res.status(400).json({ error: 'Decision must be "approve" or "dismiss".' });
      }
      const result = signetStore.decidePatternProposal(req.params.proposalId, decision);
      if (!result) {
        return res.status(404).json({ error: 'Pattern proposal not found.' });
      }
      res.json({
        ...result,
        state: signetStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Revoke an active Standing Auto-Approval Rule
  app.post('/api/patterns/rules/:ruleId/revoke', (req, res) => {
    const hs = signetStore.revokeStandingRule(req.params.ruleId);
    if (!hs) {
      return res.status(404).json({ error: 'Standing rule not found.' });
    }
    res.json({
      handshake: hs,
      state: signetStore.getSnapshot(),
    });
  });

  // Update global routing & firewall policy
  app.patch('/api/policy', (req, res) => {
    const patch = req.body as Partial<RoutingPolicy>;
    const policy = signetStore.updateRoutingPolicy(patch);
    res.json({
      policy,
      state: signetStore.getSnapshot(),
    });
  });

  // Cleanly reset studio to initial seeded state
  app.post('/api/demo/reset', (_req, res) => {
    signetStore.reset();
    res.json({
      ok: true,
      state: signetStore.getSnapshot(),
    });
  });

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

startServer().catch((err) => {
  console.error('Failed to start Signet server:', err);
  process.exit(1);
});
