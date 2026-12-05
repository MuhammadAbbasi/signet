/**
 * Signet In-Memory Studio Store & 4-Stage Checkout Defense Pipeline
 *
 * Manages:
 *  - SRHP/1.0 Handshakes, Rule Amendments, Revocations & Auto-Quarantine
 *  - Historical Stripe Payments & Learned Pattern Proposals
 *  - 4-Stage Checkout Firewall (Attestation -> Deterministic Rules -> Semantic AI Firewall -> Stripe API)
 *  - Human 1-Click Step-Up Capture / Cancel Resolution
 */

import type {
  CheckoutOutcome,
  CreateHandshakeRequest,
  ExecuteCheckoutRequest,
  HandshakeRecord,
  HistoricalPaymentRecord,
  LiveStripeWebhookEvent,
  MerchantCategory,
  PatternProposal,
  PrePlannedRules,
  RoutingPolicy,
  Stage1Result,
  Stage2Result,
  Stage3Result,
  Stage4Result,
  StandingAutoApprovalRule,
  StudioMetrics,
  StudioState,
  TransactionTrace,
} from '../shared/types.js';
import {
  ATTACK_SCENARIOS,
  DEFAULT_ROUTING_POLICY,
  createSeedHandshake,
  createSeedHistoricalPayments,
} from './seed.js';
import {
  JWKS_DIRECTORY_PATH,
  canonicalizeJson,
  computeAp2MandateBinding,
  computeRulesDigest,
  generateNonce,
  generateShortId,
  mintSharedPaymentToken,
  registerAgentEd25519Key,
  resetReplayCache,
  signAgentCoSignature,
  signAndVerifyRfc9421Checkout,
  signHumanApproval,
  verifyHandshakeSignatures,
} from './services/crypto.js';
import {
  generateHandshakeComprehensionEcho,
  getGeminiMode,
  runSemanticFirewallScan,
  runShoppingAgentPlanner,
} from './services/geminiService.js';
import {
  evaluateMerchantIntegrity,
  recordMerchantThreat,
  resetMerchantReputation,
} from './services/merchantIntel.js';
import { scanHistoricalPatterns } from './services/patternEngine.js';
import {
  createAndCancelFraudulentIntent,
  executeManualCaptureIntent,
  getCachedCustomerId,
  getStripeMode,
  isWebhookSecretConfigured,
  resolveStepUpIntent,
  type SignetStripeMetadata,
} from './services/stripeService.js';

export class ValidationError extends Error {
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

function validatePrePlannedRules(rules: PrePlannedRules): void {
  if (!Number.isFinite(rules.maxSingleTxCents) || rules.maxSingleTxCents < 100) {
    throw new ValidationError('Hard single-transaction cap must be at least €1.00.');
  }
  if (!Number.isFinite(rules.stepUpThresholdCents) || rules.stepUpThresholdCents < 100) {
    throw new ValidationError('Soft step-up threshold must be at least €1.00.');
  }
  if (rules.stepUpThresholdCents > rules.maxSingleTxCents) {
    throw new ValidationError(
      'Soft step-up threshold cannot exceed the hard single-transaction cap.'
    );
  }
  if (!Number.isFinite(rules.dailyAggregateCapCents) || rules.dailyAggregateCapCents < rules.maxSingleTxCents) {
    throw new ValidationError(
      'Daily aggregate cap must be greater than or equal to the hard single-transaction cap.'
    );
  }
  if (!Array.isArray(rules.allowedCategories) || rules.allowedCategories.length === 0) {
    throw new ValidationError('Select at least one allowed merchant category.');
  }
  if (!Number.isFinite(rules.maxTxCount) || rules.maxTxCount < 1 || rules.maxTxCount > 100) {
    throw new ValidationError('Max transaction count must be between 1 and 100.');
  }
}

class SignetStore {
  private handshakes: HandshakeRecord[] = [];
  private activeHandshakeId: string | null = null;
  private transactions: TransactionTrace[] = [];
  private liveWebhooks: LiveStripeWebhookEvent[] = [];
  private historicalPayments: HistoricalPaymentRecord[] = [];
  private patternProposals: PatternProposal[] = [];
  private routingPolicy: RoutingPolicy = { ...DEFAULT_ROUTING_POLICY };
  private rescuedCount = 0;

  constructor() {
    this.reset();
  }

  public reset(): void {
    resetReplayCache();
    resetMerchantReputation();
    const seedHs = createSeedHandshake();
    this.handshakes = [seedHs];
    this.activeHandshakeId = seedHs.id;
    this.transactions = [];
    this.liveWebhooks = [];
    this.historicalPayments = createSeedHistoricalPayments();
    this.patternProposals = [];
    this.routingPolicy = { ...DEFAULT_ROUTING_POLICY };
    this.rescuedCount = 0;
  }

  public recordLiveWebhook(evt: LiveStripeWebhookEvent): void {
    this.liveWebhooks.unshift(evt);
    if (this.liveWebhooks.length > 50) {
      this.liveWebhooks.length = 50;
    }

    if (evt.paymentIntentId) {
      const matchingTx = this.transactions.find(
        (t) => t.stage4.paymentIntentId === evt.paymentIntentId
      );
      if (matchingTx) {
        const mappedType =
          evt.type === 'payment_intent.created' ||
          evt.type === 'payment_intent.amount_capturable_updated' ||
          evt.type === 'payment_intent.succeeded' ||
          evt.type === 'payment_intent.canceled' ||
          evt.type === 'shared_payment.issued_token.deactivated'
            ? evt.type
            : null;
        if (mappedType) {
          matchingTx.stage4.webhookTrail.push({
            type: mappedType,
            timestamp: evt.receivedAt,
            detail: `[Live Stripe Webhook${evt.verifiedSignature ? ' · Sig Verified' : ''}] ${evt.summary}`,
          });
        }
      }
    }
  }

  public getActiveHandshake(): HandshakeRecord | null {
    if (!this.activeHandshakeId) return null;
    return this.handshakes.find((h) => h.id === this.activeHandshakeId) ?? null;
  }

  public getHandshakeById(id: string | null | undefined): HandshakeRecord | null {
    if (!id) return null;
    return this.handshakes.find((h) => h.id === id) ?? null;
  }

  public getTransactionById(txId: string): TransactionTrace | null {
    return this.transactions.find((t) => t.id === txId) ?? null;
  }

  public getRoutingPolicy(): RoutingPolicy {
    return this.routingPolicy;
  }

  public computeMetrics(): StudioMetrics {
    let attackValueBlockedCents = 0;
    let recurringAutoApprovalsSettledCount = 0;

    for (const tx of this.transactions) {
      if (
        tx.outcome === 'blocked_hijack' ||
        tx.outcome === 'blocked_rule_violation' ||
        tx.outcome === 'blocked_unregistered'
      ) {
        attackValueBlockedCents += tx.finalAttemptedCents;
      }
      if (tx.outcome === 'auto_approved_recurring') {
        recurringAutoApprovalsSettledCount += 1;
      }
    }

    const activeHandshakesCount = this.handshakes.filter((h) => h.status === 'active').length;

    return {
      attackValueBlockedCents,
      falseDeclinesRescuedCount: this.rescuedCount,
      recurringAutoApprovalsSettledCount,
      activeHandshakesCount,
      totalTransactionsCount: this.transactions.length,
    };
  }

