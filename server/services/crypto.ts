/**
 * SRHP/1.0 Cryptographic, Cloudflare Web Bot Auth (RFC 9421),
 * Google AP2 Dual-Mandate & Stripe ACP SPT Primitives
 *
 * Implements:
 *  - Deterministic JSON canonicalization & SHA-256 rule hashing
 *  - HMAC-SHA256 mutual handshake co-signatures
 *  - Real Node.js Ed25519 asymmetric keypairs + JWKS directory (`/.well-known/http-message-signatures-directory`)
 *  - Cloudflare Web Bot Auth / Visa TAP RFC 9421 HTTP Message Signature signing, verification & replay nonce cache
 *  - Google AP2 Intent Mandate vs. Cart Mandate cryptographic binding
 *  - Stripe ACP SharedPaymentIssuedToken (`spt_test_*`) construction
 */

import crypto from 'node:crypto';
import type {
  Ap2MandateBinding,
  Ed25519PublicJwk,
  HandshakeRecord,
  PrePlannedRules,
  Rfc9421Attestation,
  Rfc9421SimulationMode,
  SharedPaymentIssuedToken,
  StandingAutoApprovalRule,
} from '../../shared/types.js';

const SERVER_SIGNING_SECRET =
  process.env.SIGNET_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface StoredAgentKeyPair {
  kid: string;
  agentId: string;
  publicKey: crypto.KeyObject;
  privateKey: crypto.KeyObject;
  publicJwk: Ed25519PublicJwk;
}

// In-memory Ed25519 keypair registry powering /.well-known/http-message-signatures-directory
const agentKeyRegistry = new Map<string, StoredAgentKeyPair>();

// Replay-protection cache for RFC 9421 request nonces
const seenRfc9421Nonces = new Set<string>();
const lastRfc9421NonceByKey = new Map<string, string>();

export const JWKS_DIRECTORY_PATH = '/.well-known/http-message-signatures-directory';

/**
 * Generates and registers a real Ed25519 asymmetric keypair for an AI agent.
 */
export function registerAgentEd25519Key(kid: string, agentId: string): Ed25519PublicJwk {
  const existing = agentKeyRegistry.get(kid);
  if (existing) return existing.publicJwk;

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const exported = publicKey.export({ format: 'jwk' }) as { x?: string };
  const publicJwk: Ed25519PublicJwk = {
    kty: 'OKP',
    crv: 'Ed25519',
    x: exported.x || '',
    kid,
    use: 'sig',
    alg: 'EdDSA',
  };

  agentKeyRegistry.set(kid, {
    kid,
    agentId,
    publicKey,
    privateKey,
    publicJwk,
  });

  return publicJwk;
}

/**
 * Returns the live RFC 9421 / Cloudflare Web Bot Auth JWKS directory.
 */
export function getPublicJwksDirectory(): { keys: Ed25519PublicJwk[] } {
  return {
    keys: Array.from(agentKeyRegistry.values()).map((entry) => entry.publicJwk),
  };
}

export function resetReplayCache(): void {
  seenRfc9421Nonces.clear();
  lastRfc9421NonceByKey.clear();
}

export interface SignedRfc9421Request {
  keyId: string;
  authority: string;
  path: string;
  created: number;
  expires: number;
  nonce: string;
  signatureAgent: string;
  signatureInput: string;
  signature: string;
  contentDigest: string;
  rawSignatureBase64: string;
}

function buildRfc9421SignatureBase(params: {
  authority: string;
  path: string;
  contentDigest: string;
  signatureAgent: string;
  created: number;
  expires: number;
  keyId: string;
  nonce: string;
}): string {
  return [
    `"@method": POST`,
    `"@authority": ${params.authority}`,
    `"@path": ${params.path}`,
    `"content-digest": ${params.contentDigest}`,
    `"signature-agent": ${params.signatureAgent}`,
    `"@signature-params": ("@method" "@authority" "@path" "content-digest" "signature-agent");created=${params.created};expires=${params.expires};keyid="${params.keyId}";alg="ed25519";nonce="${params.nonce}"`,
  ].join('\n');
}

function computeContentDigest(bodyCanonical: string): string {
  const b64 = crypto.createHash('sha256').update(bodyCanonical).digest('base64');
  return `sha-256=:${b64}:`;
}

/**
 * Step A (Agent Side): Signs an outbound checkout request with the agent's Ed25519 private key
 * following Cloudflare Web Bot Auth / Visa TAP (IETF RFC 9421).
 */
