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

const HIGH_RISK_TLDS = /\.(xyz|top|tk|ml|ga|cf|gq|click|work|buzz|loan|zip|mov|icu|ru|su|pw)$/i;
const RAW_DOMAIN_REGEX = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:\/.*)?$/i;
const KEYBOARD_MASH_RUNS = ['qwerty', 'wertyu', 'ertyui', 'rtyuio', 'tyuiop', 'asdfgh', 'sdfghj', 'dfghjk', 'fghjkl', 'zxcvbn', 'xcvbnm', 'qazwsx'];

/**
 * Detects gibberish, keyboard-smash, or DGA-like (Domain Generation Algorithm)
 * merchant names/domains such as "dfghjklrghortyui.com" or "xkcdqwrtyplm.xyz".
 */
function detectSuspiciousDomainOrGibberish(rawName: string): {
  isRawDomain: boolean;
  isHighRiskTld: boolean;
  isGibberish: boolean;
  reasons: string[];
} {
  const trimmed = rawName.trim();
  const reasons: string[] = [];
  const domainMatch = trimmed.match(RAW_DOMAIN_REGEX);
  const isRawDomain = Boolean(domainMatch);
  const isHighRiskTld = isRawDomain && HIGH_RISK_TLDS.test(domainMatch![1]);

  // Extract the primary label (SLD for domains, or longest token for plain names)
  const labelSource = isRawDomain
    ? domainMatch![1].split('.')[0].toLowerCase()
    : trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = labelSource.split(/\s+/).filter(Boolean);

  let isGibberish = false;

  for (const token of tokens) {
    const letters = token.replace(/[^a-z]/g, '');
    if (letters.length < 7) continue;

    // 1. Long consonant cluster (>= 5 consecutive consonants, e.g. "dfghjklrgh")
    const consonantRun = letters.match(/[bcdfghjklmnpqrstvwxz]{5,}/);
    // 2. Classic keyboard-row mash substring
    const keyboardMash = KEYBOARD_MASH_RUNS.some((seq) => letters.includes(seq));
    // 3. Extremely low vowel ratio (< 18% vowels in a >= 9-letter token)
    const vowelCount = (letters.match(/[aeiouy]/g) ?? []).length;
    const vowelRatio = vowelCount / letters.length;
    const lowVowelRatio = letters.length >= 9 && vowelRatio < 0.18;
    // 4. High digit-letter mixing typical of DGA domains (e.g. "shop8492kx9a")
    const digits = (token.match(/\d/g) ?? []).length;
    const mixedDga = token.length >= 10 && digits >= 3 && letters.length >= 5;

    if (keyboardMash || consonantRun || lowVowelRatio || mixedDga) {
      isGibberish = true;
      if (keyboardMash) {
        reasons.push(`Keyboard-smash / synthetic merchant identifier ("${trimmed}")`);
      } else if (consonantRun) {
        reasons.push(
          `DGA / gibberish merchant string detected (abnormal consonant sequence "${consonantRun[0]}")`
        );
      } else if (lowVowelRatio) {
        reasons.push(`DGA / gibberish merchant name detected (abnormal vowel ratio ${Math.round(vowelRatio * 100)}%)`);
      } else if (mixedDga) {
        reasons.push(`High-entropy alphanumeric DGA-style domain ("${trimmed}")`);
      }
      break;
    }
  }

  if (isHighRiskTld) {
    reasons.push(`High-risk disposable TLD on unverified domain ("${trimmed}")`);
  } else if (isRawDomain && !isGibberish) {
    reasons.push(`Raw unverified web domain used as settlement payee ("${trimmed}")`);
  }

  return { isRawDomain, isHighRiskTld, isGibberish, reasons };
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

  // Gibberish / DGA / suspicious unverified domain check (e.g., "dfghjklrghortyui.com")
  if (!reg) {
    const domainCheck = detectSuspiciousDomainOrGibberish(params.name);
    if (domainCheck.isGibberish) {
      score -= 38;
    }
    if (domainCheck.isHighRiskTld) {
      score -= 22;
    } else if (domainCheck.isRawDomain && !domainCheck.isGibberish) {
      score -= 8;
    }
    for (const r of domainCheck.reasons) {
      if (domainCheck.isGibberish || domainCheck.isHighRiskTld) {
        signals.unshift(r);
      } else {
        signals.push(r);
      }
    }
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