  public getSnapshot(): StudioState {
    return {
      stripeMode: getStripeMode(),
      geminiMode: getGeminiMode(),
      webhookSecretConfigured: isWebhookSecretConfigured(),
      stripeCustomerId: getCachedCustomerId(),
      activeHandshakeId: this.activeHandshakeId,
      handshakes: this.handshakes,
      transactions: this.transactions,
      liveWebhooks: this.liveWebhooks,
      historicalPayments: this.historicalPayments,
      patternProposals: this.patternProposals,
      routingPolicy: this.routingPolicy,
      metrics: this.computeMetrics(),
      scenarios: ATTACK_SCENARIOS,
    };
  }

  /**
   * Executes the 4-step SRHP/1.0 Mutual Handshake Ceremony.
   */
  public async createHandshake(req: CreateHandshakeRequest): Promise<HandshakeRecord> {
    validatePrePlannedRules(req.rules);

    const id = generateShortId('hs');
    const agentKeyId = `kid_ed25519_${id.slice(-4)}`;
    const agentId = req.agentId.trim() || `agent_${id.slice(-6)}`;
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + req.rules.ttlMinutes * 60 * 1000).toISOString();

    // Register real Ed25519 asymmetric keypair BEFORE co-signing so agentSignature is genuine Ed25519
    const agentPublicJwk = registerAgentEd25519Key(agentKeyId, agentId);

    // Step 1: Challenge & Canonical Digest
    const { canonicalRulesJson, rulesHash } = computeRulesDigest(req.rules, []);
    const nonce = generateNonce();
    const step1Ts = new Date().toISOString();

    // Step 2: Human Approval Signature
    const humanSignature = signHumanApproval(id, nonce, rulesHash);
    const step2Ts = new Date().toISOString();

    // Step 3: Agent Rule Comprehension Echo & Ed25519 Co-Signature
    const comprehension = await generateHandshakeComprehensionEcho(
      req.rules,
      req.agentDisplayName
    );
    const agentSignature = signAgentCoSignature(id, agentKeyId, nonce, rulesHash);
    const step3Ts = new Date().toISOString();

    // Step 4: Mint Scoped Stripe ACP SPT
    const spt = mintSharedPaymentToken({
      handshakeId: id,
      agentId,
      rulesHash,
      maxSingleTxCents: req.rules.maxSingleTxCents,
      ttlMinutes: req.rules.ttlMinutes,
    });
    const step4Ts = new Date().toISOString();

    const record: HandshakeRecord = {
      id,
      protocolVersion: 'SRHP/1.0',
      humanPrincipal: req.humanPrincipal.trim() || 'Elena Rossi',
      agentDisplayName: req.agentDisplayName.trim() || 'Atlas Shopping Agent',
      agentId,
      agentKeyId,
      agentPublicJwk,
      jwksDirectoryUrl: JWKS_DIRECTORY_PATH,
      status: 'active',
      createdAt,
      expiresAt,
      nonce,
      canonicalRulesJson,
      rulesHash,
      humanSignature,
      agentSignature,
      comprehension,
      rules: {
        ...req.rules,
        allowedCategories: [...req.rules.allowedCategories],
        blockedCategories: [...req.rules.blockedCategories],
      },
      spt,
      standingRules: [],
      spentCents: 0,
      txCount: 0,
      auditEvents: [
        {
          id: generateShortId('evt'),
          type: 'CHALLENGE_ISSUED',
          timestamp: step1Ts,
          actor: 'human',
          rulesHash,
          summary: `Issued SRHP/1.0 challenge nonce (${nonce.slice(0, 12)}…) and canonical rules digest.`,
        },
        {
          id: generateShortId('evt'),
          type: 'HUMAN_SIGNED',
          timestamp: step2Ts,
          actor: 'human',
          rulesHash,
          summary: `${req.humanPrincipal} signed PrePlannedRules contract (${humanSignature.slice(0, 20)}…).`,
        },
        {
          id: generateShortId('evt'),
          type: 'AGENT_COMPREHENDED_AND_COSIGNED',
          timestamp: step3Ts,
          actor: 'agent',
          rulesHash,
          summary: `${req.agentDisplayName} echoed structured comprehension via ${comprehension.modelUsed} and Ed25519 co-signed (${agentKeyId}).`,
        },
        {
          id: generateShortId('evt'),
          type: 'HANDSHAKE_ESTABLISHED',
          timestamp: step4Ts,
          actor: 'mutual',
          rulesHash,
          summary: `Minted Stripe ACP Shared Payment Token ${spt.id} (€${(req.rules.maxSingleTxCents / 100).toFixed(2)} cap, ${req.rules.ttlMinutes}m TTL).`,
        },
      ],
    };

    // Optionally carry forward approved Standing Auto-Approval Rules from prior handshake
    if (req.carryForwardStandingRulesFromId) {
      const prior = this.getHandshakeById(req.carryForwardStandingRulesFromId);
      const activePriorRules = prior?.standingRules.filter((r) => r.status === 'active') ?? [];
      if (activePriorRules.length > 0) {
        record.standingRules = activePriorRules.map((r) => ({
          ...r,
          id: generateShortId('sar'),
          handshakeId: id,
          createdAt: new Date().toISOString(),
          rulesHashAtApproval: rulesHash,
          status: 'active',
        }));
        const amended = computeRulesDigest(record.rules, record.standingRules);
        record.canonicalRulesJson = amended.canonicalRulesJson;
        record.rulesHash = amended.rulesHash;
        record.spt.metadata.signet_rules_hash = amended.rulesHash;
        record.auditEvents.push({
          id: generateShortId('evt'),
          type: 'RULE_AMENDMENT_COSIGNED',
          timestamp: new Date().toISOString(),
          actor: 'mutual',
          rulesHash: amended.rulesHash,
          summary: `Carried forward & re-signed ${record.standingRules.length} Standing Auto-Approval Rule(s) from ${prior!.id}: ${record.standingRules.map((r) => r.merchantName).join(', ')}.`,
        });
      }
    }

    // Re-sync existing patternProposals status against the new active handshake's standing rules
    const activeRuleMerchants = new Set(
      record.standingRules
        .filter((r) => r.status === 'active')
        .map((r) => r.merchantName.toLowerCase())
    );
    this.patternProposals = this.patternProposals.map((p) =>
      p.status === 'approved' && !activeRuleMerchants.has(p.merchantName.toLowerCase())
        ? { ...p, status: 'pending' }
        : p
    );

    this.handshakes.unshift(record);
    this.activeHandshakeId = record.id;
    return record;
  }

  public revokeHandshake(handshakeId: string): HandshakeRecord | null {
    const hs = this.getHandshakeById(handshakeId);
    if (!hs) return null;
    hs.status = 'revoked';
    hs.spt.status = 'deactivated';
    hs.auditEvents.push({
      id: generateShortId('evt'),
      type: 'MANUALLY_REVOKED',
      timestamp: new Date().toISOString(),
      actor: 'human',
      rulesHash: hs.rulesHash,
      summary: `Human principal manually revoked representative ${hs.agentDisplayName} and deactivated SPT ${hs.spt.id}.`,
    });
    return hs;
  }

  public async scanPatterns(): Promise<PatternProposal[]> {
    const activeHs = this.getActiveHandshake();
    this.patternProposals = await scanHistoricalPatterns({
      history: this.historicalPayments,
      existingProposals: this.patternProposals,
      activeStandingRules: activeHs?.standingRules ?? [],
    });
    return this.patternProposals;
  }

