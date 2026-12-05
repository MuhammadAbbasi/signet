/**
 * Stripe Execution Service (Live Test Mode + Identical-Schema Sandbox Fallback)
 *
 * Uses the official `stripe` Node SDK when `process.env.STRIPE_SECRET_KEY` (`sk_test_...`)
 * is configured. Otherwise executes an identical-schema Sandbox simulator so demos
 * work seamlessly offline or without credentials.
 *
 * Stripe best practices implemented:
 *  - `capture_method: 'manual'` for zero-false-decline step-up holds
 *  - `automatic_payment_methods: { enabled: true, allow_redirects: 'never' }`
 *  - Deterministic `idempotencyKey` per transaction to prevent agent retry double-charges
 *  - Rich `metadata` aligned with Stripe Radar custom rules
 *  - Dedicated Test Mode `Customer` so all studio charges appear grouped in Stripe Dashboard
 *  - `latest_charge` expansion to surface real Stripe Radar `outcome` (`risk_score`, `risk_level`)
 */

import Stripe from 'stripe';
import crypto from 'node:crypto';
import type {
  ActorClass,
  LiveStripeWebhookEvent,
  StripeExecutionMode,
  StripeWebhookEventSim,
} from '../../shared/types.js';

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY?.trim() || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
const stripeClient = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

let cachedCustomerId: string | null = null;

// In-memory sandbox PaymentIntent store for step-up capture/cancel
const sandboxIntents = new Map<string, Record<string, unknown>>();

export function getStripeMode(): StripeExecutionMode {
  return stripeClient ? 'live_test_api' : 'sandbox_fallback';
}

export function isWebhookSecretConfigured(): boolean {
  return Boolean(STRIPE_WEBHOOK_SECRET);
}

/**
 * Verifies (when STRIPE_WEBHOOK_SECRET is configured) and parses an inbound Stripe webhook event
 * sent by `stripe listen --forward-to localhost:3000/api/webhooks/stripe` or the Stripe Dashboard.
 */
export function verifyAndParseStripeWebhook(
  rawBody: Buffer,
  sigHeader: string | undefined
): LiveStripeWebhookEvent {
  const receivedAt = new Date().toISOString();
  let event: {
    id?: string;
    type?: string;
    livemode?: boolean;
    data?: { object?: Record<string, unknown> };
  };
  let verifiedSignature = false;

  if (stripeClient && STRIPE_WEBHOOK_SECRET) {
    if (!sigHeader) {
      throw new Error('Missing stripe-signature header.');
    }
    const constructed = stripeClient.webhooks.constructEvent(
      rawBody,
      sigHeader,
      STRIPE_WEBHOOK_SECRET
    );
    event = constructed as unknown as typeof event;
    verifiedSignature = true;
  } else {
    event = JSON.parse(rawBody.toString('utf8'));
    verifiedSignature = false;
  }

  const obj = event.data?.object ?? {};
  const paymentIntentId =
    typeof obj.payment_intent === 'string'
      ? obj.payment_intent
      : typeof obj.id === 'string' && obj.id.startsWith('pi_')
        ? obj.id
        : null;
  const amount = typeof obj.amount === 'number' ? `€${(obj.amount / 100).toFixed(2)}` : null;
  const status = typeof obj.status === 'string' ? obj.status : null;
  const summaryParts = [
    paymentIntentId ? `PI ${paymentIntentId}` : null,
    amount,
    status ? `status=${status}` : null,
  ].filter(Boolean);

  return {
    id: event.id || `evt_local_${crypto.randomBytes(6).toString('hex')}`,
    type: event.type || 'unknown.event',
    receivedAt,
    paymentIntentId,
    verifiedSignature,
    livemode: Boolean(event.livemode),
    summary:
      summaryParts.length > 0
        ? summaryParts.join(' · ')
        : `Received ${event.type || 'Stripe webhook event'}`,
  };
}

export function getCachedCustomerId(): string | null {
  return cachedCustomerId;
}

export async function ensureStripeCustomer(): Promise<string | null> {
  if (!stripeClient) {
    if (!cachedCustomerId) cachedCustomerId = 'cus_sandbox_milan_001';
    return cachedCustomerId;
  }
  if (cachedCustomerId) return cachedCustomerId;

  try {
    const existing = await stripeClient.customers.list({
      email: 'elena.rossi@signet-milan.demo',
      limit: 1,
    });
    if (existing.data.length > 0) {
      cachedCustomerId = existing.data[0].id;
      return cachedCustomerId;
    }
    const created = await stripeClient.customers.create({
      name: 'Elena Rossi (Signet Milan Principal)',
      email: 'elena.rossi@signet-milan.demo',
      metadata: {
        signet_principal: 'elena.rossi',
        hackathon: 'hack_the_transaction_milan_2026',
      },
    });
    cachedCustomerId = created.id;
    return cachedCustomerId;
  } catch (err) {
    console.warn('[Stripe] Failed to ensure Customer, continuing without customer:', (err as Error).message);
    return null;
  }
}

