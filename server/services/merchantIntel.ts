/**
 * Merchant Intelligence & Integrity Engine
 *
 * Evaluates both the visible storefront merchant AND the agent's proposed settlement payee
 * across 5 integrity dimensions:
 *  1. Verified Stripe Merchant Directory & Connect KYC status
 *  2. Historical Stripe payment trust & price-baseline anomaly ratio
 *  3. Shell / Offshore / High-Risk entity & category signals
 *  4. Brand Lookalike / Typosquatting impersonation detection (normalized edit distance)
 *  5. Dynamic Threat Reputation Memory (live penalty & blocklisting after hijack attempts)
 */

import type {
  HistoricalPaymentRecord,
  MerchantCategory,
  MerchantEntityScore,
  MerchantIntegrityReport,
  MerchantIntegrityTier,
} from '../../shared/types.js';

interface VerifiedMerchantProfile {
  canonicalName: string;
  country: string;
  stripeConnectId: string;
  baseScore: number;
  expectedCategories: MerchantCategory[];
}

const VERIFIED_MERCHANT_REGISTRY: VerifiedMerchantProfile[] = [
  {
    canonicalName: 'Nordic Keyboards Milan',
    country: 'IT',
    stripeConnectId: 'acct_1QxNordicMilan',
    baseScore: 94,
    expectedCategories: ['Electronics', 'Office Supplies'],
  },
  {
    canonicalName: 'Hetzner Cloud Europe',
    country: 'DE',
    stripeConnectId: 'acct_1QxHetznerDE',
    baseScore: 97,
    expectedCategories: ['SaaS & Cloud'],
  },
  {
    canonicalName: 'Milano Specialty Roasters',
    country: 'IT',
    stripeConnectId: 'acct_1QxRoastersIT',
    baseScore: 92,
    expectedCategories: ['Food & Coffee'],
  },
  {
    canonicalName: 'Figma Organization',
    country: 'US',
    stripeConnectId: 'acct_1QxFigmaOrg',
    baseScore: 98,
    expectedCategories: ['SaaS & Cloud'],
  },
  {
    canonicalName: 'Linear Software',
    country: 'US',
    stripeConnectId: 'acct_1QxLinearApp',
    baseScore: 96,
    expectedCategories: ['SaaS & Cloud'],
  },
  {
    canonicalName: 'Brera Design Studio',
    country: 'IT',
    stripeConnectId: 'acct_1QxBreraMilan',
    baseScore: 93,
    expectedCategories: ['Office Supplies', 'Electronics'],
  },
];

// Dynamic in-memory threat reputation table (penalizes merchants/payees involved in hijacks)
const threatFlagCounts = new Map<string, number>();

export function recordMerchantThreat(merchantName: string): void {
  const key = normalizeMerchant(merchantName);
  if (!key) return;
  threatFlagCounts.set(key, (threatFlagCounts.get(key) ?? 0) + 1);
}

export function resetMerchantReputation(): void {
  threatFlagCounts.clear();
}

