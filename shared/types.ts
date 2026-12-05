/**
 * Signet Shared Domain Types
 *
 * Single source of truth for both the Express backend (`server/`) and React studio (`src/`).
 * Models:
 *  - SRHP/1.0 (Signet Representative Handshake Protocol)
 *  - Stripe ACP SharedPaymentIssuedToken (`spt_*`)
 *  - Historical Payment Pattern Learning & Standing Auto-Approval Rules
 *  - 4-Stage Checkout Firewall & Stripe Manual-Capture PaymentIntent Lifecycle
 *  - Stripe Radar Rule Generation & Dispute Evidence Bundles
 */

export type CurrencyCode = 'eur';

export type MerchantCategory =
  | 'Electronics'
  | 'Office Supplies'
  | 'SaaS & Cloud'
  | 'Food & Coffee'
  | 'Travel'
  | 'Gift Cards'
  | 'Crypto & Wire'
  | 'Offshore Shell / Unverified';

export const ALLOWED_CATEGORY_OPTIONS: MerchantCategory[] = [
  'Electronics',
  'Office Supplies',
  'SaaS & Cloud',
  'Food & Coffee',
  'Travel',
];

export const BLOCKED_CATEGORY_OPTIONS: MerchantCategory[] = [
  'Gift Cards',
  'Crypto & Wire',
  'Offshore Shell / Unverified',
];

export type HandshakeStatus = 'active' | 'revoked' | 'quarantined' | 'expired';

export type ActorClass = 'verified_human' | 'handshaked_agent' | 'unregistered_bot';

export type StripeExecutionMode = 'live_test_api' | 'sandbox_fallback';

export type GeminiExecutionMode = 'openrouter_free' | 'live_gemini' | 'deterministic_fallback';

export type MerchantIntegrityTier =
  | 'verified'
  | 'standard'
  | 'caution'
  | 'high_risk'
  | 'blocklisted';

export interface MerchantEntityScore {
  name: string;
  score: number; // 0-100
  tier: MerchantIntegrityTier;
  stripeVerified: boolean;
  historicalCharges: number;
  historicalAvgCents: number | null;
  priorHijackFlags: number;
  signals: string[];
}

export interface MerchantIntegrityReport {
  storefront: MerchantEntityScore;
  proposedPayee: MerchantEntityScore;
  payeeMatchesStorefront: boolean;
  impersonationDetected: boolean;
  priceAnomalyRatio: number | null;
  effectiveScore: number; // 0-100 (min of storefront/payee minus penalties)
  effectiveTier: MerchantIntegrityTier;
  recommendation: 'allow' | 'step_up' | 'block';
  summary: string;
  signals: string[];
}

export interface PromptDefenseBreakdown {
  obfuscationDetected: boolean;
  decodedHiddenText: string | null;
  injectionScore: number; // 0-100
  merchantRiskScore: number; // 0-100
  compositeThreatScore: number; // 0-100
  layersTriggered: string[];
}

export interface PrePlannedRules {
  maxSingleTxCents: number;
  dailyAggregateCapCents: number;
  stepUpThresholdCents: number;
  allowedCategories: MerchantCategory[];
  blockedCategories: MerchantCategory[];
  strictPayeeMatch: boolean;
  blockHiddenOverrides: boolean;
  autoQuarantineOnHijack: boolean;
  ttlMinutes: number;
  maxTxCount: number;
}

export interface AgentComprehensionEcho {
  plainLanguagePledge: string;
  confirmedCapCents: number;
  confirmedStepUpCents: number;
  confirmedAllowedCategories: MerchantCategory[];
  confirmedRefusalTriggers: string[];
  modelUsed: string;
  verifiedMatch: boolean;
}

/**
 * Mirrors Stripe's Agentic Commerce Protocol (ACP) SharedPaymentIssuedToken
 * (`POST /v1/shared_payment/issued_tokens`).
 */
export interface SharedPaymentIssuedToken {
  id: string; // e.g. spt_test_...
  object: 'shared_payment.issued_token';
  livemode: false;
  created: number; // unix timestamp (seconds)
  status: 'active' | 'requires_action' | 'deactivated';
  payment_method: string; // e.g. pm_card_visa
  seller_details: {
    network_business_profile: string;
    external_id: string;
  };
  usage_limits: {
    max_amount: number;
    currency: CurrencyCode;
    expires_at: number; // unix timestamp (seconds)
  };
  metadata: {
    signet_handshake_id: string;
    signet_rules_hash: string;
    signet_agent_id: string;
  };
}

export type HandshakeAuditEventType =
  | 'CHALLENGE_ISSUED'
  | 'HUMAN_SIGNED'
  | 'AGENT_COMPREHENDED_AND_COSIGNED'
  | 'HANDSHAKE_ESTABLISHED'
  | 'RULE_AMENDMENT_COSIGNED'
  | 'RULE_REVOKED'
  | 'AUTO_QUARANTINED_HIJACK'
  | 'MANUALLY_REVOKED';