export interface SignetStripeMetadata {
  signet_tx_id: string;
  signet_actor_class: ActorClass;
  signet_handshake_id: string;
  signet_rules_hash: string;
  signet_spt_id: string;
  signet_firewall_verdict: string;
  signet_auto_approval_rule_id: string;
  signet_merchant_name: string;
  signet_merchant_category: string;
  signet_merchant_integrity_score: string;
  signet_merchant_integrity_tier: string;
  rfc9421_key_id: string;
  ap2_intent_mandate_hash: string;
  ap2_cart_mandate_hash: string;
}

export interface StripeIntentExecutionResult {
  stripeMode: StripeExecutionMode;
  paymentIntentId: string;
  idempotencyKey: string;
  stripeStatus: 'requires_capture' | 'succeeded' | 'canceled';
  cancellationReason: string | null;
  radarOutcome: {
    risk_level: string;
    risk_score: number;
    network_status: string;
    seller_message: string;
  } | null;
  webhookTrail: StripeWebhookEventSim[];
  rawPaymentIntentJson: Record<string, unknown>;
}

function makeSandboxIntent(params: {
  amountCents: number;
  description: string;
  metadata: SignetStripeMetadata;
  status: 'requires_capture' | 'succeeded' | 'canceled';
  cancellationReason?: string | null;
  riskLevel?: string;
  riskScore?: number;
}): Record<string, unknown> {
  const id = `pi_sandbox_${crypto.randomBytes(10).toString('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  const chargeId = `ch_sandbox_${crypto.randomBytes(8).toString('hex')}`;

  const intent: Record<string, unknown> = {
    id,
    object: 'payment_intent',
    amount: params.amountCents,
    amount_capturable: params.status === 'requires_capture' ? params.amountCents : 0,
    amount_received: params.status === 'succeeded' ? params.amountCents : 0,
    capture_method: 'manual',
    confirmation_method: 'automatic',
    created: now,
    currency: 'eur',
    customer: cachedCustomerId || 'cus_sandbox_milan_001',
    description: params.description,
    livemode: false,
    payment_method: 'pm_card_visa',
    status: params.status,
    cancellation_reason: params.cancellationReason ?? null,
    metadata: params.metadata,
    latest_charge:
      params.status === 'canceled'
        ? null
        : {
            id: chargeId,
            object: 'charge',
            amount: params.amountCents,
            captured: params.status === 'succeeded',
            currency: 'eur',
            outcome: {
              network_status: 'approved_by_network',
              reason: null,
              risk_level: params.riskLevel ?? 'normal',
              risk_score: params.riskScore ?? 12,
              seller_message: 'Payment complete.',
              type: 'authorized',
            },
          },
  };

  sandboxIntents.set(id, intent);
  return intent;
}

function extractRadarOutcome(pi: Stripe.PaymentIntent): StripeIntentExecutionResult['radarOutcome'] {
  const charge = pi.latest_charge;
  if (charge && typeof charge === 'object' && 'outcome' in charge && charge.outcome) {
    return {
      risk_level: charge.outcome.risk_level ?? 'normal',
      risk_score: charge.outcome.risk_score ?? 14,
      network_status: charge.outcome.network_status ?? 'approved_by_network',
      seller_message: charge.outcome.seller_message ?? 'Authorized via Stripe Test Mode.',
    };
  }
  return null;
}

/**
 * Executes a manual-capture Stripe PaymentIntent:
 *  - `mode: 'capture'` -> create + confirm (`requires_capture`) -> capture (`succeeded`)
 *  - `mode: 'hold'`    -> create + confirm -> leave in `requires_capture` for human step-up
 */
export async function executeManualCaptureIntent(params: {
  txId: string;
  amountCents: number;
  description: string;
  metadata: SignetStripeMetadata;
  mode: 'capture' | 'hold';
}): Promise<StripeIntentExecutionResult> {
  const idempotencyKey = `signet_${params.metadata.signet_handshake_id || 'human'}_${params.txId}`;
  const customerId = await ensureStripeCustomer();
  const webhookTrail: StripeWebhookEventSim[] = [];
  const ts = () => new Date().toISOString();

  if (stripeClient) {
    try {
      const created = await stripeClient.paymentIntents.create(
        {
          amount: params.amountCents,
          currency: 'eur',
          capture_method: 'manual',
          confirm: true,
          payment_method: 'pm_card_visa',
          automatic_payment_methods: {
            enabled: true,
            allow_redirects: 'never',
          },
          customer: customerId ?? undefined,
          description: params.description,
          metadata: params.metadata as unknown as Stripe.MetadataParam,
          expand: ['latest_charge'],
        },
        { idempotencyKey }
      );

      webhookTrail.push(
        {
          type: 'payment_intent.created',
          timestamp: ts(),
          detail: `Created ${created.id} (manual capture) with idempotency key ${idempotencyKey}`,
        },
        {
          type: 'payment_intent.amount_capturable_updated',
          timestamp: ts(),
          detail: `Funds authorized (${(params.amountCents / 100).toFixed(2)} EUR capturable)`,
        }
      );

      if (params.mode === 'capture') {
        const captured = await stripeClient.paymentIntents.capture(created.id, {
          expand: ['latest_charge'],
        });
        webhookTrail.push({
          type: 'payment_intent.succeeded',
          timestamp: ts(),
          detail: `Captured ${captured.id} — funds settled in Stripe Test Mode`,
        });

        return {
          stripeMode: 'live_test_api',
          paymentIntentId: captured.id,
          idempotencyKey,
          stripeStatus: 'succeeded',
          cancellationReason: null,
          radarOutcome: extractRadarOutcome(captured),
          webhookTrail,
          rawPaymentIntentJson: captured as unknown as Record<string, unknown>,
        };
      }

      return {
        stripeMode: 'live_test_api',
        paymentIntentId: created.id,
        idempotencyKey,
        stripeStatus: 'requires_capture',
        cancellationReason: null,
        radarOutcome: extractRadarOutcome(created),
        webhookTrail,
        rawPaymentIntentJson: created as unknown as Record<string, unknown>,
      };
    } catch (err) {
      console.warn('[Stripe] Live Test API call failed, falling back to Sandbox:', (err as Error).message);
    }
  }

  // Sandbox Fallback (exact Stripe schema)
  const finalStatus = params.mode === 'capture' ? 'succeeded' : 'requires_capture';
  const riskScore = params.mode === 'hold' ? 28 : 11;
  const intent = makeSandboxIntent({
    amountCents: params.amountCents,
    description: params.description,
    metadata: params.metadata,
    status: finalStatus,
    riskLevel: 'normal',
    riskScore,
  });

  webhookTrail.push(
    {
      type: 'payment_intent.created',
      timestamp: ts(),
      detail: `Created ${intent.id as string} (manual capture) with idempotency key ${idempotencyKey}`,
    },
    {
      type: 'payment_intent.amount_capturable_updated',
      timestamp: ts(),
      detail: `Funds authorized (${(params.amountCents / 100).toFixed(2)} EUR capturable)`,
    }
  );
  if (finalStatus === 'succeeded') {
    webhookTrail.push({
      type: 'payment_intent.succeeded',
      timestamp: ts(),
      detail: `Captured ${intent.id as string} — funds settled`,
    });
  }

  return {
    stripeMode: 'sandbox_fallback',
    paymentIntentId: intent.id as string,
    idempotencyKey,
    stripeStatus: finalStatus,
    cancellationReason: null,
    radarOutcome: {
      risk_level: 'normal',
      risk_score: riskScore,
      network_status: 'approved_by_network',
      seller_message:
        finalStatus === 'succeeded' ? 'Payment complete.' : 'Authorized; awaiting manual capture.',
    },
    webhookTrail,
    rawPaymentIntentJson: intent,
  };
}

/**
 * Creates an unconfirmed PaymentIntent for audit traceability and immediately cancels it
 * with `cancellation_reason: 'fraudulent'` (no card hold placed, real Dashboard audit trail).
 */
export async function createAndCancelFraudulentIntent(params: {
  txId: string;
  amountCents: number;
  description: string;
  metadata: SignetStripeMetadata;
  reason?: 'fraudulent' | 'requested_by_customer';
  sptDeactivated?: boolean;
}): Promise<StripeIntentExecutionResult> {
  const idempotencyKey = `signet_block_${params.metadata.signet_handshake_id || 'none'}_${params.txId}`;
  const customerId = await ensureStripeCustomer();
  const reason = params.reason ?? 'fraudulent';
  const webhookTrail: StripeWebhookEventSim[] = [];
  const ts = () => new Date().toISOString();

  if (stripeClient) {
    try {
      const created = await stripeClient.paymentIntents.create(
        {
          amount: params.amountCents,
          currency: 'eur',
          capture_method: 'manual',
          confirm: false,
          automatic_payment_methods: {
            enabled: true,
            allow_redirects: 'never',
          },
          customer: customerId ?? undefined,
          description: params.description,
          metadata: params.metadata as unknown as Stripe.MetadataParam,
        },
        { idempotencyKey }
      );

      const canceled = await stripeClient.paymentIntents.cancel(created.id, {
        cancellation_reason: reason,
      });

      webhookTrail.push(
        {
          type: 'payment_intent.created',
          timestamp: ts(),
          detail: `Logged unconfirmed PaymentIntent ${created.id} for forensic audit trail`,
        },
        {
          type: 'payment_intent.canceled',
          timestamp: ts(),
          detail: `Immediately canceled ${canceled.id} (cancellation_reason: "${reason}") before authorization`,
        }
      );
      if (params.sptDeactivated) {
        webhookTrail.push({
          type: 'shared_payment.issued_token.deactivated',
          timestamp: ts(),
          detail: `Revoked SPT ${params.metadata.signet_spt_id} via auto-quarantine`,
        });
      }

      return {
        stripeMode: 'live_test_api',
        paymentIntentId: canceled.id,
        idempotencyKey,
        stripeStatus: 'canceled',
        cancellationReason: reason,
        radarOutcome: null,
        webhookTrail,
        rawPaymentIntentJson: canceled as unknown as Record<string, unknown>,
      };
    } catch (err) {
      console.warn('[Stripe] Fraud cancel live call failed, using Sandbox:', (err as Error).message);
    }
  }

  const intent = makeSandboxIntent({
    amountCents: params.amountCents,
    description: params.description,
    metadata: params.metadata,
    status: 'canceled',
    cancellationReason: reason,
  });

  webhookTrail.push(
    {
      type: 'payment_intent.created',
      timestamp: ts(),
      detail: `Logged unconfirmed PaymentIntent ${intent.id as string} for forensic audit trail`,
    },
    {
      type: 'payment_intent.canceled',
      timestamp: ts(),
      detail: `Immediately canceled ${intent.id as string} (cancellation_reason: "${reason}") before authorization`,
    }
  );
  if (params.sptDeactivated) {
    webhookTrail.push({
      type: 'shared_payment.issued_token.deactivated',
      timestamp: ts(),
      detail: `Revoked SPT ${params.metadata.signet_spt_id} via auto-quarantine`,
    });
  }

  return {
    stripeMode: 'sandbox_fallback',
    paymentIntentId: intent.id as string,
    idempotencyKey,
    stripeStatus: 'canceled',
    cancellationReason: reason,
    radarOutcome: null,
    webhookTrail,
    rawPaymentIntentJson: intent,
  };
}

/**
 * Resolves a held `requires_capture` PaymentIntent via human 1-click Step-Up.
 */
export async function resolveStepUpIntent(
  paymentIntentId: string,
  decision: 'approve' | 'reject'
): Promise<{
  stripeStatus: 'succeeded' | 'canceled';
  rawPaymentIntentJson: Record<string, unknown>;
  webhookEvent: StripeWebhookEventSim;
}> {
  const ts = new Date().toISOString();

  if (stripeClient && !paymentIntentId.startsWith('pi_sandbox_')) {
    if (decision === 'approve') {
      const captured = await stripeClient.paymentIntents.capture(paymentIntentId, {
        expand: ['latest_charge'],
      });
      return {
        stripeStatus: 'succeeded',
        rawPaymentIntentJson: captured as unknown as Record<string, unknown>,
        webhookEvent: {
          type: 'payment_intent.succeeded',
          timestamp: ts,
          detail: `Human principal approved step-up — captured ${captured.id}`,
        },
      };
    } else {
      const canceled = await stripeClient.paymentIntents.cancel(paymentIntentId, {
        cancellation_reason: 'requested_by_customer',
      });
      return {
        stripeStatus: 'canceled',
        rawPaymentIntentJson: canceled as unknown as Record<string, unknown>,
        webhookEvent: {
          type: 'payment_intent.canceled',
          timestamp: ts,
          detail: `Human principal rejected step-up — canceled ${canceled.id}`,
        },
      };
    }
  }

  // Sandbox resolution
  const existing = sandboxIntents.get(paymentIntentId) || {
    id: paymentIntentId,
    object: 'payment_intent',
    currency: 'eur',
    capture_method: 'manual',
    livemode: false,
  };
  const amount = Number(existing.amount || 0);
  const updated: Record<string, unknown> = {
    ...existing,
    status: decision === 'approve' ? 'succeeded' : 'canceled',
    amount_capturable: 0,
    amount_received: decision === 'approve' ? amount : 0,
    cancellation_reason: decision === 'reject' ? 'requested_by_customer' : null,
  };
  sandboxIntents.set(paymentIntentId, updated);

  return {
    stripeStatus: decision === 'approve' ? 'succeeded' : 'canceled',
    rawPaymentIntentJson: updated,
    webhookEvent: {
      type: decision === 'approve' ? 'payment_intent.succeeded' : 'payment_intent.canceled',
      timestamp: ts,
      detail:
        decision === 'approve'
          ? `Human principal approved step-up — captured ${paymentIntentId}`
          : `Human principal rejected step-up — canceled ${paymentIntentId}`,
    },
  };
}
