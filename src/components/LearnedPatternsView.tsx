import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Plus,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_CATEGORY_OPTIONS,
  type MerchantCategory,
  type StudioState,
} from '@shared/types';
import { api } from '../lib/api';
import { formatEur, formatShortHash } from '../lib/format';

interface LearnedPatternsViewProps {
  state: StudioState;
  onStateChange: (next: StudioState) => void;
}

export const LearnedPatternsView: React.FC<LearnedPatternsViewProps> = ({
  state,
  onStateChange,
}) => {
  const activeHandshake =
    state.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state.handshakes[0] ?? null;

  const [isScanning, setIsScanning] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [merchantName, setMerchantName] = useState('Linear Software');
  const [merchantCategory, setMerchantCategory] = useState<MerchantCategory>('SaaS & Cloud');
  const [amountEur, setAmountEur] = useState('24.00');
  const [chargeDate, setChargeDate] = useState('2026-12-01');
  const [error, setError] = useState<string | null>(null);

  const handleScan = async () => {
    setIsScanning(true);
    setError(null);
    try {
      const res = await api.scanPatterns();
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsScanning(false);
    }
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const amountCents = Math.round(parseFloat(amountEur) * 100);
      if (Number.isNaN(amountCents) || amountCents <= 0) {
        setError('Enter a valid euro amount.');
        return;
      }
      const res = await api.addHistoricalCharge({
        merchantName,
        merchantCategory,
        amountCents,
        date: chargeDate,
      });
      onStateChange(res.state);
      setShowAddForm(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDecide = async (proposalId: string, decision: 'approve' | 'dismiss') => {
    setDecidingId(proposalId);
    setError(null);
    try {
      const res = await api.decideProposal(proposalId, decision);
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDecidingId(null);
    }
  };

  const handleRevokeRule = async (ruleId: string) => {
    setError(null);
    try {
      const res = await api.revokeStandingRule(ruleId);
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const pendingProposals = state.patternProposals.filter((p) => p.status === 'pending');
  const activeStandingRules =
    activeHandshake?.standingRules.filter((r) => r.status === 'active') ?? [];

  return (
    <div className="space-y-6">
      {/* Action Header Bar */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="font-display text-[17px] font-bold text-[#0A2540]">
            Historical Payment Pattern Learning
          </h2>
          <p className="text-[13px] text-[#3C4F65] mt-1 leading-relaxed">
            Signet clusters historical Stripe charges (≥ 3 charges, ≤ 25% variance) and proposes bounded Standing Auto-Approval Rules for one-click co-signing.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-[#0A2540] transition-colors duration-150 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Historical Charge
          </button>
          <button
            type="button"
            onClick={handleScan}
            disabled={isScanning}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 disabled:opacity-60 cursor-pointer"
          >
            {isScanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Scanning History…
              </>
            ) : (
              <>
                <ScanSearch className="w-3.5 h-3.5" />
                Scan Payment History
              </>
            )}
          </button>
        </div>
      </section>

      {/* Inline Add Charge Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCharge}
          className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#0A2540]">
              Append Simulated Historical Charge (Pre-filled for 3rd Linear Software Renewal)
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-[#64748B] hover:text-[#0A2540] cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">Merchant</label>
              <input
                type="text"
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0A2540]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">Category</label>
              <select
                value={merchantCategory}
                onChange={(e) => setMerchantCategory(e.target.value as MerchantCategory)}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0A2540]"
              >
                {ALLOWED_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">Amount (€)</label>
              <input
                type="number"
                step="0.01"
                value={amountEur}
                onChange={(e) => setAmountEur(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-[#E2E8F0] rounded-lg text-[#0A2540]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">Date</label>
              <input
                type="date"
                value={chargeDate}
                onChange={(e) => setChargeDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-[#E2E8F0] rounded-lg text-[#0A2540]"
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0A2540] hover:bg-[#123152] text-white cursor-pointer"
            >
              Append to Stripe History
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Proposals & Active Standing Rules */}
        <div className="xl:col-span-6 space-y-6">
          {/* Pending Proposals */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#635BFF]" />
                <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                  Pending Auto-Approval Proposals
                </h3>
              </div>
              <span className="font-mono-tabular text-xs text-[#64748B]">
                {pendingProposals.length} pending
              </span>
            </div>

            {pendingProposals.length === 0 ? (
              <p className="text-[13px] text-[#64748B] py-6 text-center">
                Run <strong className="text-[#0A2540]">Scan Payment History</strong> to detect recurring merchant habits and generate co-signable proposals.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {pendingProposals.map((prop) => (
                  <div key={prop.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[#0A2540]">
                          {prop.merchantName}
                        </div>
                        <div className="text-xs font-mono-tabular text-[#64748B] mt-0.5">
                          {prop.merchantCategory} · {prop.cadence} (~{prop.avgIntervalDays}d) ·{' '}
                          {prop.chargeCount} charges · Avg {formatEur(prop.avgAmountCents)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono-tabular font-bold text-[#635BFF]">
                          Ceiling {formatEur(prop.recommendedMaxCents)}
                        </div>
                        <div className="text-[11px] text-[#64748B]">+10% buffer</div>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#3C4F65] leading-relaxed">
                      {prop.agentRationale}
                    </p>
                    <p className="text-xs text-[#64748B]">{prop.anomalyNote}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <span className="text-[11px] font-mono-tabular text-[#64748B]">
                        Dates: {prop.supportingDates.join(', ')}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={decidingId === prop.id}
                          onClick={() => handleDecide(prop.id, 'dismiss')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#0A2540] cursor-pointer"
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === prop.id}
                          onClick={() => handleDecide(prop.id, 'approve')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve &amp; Co-Sign Rule
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Active Standing Auto-Approval Rules */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                  Active Standing Auto-Approval Rules
                </h3>
              </div>
              <span className="font-mono-tabular text-xs text-[#64748B]">
                {activeStandingRules.length} active
              </span>
            </div>

            {activeStandingRules.length === 0 ? (
              <p className="text-[13px] text-[#64748B] py-4">
                No standing rules co-signed yet. Approving a proposal records a{' '}
                <code className="font-mono-tabular text-xs text-[#0A2540]">
                  RULE_AMENDMENT_COSIGNED
                </code>{' '}
                event in the Handshake Audit Log.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {activeStandingRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A2540]">
                        {rule.merchantName}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[#64748B] truncate mt-0.5">
                        {rule.id} · {rule.cadence} · Max {formatEur(rule.maxApprovedAmountCents)} ·{' '}
                        {formatShortHash(rule.rulesHashAtApproval, 12)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeRule(rule.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Historical Stripe Payment Record */}
        <section className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
            <div>
              <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                Historical Stripe Payment Record
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Synthetic Test Mode charges + live studio captures
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-[#64748B]">
              {state.historicalPayments.length} charges
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Merchant</th>
                  <th className="py-2.5 pr-3">Category</th>
                  <th className="py-2.5 pr-3">Stripe PI</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                {state.historicalPayments.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F5F7FA] transition-colors duration-100">
                    <td className="py-2.5 pr-3 font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                      {rec.date}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[#0A2540]">{rec.merchantName}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#3C4F65]">{rec.merchantCategory}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-xs text-[#64748B]">
                      {rec.stripePaymentIntentId}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-xs font-semibold text-[#0A2540]">
                      {formatEur(rec.amountCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