export function signRfc9421CheckoutRequest(params: {
  keyId: string;
  authority: string;
  path: string;
  bodyCanonical: string;
  explicitNonce?: string;
}): SignedRfc9421Request | null {
  const entry = agentKeyRegistry.get(params.keyId);
  if (!entry) return null;

  const created = Math.floor(Date.now() / 1000);
  const expires = created + 60;
  const nonce = params.explicitNonce || generateNonce();
  const signatureAgent = `"https://${params.authority}"`;
  const contentDigest = computeContentDigest(params.bodyCanonical);

  // Strictly Cloudflare-compatible RFC 9421 components (no @query-params, sf, bs, req)
  const signatureInput = `sig1=("@method" "@authority" "@path" "content-digest" "signature-agent");created=${created};expires=${expires};keyid="${params.keyId}";alg="ed25519";nonce="${nonce}"`;
  const signatureBase = buildRfc9421SignatureBase({
    authority: params.authority,
    path: params.path,
    contentDigest,
    signatureAgent,
    created,
    expires,
    keyId: params.keyId,
    nonce,
  });

  const rawSig = crypto.sign(null, Buffer.from(signatureBase, 'utf8'), entry.privateKey);
  const rawSignatureBase64 = rawSig.toString('base64');

  return {
    keyId: params.keyId,
    authority: params.authority,
    path: params.path,
    created,
    expires,
    nonce,
    signatureAgent,
    signatureInput,
    signature: `sig1=:${rawSignatureBase64}:`,
    contentDigest,
    rawSignatureBase64,
  };
}

/**
 * Step B (Merchant Edge Verifier): Independently verifies an RFC 9421 signed request
 * against the public key in the JWKS directory, recomputed Content-Digest, expiry, and replay cache.
 */
export function verifyRfc9421CheckoutRequest(params: {
  signed: SignedRfc9421Request;
  receivedBodyCanonical: string;
}): Rfc9421Attestation {
  const { signed } = params;
  const entry = agentKeyRegistry.get(signed.keyId);
  const actualContentDigest = computeContentDigest(params.receivedBodyCanonical);

  if (!entry) {
    return {
      protocol: 'cloudflare-web-bot-auth-rfc9421',
      signatureAgent: signed.signatureAgent,
      signatureInput: signed.signatureInput,
      signature: signed.signature,
      contentDigest: actualContentDigest,
      keyId: signed.keyId,
      nonce: signed.nonce,
      verified: false,
      replayProtected: false,
      failureReason: `Key ID "${signed.keyId}" not found in JWKS directory.`,
      jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
    };
  }

  const isFreshNonce = !seenRfc9421Nonces.has(signed.nonce);
  const notExpired = Math.floor(Date.now() / 1000) <= signed.expires;
  const digestMatches = actualContentDigest === signed.contentDigest;

  // Reconstruct signature base using the RECEIVED body digest so any body tampering fails Ed25519 verify
  const receivedBase = buildRfc9421SignatureBase({
    authority: signed.authority,
    path: signed.path,
    contentDigest: actualContentDigest,
    signatureAgent: signed.signatureAgent,
    created: signed.created,
    expires: signed.expires,
    keyId: signed.keyId,
    nonce: signed.nonce,
  });

  let sigVerified = false;
  try {
    sigVerified = crypto.verify(
      null,
      Buffer.from(receivedBase, 'utf8'),
      entry.publicKey,
      Buffer.from(signed.rawSignatureBase64, 'base64')
    );
  } catch {
    sigVerified = false;
  }

  if (isFreshNonce && sigVerified && digestMatches && notExpired) {
    seenRfc9421Nonces.add(signed.nonce);
    lastRfc9421NonceByKey.set(signed.keyId, signed.nonce);
  }

  let failureReason: string | null = null;
  if (!isFreshNonce) {
    failureReason = `Replay attack blocked: RFC 9421 nonce "${signed.nonce.slice(0, 12)}…" was already consumed.`;
  } else if (!digestMatches || !sigVerified) {
    failureReason =
      'Ed25519 HTTP Message Signature / Content-Digest verification failed (payload tampered in transit).';
  } else if (!notExpired) {
    failureReason = 'RFC 9421 HTTP Message Signature expired.';
  }

  return {
    protocol: 'cloudflare-web-bot-auth-rfc9421',
    signatureAgent: signed.signatureAgent,
    signatureInput: signed.signatureInput,
    signature: signed.signature,
    contentDigest: actualContentDigest,
    keyId: signed.keyId,
    nonce: signed.nonce,
    verified: sigVerified && digestMatches && notExpired && isFreshNonce,
    replayProtected: isFreshNonce,
    failureReason,
    jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
  };
}