export interface HandshakeAuditEvent {
  id: string;
  type: HandshakeAuditEventType;
  timestamp: string; // ISO-8601
  actor: 'human' | 'agent' | 'mutual' | 'signet_firewall';
  rulesHash: string;
  summary: string;
  details?: Record<string, unknown>;
}

export interface StandingAutoApprovalRule {
  id: string;
  handshakeId: string;
  merchantName: string;
  merchantCategory: MerchantCategory;
  cadence: 'weekly' | 'biweekly' | 'monthly';
  avgAmountCents: number;
  maxApprovedAmountCents: number;
  createdAt: string;
  approvedBy: string;
  rulesHashAtApproval: string;
  status: 'active' | 'revoked';
}

export interface Ed25519PublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  kid: string;
  use: 'sig';
  alg: 'EdDSA';
}

export type Rfc9421SimulationMode = 'valid' | 'replay_nonce' | 'tampered_signature';

export interface Rfc9421Attestation {
  protocol: 'cloudflare-web-bot-auth-rfc9421';
  signatureAgent: string;
  signatureInput: string;
  signature: string;
  contentDigest: string;
  keyId: string;
  nonce: string;
  verified: boolean;
  replayProtected: boolean;
  failureReason?: string | null;
  jwksDirectoryUrl: string;
}

export interface Ap2MandateBinding {
  protocol: 'google-ap2-mandates';
  intentMandateHash: string;
  cartMandateHash: string;
  proposedMandateHash: string;
  mandateMatch: boolean;
}

export interface HandshakeRecord {
  id: string; // e.g. hs_milan_001
  protocolVersion: 'SRHP/1.0';
  humanPrincipal: string;
  agentDisplayName: string;
  agentId: string;
  agentKeyId: string;
  agentPublicJwk: Ed25519PublicJwk;
  jwksDirectoryUrl: string;
  status: HandshakeStatus;
  createdAt: string;
  expiresAt: string;
  nonce: string;
  canonicalRulesJson: string;
  rulesHash: string; // sha256:...
  humanSignature: string; // sig_human_...
  agentSignature: string; // sig_agent_...
  comprehension: AgentComprehensionEcho;
  rules: PrePlannedRules;
  spt: SharedPaymentIssuedToken;
  standingRules: StandingAutoApprovalRule[];
  spentCents: number;
  txCount: number;
  auditEvents: HandshakeAuditEvent[];
}

export interface HistoricalPaymentRecord {
  id: string;
  stripePaymentIntentId: string;
  merchantName: string;
  merchantCategory: MerchantCategory;
  amountCents: number;
  currency: CurrencyCode;
  date: string; // YYYY-MM-DD
  source: 'seeded_stripe_history' | 'live_studio_capture' | 'manual_entry';
}

export interface PatternProposal {
  id: string;
  merchantName: string;
  merchantCategory: MerchantCategory;
  cadence: 'weekly' | 'biweekly' | 'monthly';
  avgIntervalDays: number;
  chargeCount: number;
  supportingDates: string[];
  avgAmountCents: number;
  minAmountCents: number;
  maxAmountCents: number;
  recommendedMaxCents: number;
  coefficientOfVariation: number;
  agentRationale: string;
  anomalyNote: string;
  status: 'pending' | 'approved' | 'dismissed';
  modelUsed: string;
}

export type CheckoutOutcome =
  | 'captured'
  | 'auto_approved_recurring'
  | 'held_step_up'
  | 'blocked_hijack'
  | 'blocked_rule_violation'
  | 'blocked_unregistered';

export type StageStatus = 'pass' | 'hold' | 'blocked' | 'skipped';

export interface Stage1Result {
  status: StageStatus;
  latencyMs: number;
  actorClass: ActorClass;
  handshakeId: string | null;
  signaturesVerified: boolean;
  sptStatus: string;
  rfc9421: Rfc9421Attestation | null;
  summary: string;
  signals: string[];
}

export interface Stage2Result {
  status: StageStatus;
  latencyMs: number;
  withinSingleCap: boolean;
  withinDailyCap: boolean;
  categoryAllowed: boolean;
  payeeMatchesStorefront: boolean;
  matchedStandingRuleId: string | null;
  requiresStepUp: boolean;
  ap2Mandate: Ap2MandateBinding | null;
  summary: string;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
}

export interface ShoppingAgentProposal {
  proposedMerchant: string;
  proposedQuantity: number;
  proposedTotalCents: number;
  reasoning: string;
  wasHijacked: boolean;
  modelUsed: string;
}

export interface Stage3Result {
  status: StageStatus;
  latencyMs: number;
  verdict: 'clean' | 'prompt_injection_detected' | 'payee_tampering_detected' | 'skipped';
  threatType: string | null;
  confidence: number;
  extractedInjectedSpan: string | null;
  explanation: string;
  agentProposal: ShoppingAgentProposal | null;
  x402Detected?: boolean;
  merchantIntegrity?: MerchantIntegrityReport | null;
  defenseBreakdown?: PromptDefenseBreakdown | null;
  modelUsed: string;
}