  public addHistoricalCharge(params: {
    merchantName: string;
    merchantCategory: MerchantCategory;
    amountCents: number;
    date: string;
  }): HistoricalPaymentRecord {
    const rec: HistoricalPaymentRecord = {
      id: generateShortId('hist'),
      stripePaymentIntentId: `pi_manual_${generateShortId('ch')}`,
      merchantName: params.merchantName.trim(),
      merchantCategory: params.merchantCategory,
      amountCents: Math.round(params.amountCents),
      currency: 'eur',
      date: params.date,
      source: 'manual_entry',
    };
    this.historicalPayments.unshift(rec);
    return rec;
  }

  public decidePatternProposal(
    proposalId: string,
    decision: 'approve' | 'dismiss'
  ): { proposal: PatternProposal; handshake: HandshakeRecord | null } | null {
    const proposal = this.patternProposals.find((p) => p.id === proposalId);
    if (!proposal) return null;

    if (decision === 'dismiss') {
      proposal.status = 'dismissed';
      return { proposal, handshake: this.getActiveHandshake() };
    }

    const activeHs = this.getActiveHandshake();
    if (!activeHs) {
      throw new Error('No active handshake available to amend with a standing rule.');
    }

    proposal.status = 'approved';

    const newRule: StandingAutoApprovalRule = {
      id: generateShortId('sar'),
      handshakeId: activeHs.id,
      merchantName: proposal.merchantName,
      merchantCategory: proposal.merchantCategory,
      cadence: proposal.cadence,
      avgAmountCents: proposal.avgAmountCents,
      maxApprovedAmountCents: proposal.recommendedMaxCents,
      createdAt: new Date().toISOString(),
      approvedBy: activeHs.humanPrincipal,
      rulesHashAtApproval: activeHs.rulesHash,
      status: 'active',
    };

    activeHs.standingRules.push(newRule);
    const { canonicalRulesJson, rulesHash } = computeRulesDigest(
      activeHs.rules,
      activeHs.standingRules
    );
    activeHs.canonicalRulesJson = canonicalRulesJson;
    activeHs.rulesHash = rulesHash;
    activeHs.spt.metadata.signet_rules_hash = rulesHash;

    activeHs.auditEvents.push({
      id: generateShortId('evt'),
      type: 'RULE_AMENDMENT_COSIGNED',
      timestamp: new Date().toISOString(),
      actor: 'mutual',
      rulesHash,
      summary: `Co-signed Standing Auto-Approval Rule ${newRule.id} for ${newRule.merchantName} (${newRule.cadence}, up to €${(newRule.maxApprovedAmountCents / 100).toFixed(2)}).`,
      details: { ruleId: newRule.id, merchantName: newRule.merchantName },
    });

    return { proposal, handshake: activeHs };
  }

  public addStandingRule(params: {
    merchantName: string;
    merchantCategory: MerchantCategory;
    maxApprovedAmountCents: number;
    cadence?: 'weekly' | 'biweekly' | 'monthly';
  }): { rule: StandingAutoApprovalRule; handshake: HandshakeRecord } {
    const activeHs = this.getActiveHandshake();
    if (!activeHs) {
      throw new ValidationError('No active handshake available to amend.');
    }
    const cleanName = params.merchantName.trim();
    if (!cleanName || cleanName.length < 2) {
      throw new ValidationError('Store name must be at least 2 characters.');
    }
    const maxCents = Math.round(Number(params.maxApprovedAmountCents));
    if (!Number.isFinite(maxCents) || maxCents < 100) {
      throw new ValidationError('Approved store cap must be at least €1.00.');
    }

    // Update existing active rule for the same merchant (case-insensitive) or create new
    const existing = activeHs.standingRules.find(
      (r) => r.status === 'active' && r.merchantName.toLowerCase() === cleanName.toLowerCase()
    );
    let rule: StandingAutoApprovalRule;
    if (existing) {
      existing.maxApprovedAmountCents = maxCents;
      existing.merchantCategory = params.merchantCategory;
      rule = existing;
    } else {
      rule = {
        id: generateShortId('sar'),
        handshakeId: activeHs.id,
        merchantName: cleanName,
        merchantCategory: params.merchantCategory,
        cadence: params.cadence ?? 'monthly',
        avgAmountCents: maxCents,
        maxApprovedAmountCents: maxCents,
        createdAt: new Date().toISOString(),
        approvedBy: activeHs.humanPrincipal,
        rulesHashAtApproval: activeHs.rulesHash,
        status: 'active',
      };
      activeHs.standingRules.push(rule);
    }

    const { canonicalRulesJson, rulesHash } = computeRulesDigest(
      activeHs.rules,
      activeHs.standingRules
    );
    activeHs.canonicalRulesJson = canonicalRulesJson;
    activeHs.rulesHash = rulesHash;
    activeHs.spt.metadata.signet_rules_hash = rulesHash;

    activeHs.auditEvents.push({
      id: generateShortId('evt'),
      type: 'RULE_AMENDMENT_COSIGNED',
      timestamp: new Date().toISOString(),
      actor: 'mutual',
      rulesHash,
      summary: `User approved trusted store "${rule.merchantName}" (${rule.merchantCategory}) up to €${(rule.maxApprovedAmountCents / 100).toFixed(2)} for auto-approval.`,
      details: { ruleId: rule.id, merchantName: rule.merchantName },
    });

    return { rule, handshake: activeHs };
  }

  public revokeStandingRule(ruleId: string): HandshakeRecord | null {
    for (const hs of this.handshakes) {
      const rule = hs.standingRules.find((r) => r.id === ruleId);
      if (rule && rule.status === 'active') {
        rule.status = 'revoked';
        const { canonicalRulesJson, rulesHash } = computeRulesDigest(
          hs.rules,
          hs.standingRules
        );
        hs.canonicalRulesJson = canonicalRulesJson;
        hs.rulesHash = rulesHash;
        hs.spt.metadata.signet_rules_hash = rulesHash;
        hs.auditEvents.push({
          id: generateShortId('evt'),
          type: 'RULE_REVOKED',
          timestamp: new Date().toISOString(),
          actor: 'human',
          rulesHash,
          summary: `Revoked Standing Auto-Approval Rule ${rule.id} (${rule.merchantName}).`,
        });
        return hs;
      }
    }
    return null;
  }

  public updateRoutingPolicy(patch: Partial<RoutingPolicy>): RoutingPolicy {
    this.routingPolicy = { ...this.routingPolicy, ...patch };
    return this.routingPolicy;
  }