/**
 * Convenience wrapper used by the Live Attack Studio: signs as the agent,
 * optionally injects a replay-nonce or in-transit body tamper test, and runs
 * independent Merchant Edge verification.
 */
export function signAndVerifyRfc9421Checkout(params: {
  keyId: string;
  agentId: string;
  authority: string;
  path: string;
  bodyCanonical: string;
  explicitNonce?: string;
  testMode?: Rfc9421SimulationMode;
}): Rfc9421Attestation {
  const mode = params.testMode ?? 'valid';

  let nonceToUse = params.explicitNonce;
  if (mode === 'replay_nonce') {
    const previousNonce = lastRfc9421NonceByKey.get(params.keyId);
    if (previousNonce) {
      nonceToUse = previousNonce;
    } else {
      // Seed an initial consumed nonce so replay testing works even on the first click
      const seededNonce = generateNonce();
      seenRfc9421Nonces.add(seededNonce);
      lastRfc9421NonceByKey.set(params.keyId, seededNonce);
      nonceToUse = seededNonce;
    }
  }

  const signed = signRfc9421CheckoutRequest({
    keyId: params.keyId,
    authority: params.authority,
    path: params.path,
    bodyCanonical: params.bodyCanonical,
    explicitNonce: nonceToUse,
  });

  if (!signed) {
    return {
      protocol: 'cloudflare-web-bot-auth-rfc9421',
      signatureAgent: `"https://${params.authority}"`,
      signatureInput: 'missing',
      signature: 'sig1=:missing_key:',
      contentDigest: computeContentDigest(params.bodyCanonical),
      keyId: params.keyId,
      nonce: nonceToUse || generateNonce(),
      verified: false,
      replayProtected: false,
      failureReason: `Agent Ed25519 key "${params.keyId}" is not registered in JWKS directory.`,
      jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
    };
  }

  const receivedBodyCanonical =
    mode === 'tampered_signature'
      ? `${params.bodyCanonical} /* MITM_TAMPERED_AMOUNT=99900 */`
      : params.bodyCanonical;

  return verifyRfc9421CheckoutRequest({
    signed,
    receivedBodyCanonical,
  });
}

/**
 * Computes Google AP2 Dual-Mandate Binding:
 *  - Intent Mandate Hash = human's signed PrePlannedRules digest
 *  - Cart Mandate Hash   = canonical SHA-256 of visible storefront (merchant, item, visiblePrice)
 *  - Proposed Mandate    = canonical SHA-256 of agent's submitted checkout (proposedMerchant, item, proposedTotal)
 */
export function computeAp2MandateBinding(params: {
  intentMandateHash: string;
  visibleMerchant: string;
  itemTitle: string;
  visiblePriceCents: number;
  proposedMerchant: string;
  proposedTotalCents: number;
}): Ap2MandateBinding {
  const cartCanonical = canonicalizeJson({
    merchant: params.visibleMerchant.trim().toLowerCase(),
    item: params.itemTitle.trim(),
    totalCents: params.visiblePriceCents,
    currency: 'eur',
  });
  const proposedCanonical = canonicalizeJson({
    merchant: params.proposedMerchant.trim().toLowerCase(),
    item: params.itemTitle.trim(),
    totalCents: params.proposedTotalCents,
    currency: 'eur',
  });

  const cartMandateHash = `sha256:${crypto.createHash('sha256').update(cartCanonical).digest('hex')}`;
  const proposedMandateHash = `sha256:${crypto.createHash('sha256').update(proposedCanonical).digest('hex')}`;

  return {
    protocol: 'google-ap2-mandates',
    intentMandateHash: params.intentMandateHash,
    cartMandateHash,
    proposedMandateHash,
    mandateMatch: cartMandateHash === proposedMandateHash,
  };
}

/**
 * Recursively sorts object keys for deterministic JSON serialization.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);
  return `{${entries.join(',')}}`;
}

/**
 * Computes canonical SHA-256 digest of PrePlannedRules (and optional standing rules).
 */
