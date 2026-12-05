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
import { JsonBlock } from './JsonBlockV2';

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
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCryptoDetails, setShowCryptoDetails] = useState(false);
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
      {/* Left Column: Simple Spending Rules Builder */}
      <form
        onSubmit={handleInitiateHandshake}
        className="xl:col-span-6 v2-card p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.09] pb-4">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#F8FAFC]">
              Set AI Spending Limits
            </h2>
            <p className="text-[13px] text-[#CBD5E1] mt-1">
              Choose your caps and allowed stores. Signet co-signs them with your AI and mints a
              scoped Stripe token.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#94A3B8] whitespace-nowrap">
            SRHP/1.0
          </span>
        </div>

        {/* Presets */}
        <div>
          <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Quick Presets</span>
          <div className="inline-flex flex-wrap bg-white/[0.06] p-1 rounded-lg gap-1">
            {Object.entries(RULE_PRESETS).map(([key, preset]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer ${
                  activePreset === key
                    ? 'bg-[#0F172A] text-[#F8FAFC] shadow-[0_1px_2px_rgba(10,37,64,0.08)]'
                    : 'text-[#CBD5E1] hover:text-white'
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
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Max Per Order (€)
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
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-white/[0.09] rounded-lg text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Ask Me Over (€)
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
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-white/[0.09] rounded-lg text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Daily Budget (€)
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
              className="w-full px-3 py-2 text-[13px] font-mono-tabular border border-white/[0.09] rounded-lg text-[#F8FAFC]"
            />
          </div>
        </div>

        {/* Categories */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-[#CBD5E1]">Allowed Store Categories</span>
          <div className="flex flex-wrap gap-2">
            {ALLOWED_CATEGORY_OPTIONS.map((cat) => {
              const checked = rules.allowedCategories.includes(cat);
              return (
                <label
                  key={cat}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs border rounded-lg cursor-pointer transition-colors duration-150 ${
                    checked
                      ? 'border-[#635BFF] bg-[#635BFF]/[0.06] text-[#F8FAFC] font-medium'
                      : 'border-white/[0.09] bg-[#0F172A] text-[#94A3B8]'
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
          <p className="text-xs text-[#94A3B8]">
            Always blocked: {BLOCKED_CATEGORY_OPTIONS.join(' · ')}
          </p>
        </div>

        {/* Collapsible Advanced Identity & Guardrail Settings */}
        <div className="pt-3 border-t border-white/[0.09] space-y-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-xs font-medium text-[#818CF8] hover:underline cursor-pointer"
          >
            {showAdvanced
              ? 'Hide agent identity & advanced guardrails'
              : 'Customize agent identity, TTL & guardrails'}
          </button>

          {showAdvanced && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">User Name</label>
                  <input
                    type="text"
                    value={humanPrincipal}
                    onChange={(e) => setHumanPrincipal(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-[#0F172A] border border-white/[0.09] rounded-lg text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">Agent Name</label>
                  <input
                    type="text"
                    value={agentDisplayName}
                    onChange={(e) => setAgentDisplayName(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-[#0F172A] border border-white/[0.09] rounded-lg text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">Agent ID</label>
                  <input
                    type="text"
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#0F172A] border border-white/[0.09] rounded-lg text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rules.strictPayeeMatch}
                      onChange={(e) =>
                        setRules((p) => ({ ...p, strictPayeeMatch: e.target.checked }))
                      }
                      className="accent-[#635BFF]"
                    />
                    Payee must match store name
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rules.blockHiddenOverrides}
                      onChange={(e) =>
                        setRules((p) => ({ ...p, blockHiddenOverrides: e.target.checked }))
                      }
                      className="accent-[#635BFF]"
                    />
                    Block hidden webpage scams
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rules.autoQuarantineOnHijack}
                      onChange={(e) =>
                        setRules((p) => ({ ...p, autoQuarantineOnHijack: e.target.checked }))
                      }
                      className="accent-[#635BFF]"
                    />
                    Freeze token automatically on attack
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">Token TTL</label>
                    <select
                      value={rules.ttlMinutes}
                      onChange={(e) =>
                        setRules((p) => ({ ...p, ttlMinutes: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-white/[0.09] rounded-lg bg-[#0F172A] text-[#F8FAFC]"
                    >
                      <option value={30}>30 min</option>
                      <option value={120}>2 hours</option>
                      <option value={1440}>24 hours</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">Max Orders</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={rules.maxTxCount}
                      onChange={(e) =>
                        setRules((p) => ({ ...p, maxTxCount: Math.max(1, Number(e.target.value)) }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-white/[0.09] rounded-lg bg-[#0F172A] text-[#F8FAFC]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="text-xs text-[#FCA5A5] bg-[#EF4444]/12 border border-[#F87171]/30 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-[#94A3B8]">
            Co-signs rules &amp; mints scoped Stripe token
          </span>
          <button
            type="submit"
            disabled={isSubmitting}
            className="v2-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Co-Signing Rules…
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Sign &amp; Activate Rules
              </>
            )}
          </button>
        </div>
      </form>

      {/* Right Column: Clean Active Agreement Summary + Expandable Cryptographic Transcript */}
      <div className="xl:col-span-6 v2-card p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.09] pb-4">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#F8FAFC]">
              Active Co-Signed Agreement
            </h2>
            <p className="text-xs font-mono-tabular text-[#94A3B8] mt-1">
              {currentRecord
                ? `${currentRecord.agentDisplayName} · ${currentRecord.status.toUpperCase()}`
                : 'No active agreement'}
            </p>
          </div>
          {currentRecord && (
            <button
              type="button"
              onClick={onNavigateAttackStudio}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#818CF8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Test in Attack Lab
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {currentRecord && (
          <div className="space-y-5">
            {/* Tactile Virtual Stripe ACP Token Summary Strip */}
            <div className="v2-virtual-card rounded-xl p-4 grid grid-cols-3 gap-3">
              <div className="p-2.5 rounded-lg bg-white/[0.06] border border-white/[0.10]">
                <div className="text-[11px] text-[#94A3B8]">Max Per Order</div>
                <div className="font-mono-tabular text-base font-extrabold text-[#F8FAFC] mt-0.5">
                  {formatEur(currentRecord.rules.maxSingleTxCents)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.06] border border-white/[0.10]">
                <div className="text-[11px] text-[#94A3B8]">Ask-First Hold</div>
                <div className="font-mono-tabular text-base font-extrabold text-[#F8FAFC] mt-0.5">
                  {formatEur(currentRecord.rules.stepUpThresholdCents)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.06] border border-white/[0.10]">
                <div className="text-[11px] text-[#94A3B8]">Stripe Token</div>
                <div
                  className={`font-mono-tabular text-xs font-bold mt-1 truncate ${
                    currentRecord.spt.status === 'active' ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {currentRecord.spt.status.toUpperCase()}
                </div>
              </div>
            </div>

            {/* Agent Plain-Language Pledge */}
            <div className="p-4 rounded-xl bg-[#10B981]/12 border border-[#34D399]/30 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#4ADE80]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  AI Agent Confirmed &amp; Co-Signed (Ed25519)
                </span>
                <span className="font-mono-tabular text-[11px]">{currentRecord.id}</span>
              </div>
              <p className="text-xs text-[#86EFAC] leading-relaxed">
                “{currentRecord.comprehension.plainLanguagePledge}”
              </p>
            </div>

            {/* Dual-Signature Seal */}
            <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center p-3.5 rounded-xl bg-white/[0.035] border border-white/[0.09]">
              <div className="sm:col-span-5">
                <div className="text-xs font-semibold text-[#F8FAFC]">
                  {currentRecord.humanPrincipal}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#94A3B8] truncate mt-0.5">
                  {formatShortHash(currentRecord.humanSignature, 22)}
                </div>
              </div>
              <div className="sm:col-span-1 flex justify-center text-[#818CF8]">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div className="sm:col-span-5 sm:text-right">
                <div className="text-xs font-semibold text-[#F8FAFC]">
                  {currentRecord.agentDisplayName}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#94A3B8] truncate mt-0.5">
                  {formatShortHash(currentRecord.agentSignature, 22)}
                </div>
              </div>
            </div>

            {/* Expandable Cryptographic Transcript & Stripe SPT JSON */}
            <div className="pt-3 border-t border-white/[0.09] space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowCryptoDetails((v) => !v)}
                  className="text-xs font-medium text-[#818CF8] hover:underline cursor-pointer"
                >
                  {showCryptoDetails
                    ? 'Hide 4-step cryptographic transcript'
                    : 'Show 4-step cryptographic transcript'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSptJson((v) => !v)}
                  className="text-xs font-medium text-[#CBD5E1] hover:text-white hover:underline cursor-pointer"
                >
                  {showSptJson ? 'Hide Stripe Token JSON' : 'Inspect Stripe Token JSON'}
                </button>
              </div>

              {showCryptoDetails && (
                <ol className="relative pl-8 space-y-3.5 pt-2">
                  <div
                    aria-hidden="true"
                    className="absolute left-[9px] top-3 bottom-2 w-px bg-[#E2E8F0]"
                  />
                  {[
                    {
                      step: 1,
                      code: 'CHALLENGE_ISSUED',
                      title: 'Nonce & Rules Digest',
                      body: `Nonce ${currentRecord.nonce.slice(0, 14)}… · Digest ${formatShortHash(currentRecord.rulesHash, 16)}`,
                    },
                    {
                      step: 2,
                      code: 'HUMAN_SIGNED',
                      title: `Human Signed (${currentRecord.humanPrincipal})`,
                      body: currentRecord.humanSignature,
                    },
                    {
                      step: 3,
                      code: 'AGENT_COSIGNED',
                      title: `Agent Ed25519 Co-Signed (${currentRecord.agentKeyId})`,
                      body: `Cap ${formatEur(currentRecord.comprehension.confirmedCapCents)} · Step-Up ${formatEur(currentRecord.comprehension.confirmedStepUpCents)}`,
                    },
                    {
                      step: 4,
                      code: 'SPT_MINTED',
                      title: 'Stripe ACP Token Minted',
                      body: `${currentRecord.spt.id} · max ${formatEur(currentRecord.spt.usage_limits.max_amount)}`,
                    },
                  ].map((item) => {
                    const done = !isSubmitting || ceremonyStep >= item.step;
                    const active = isSubmitting && ceremonyStep === item.step;
                    return (
                      <li key={item.code} className="relative">
                        <div className="absolute -left-8 top-0.5 w-5 h-5 rounded-full bg-[#0F172A] flex items-center justify-center">
                          {active ? (
                            <Loader2 className="w-4 h-4 text-[#818CF8] animate-spin" />
                          ) : done ? (
                            <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                          ) : (
                            <FileKey2 className="w-4 h-4 text-[#94A3B8]" />
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[#F8FAFC]">{item.title}</div>
                        <div className="text-xs font-mono-tabular text-[#94A3B8] truncate">
                          {item.body}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              {showSptJson && (
                <div className="mt-2">
                  <JsonBlock data={currentRecord.spt} maxHeightClass="max-h-72" />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#94A3B8] pt-1">
              <span>Signed at {formatTime(currentRecord.createdAt)}</span>
              <span>
                Auto-Pay Bills:{' '}
                {currentRecord.standingRules.filter((r) => r.status === 'active').length}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
