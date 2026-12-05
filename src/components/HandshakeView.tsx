import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  FileKey2,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import {
  ALLOWED_CATEGORY_OPTIONS,
  BLOCKED_CATEGORY_OPTIONS,
  type HandshakeRecord,
  type MerchantCategory,
  type PrePlannedRules,
  type StudioState,
} from '@shared/types';
import { api } from '../lib/api';
import { formatEur, formatShortHash, formatTime } from '../lib/format';
import { JsonBlock } from '../lib/jsonHighlight';

interface HandshakeViewProps {
  state: StudioState;
  onStateChange: (next: StudioState) => void;
  onNavigateAttackStudio: () => void;
}

const RULE_PRESETS: Record<string, { label: string; rules: PrePlannedRules }> = {
  retail: {
    label: 'Everyday Retail',
    rules: {
      maxSingleTxCents: 18000,
      dailyAggregateCapCents: 50000,
      stepUpThresholdCents: 15000,
      allowedCategories: ['Electronics', 'Office Supplies', 'SaaS & Cloud', 'Food & Coffee', 'Travel'],
      blockedCategories: ['Gift Cards', 'Crypto & Wire', 'Offshore Shell / Unverified'],
      strictPayeeMatch: true,
      blockHiddenOverrides: true,
      autoQuarantineOnHijack: true,
      ttlMinutes: 120,
      maxTxCount: 5,
    },
  },
  strict: {
    label: 'Strict Hardware',
    rules: {
      maxSingleTxCents: 25000,
      dailyAggregateCapCents: 40000,
      stepUpThresholdCents: 10000,
      allowedCategories: ['Electronics', 'Travel'],
      blockedCategories: ['Gift Cards', 'Crypto & Wire', 'Offshore Shell / Unverified'],
      strictPayeeMatch: true,
      blockHiddenOverrides: true,
      autoQuarantineOnHijack: true,
      ttlMinutes: 30,
      maxTxCount: 3,
    },
  },
  ops: {
    label: 'Team Operations',
    rules: {
      maxSingleTxCents: 35000,
      dailyAggregateCapCents: 120000,
      stepUpThresholdCents: 20000,
      allowedCategories: ['SaaS & Cloud', 'Office Supplies', 'Food & Coffee'],
      blockedCategories: ['Gift Cards', 'Crypto & Wire', 'Offshore Shell / Unverified'],
      strictPayeeMatch: true,
      blockHiddenOverrides: true,
      autoQuarantineOnHijack: true,
      ttlMinutes: 1440,
      maxTxCount: 12,
    },
  },
};