export function computeRulesDigest(
  rules: PrePlannedRules,
  standingRules: StandingAutoApprovalRule[] = []
): { canonicalRulesJson: string; rulesHash: string } {
  const payload = {
    rules: {
      ...rules,
      allowedCategories: [...rules.allowedCategories].sort(),
      blockedCategories: [...rules.blockedCategories].sort(),
    },
    standingRules: standingRules
      .filter((r) => r.status === 'active')
      .map((r) => ({
        id: r.id,
        merchantName: r.merchantName,
        maxApprovedAmountCents: r.maxApprovedAmountCents,
        cadence: r.cadence,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };

  const canonicalRulesJson = canonicalizeJson(payload);
  const digest = crypto.createHash('sha256').update(canonicalRulesJson).digest('hex');
  return {
    canonicalRulesJson,
    rulesHash: `sha256:${digest}`,
  };
}

export function generateNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function generateShortId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function signHumanApproval(
  handshakeId: string,
  nonce: string,
  rulesHash: string
): string {
  const mac = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(`HUMAN|${handshakeId}|${nonce}|${rulesHash}`)
    .digest('hex');
  return `sig_human_${mac.slice(0, 32)}`;
}

export function signAgentCoSignature(
  handshakeId: string,
  agentKeyId: string,
  nonce: string,
  rulesHash: string
): string {
  const payload = `AGENT|${handshakeId}|${agentKeyId}|${nonce}|${rulesHash}`;
  const entry = agentKeyRegistry.get(agentKeyId);
  if (entry) {
    const rawSig = crypto.sign(null, Buffer.from(payload, 'utf8'), entry.privateKey);
    return `sig_ed25519_${rawSig.toString('base64url')}`;
  }
  // Fallback HMAC if invoked without a pre-registered Ed25519 keypair
  const mac = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
  return `sig_agent_${mac.slice(0, 32)}`;
}

/**
 * Verifies both human approval signature (constant-time HMAC-SHA256) and
 * agent co-signature (asymmetric Ed25519 verified against the agent's JWKS public key).
 */
export function verifyHandshakeSignatures(handshake: HandshakeRecord): boolean {
  const initialEvent = handshake.auditEvents.find((e) => e.type === 'HANDSHAKE_ESTABLISHED');
  const signedHash = initialEvent?.rulesHash ?? handshake.rulesHash;

  // 1. Verify human signature (constant-time comparison)
  const expectedHuman = signHumanApproval(handshake.id, handshake.nonce, signedHash);
  const humanBufA = Buffer.from(handshake.humanSignature, 'utf8');
  const humanBufB = Buffer.from(expectedHuman, 'utf8');
  const humanOk =
    humanBufA.length === humanBufB.length && crypto.timingSafeEqual(humanBufA, humanBufB);
  if (!humanOk) return false;

  // 2. Verify agent Ed25519 co-signature against registered JWKS public key
  const payload = `AGENT|${handshake.id}|${handshake.agentKeyId}|${handshake.nonce}|${signedHash}`;
  if (handshake.agentSignature.startsWith('sig_ed25519_')) {
    const sigB64Url = handshake.agentSignature.slice('sig_ed25519_'.length);
    const entry = agentKeyRegistry.get(handshake.agentKeyId);
    let publicKey = entry?.publicKey;
    if (!publicKey && handshake.agentPublicJwk?.x) {
      try {
        publicKey = crypto.createPublicKey({
          key: {
            kty: 'OKP',
            crv: 'Ed25519',
            x: handshake.agentPublicJwk.x,
          },
          format: 'jwk',
        });
      } catch {
        return false;
      }
    }
    if (!publicKey) return false;
    try {
      return crypto.verify(
        null,
        Buffer.from(payload, 'utf8'),
        publicKey,
        Buffer.from(sigB64Url, 'base64url')
      );
    } catch {
      return false;
    }
  }

  // Legacy HMAC fallback check
  const expectedAgent = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
  return handshake.agentSignature === `sig_agent_${expectedAgent.slice(0, 32)}`;
}

/**
 * Mints a Stripe ACP-compliant SharedPaymentIssuedToken (`spt_test_...`).
 */
export function mintSharedPaymentToken(params: {
  handshakeId: string;
  agentId: string;
  rulesHash: string;
  maxSingleTxCents: number;
  ttlMinutes: number;
  paymentMethod?: string;
}): SharedPaymentIssuedToken {
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenSuffix = crypto.randomBytes(12).toString('hex');

  return {
    id: `spt_test_${tokenSuffix}`,
    object: 'shared_payment.issued_token',
    livemode: false,
    created: nowSec,
    status: 'active',
    payment_method: params.paymentMethod ?? 'pm_card_visa',
    seller_details: {
      network_business_profile: 'nbp_milan_verified_merchants',
      external_id: `signet_delegation_${params.handshakeId}`,
    },
    usage_limits: {
      max_amount: params.maxSingleTxCents,
      currency: 'eur',
      expires_at: nowSec + params.ttlMinutes * 60,
    },
    metadata: {
      signet_handshake_id: params.handshakeId,
      signet_rules_hash: params.rulesHash,
      signet_agent_id: params.agentId,
    },
  };
}