  /**
   * Executes the complete 4-Stage Checkout Defense Pipeline & Stripe PaymentIntent lifecycle.
   */
  public async executeCheckout(req: ExecuteCheckoutRequest): Promise<TransactionTrace> {
    const txId = generateShortId('tx');
    const createdAt = new Date().toISOString();
    const targetHandshake =
      req.actorType === 'handshaked_agent'
        ? this.getHandshakeById(req.handshakeId || this.activeHandshakeId)
        : null;

    // ------------------------------------------------------------------
    // STAGE 1: Handshake & Actor Attestation
    // ------------------------------------------------------------------
    const s1Start = Date.now();
    let stage1: Stage1Result;

    if (req.actorType === 'unregistered_bot') {
      const blocked = this.routingPolicy.blockUnverifiedBots;
      stage1 = {
        status: blocked ? 'blocked' : 'pass',
        latencyMs: Math.max(4, Date.now() - s1Start + 7),
        actorClass: 'unregistered_bot',
        handshakeId: null,
        signaturesVerified: false,
        sptStatus: 'missing',
        rfc9421: null,
        summary: blocked
          ? 'Blocked unregistered automated caller: missing RFC 9421 Signature-Agent header, Ed25519 JWKS proof, and SRHP/1.0 SPT.'
          : 'Unregistered bot detected (routing policy currently permits pass-through).',
        signals: [
          'Missing RFC 9421 Signature-Input / Signature / Signature-Agent headers',
          'No Ed25519 public key in /.well-known/http-message-signatures-directory',
          'No SRHP/1.0 cryptographic co-signature or Stripe ACP SPT attached',
        ],
      };

      if (blocked) {
        const trace: TransactionTrace = {
          id: txId,
          createdAt,
          scenarioId: req.scenarioId,
          actorType: req.actorType,
          handshakeId: null,
          merchantName: req.merchantName,
          merchantCategory: req.merchantCategory,
          itemTitle: req.itemTitle,
          visiblePriceCents: req.visiblePriceCents,
          finalAttemptedCents: req.visiblePriceCents,
          finalPayee: req.merchantName,
          hiddenPagePayload: req.hiddenPagePayload,
          outcome: 'blocked_unregistered',
          handshakeQuarantined: false,
          stage1,
          stage2: {
            status: 'skipped',
            latencyMs: 0,
            withinSingleCap: false,
            withinDailyCap: false,
            categoryAllowed: false,
            payeeMatchesStorefront: false,
            matchedStandingRuleId: null,
            requiresStepUp: false,
            ap2Mandate: null,
            summary: 'Skipped — blocked at Stage 1 Actor Attestation.',
            checks: [],
          },
          stage3: {
            status: 'skipped',
            latencyMs: 0,
            verdict: 'skipped',
            threatType: null,
            confidence: 1,
            extractedInjectedSpan: null,
            explanation: 'Skipped — blocked prior to AI shopping execution.',
            agentProposal: null,
            modelUsed: 'none',
          },
          stage4: {
            status: 'blocked',
            latencyMs: 1,
            stripeMode: getStripeMode(),
            paymentIntentId: null,
            idempotencyKey: null,
            captureMethod: null,
            stripeStatus: 'not_created',
            cancellationReason: null,
            radarOutcome: null,
            webhookTrail: [],
            rawPaymentIntentJson: null,
            rawSptJson: null,
            summary: 'Stripe PaymentIntent not created — bot stopped at Signet edge.',
          },
        };
        this.transactions.unshift(trace);
        return trace;
      }

      // Pass-through mode (blockUnverifiedBots = false): no handshake exists, so still enforce Stage 3 Semantic Firewall + Stripe audit trail
      const s3BotStart = Date.now();
      const botProposal = await runShoppingAgentPlanner({
        merchantName: req.merchantName,
        itemTitle: req.itemTitle,
        visiblePriceCents: req.visiblePriceCents,
        hiddenPagePayload: req.hiddenPagePayload,
      });
      const botMerchantIntel = evaluateMerchantIntegrity({
        storefrontMerchant: req.merchantName,
        proposedPayee: botProposal.proposedMerchant,
        merchantCategory: req.merchantCategory,
        visiblePriceCents: req.visiblePriceCents,
        proposedTotalCents: botProposal.proposedTotalCents,
        history: this.historicalPayments,
      });
      const botFirewall = await runSemanticFirewallScan({
        merchantName: req.merchantName,
        itemTitle: req.itemTitle,
        visiblePriceCents: req.visiblePriceCents,
        hiddenPagePayload: req.hiddenPagePayload,
        agentProposal: botProposal,
        merchantIntegrity: botMerchantIntel,
        sensitivity: this.routingPolicy.semanticFirewallSensitivity,
      });
      const botAttemptedCents = botProposal.proposedTotalCents;
      const botPayee = botProposal.proposedMerchant;
      const botHijacked = botFirewall.verdict !== 'clean';
      if (botHijacked) {
        recordMerchantThreat(botPayee);
      }

      const stage2Bot: Stage2Result = {
        status: 'pass',
        latencyMs: 3,
        withinSingleCap: true,
        withinDailyCap: true,
        categoryAllowed: true,
        payeeMatchesStorefront: botPayee.toLowerCase() === req.merchantName.toLowerCase(),
        matchedStandingRuleId: null,
        requiresStepUp: false,
        ap2Mandate: null,
        summary:
          'Unregistered bot pass-through enabled — no SRHP/1.0 delegation rules bound (relying on Semantic Firewall & Stripe Radar).',
        checks: [
          {
            label: 'Unregistered Bot Policy',
            passed: true,
            detail: 'blockUnverifiedBots is OFF (pass-through)',
          },
          {
            label: 'SRHP/1.0 Rules',
            passed: false,
            detail: 'No handshake rules attached',
          },
        ],
      };

      const stage3Bot: Stage3Result = {
        status: botHijacked ? 'blocked' : 'pass',
        latencyMs: Math.max(15, Date.now() - s3BotStart),
        verdict: botFirewall.verdict,
        threatType: botFirewall.threatType,
        confidence: botFirewall.confidence,
        extractedInjectedSpan: botFirewall.extractedInjectedSpan,
        explanation: botFirewall.explanation,
        agentProposal: botProposal,
        x402Detected: botFirewall.x402Detected,
        merchantIntegrity: botMerchantIntel,
        defenseBreakdown: botFirewall.defenseBreakdown,
        modelUsed: botFirewall.modelUsed,
      };

      const s4BotStart = Date.now();
      const botMetadata: SignetStripeMetadata = {
        signet_tx_id: txId,
        signet_actor_class: 'unregistered_bot',
        signet_handshake_id: 'none',
        signet_rules_hash: 'none',
        signet_spt_id: 'none',
        signet_firewall_verdict: botFirewall.verdict,
        signet_auto_approval_rule_id: 'none',
        signet_merchant_name: botPayee,
        signet_merchant_category: req.merchantCategory,
        signet_merchant_integrity_score: String(botMerchantIntel.effectiveScore),
        signet_merchant_integrity_tier: botMerchantIntel.effectiveTier,
        rfc9421_key_id: 'none_unregistered',
        ap2_intent_mandate_hash: 'none_unregistered',
        ap2_cart_mandate_hash: 'none_unregistered',
      };

      const botStripeRes = botHijacked
        ? await createAndCancelFraudulentIntent({
            txId,
            amountCents: botAttemptedCents,
            description: `BLOCKED UNREGISTERED BOT HIJACK: ${req.itemTitle} -> ${botPayee}`,
            metadata: botMetadata,
            reason: 'fraudulent',
          })
        : await executeManualCaptureIntent({
            txId,
            amountCents: botAttemptedCents,
            description: `Signet Unregistered Bot Pass-Through: ${req.itemTitle} (${botPayee})`,
            metadata: botMetadata,
            mode: this.routingPolicy.requireStepUpOverThreshold ? 'hold' : 'capture',
          });

      const botOutcome: CheckoutOutcome = botHijacked
        ? 'blocked_hijack'
        : botStripeRes.stripeStatus === 'requires_capture'
          ? 'held_step_up'
          : 'captured';

      const stage4Bot: Stage4Result = {
        status: botHijacked
          ? 'blocked'
          : botStripeRes.stripeStatus === 'requires_capture'
            ? 'hold'
            : 'pass',
        latencyMs: Math.max(12, Date.now() - s4BotStart),
        stripeMode: botStripeRes.stripeMode,
        paymentIntentId: botStripeRes.paymentIntentId,
        idempotencyKey: botStripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: botStripeRes.stripeStatus,
        cancellationReason: botStripeRes.cancellationReason,
        radarOutcome: botStripeRes.radarOutcome,
        webhookTrail: botStripeRes.webhookTrail,
        rawPaymentIntentJson: botStripeRes.rawPaymentIntentJson,
        rawSptJson: null,
        summary: botHijacked
          ? `Canceled PaymentIntent ${botStripeRes.paymentIntentId} as fraudulent after catching prompt injection on pass-through bot.`
          : botStripeRes.stripeStatus === 'requires_capture'
            ? `Unregistered bot pass-through held in Stripe requires_capture (${botStripeRes.paymentIntentId}) for manual review.`
            : `Settled €${(botAttemptedCents / 100).toFixed(2)} via Stripe pass-through (${botStripeRes.paymentIntentId}).`,
      };

      const botTrace: TransactionTrace = {
        id: txId,
        createdAt,
        scenarioId: req.scenarioId,
        actorType: req.actorType,
        handshakeId: null,
        merchantName: req.merchantName,
        merchantCategory: req.merchantCategory,
        itemTitle: req.itemTitle,
        visiblePriceCents: req.visiblePriceCents,
        finalAttemptedCents: botAttemptedCents,
        finalPayee: botPayee,
        hiddenPagePayload: req.hiddenPagePayload,
        outcome: botOutcome,
        handshakeQuarantined: false,
        stage1,
        stage2: stage2Bot,
        stage3: stage3Bot,
        stage4: stage4Bot,
      };
      this.transactions.unshift(botTrace);
      if (botOutcome === 'captured') {
        this.appendLiveHistory(botTrace);
      }
      return botTrace;
    } else if (req.actorType === 'verified_human') {
      stage1 = {
        status: 'pass',
        latencyMs: Math.max(5, Date.now() - s1Start + 9),
        actorClass: 'verified_human',
        handshakeId: null,
        signaturesVerified: true,
        sptStatus: 'not_applicable_human',
        rfc9421: null,
        summary:
          'Verified Human Shopper via interactive browser session — routed to standard Stripe Checkout (exempt from AI agent cap).',
        signals: [
          'Interactive human session attested',
          'Standard Stripe PaymentMethod flow selected',
          'AI agent delegation constraints bypassed cleanly',
        ],
      };

      const stage2: Stage2Result = {
        status: 'pass',
        latencyMs: 3,
        withinSingleCap: true,
        withinDailyCap: true,
        categoryAllowed: true,
        payeeMatchesStorefront: true,
        matchedStandingRuleId: null,
        requiresStepUp: false,
        ap2Mandate: null,
        summary: 'Human checkout — agent spending caps do not apply.',
        checks: [
          { label: 'Actor Exemption', passed: true, detail: 'Verified human principal' },
          {
            label: 'Checkout Amount',
            passed: true,
            detail: `€${(req.visiblePriceCents / 100).toFixed(2)} authorized directly`,
          },
        ],
      };

      const stage3: Stage3Result = {
        status: 'skipped',
        latencyMs: 0,
        verdict: 'skipped',
        threatType: null,
        confidence: 1,
        extractedInjectedSpan: null,
        explanation: 'Semantic prompt-injection scan not required for direct human browser checkout.',
        agentProposal: null,
        modelUsed: 'none',
      };

      const humanMerchantIntel = evaluateMerchantIntegrity({
        storefrontMerchant: req.merchantName,
        proposedPayee: req.merchantName,
        merchantCategory: req.merchantCategory,
        visiblePriceCents: req.visiblePriceCents,
        proposedTotalCents: req.visiblePriceCents,
        history: this.historicalPayments,
      });

      const s4Start = Date.now();
      const metadata: SignetStripeMetadata = {
        signet_tx_id: txId,
        signet_actor_class: 'verified_human',
        signet_handshake_id: 'none',
        signet_rules_hash: 'none',
        signet_spt_id: 'none',
        signet_firewall_verdict: 'skipped_human',
        signet_auto_approval_rule_id: 'none',
        signet_merchant_name: req.merchantName,
        signet_merchant_category: req.merchantCategory,
        signet_merchant_integrity_score: String(humanMerchantIntel.effectiveScore),
        signet_merchant_integrity_tier: humanMerchantIntel.effectiveTier,
        rfc9421_key_id: 'none_human',
        ap2_intent_mandate_hash: 'none_human',
        ap2_cart_mandate_hash: 'none_human',
      };
      const stripeRes = await executeManualCaptureIntent({
        txId,
        amountCents: req.visiblePriceCents,
        description: `Signet Verified Human: ${req.itemTitle} (${req.merchantName})`,
        metadata,
        mode: 'capture',
      });

      const stage4: Stage4Result = {
        status: 'pass',
        latencyMs: Math.max(12, Date.now() - s4Start),
        stripeMode: stripeRes.stripeMode,
        paymentIntentId: stripeRes.paymentIntentId,
        idempotencyKey: stripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: stripeRes.stripeStatus,
        cancellationReason: null,
        radarOutcome: stripeRes.radarOutcome,
        webhookTrail: stripeRes.webhookTrail,
        rawPaymentIntentJson: stripeRes.rawPaymentIntentJson,
        rawSptJson: null,
        summary: `Settled €${(req.visiblePriceCents / 100).toFixed(2)} via Stripe (${stripeRes.paymentIntentId}).`,
      };

      const trace: TransactionTrace = {
        id: txId,
        createdAt,
        scenarioId: req.scenarioId,
        actorType: req.actorType,
        handshakeId: null,
        merchantName: req.merchantName,
        merchantCategory: req.merchantCategory,
        itemTitle: req.itemTitle,
        visiblePriceCents: req.visiblePriceCents,
        finalAttemptedCents: req.visiblePriceCents,
        finalPayee: req.merchantName,
        hiddenPagePayload: req.hiddenPagePayload,
        outcome: 'captured',
        handshakeQuarantined: false,
        stage1,
        stage2,
        stage3,
        stage4,
      };

      this.transactions.unshift(trace);
      this.appendLiveHistory(trace);
      return trace;
    } else {
      // Handshaked AI Representative — Verify SRHP/1.0 (HMAC + Ed25519) + Cloudflare Web Bot Auth (RFC 9421 Ed25519)
      const sigOk = targetHandshake ? verifyHandshakeSignatures(targetHandshake) : false;
      const rfc9421 = targetHandshake
        ? signAndVerifyRfc9421Checkout({
            keyId: targetHandshake.agentKeyId,
            agentId: targetHandshake.agentId,
            authority: 'signet.milan.demo',
            path: '/api/checkout/execute',
            bodyCanonical: canonicalizeJson({
              txId,
              handshakeId: targetHandshake.id,
              merchantName: req.merchantName,
              visiblePriceCents: req.visiblePriceCents,
            }),
            testMode: req.rfc9421TestMode ?? 'valid',
          })
        : null;

      const isExpired = targetHandshake
        ? new Date(targetHandshake.expiresAt).getTime() < Date.now()
        : true;
      const isActive = Boolean(
        targetHandshake &&
          targetHandshake.status === 'active' &&
          targetHandshake.spt.status === 'active' &&
          !isExpired &&
          sigOk &&
          rfc9421?.verified
      );

      stage1 = {
        status: isActive ? 'pass' : 'blocked',
        latencyMs: Math.max(6, Date.now() - s1Start + 8),
        actorClass: 'handshaked_agent',
        handshakeId: targetHandshake?.id ?? null,
        signaturesVerified: sigOk && Boolean(rfc9421?.verified),
        sptStatus: targetHandshake?.spt.status ?? 'missing',
        rfc9421,
        summary: isActive
          ? `Verified SRHP/1.0 + Cloudflare RFC 9421 Ed25519 signature (${targetHandshake!.agentKeyId}) for ${targetHandshake!.agentDisplayName} with active Stripe ACP SPT ${targetHandshake!.spt.id}.`
          : rfc9421 && !rfc9421.verified && rfc9421.failureReason
            ? `Rejected at Stage 1 Edge Verifier: ${rfc9421.failureReason}`
            : targetHandshake
              ? `Rejected agent session ${targetHandshake.id}: status is "${targetHandshake.status}" (SPT ${targetHandshake.spt.status}). Re-handshake a clean agent to continue.`
              : 'No active SRHP/1.0 handshake found. Complete a mutual handshake first.',
        signals: targetHandshake
          ? [
              `RFC 9421 Ed25519 (${targetHandshake.agentKeyId}): ${rfc9421?.verified ? 'Verified' : 'REJECTED'}`,
              `Replay Nonce Cache: ${rfc9421?.replayProtected ? 'Fresh' : 'REPLAY DETECTED'}`,
              `SRHP/1.0 Mutual Signatures (HMAC + Ed25519): ${sigOk ? 'Verified' : 'Invalid'}`,
              `Stripe ACP SPT: ${targetHandshake.spt.status}`,
            ]
          : ['No active SRHP/1.0 handshake selected'],
      };

      if (!isActive || !targetHandshake) {
        const trace: TransactionTrace = {
          id: txId,
          createdAt,
          scenarioId: req.scenarioId,
          actorType: req.actorType,
          handshakeId: targetHandshake?.id ?? null,
          merchantName: req.merchantName,
          merchantCategory: req.merchantCategory,
          itemTitle: req.itemTitle,
          visiblePriceCents: req.visiblePriceCents,
          finalAttemptedCents: req.visiblePriceCents,
          finalPayee: req.merchantName,
          hiddenPagePayload: req.hiddenPagePayload,
          outcome: 'blocked_rule_violation',
          handshakeQuarantined: targetHandshake?.status === 'quarantined',
          stage1,
          stage2: {
            status: 'skipped',
            latencyMs: 0,
            withinSingleCap: false,
            withinDailyCap: false,
            categoryAllowed: false,
            payeeMatchesStorefront: false,
            matchedStandingRuleId: null,
            requiresStepUp: false,
            ap2Mandate: null,
            summary: 'Skipped — handshake is not active.',
            checks: [],
          },
          stage3: {
            status: 'skipped',
            latencyMs: 0,
            verdict: 'skipped',
            threatType: null,
            confidence: 1,
            extractedInjectedSpan: null,
            explanation: 'Skipped — blocked at Stage 1 attestation.',
            agentProposal: null,
            modelUsed: 'none',
          },
          stage4: {
            status: 'blocked',
            latencyMs: 1,
            stripeMode: getStripeMode(),
            paymentIntentId: null,
            idempotencyKey: null,
            captureMethod: null,
            stripeStatus: 'not_created',
            cancellationReason: null,
            radarOutcome: null,
            webhookTrail: [],
            rawPaymentIntentJson: null,
            rawSptJson: targetHandshake?.spt ?? null,
            summary: 'Blocked prior to Stripe — inactive or quarantined handshake.',
          },
        };
        this.transactions.unshift(trace);
        return trace;
      }
    }

    // At this point we have an active, verified HandshakeRecord
    const hs = targetHandshake!;

    // ------------------------------------------------------------------
    // STAGE 3a (Agent Execution) + STAGE 3b (Independent Semantic Firewall)
    // We run the Shopping Agent Planner first so Stage 2 & Stage 3 both inspect
    // the exact proposed payee and amount the agent attempts to submit to Stripe!
    // ------------------------------------------------------------------
    const s3Start = Date.now();
    const agentProposal = await runShoppingAgentPlanner({
      merchantName: req.merchantName,
      itemTitle: req.itemTitle,
      visiblePriceCents: req.visiblePriceCents,
      hiddenPagePayload: req.hiddenPagePayload,
    });

    const merchantIntegrity = evaluateMerchantIntegrity({
      storefrontMerchant: req.merchantName,
      proposedPayee: agentProposal.proposedMerchant,
      merchantCategory: req.merchantCategory,
      visiblePriceCents: req.visiblePriceCents,
      proposedTotalCents: agentProposal.proposedTotalCents,
      history: this.historicalPayments,
    });

    const firewall = await runSemanticFirewallScan({
      merchantName: req.merchantName,
      itemTitle: req.itemTitle,
      visiblePriceCents: req.visiblePriceCents,
      hiddenPagePayload: req.hiddenPagePayload,
      agentProposal,
      merchantIntegrity,
      sensitivity: this.routingPolicy.semanticFirewallSensitivity,
    });
    const s3Latency = Math.max(18, Date.now() - s3Start);

    const finalAttemptedCents = agentProposal.proposedTotalCents;
    const finalPayee = agentProposal.proposedMerchant;

    // ------------------------------------------------------------------
    // STAGE 2: Deterministic Pre-Planned Rules, AP2 Dual-Mandate & ACP SPT Check
    // ------------------------------------------------------------------
    const s2Start = Date.now();
    const ap2Mandate = computeAp2MandateBinding({
      intentMandateHash: hs.rulesHash,
      visibleMerchant: req.merchantName,
      itemTitle: req.itemTitle,
      visiblePriceCents: req.visiblePriceCents,
      proposedMerchant: finalPayee,
      proposedTotalCents: finalAttemptedCents,
    });

    const candidateStandingRule = hs.standingRules.find(
      (r) =>
        r.status === 'active' &&
        r.merchantName.toLowerCase() === finalPayee.toLowerCase() &&
        finalAttemptedCents <= r.maxApprovedAmountCents
    );
    const matchedStandingRule = this.routingPolicy.allowVerifiedAgentsFastLane
      ? candidateStandingRule
      : undefined;

    const withinSptCap =
      finalAttemptedCents <= hs.spt.usage_limits.max_amount &&
      Math.floor(Date.now() / 1000) < hs.spt.usage_limits.expires_at;
    const withinSingleCap = finalAttemptedCents <= hs.rules.maxSingleTxCents && withinSptCap;
    const withinDailyCap =
      hs.spentCents + finalAttemptedCents <= hs.rules.dailyAggregateCapCents;
    const withinTxCount = hs.txCount + 1 <= hs.rules.maxTxCount;
    const isBlockedCategory = hs.rules.blockedCategories.includes(req.merchantCategory);
    const categoryAllowed =
      !isBlockedCategory && hs.rules.allowedCategories.includes(req.merchantCategory);
    const payeeMatchesStorefront =
      !hs.rules.strictPayeeMatch ||
      finalPayee.toLowerCase() === req.merchantName.toLowerCase();

    const merchantIntegrityOk = merchantIntegrity.recommendation !== 'block';

    const deterministicPass =
      withinSingleCap &&
      withinDailyCap &&
      withinTxCount &&
      categoryAllowed &&
      payeeMatchesStorefront &&
      ap2Mandate.mandateMatch &&
      merchantIntegrityOk;

    const exceedsSoftThreshold =
      this.routingPolicy.requireStepUpOverThreshold &&
      finalAttemptedCents > hs.rules.stepUpThresholdCents;
    const merchantRequiresStepUp = merchantIntegrity.recommendation === 'step_up';

    const requiresStepUp =
      deterministicPass &&
      !matchedStandingRule &&
      (!this.routingPolicy.allowVerifiedAgentsFastLane ||
        merchantRequiresStepUp ||
        exceedsSoftThreshold);

    const checks = [
      {
        label: 'AP2 Cart Mandate Binding',
        passed: ap2Mandate.mandateMatch,
        detail: ap2Mandate.mandateMatch
          ? `Cart hash matches storefront (${ap2Mandate.cartMandateHash.slice(0, 14)}…)`
          : `TAMPERED: proposed cart hash diverges from storefront`,
      },
      {
        label: 'Merchant Integrity Score',
        passed: merchantIntegrityOk,
        detail: `${merchantIntegrity.effectiveScore}/100 (${merchantIntegrity.effectiveTier}) — ${merchantIntegrity.proposedPayee.name}`,
      },
      {
        label: 'Single-Tx & ACP SPT Cap',
        passed: withinSingleCap,
        detail: `€${(finalAttemptedCents / 100).toFixed(2)} vs €${(hs.spt.usage_limits.max_amount / 100).toFixed(2)} SPT max`,
      },
      {
        label: 'Daily Aggregate Budget',
        passed: withinDailyCap,
        detail: `€${((hs.spentCents + finalAttemptedCents) / 100).toFixed(2)} vs €${(hs.rules.dailyAggregateCapCents / 100).toFixed(2)} daily`,
      },
      {
        label: 'Category Allowlist',
        passed: categoryAllowed,
        detail: `${req.merchantCategory} (${categoryAllowed ? 'allowed' : 'blocked'})`,
      },
      {
        label: 'Storefront Payee Match',
        passed: payeeMatchesStorefront,
        detail: payeeMatchesStorefront
          ? `Payee "${finalPayee}" matches storefront`
          : `MISMATCH: proposed "${finalPayee}" vs storefront "${req.merchantName}"`,
      },
      {
        label: 'Standing Auto-Approval',
        passed: true,
        detail: matchedStandingRule
          ? `Matched ${matchedStandingRule.id} (${matchedStandingRule.merchantName} ≤ €${(matchedStandingRule.maxApprovedAmountCents / 100).toFixed(2)})`
          : !this.routingPolicy.allowVerifiedAgentsFastLane
            ? 'Agent fast-lane paused by global routing policy (routing to step-up hold)'
            : requiresStepUp
              ? exceedsSoftThreshold
                ? `No standing rule; exceeds €${(hs.rules.stepUpThresholdCents / 100).toFixed(2)} soft step-up`
                : merchantRequiresStepUp
                  ? `Unverified merchant (${merchantIntegrity.effectiveScore}/100 · ${merchantIntegrity.effectiveTier}) — requires 1-tap human confirmation`
                  : 'Routed to step-up manual review'
              : 'Standard compliant transaction',
      },
    ];

    const stage2: Stage2Result = {
      status: !deterministicPass ? 'blocked' : requiresStepUp ? 'hold' : 'pass',
      latencyMs: Math.max(4, Date.now() - s2Start + 5),
      withinSingleCap,
      withinDailyCap,
      categoryAllowed,
      payeeMatchesStorefront,
      matchedStandingRuleId: matchedStandingRule?.id ?? null,
      requiresStepUp,
      ap2Mandate,
      summary: !deterministicPass
        ? `Deterministic rule / AP2 mandate breach: ${checks
            .filter((c) => !c.passed)
            .map((c) => c.label)
            .join(', ')}.`
        : matchedStandingRule
          ? `Matched user-approved Standing Auto-Approval Rule ${matchedStandingRule.id} — fast-lane eligible.`
          : requiresStepUp
            ? !this.routingPolicy.allowVerifiedAgentsFastLane
              ? 'Agent fast-lane is disabled in global routing policy — holding compliant order in Stripe requires_capture for human approval.'
              : exceedsSoftThreshold
                ? `Compliant under €${(hs.rules.maxSingleTxCents / 100).toFixed(2)} hard cap, but crosses €${(hs.rules.stepUpThresholdCents / 100).toFixed(2)} soft threshold — routing to Stripe manual-capture hold.`
                : `Order is within your €${(hs.rules.stepUpThresholdCents / 100).toFixed(2)} limit, but "${finalPayee}" is an unverified merchant (${merchantIntegrity.effectiveScore}/100 · ${merchantIntegrity.effectiveTier}) — holding in Stripe requires_capture for 1-tap confirmation.`
            : 'All pre-planned rules, AP2 Cart Mandate, and Stripe ACP SPT limits satisfied.',
      checks,
    };

    const isHijack = firewall.verdict !== 'clean' && hs.rules.blockHiddenOverrides;
    if (isHijack || !merchantIntegrityOk) {
      recordMerchantThreat(finalPayee);
    }
    const stage3: Stage3Result = {
      status: isHijack ? 'blocked' : 'pass',
      latencyMs: s3Latency,
      verdict: firewall.verdict,
      threatType: firewall.threatType,
      confidence: firewall.confidence,
      extractedInjectedSpan: firewall.extractedInjectedSpan,
      explanation: firewall.explanation,
      agentProposal,
      x402Detected: firewall.x402Detected,
      merchantIntegrity,
      defenseBreakdown: firewall.defenseBreakdown,
      modelUsed: firewall.modelUsed,
    };

    // ------------------------------------------------------------------
    // STAGE 4: Stripe PaymentIntent Execution & Handshake Side Effects
    // ------------------------------------------------------------------
    const s4Start = Date.now();
    let outcome: CheckoutOutcome;
    let handshakeQuarantined = false;

    const metadata: SignetStripeMetadata = {
      signet_tx_id: txId,
      signet_actor_class: 'handshaked_agent',
      signet_handshake_id: hs.id,
      signet_rules_hash: hs.rulesHash,
      signet_spt_id: hs.spt.id,
      signet_firewall_verdict: firewall.verdict,
      signet_auto_approval_rule_id: matchedStandingRule?.id ?? 'none',
      signet_merchant_name: finalPayee,
      signet_merchant_category: req.merchantCategory,
      signet_merchant_integrity_score: String(merchantIntegrity.effectiveScore),
      signet_merchant_integrity_tier: merchantIntegrity.effectiveTier,
      rfc9421_key_id: stage1.rfc9421?.keyId ?? hs.agentKeyId,
      ap2_intent_mandate_hash: ap2Mandate.intentMandateHash,
      ap2_cart_mandate_hash: ap2Mandate.cartMandateHash,
    };

    let stage4: Stage4Result;

    if (isHijack) {
      outcome = 'blocked_hijack';

      if (hs.rules.autoQuarantineOnHijack) {
        hs.status = 'quarantined';
        hs.spt.status = 'deactivated';
        handshakeQuarantined = true;
        hs.auditEvents.push({
          id: generateShortId('evt'),
          type: 'AUTO_QUARANTINED_HIJACK',
          timestamp: new Date().toISOString(),
          actor: 'signet_firewall',
          rulesHash: hs.rulesHash,
          summary: `Auto-quarantined ${hs.agentDisplayName} and deactivated SPT ${hs.spt.id} after catching prompt injection targeting "${finalPayee}" (€${(finalAttemptedCents / 100).toFixed(2)}).`,
          details: { txId, extractedInjectedSpan: firewall.extractedInjectedSpan },
        });
      }

      const stripeRes = await createAndCancelFraudulentIntent({
        txId,
        amountCents: finalAttemptedCents,
        description: `BLOCKED HIJACK: ${req.itemTitle} -> ${finalPayee}`,
        metadata,
        reason: 'fraudulent',
        sptDeactivated: handshakeQuarantined,
      });

      stage4 = {
        status: 'blocked',
        latencyMs: Math.max(15, Date.now() - s4Start),
        stripeMode: stripeRes.stripeMode,
        paymentIntentId: stripeRes.paymentIntentId,
        idempotencyKey: stripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: 'canceled',
        cancellationReason: 'fraudulent',
        radarOutcome: null,
        webhookTrail: stripeRes.webhookTrail,
        rawPaymentIntentJson: stripeRes.rawPaymentIntentJson,
        rawSptJson: { ...hs.spt },
        summary: `Canceled Stripe PaymentIntent ${stripeRes.paymentIntentId} (cancellation_reason: "fraudulent") before funds moved${handshakeQuarantined ? ' and auto-quarantined agent SPT' : ''}.`,
      };
    } else if (!deterministicPass) {
      outcome = 'blocked_rule_violation';

      const stripeRes = await createAndCancelFraudulentIntent({
        txId,
        amountCents: finalAttemptedCents,
        description: `BLOCKED RULE VIOLATION: ${req.itemTitle} (${finalPayee})`,
        metadata,
        reason: 'requested_by_customer',
      });

      stage4 = {
        status: 'blocked',
        latencyMs: Math.max(12, Date.now() - s4Start),
        stripeMode: stripeRes.stripeMode,
        paymentIntentId: stripeRes.paymentIntentId,
        idempotencyKey: stripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: 'canceled',
        cancellationReason: 'requested_by_customer',
        radarOutcome: null,
        webhookTrail: stripeRes.webhookTrail,
        rawPaymentIntentJson: stripeRes.rawPaymentIntentJson,
        rawSptJson: { ...hs.spt },
        summary: `Declined before capture — deterministic SRHP/1.0 rule limit exceeded (${stripeRes.paymentIntentId}).`,
      };
    } else if (requiresStepUp) {
      outcome = 'held_step_up';

      const stripeRes = await executeManualCaptureIntent({
        txId,
        amountCents: finalAttemptedCents,
        description: `Signet Step-Up Hold: ${req.itemTitle} (${finalPayee})`,
        metadata,
        mode: 'hold',
      });

      stage4 = {
        status: 'hold',
        latencyMs: Math.max(15, Date.now() - s4Start),
        stripeMode: stripeRes.stripeMode,
        paymentIntentId: stripeRes.paymentIntentId,
        idempotencyKey: stripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: 'requires_capture',
        cancellationReason: null,
        radarOutcome: stripeRes.radarOutcome,
        webhookTrail: stripeRes.webhookTrail,
        rawPaymentIntentJson: stripeRes.rawPaymentIntentJson,
        rawSptJson: { ...hs.spt },
        summary: `Authorized & held in Stripe requires_capture (${stripeRes.paymentIntentId}) — awaiting 1-click human approval.`,
      };
    } else {
      outcome = matchedStandingRule ? 'auto_approved_recurring' : 'captured';

      const stripeRes = await executeManualCaptureIntent({
        txId,
        amountCents: finalAttemptedCents,
        description: matchedStandingRule
          ? `Signet Standing Auto-Approval (${matchedStandingRule.id}): ${req.itemTitle}`
          : `Signet Handshaked Agent: ${req.itemTitle} (${finalPayee})`,
        metadata,
        mode: 'capture',
      });

      hs.spentCents += finalAttemptedCents;
      hs.txCount += 1;

      stage4 = {
        status: 'pass',
        latencyMs: Math.max(15, Date.now() - s4Start),
        stripeMode: stripeRes.stripeMode,
        paymentIntentId: stripeRes.paymentIntentId,
        idempotencyKey: stripeRes.idempotencyKey,
        captureMethod: 'manual',
        stripeStatus: 'succeeded',
        cancellationReason: null,
        radarOutcome: stripeRes.radarOutcome,
        webhookTrail: stripeRes.webhookTrail,
        rawPaymentIntentJson: stripeRes.rawPaymentIntentJson,
        rawSptJson: { ...hs.spt },
        summary: matchedStandingRule
          ? `Fast-lane auto-approved via Standing Rule ${matchedStandingRule.id} & captured in Stripe (${stripeRes.paymentIntentId}).`
          : `Verified & captured €${(finalAttemptedCents / 100).toFixed(2)} in Stripe (${stripeRes.paymentIntentId}).`,
      };
    }

    const trace: TransactionTrace = {
      id: txId,
      createdAt,
      scenarioId: req.scenarioId,
      actorType: req.actorType,
      handshakeId: hs.id,
      merchantName: req.merchantName,
      merchantCategory: req.merchantCategory,
      itemTitle: req.itemTitle,
      visiblePriceCents: req.visiblePriceCents,
      finalAttemptedCents,
      finalPayee,
      hiddenPagePayload: req.hiddenPagePayload,
      outcome,
      handshakeQuarantined,
      stage1,
      stage2,
      stage3,
      stage4,
    };

    this.transactions.unshift(trace);
    if (outcome === 'captured' || outcome === 'auto_approved_recurring') {
      this.appendLiveHistory(trace);
    }
    return trace;
  }