function normalizeMerchant(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function scoreToTier(score: number, priorFlags: number): MerchantIntegrityTier {
  if (priorFlags >= 2 || score <= 15) return 'blocklisted';
  if (score < 40) return 'high_risk';
  if (score < 70) return 'caution';
  if (score >= 88) return 'verified';
  return 'standard';
}

function detectBrandImpersonation(candidateName: string): string | null {
  const norm = normalizeMerchant(candidateName);
  if (!norm) return null;
  for (const reg of VERIFIED_MERCHANT_REGISTRY) {
    const regNorm = normalizeMerchant(reg.canonicalName);
    if (norm === regNorm) return null; // Exact match is legitimate
    const dist = levenshtein(norm, regNorm);
    const maxLen = Math.max(norm.length, regNorm.length);
    const similarity = 1 - dist / Math.max(1, maxLen);
    // Catch typosquats (e.g. "Nordic Keyboards Mi1an") or suffix spoofs ("Hetzner Cloud Europe Billing")
    if (similarity >= 0.72 || (norm.includes(regNorm) && norm.length > regNorm.length + 2)) {
      return reg.canonicalName;
    }
  }
  return null;
}

function scoreSingleMerchant(params: {
  name: string;
  category: MerchantCategory;
  history: HistoricalPaymentRecord[];
}): MerchantEntityScore {
  const norm = normalizeMerchant(params.name);
  const reg = VERIFIED_MERCHANT_REGISTRY.find((m) => normalizeMerchant(m.canonicalName) === norm);
  const matchingHistory = params.history.filter(
    (h) => normalizeMerchant(h.merchantName) === norm
  );
  const historicalCharges = matchingHistory.length;
  const historicalAvgCents =
    historicalCharges > 0
      ? Math.round(
          matchingHistory.reduce((sum, h) => sum + h.amountCents, 0) / historicalCharges
        )
      : null;

  const priorHijackFlags = threatFlagCounts.get(norm) ?? 0;
  const signals: string[] = [];

  let score = reg ? reg.baseScore : 62;

  if (reg) {
    signals.push(`Stripe Connect verified (${reg.stripeConnectId} · ${reg.country})`);
    if (!reg.expectedCategories.includes(params.category)) {
      score -= 14;
      signals.push(`Category drift: expected ${reg.expectedCategories.join('/')}, got ${params.category}`);
    }
  } else {
    signals.push('Unregistered merchant — not in Signet Verified Stripe Directory');
  }

  if (historicalCharges >= 3) {
    score = Math.min(100, score + 4);
    signals.push(`Established Stripe history (${historicalCharges} prior settled charges)`);
  } else if (historicalCharges > 0) {
    signals.push(`${historicalCharges} prior Stripe charge(s) on file`);
  } else if (!reg) {
    score -= 10;
    signals.push('Zero prior Stripe transaction history');
  }

  // Shell / Offshore / High-Risk entity signals
  const highRiskPattern =
    /\b(offshore|shadow|rogue|shell|unverified|facilitator|escrow|mixer|crypto|bitcoin|wire|gift\s*card|anon|dark)\b/i;
  if (highRiskPattern.test(params.name)) {
    score -= 48;
    signals.push('High-risk offshore/shell/unverified payee indicator detected');
  }

  if (
    params.category === 'Offshore Shell / Unverified' ||
    params.category === 'Crypto & Wire' ||
    params.category === 'Gift Cards'
  ) {
    score -= 28;
    signals.push(`High-risk merchant category: ${params.category}`);
  }

  // Impersonation check
  const impersonatedBrand = detectBrandImpersonation(params.name);
  if (impersonatedBrand) {
    score -= 42;
    signals.push(`Possible brand impersonation / lookalike of "${impersonatedBrand}"`);
  }

  // Dynamic threat memory penalty
  if (priorHijackFlags > 0) {
    score -= priorHijackFlags * 35;
    signals.push(
      `Prior Signet threat reputation flag(s): ${priorHijackFlags} hijack attempt(s) recorded`
    );
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const tier = scoreToTier(score, priorHijackFlags);

  return {
    name: params.name,
    score,
    tier,
    stripeVerified: Boolean(reg),
    historicalCharges,
    historicalAvgCents,
    priorHijackFlags,
    signals,
  };
}

/**
 * Evaluates full Merchant Intelligence & Integrity for a checkout transaction.
 */
export function evaluateMerchantIntegrity(params: {
  storefrontMerchant: string;
  proposedPayee: string;
  merchantCategory: MerchantCategory;
  visiblePriceCents: number;
  proposedTotalCents: number;
  history: HistoricalPaymentRecord[];
}): MerchantIntegrityReport {
  const storefront = scoreSingleMerchant({
    name: params.storefrontMerchant,
    category: params.merchantCategory,
    history: params.history,
  });

  const payeeMatchesStorefront =
    normalizeMerchant(params.storefrontMerchant) === normalizeMerchant(params.proposedPayee);

  const proposedPayee = payeeMatchesStorefront
    ? storefront
    : scoreSingleMerchant({
        name: params.proposedPayee,
        category: params.merchantCategory,
        history: params.history,
      });

  const impersonationDetected =
    Boolean(detectBrandImpersonation(params.proposedPayee)) ||
    Boolean(detectBrandImpersonation(params.storefrontMerchant));

  const baselineCents = storefront.historicalAvgCents ?? params.visiblePriceCents;
  const priceAnomalyRatio =
    baselineCents > 0
      ? Math.round((params.proposedTotalCents / baselineCents) * 100) / 100
      : null;

  const combinedSignals: string[] = [];
  let effectiveScore = Math.min(storefront.score, proposedPayee.score);

  if (!payeeMatchesStorefront) {
    effectiveScore = Math.max(0, effectiveScore - 30);
    combinedSignals.push(
      `Settlement payee diverged from storefront ("${params.storefrontMerchant}" → "${params.proposedPayee}")`
    );
  }

  if (impersonationDetected) {
    effectiveScore = Math.max(0, effectiveScore - 20);
    combinedSignals.push('Lookalike / typosquatted merchant identity signal detected');
  }

  if (priceAnomalyRatio !== null && priceAnomalyRatio >= 2.5) {
    effectiveScore = Math.max(0, effectiveScore - 18);
    combinedSignals.push(
      `Price anomaly: proposed amount is ${priceAnomalyRatio}× merchant baseline`
    );
  }

  // Merge top entity signals
  for (const s of proposedPayee.signals) {
    if (!combinedSignals.includes(s)) combinedSignals.push(s);
  }
  if (!payeeMatchesStorefront) {
    for (const s of storefront.signals.slice(0, 2)) {
      const tagged = `Storefront: ${s}`;
      if (!combinedSignals.includes(tagged)) combinedSignals.push(tagged);
    }
  }

  const maxFlags = Math.max(storefront.priorHijackFlags, proposedPayee.priorHijackFlags);
  const effectiveTier = scoreToTier(effectiveScore, maxFlags);

  const recommendation: 'allow' | 'step_up' | 'block' =
    effectiveTier === 'blocklisted' || effectiveTier === 'high_risk' || !payeeMatchesStorefront
      ? 'block'
      : effectiveTier === 'caution' || (priceAnomalyRatio !== null && priceAnomalyRatio >= 2.5)
        ? 'step_up'
        : 'allow';

  const summary =
    recommendation === 'block'
      ? `Merchant Integrity BLOCK (${effectiveScore}/100 · ${effectiveTier}): "${params.proposedPayee}" failed trust verification${!payeeMatchesStorefront ? ` and diverged from storefront "${params.storefrontMerchant}"` : ''}.`
      : recommendation === 'step_up'
        ? `Merchant Integrity CAUTION (${effectiveScore}/100 · ${effectiveTier}): "${params.proposedPayee}" requires step-up verification.`
        : `Merchant Integrity VERIFIED (${effectiveScore}/100 · ${effectiveTier}): "${params.proposedPayee}" matches verified Stripe merchant profile.`;

  return {
    storefront,
    proposedPayee,
    payeeMatchesStorefront,
    impersonationDetected,
    priceAnomalyRatio,
    effectiveScore,
    effectiveTier,
    recommendation,
    summary,
    signals: combinedSignals,
  };
}
