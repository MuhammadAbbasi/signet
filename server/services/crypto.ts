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
}

/**
 * Signs an outbound checkout request with the agent's real Ed25519 private key
 * following Cloudflare Web Bot Auth / Visa TAP (IETF RFC 9421) and verifies it
 * against the registered JWKS public key + replay nonce cache.
 */
export function signAndVerifyRfc9421Checkout(params: {
  keyId: string;
  agentId: string;
  authority: string;
  path: string;
  bodyCanonical: string;
  explicitNonce?: string;
}): Rfc9421Attestation {
  const entry = agentKeyRegistry.get(params.keyId);
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 60;
  const nonce = params.explicitNonce || generateNonce();
  const signatureAgent = `"https://${params.authority}"`;

  const contentDigestB64 = crypto
    .createHash('sha256')
    .update(params.bodyCanonical)
    .digest('base64');
  const contentDigest = `sha-256=:${contentDigestB64}:`;

  // Strictly Cloudflare-compatible RFC 9421 components (no @query-params, sf, bs, req)
  const signatureInput = `sig1=("@method" "@authority" "@path" "content-digest" "signature-agent");created=${created};expires=${expires};keyid="${params.keyId}";alg="ed25519";nonce="${nonce}"`;

  const signatureBase = [
    `"@method": POST`,
    `"@authority": ${params.authority}`,
    `"@path": ${params.path}`,
    `"content-digest": ${contentDigest}`,
    `"signature-agent": ${signatureAgent}`,
    `"@signature-params": ("@method" "@authority" "@path" "content-digest" "signature-agent");created=${created};expires=${expires};keyid="${params.keyId}";alg="ed25519";nonce="${nonce}"`,
  ].join('\n');

  if (!entry) {
    return {
      protocol: 'cloudflare-web-bot-auth-rfc9421',
      signatureAgent,
      signatureInput,
      signature: 'sig1=:missing_key:',
      contentDigest,
      keyId: params.keyId,
      nonce,
      verified: false,
      replayProtected: false,
      jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
    };
  }

  // Real Ed25519 cryptographic signature
  const rawSig = crypto.sign(null, Buffer.from(signatureBase, 'utf8'), entry.privateKey);
  const signature = `sig1=:${rawSig.toString('base64')}:`;

  // Verify against registered public key + replay protection
  const isFreshNonce = !seenRfc9421Nonces.has(nonce);
  if (isFreshNonce) {
    seenRfc9421Nonces.add(nonce);
  }
  const notExpired = Math.floor(Date.now() / 1000) <= expires;
  const sigVerified = crypto.verify(
    null,
    Buffer.from(signatureBase, 'utf8'),
    entry.publicKey,
    rawSig
  );

  return {
    protocol: 'cloudflare-web-bot-auth-rfc9421',
    signatureAgent,
    signatureInput,
    signature,
    contentDigest,
    keyId: params.keyId,
    nonce,
    verified: sigVerified && notExpired && isFreshNonce,
    replayProtected: isFreshNonce,
    jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
  };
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
  const mac = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(`AGENT|${handshakeId}|${agentKeyId}|${nonce}|${rulesHash}`)
    .digest('hex');
  return `sig_agent_${mac.slice(0, 32)}`;
}

/**
 * Verifies both human and agent signatures against the initial handshake digest
 * (or current digest if unchanged).
 */
export function verifyHandshakeSignatures(handshake: HandshakeRecord): boolean {
  const initialEvent = handshake.auditEvents.find((e) => e.type === 'HANDSHAKE_ESTABLISHED');
  const signedHash = initialEvent?.rulesHash ?? handshake.rulesHash;
  const expectedHuman = signHumanApproval(handshake.id, handshake.nonce, signedHash);
  const expectedAgent = signAgentCoSignature(
    handshake.id,
    handshake.agentKeyId,
    handshake.nonce,
    signedHash
  );
  return (
    handshake.humanSignature === expectedHuman &&
    handshake.agentSignature === expectedAgent
  );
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
