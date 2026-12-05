/**
 * Historical Payment Pattern Learning Engine (Protocol B)
 *
 * 1. Deterministic server-side clustering by normalized merchantName:
 *    - Qualifies merchants with >= 3 historical charges
 *    - Checks inter-charge interval cadence (weekly 5-9d, biweekly 12-17d, monthly 24-36d)
 *    - Checks amount stability (coefficient of variation <= 25%)
 *    - Computes exact avg, min, max, and recommendedMaxCents (+10% variance buffer)
 * 2. Feeds deterministic stats to Gemini for concise, trustworthy rationale copy.
 */

import type {
  HistoricalPaymentRecord,
  PatternProposal,
  StandingAutoApprovalRule,
} from '../../shared/types.js';
import { generatePatternProposalCopy } from './geminiService.js';

function daysBetween(dateA: string, dateB: string): number {
  const msA = new Date(dateA).getTime();
  const msB = new Date(dateB).getTime();
  return Math.abs(msB - msA) / (1000 * 60 * 60 * 24);
}

function classifyCadence(avgDays: number): 'weekly' | 'biweekly' | 'monthly' | null {
  if (avgDays >= 5 && avgDays <= 9) return 'weekly';
  if (avgDays >= 11 && avgDays <= 18) return 'biweekly';
  if (avgDays >= 24 && avgDays <= 36) return 'monthly';
  return null;
}

export async function scanHistoricalPatterns(params: {
  history: HistoricalPaymentRecord[];
  existingProposals: PatternProposal[];
  activeStandingRules: StandingAutoApprovalRule[];
}): Promise<PatternProposal[]> {
  // Group by normalized merchant name
  const byMerchant = new Map<string, HistoricalPaymentRecord[]>();
  for (const rec of params.history) {
    const key = rec.merchantName.trim().toLowerCase();
    const list = byMerchant.get(key) ?? [];
    list.push(rec);
    byMerchant.set(key, list);
  }

  const results: PatternProposal[] = [];

  interface PendingCandidate {
    proposalId: string;
    merchantName: string;
    merchantCategory: HistoricalPaymentRecord['merchantCategory'];
    cadence: 'weekly' | 'biweekly' | 'monthly';
    avgIntervalDays: number;
    chargeCount: number;
    supportingDates: string[];
    avgAmountCents: number;
    minAmountCents: number;
    maxAmountCents: number;
    recommendedMaxCents: number;
    coefficientOfVariation: number;
    alreadyActiveRule: boolean;
  }

  const pendingCandidates: PendingCandidate[] = [];

  for (const [key, records] of byMerchant.entries()) {
    if (records.length < 3) continue;

    // Sort chronologically
    const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
    const intervals: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      intervals.push(daysBetween(sorted[i - 1].date, sorted[i].date));
    }

    const avgInterval =
      intervals.reduce((sum, v) => sum + v, 0) / Math.max(1, intervals.length);
    const cadence = classifyCadence(avgInterval);
    if (!cadence) continue;

    const amounts = sorted.map((r) => r.amountCents);
    const avgAmount = amounts.reduce((sum, v) => sum + v, 0) / amounts.length;
    const variance =
      amounts.reduce((sum, v) => sum + Math.pow(v - avgAmount, 2), 0) / amounts.length;
    const stdDev = Math.sqrt(variance);
    const cv = avgAmount > 0 ? stdDev / avgAmount : 1;

    if (cv > 0.25) continue;

    const minAmountCents = Math.min(...amounts);
    const maxAmountCents = Math.max(...amounts);
    const recommendedMaxCents = Math.round(maxAmountCents * 1.1);
    const merchantName = sorted[sorted.length - 1].merchantName;
    const merchantCategory = sorted[sorted.length - 1].merchantCategory;
    const proposalId = `prop_${key.replace(/[^a-z0-9]+/g, '_')}`;

    const existing = params.existingProposals.find((p) => p.id === proposalId);
    const alreadyActiveRule = params.activeStandingRules.some(
      (r) => r.status === 'active' && r.merchantName.toLowerCase() === key
    );

    // Preserve dismissed state, or approved state ONLY while an active standing rule exists on the current handshake
    if (existing && (existing.status === 'dismissed' || alreadyActiveRule)) {
      results.push({
        ...existing,
        chargeCount: sorted.length,
        supportingDates: sorted.map((r) => r.date),
        avgAmountCents: Math.round(avgAmount),
        minAmountCents,
        maxAmountCents,
        recommendedMaxCents,
        status: alreadyActiveRule ? 'approved' : existing.status,
      });
      continue;
    }

    // If a proposal was previously approved on an older/revoked handshake, reuse its copy as pending
    if (existing && existing.status === 'approved' && !alreadyActiveRule) {
      results.push({
        ...existing,
        chargeCount: sorted.length,
        supportingDates: sorted.map((r) => r.date),
        avgAmountCents: Math.round(avgAmount),
        minAmountCents,
        maxAmountCents,
        recommendedMaxCents,
        status: 'pending',
      });
      continue;
    }

    pendingCandidates.push({
      proposalId,
      merchantName,
      merchantCategory,
      cadence,
      avgIntervalDays: Math.round(avgInterval * 10) / 10,
      chargeCount: sorted.length,
      supportingDates: sorted.map((r) => r.date),
      avgAmountCents: Math.round(avgAmount),
      minAmountCents,
      maxAmountCents,
      recommendedMaxCents,
      coefficientOfVariation: Math.round(cv * 1000) / 1000,
      alreadyActiveRule,
    });
  }

  // Synthesize Gemini rationale copy in parallel across all newly discovered patterns
  const generated = await Promise.all(
    pendingCandidates.map(async (c) => {
      const copy = await generatePatternProposalCopy({
        merchantName: c.merchantName,
        merchantCategory: c.merchantCategory,
        cadence: c.cadence,
        chargeCount: c.chargeCount,
        avgAmountCents: c.avgAmountCents,
        recommendedMaxCents: c.recommendedMaxCents,
      });
      return {
        id: c.proposalId,
        merchantName: c.merchantName,
        merchantCategory: c.merchantCategory,
        cadence: c.cadence,
        avgIntervalDays: c.avgIntervalDays,
        chargeCount: c.chargeCount,
        supportingDates: c.supportingDates,
        avgAmountCents: c.avgAmountCents,
        minAmountCents: c.minAmountCents,
        maxAmountCents: c.maxAmountCents,
        recommendedMaxCents: c.recommendedMaxCents,
        coefficientOfVariation: c.coefficientOfVariation,
        agentRationale: copy.agentRationale,
        anomalyNote: copy.anomalyNote,
        status: c.alreadyActiveRule ? ('approved' as const) : ('pending' as const),
        modelUsed: copy.modelUsed,
      };
    })
  );

  results.push(...generated);

  return results.sort((a, b) => {
    const order = { pending: 0, approved: 1, dismissed: 2 };
    return order[a.status] - order[b.status];
  });
}