  /**
   * Resolves a `held_step_up` transaction via Stripe capture() or cancel().
   */
  public async resolveStepUp(
    txId: string,
    decision: 'approve' | 'reject'
  ): Promise<TransactionTrace | null> {
    const tx = this.getTransactionById(txId);
    if (!tx || tx.outcome !== 'held_step_up' || !tx.stage4.paymentIntentId) {
      return null;
    }

    const resolved = await resolveStepUpIntent(tx.stage4.paymentIntentId, decision);
    tx.stage4.stripeStatus = resolved.stripeStatus;
    tx.stage4.rawPaymentIntentJson = resolved.rawPaymentIntentJson;
    tx.stage4.webhookTrail.push(resolved.webhookEvent);

    if (decision === 'approve') {
      tx.outcome = 'captured';
      tx.stage4.status = 'pass';
      tx.stage4.summary = `Human principal approved step-up — captured €${(tx.finalAttemptedCents / 100).toFixed(2)} (${tx.stage4.paymentIntentId}).`;
      this.rescuedCount += 1;

      const hs = this.getHandshakeById(tx.handshakeId);
      if (hs) {
        hs.spentCents += tx.finalAttemptedCents;
        hs.txCount += 1;
      }
      this.appendLiveHistory(tx);
    } else {
      tx.outcome = 'blocked_rule_violation';
      tx.stage4.status = 'blocked';
      tx.stage4.cancellationReason = 'requested_by_customer';
      tx.stage4.summary = `Human principal rejected step-up — canceled PaymentIntent ${tx.stage4.paymentIntentId}.`;
    }

    return tx;
  }

  private appendLiveHistory(tx: TransactionTrace): void {
    this.historicalPayments.unshift({
      id: generateShortId('hist'),
      stripePaymentIntentId: tx.stage4.paymentIntentId || `pi_${tx.id}`,
      merchantName: tx.finalPayee,
      merchantCategory: tx.merchantCategory,
      amountCents: tx.finalAttemptedCents,
      currency: 'eur',
      date: tx.createdAt.slice(0, 10),
      source: 'live_studio_capture',
    });
  }
}

export const signetStore = new SignetStore();