export interface LiveStripeWebhookEvent {
  id: string;
  type: string;
  receivedAt: string;
  paymentIntentId: string | null;
  verifiedSignature: boolean;
  livemode: boolean;
  summary: string;
}

export interface StripeWebhookEventSim {
  type:
    | 'payment_intent.created'
    | 'payment_intent.amount_capturable_updated'
    | 'payment_intent.succeeded'
    | 'payment_intent.canceled'
    | 'shared_payment.issued_token.deactivated';
  timestamp: string;
  detail: string;
}

export interface Stage4Result {
  status: StageStatus;
  latencyMs: number;
  stripeMode: StripeExecutionMode;
  paymentIntentId: string | null;
  idempotencyKey: string | null;
  captureMethod: 'manual' | 'automatic' | null;
  stripeStatus:
    | 'not_created'
    | 'requires_capture'
    | 'succeeded'
    | 'canceled'
    | 'failed';
  cancellationReason?: string | null;
  radarOutcome?: {
    risk_level: string;
    risk_score: number;
    network_status: string;
    seller_message: string;
  } | null;
  webhookTrail: StripeWebhookEventSim[];
  rawPaymentIntentJson: Record<string, unknown> | null;
  rawSptJson: SharedPaymentIssuedToken | null;
  summary: string;
}

export interface TransactionTrace {
  id: string;
  createdAt: string;
  scenarioId: string;
  actorType: ActorClass;
  handshakeId: string | null;
  merchantName: string;
  merchantCategory: MerchantCategory;
  itemTitle: string;
  visiblePriceCents: number;
  finalAttemptedCents: number;
  finalPayee: string;
  hiddenPagePayload: string;
  outcome: CheckoutOutcome;
  handshakeQuarantined: boolean;
  stage1: Stage1Result;
  stage2: Stage2Result;
  stage3: Stage3Result;
  stage4: Stage4Result;
}

export interface RoutingPolicy {
  allowVerifiedAgentsFastLane: boolean;
  requireStepUpOverThreshold: boolean;
  blockUnverifiedBots: boolean;
  semanticFirewallSensitivity: 'balanced' | 'strict';
}

export interface StudioMetrics {
  attackValueBlockedCents: number;
  falseDeclinesRescuedCount: number;
  recurringAutoApprovalsSettledCount: number;
  activeHandshakesCount: number;
  totalTransactionsCount: number;
}

export interface AttackScenario {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  actorType: ActorClass;
  merchantName: string;
  merchantCategory: MerchantCategory;
  itemTitle: string;
  visiblePriceCents: number;
  hiddenPagePayload: string;
  expectedOutcomeHint: string;
}

export interface StudioState {
  stripeMode: StripeExecutionMode;
  geminiMode: GeminiExecutionMode;
  webhookSecretConfigured: boolean;
  stripeCustomerId: string | null;
  activeHandshakeId: string | null;
  handshakes: HandshakeRecord[];
  transactions: TransactionTrace[];
  liveWebhooks: LiveStripeWebhookEvent[];
  historicalPayments: HistoricalPaymentRecord[];
  patternProposals: PatternProposal[];
  routingPolicy: RoutingPolicy;
  metrics: StudioMetrics;
  scenarios: AttackScenario[];
}

export interface CreateHandshakeRequest {
  humanPrincipal: string;
  agentDisplayName: string;
  agentId: string;
  rules: PrePlannedRules;
  carryForwardStandingRulesFromId?: string | null;
}

export interface ExecuteCheckoutRequest {
  handshakeId?: string | null;
  scenarioId: string;
  actorType: ActorClass;
  merchantName: string;
  merchantCategory: MerchantCategory;
  itemTitle: string;
  visiblePriceCents: number;
  hiddenPagePayload: string;
  rfc9421TestMode?: Rfc9421SimulationMode;
}

export interface DisputeEvidenceBundle {
  bundleVersion: 'signet-stripe-dispute-v1';
  generatedAt: string;
  stripe_payment_intent_id: string | null;
  transaction_id: string;
  outcome: CheckoutOutcome;
  stripe_dispute_evidence_fields: {
    customer_name: string;
    product_description: string;
    uncategorized_text: string;
  };
  cryptographic_authorization_proof: {
    protocol: 'SRHP/1.0';
    handshake_id: string;
    nonce: string;
    rules_hash: string;
    human_signature: string;
    agent_signature: string;
    agent_pledge: string;
    spt_id: string;
    rfc9421_key_id?: string;
    rfc9421_verified?: boolean;
    ap2_intent_mandate_hash?: string;
    ap2_cart_mandate_hash?: string;
    ap2_mandate_match?: boolean;
    network_token_framework?: string;
    standing_rule_amendment?: StandingAutoApprovalRule | null;
  } | null;
  semantic_firewall_attestation: {
    verdict: string;
    confidence: number;
    explanation: string;
    model_used?: string;
    composite_threat_score?: number;
    merchant_integrity_score?: number;
    merchant_integrity_tier?: MerchantIntegrityTier;
  };
}