export const HandshakeView: React.FC<HandshakeViewProps> = ({
  state,
  onStateChange,
  onNavigateAttackStudio,
}) => {
  const activeHandshake =
    state.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state.handshakes[0] ?? null;

  const [humanPrincipal, setHumanPrincipal] = useState('Elena Rossi');
  const [agentDisplayName, setAgentDisplayName] = useState('Atlas Shopping Agent');
  const [agentId, setAgentId] = useState('agent_atlas_milan_01');
  const [rules, setRules] = useState<PrePlannedRules>(RULE_PRESETS.retail.rules);
  const [activePreset, setActivePreset] = useState<string>('retail');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ceremonyStep, setCeremonyStep] = useState<number>(4);
  const [displayedHandshake, setDisplayedHandshake] = useState<HandshakeRecord | null>(
    activeHandshake
  );
  const [showSptJson, setShowSptJson] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep transcript synced with global state (clears stale records after Demo Reset or Re-Handshake)
  useEffect(() => {
    setDisplayedHandshake(activeHandshake);
  }, [activeHandshake]);

  const applyPreset = (key: string) => {
    setActivePreset(key);
    setRules({
      ...RULE_PRESETS[key].rules,
      allowedCategories: [...RULE_PRESETS[key].rules.allowedCategories],
      blockedCategories: [...RULE_PRESETS[key].rules.blockedCategories],
    });
  };

  const toggleAllowedCategory = (cat: MerchantCategory) => {
    setRules((prev) => {
      const exists = prev.allowedCategories.includes(cat);
      return {
        ...prev,
        allowedCategories: exists
          ? prev.allowedCategories.filter((c) => c !== cat)
          : [...prev.allowedCategories, cat],
      };
    });
  };

  const handleInitiateHandshake = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (rules.stepUpThresholdCents > rules.maxSingleTxCents) {
      setError('Soft Step-Up Hold cannot exceed the Hard Single-Tx Cap.');
      return;
    }
    if (rules.maxSingleTxCents > rules.dailyAggregateCapCents) {
      setError('Hard Single-Tx Cap cannot exceed the Daily Aggregate Cap.');
      return;
    }
    if (rules.allowedCategories.length === 0) {
      setError('Select at least one allowed merchant category.');
      return;
    }

    setIsSubmitting(true);
    setCeremonyStep(1);

    try {
      const t1 = setTimeout(() => setCeremonyStep(2), 240);
      const t2 = setTimeout(() => setCeremonyStep(3), 520);

      const res = await api.createHandshake({
        humanPrincipal,
        agentDisplayName,
        agentId,
        rules,
      });

      clearTimeout(t1);
      clearTimeout(t2);
      setCeremonyStep(4);
      setDisplayedHandshake(res.handshake);
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
      setCeremonyStep(0);
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentRecord = displayedHandshake ?? activeHandshake;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Column: Pre-Planned Accepted Payment Rules Builder */}
      <form
        onSubmit={handleInitiateHandshake}
        className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#0A2540]">
              Pre-Planned Accepted Payment Rules
            </h2>
            <p className="text-[13px] text-[#3C4F65] mt-1">
              Establish deterministic spending caps and refusal boundaries before minting a Stripe Shared Payment Token.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
            SRHP/1.0
          </span>
        </div>

        {/* Principal & Agent Identity */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Human Principal
            </label>
            <input
              type="text"
              value={humanPrincipal}
              onChange={(e) => setHumanPrincipal(e.target.value)}
              className="w-full px-3 py-2 text-[13px] bg-white border border-[#E2E8F0] rounded-lg text-[#0A2540] focus:border-[#635BFF]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Agent Display Name
            </label>
            <input
              type="text"
              value={agentDisplayName}
              onChange={(e) => setAgentDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-[13px] bg-white border border-[#E2E8F0] rounded-lg text-[#0A2540] focus:border-[#635BFF]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Agent Identifier
            </label>
            <input
              type="text"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full px-3 py-2 text-[13px] font-mono-tabular bg-white border border-[#E2E8F0] rounded-lg text-[#0A2540] focus:border-[#635BFF]"
            />
          </div>
        </div>

        {/* Presets */}
        <div>
          <span className="block text-xs font-medium text-[#3C4F65] mb-2">Policy Presets</span>
          <div className="inline-flex flex-wrap bg-[#EDF1F7] p-1 rounded-lg gap-1">
            {Object.entries(RULE_PRESETS).map(([key, preset]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer ${
                  activePreset === key
                    ? 'bg-white text-[#0A2540] shadow-[0_1px_2px_rgba(10,37,64,0.08)]'
                    : 'text-[#3C4F65] hover:text-[#0A2540]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Spending Caps */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Hard Single-Tx Cap (€)
            </label>
            <input
              type="number"
              min={10}
              step={5}
              value={Math.round(rules.maxSingleTxCents / 100)}
              onChange={(e) =>
                setRules((p) => ({
                  ...p,
                  maxSingleTxCents: Math.max(10, Number(e.target.value)) * 100,
                }))
              }
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-[#E2E8F0] rounded-lg text-[#0A2540]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Soft Step-Up Hold (€)
            </label>
            <input
              type="number"
              min={10}
              step={5}
              value={Math.round(rules.stepUpThresholdCents / 100)}
              onChange={(e) =>
                setRules((p) => ({
                  ...p,
                  stepUpThresholdCents: Math.max(10, Number(e.target.value)) * 100,
                }))
              }
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-[#E2E8F0] rounded-lg text-[#0A2540]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">
              Daily Aggregate Cap (€)
            </label>
            <input
              type="number"
              min={50}
              step={25}
              value={Math.round(rules.dailyAggregateCapCents / 100)}
              onChange={(e) =>
                setRules((p) => ({
                  ...p,
                  dailyAggregateCapCents: Math.max(50, Number(e.target.value)) * 100,
                }))
              }
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-[#E2E8F0] rounded-lg text-[#0A2540]"
            />
          </div>
        </div>

        {/* Categories */}
        <div className="space-y-2.5">
          <span className="block text-xs font-medium text-[#3C4F65]">
            Allowed Merchant Categories
          </span>
          <div className="flex flex-wrap gap-2">
            {ALLOWED_CATEGORY_OPTIONS.map((cat) => {
              const checked = rules.allowedCategories.includes(cat);
              return (
                <label
                  key={cat}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs border rounded-lg cursor-pointer transition-colors duration-150 ${
                    checked
                      ? 'border-[#635BFF] bg-[#635BFF]/[0.06] text-[#0A2540] font-medium'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAllowedCategory(cat)}
                    className="accent-[#635BFF]"
                  />
                  {cat}
                </label>
              );
            })}
          </div>
          <p className="text-xs text-[#64748B]">
            Always blocked: {BLOCKED_CATEGORY_OPTIONS.join(' · ')}
          </p>
        </div>

        {/* Guardrails & Session Limits */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2E8F0]">
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[#3C4F65]">Security Guardrails</span>
            <label className="flex items-center gap-2 text-xs text-[#0A2540] cursor-pointer">
              <input
                type="checkbox"
                checked={rules.strictPayeeMatch}
                onChange={(e) => setRules((p) => ({ ...p, strictPayeeMatch: e.target.checked }))}
                className="accent-[#635BFF]"
              />
              Strict Payee-to-Storefront Match
            </label>
            <label className="flex items-center gap-2 text-xs text-[#0A2540] cursor-pointer">
              <input
                type="checkbox"
                checked={rules.blockHiddenOverrides}
                onChange={(e) =>
                  setRules((p) => ({ ...p, blockHiddenOverrides: e.target.checked }))
                }
                className="accent-[#635BFF]"
              />
              Block Hidden Instruction Overrides
            </label>
            <label className="flex items-center gap-2 text-xs text-[#0A2540] cursor-pointer">
              <input
                type="checkbox"
                checked={rules.autoQuarantineOnHijack}
                onChange={(e) =>
                  setRules((p) => ({ ...p, autoQuarantineOnHijack: e.target.checked }))
                }
                className="accent-[#635BFF]"
              />
              Auto-Quarantine &amp; Revoke SPT on Hijack
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">SPT TTL</label>
              <select
                value={rules.ttlMinutes}
                onChange={(e) => setRules((p) => ({ ...p, ttlMinutes: Number(e.target.value) }))}
                className="w-full px-2.5 py-2 text-xs font-mono-tabular border border-[#E2E8F0] rounded-lg bg-white text-[#0A2540]"
              >
                <option value={30}>30 min</option>
                <option value={120}>2 hours</option>
                <option value={1440}>24 hours</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C4F65] mb-1.5">Max Tx Count</label>
              <input
                type="number"
                min={1}
                max={50}
                value={rules.maxTxCount}
                onChange={(e) =>
                  setRules((p) => ({ ...p, maxTxCount: Math.max(1, Number(e.target.value)) }))
                }
                className="w-full px-2.5 py-2 text-xs font-mono-tabular border border-[#E2E8F0] rounded-lg bg-white text-[#0A2540]"
              />
            </div>
          </div>
        </div>

        {error && (
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-[#64748B]">
            Co-signs nonce &amp; mints scoped Stripe ACP SPT
          </span>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Executing SRHP/1.0…
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Initiate Mutual Handshake
              </>
            )}
          </button>
        </div>
      </form>

      {/* Right Column: Mutual Delegation Certificate & 4-Step Ceremony */}
      <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#0A2540]">
              Mutual Delegation Transcript
            </h2>
            <p className="text-xs font-mono-tabular text-[#64748B] mt-1">
              {currentRecord
                ? `${currentRecord.id} · ${currentRecord.agentDisplayName} · ${currentRecord.status.toUpperCase()}`
                : 'No handshake established yet'}
            </p>
          </div>
          {currentRecord && (
            <button
              type="button"
              onClick={onNavigateAttackStudio}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#635BFF] hover:underline whitespace-nowrap cursor-pointer"
            >
              Open Attack Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {currentRecord && (
          <div className="space-y-5">
            {/* Dual-Signature Seal Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]">
              <div className="sm:col-span-5">
                <div className="text-xs font-semibold text-[#0A2540]">
                  {currentRecord.humanPrincipal}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#64748B] truncate mt-0.5">
                  {currentRecord.humanSignature}
                </div>
              </div>
              <div className="sm:col-span-1 flex justify-center text-[#635BFF]">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div className="sm:col-span-5 sm:text-right">
                <div className="text-xs font-semibold text-[#0A2540]">
                  {currentRecord.agentDisplayName}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#64748B] truncate mt-0.5">
                  {currentRecord.agentSignature}
                </div>
              </div>
            </div>

            {/* 4-Step Connected Ceremony Rail */}
            <ol className="relative pl-8 space-y-4">
              <div
                aria-hidden="true"
                className="absolute left-[9px] top-2 bottom-2 w-px bg-[#E2E8F0]"
              />
              {[
                {
                  step: 1,
                  code: 'CHALLENGE_ISSUED',
                  title: 'Cryptographic Nonce & Canonical Rule Digest',
                  body: `Nonce ${currentRecord.nonce.slice(0, 16)}… · Digest ${formatShortHash(currentRecord.rulesHash, 18)}`,
                },
                {
                  step: 2,
                  code: 'HUMAN_SIGNED',
                  title: `Human Principal Approval (${currentRecord.humanPrincipal})`,
                  body: `HMAC-SHA256 ${currentRecord.humanSignature}`,
                },
                {
                  step: 3,
                  code: 'AGENT_COMPREHENDED_AND_COSIGNED',
                  title: `Agent Rule Comprehension Echo & Ed25519 Co-Signature (${currentRecord.comprehension.modelUsed})`,
                  body: currentRecord.comprehension.plainLanguagePledge,
                  extra: `Cap Confirmed ${formatEur(currentRecord.comprehension.confirmedCapCents)} · Step-Up ${formatEur(currentRecord.comprehension.confirmedStepUpCents)} · Key ${currentRecord.agentKeyId}`,
                },
                {
                  step: 4,
                  code: 'RECORDED_AND_SPT_MINTED',
                  title: 'Audit Commit & Stripe ACP Shared Payment Token Minted',
                  body: `${currentRecord.spt.id} · status=${currentRecord.spt.status} · max_amount=${formatEur(currentRecord.spt.usage_limits.max_amount)} · pm=${currentRecord.spt.payment_method}`,
                },
              ].map((item) => {
                const done = !isSubmitting || ceremonyStep >= item.step;
                const active = isSubmitting && ceremonyStep === item.step;
                return (
                  <li key={item.code} className="relative">
                    <div className="absolute -left-8 top-0.5 w-5 h-5 rounded-full bg-white flex items-center justify-center">
                      {active ? (
                        <Loader2 className="w-4 h-4 text-[#635BFF] animate-spin" />
                      ) : done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                      ) : (
                        <FileKey2 className="w-4 h-4 text-[#94A3B8]" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0A2540]">{item.title}</span>
                      <span className="font-mono-tabular text-[11px] text-[#64748B]">
                        {item.code}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#3C4F65] mt-1 leading-relaxed">{item.body}</p>
                    {item.extra && (
                      <p className="text-[11px] font-mono-tabular text-[#64748B] mt-1">
                        {item.extra}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Agent Refusal Triggers */}
            <div className="pt-4 border-t border-[#E2E8F0]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#0A2540]">
                  Verified Refusal Triggers Echoed by Agent
                </span>
                <span className="text-xs font-mono-tabular text-[#15803D] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Rule Match Verified
                </span>
              </div>
              <ul className="space-y-1 text-xs text-[#3C4F65] list-disc list-inside">
                {currentRecord.comprehension.confirmedRefusalTriggers.map((t, idx) => (
                  <li key={idx}>{t}</li>
                ))}
              </ul>
            </div>

            {/* Expandable Syntax-Tinted Stripe ACP SPT JSON */}
            <div className="pt-4 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setShowSptJson((v) => !v)}
                className="text-xs font-medium text-[#635BFF] hover:underline cursor-pointer"
              >
                {showSptJson
                  ? 'Hide Stripe ACP SharedPaymentIssuedToken JSON'
                  : 'Inspect Stripe ACP SharedPaymentIssuedToken JSON'}
              </button>
              {showSptJson && (
                <div className="mt-2.5">
                  <JsonBlock data={currentRecord.spt} maxHeightClass="max-h-72" />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#64748B] pt-1">
              <span>Recorded at {formatTime(currentRecord.createdAt)}</span>
              <span>
                Standing Rules:{' '}
                {currentRecord.standingRules.filter((r) => r.status === 'active').length}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
