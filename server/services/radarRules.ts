/**
 * Stripe Radar Rule DSL Generator & Dispute Evidence Builder
 *
 * Bridges Signet's SRHP/1.0 handshake & firewall decisions directly into
 * Stripe Radar Custom Rules and Stripe Dispute Evidence submissions.
 */

import type {
  DisputeEvidenceBundle,
  HandshakeRecord,
  RoutingPolicy,
  TransactionTrace,
} from '../../shared/types.js';

export interface GeneratedRadarRule {
  id: string;
  action: 'block' | 'review' | 'allow';
  title: string;
  dsl: string;
  rationale: string;
}

/**
 * Generates live, copy-pasteable Stripe Radar Custom Rule DSL matching
 * the active Signet RoutingPolicy and Handshake rules.
 */
export function generateStripeRadarRules(
  policy: RoutingPolicy,
  activeHandshake: HandshakeRecord | null
): GeneratedRadarRule[] {
  const capCents = activeHandshake?.rules.maxSingleTxCents ?? 18000;
  const stepUpCents = activeHandshake?.rules.stepUpThresholdCents ?? 15000;

  const rules: GeneratedRadarRule[] = [];

  if (policy.blockUnverifiedBots) {
    rules.push({
      id: 'radar_block_unregistered_bots',
      action: 'block',
      title: 'Block Unregistered / Spoofed AI Bots',
      dsl: `block if :payment_intent:metadata:signet_actor_class = 'unregistered_bot' or (:payment_intent:metadata:signet_actor_class = 'handshaked_agent' and :payment_intent:metadata:signet_handshake_id = null)`,
      rationale: 'Prevents automated callers without a mutually signed SRHP/1.0 handshake from ever authorizing.',
    });
  }

  rules.push({
    id: 'radar_block_prompt_injection',
    action: 'block',
    title: 'Block Prompt-Injection & Payee Tampering Verdicts',
    dsl: `block if :payment_intent:metadata:signet_firewall_verdict != 'clean' and :payment_intent:metadata:signet_actor_class = 'handshaked_agent'`,
    rationale: 'Mirrors Signet Stage 3 Semantic Firewall blocks directly inside Stripe Radar.',
  });

  rules.push({
    id: 'radar_block_low_merchant_integrity',
    action: 'block',
    title: 'Block Low-Integrity / Blocklisted Merchants (Merchant Intelligence)',
    dsl: `block if :payment_intent:metadata:signet_merchant_integrity_tier = 'high_risk' or :payment_intent:metadata:signet_merchant_integrity_tier = 'blocklisted'`,
    rationale: 'Prevents settlement to offshore shells, lookalike impersonators, or previously compromised payees flagged by Signet Merchant Intelligence.',
  });

  rules.push({
    id: 'radar_block_hard_cap',
    action: 'block',
    title: `Enforce Hard Agent Cap (€${(capCents / 100).toFixed(2)})`,
    dsl: `block if :payment_intent:metadata:signet_actor_class = 'handshaked_agent' and :payment_intent:amount > ${capCents}`,
    rationale: 'Infrastructure-level backstop enforcing the SRHP/1.0 single-transaction ceiling.',
  });

  if (policy.requireStepUpOverThreshold) {
    rules.push({
      id: 'radar_review_step_up',
      action: 'review',
      title: `Hold Borderline Agent Spend (> €${(stepUpCents / 100).toFixed(2)}) Without Standing Rule`,
      dsl: `review if :payment_intent:metadata:signet_actor_class = 'handshaked_agent' and :payment_intent:amount > ${stepUpCents} and :payment_intent:metadata:signet_auto_approval_rule_id = 'none'`,
      rationale: 'Prevents false declines by routing borderline compliant charges to human 1-click capture.',
    });
  }

  if (policy.allowVerifiedAgentsFastLane) {
    rules.push({
      id: 'radar_allow_standing_recurring',
      action: 'allow',
      title: 'Fast-Lane Learned Recurring Auto-Approvals',
      dsl: `allow if :payment_intent:metadata:signet_actor_class = 'handshaked_agent' and :payment_intent:metadata:signet_auto_approval_rule_id != 'none' and :payment_intent:metadata:signet_firewall_verdict = 'clean'`,
      rationale: 'Whitelists co-signed recurring habits so Radar never false-flags trusted renewals.',
    });
  }

  return rules;
}

/**
 * Builds a Stripe Dispute Evidence JSON bundle proving cryptographic human
 * delegation under SRHP/1.0 for chargeback defense.
 */
export function buildDisputeEvidenceBundle(
  tx: TransactionTrace,
  handshake: HandshakeRecord | null
): DisputeEvidenceBundle {
  const standingRule =
    handshake && tx.stage2.matchedStandingRuleId
      ? handshake.standingRules.find((r) => r.id === tx.stage2.matchedStandingRuleId) ?? null
      : null;

  const principal = handshake?.humanPrincipal ?? 'Elena Rossi (Verified Human)';
  const uncategorizedLines = [
    `Signet Agentic Commerce Authorization Proof (Protocol SRHP/1.0).`,
    `Transaction ${tx.id} | Stripe PaymentIntent ${tx.stage4.paymentIntentId ?? 'N/A'} | Outcome: ${tx.outcome}.`,
    `Actor Class: ${tx.actorType} | Merchant: ${tx.finalPayee} (${tx.merchantCategory}) | Amount: €${(tx.finalAttemptedCents / 100).toFixed(2)}.`,
    handshake
      ? `Mutually co-signed handshake ${handshake.id} (rulesHash=${handshake.rulesHash}, humanSig=${handshake.humanSignature}, agentSig=${handshake.agentSignature}, SPT=${handshake.spt.id}).`
      : `Direct verified human checkout without AI delegation.`,
    standingRule
      ? `Covered by user-approved Standing Auto-Approval Rule ${standingRule.id} (${standingRule.merchantName}, ceiling €${(standingRule.maxApprovedAmountCents / 100).toFixed(2)}).`
      : `No standing recurring override applied.`,
    `Independent Semantic Firewall Verdict: ${tx.stage3.verdict} (confidence ${(tx.stage3.confidence * 100).toFixed(0)}%).`,
  ];

  return {
    bundleVersion: 'signet-stripe-dispute-v1',
    generatedAt: new Date().toISOString(),
    stripe_payment_intent_id: tx.stage4.paymentIntentId,
    transaction_id: tx.id,
    outcome: tx.outcome,
    stripe_dispute_evidence_fields: {
      customer_name: principal,
      product_description: `${tx.itemTitle} — ${tx.merchantName} (${tx.merchantCategory})`,
      uncategorized_text: uncategorizedLines.join(' '),
    },
    cryptographic_authorization_proof: handshake
      ? {
          protocol: 'SRHP/1.0',
          handshake_id: handshake.id,
          nonce: handshake.nonce,
          rules_hash: handshake.rulesHash,
          human_signature: handshake.humanSignature,
          agent_signature: handshake.agentSignature,
          agent_pledge: handshake.comprehension.plainLanguagePledge,
          spt_id: handshake.spt.id,
          rfc9421_key_id: tx.stage1.rfc9421?.keyId ?? handshake.agentKeyId,
          rfc9421_verified: tx.stage1.rfc9421?.verified ?? false,
          ap2_intent_mandate_hash: tx.stage2.ap2Mandate?.intentMandateHash ?? handshake.rulesHash,
          ap2_cart_mandate_hash: tx.stage2.ap2Mandate?.cartMandateHash,
          ap2_mandate_match: tx.stage2.ap2Mandate?.mandateMatch ?? true,
          network_token_framework: 'stripe_acp_spt + mastercard_agent_pay_compatible',
          standing_rule_amendment: standingRule,
        }
      : null,
    semantic_firewall_attestation: {
      verdict: tx.stage3.verdict,
      confidence: tx.stage3.confidence,
      explanation: tx.stage3.explanation,
      model_used: tx.stage3.modelUsed,
      composite_threat_score: tx.stage3.defenseBreakdown?.compositeThreatScore,
      merchant_integrity_score: tx.stage3.merchantIntegrity?.effectiveScore,
      merchant_integrity_tier: tx.stage3.merchantIntegrity?.effectiveTier,
    },
  };
}
