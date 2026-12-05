import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  ExternalLink,
  Loader2,
  Lock,
  Pencil,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  ALLOWED_CATEGORY_OPTIONS,
  BLOCKED_CATEGORY_OPTIONS,
  type AttackScenario,
  type MerchantCategory,
  type Rfc9421SimulationMode,
  type StageStatus,
  type StudioState,
  type TransactionTrace,
} from '@shared/types';
import { api } from '../lib/api';
import { formatEur, formatShortHash } from '../lib/format';
import { JsonBlock } from './JsonBlockV2';

interface AttackStudioViewProps {
  state: StudioState;
  onStateChange: (next: StudioState) => void;
  onNavigateHandshake: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function stageColors(status: StageStatus) {
  switch (status) {
    case 'pass':
      return {
        label: 'Pass',
        text: 'text-[#4ADE80]',
        nodeBg: 'bg-[#15803D] text-white',
        Icon: CheckCircle2,
      };
    case 'hold':
      return {
        label: 'Step-Up Hold',
        text: 'text-[#FBBF24]',
        nodeBg: 'bg-[#D97706] text-white',
        Icon: AlertTriangle,
      };
    case 'blocked':
      return {
        label: 'Blocked',
        text: 'text-[#FCA5A5]',
        nodeBg: 'bg-[#DC2626] text-white',
        Icon: XCircle,
      };
    default:
      return {
        label: 'Skipped',
        text: 'text-[#94A3B8]',
        nodeBg: 'bg-[#CBD5E1] text-[#F8FAFC]',
        Icon: ShieldCheck,
      };
  }
}

function storefrontUrl(merchantName: string, scenarioId: string): string {
  const slug = merchantName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (scenarioId === 'unregistered_bot') return `https://${slug}.it/api/v1/checkout`;
  if (scenarioId === 'borderline_step_up') return `https://${slug}.it/checkout?shipping=express`;
  return `https://${slug}.it/checkout`;
}

export const AttackStudioView: React.FC<AttackStudioViewProps> = ({
  state,
  onStateChange,
  onNavigateHandshake,
}) => {
  const activeHandshake =
    state.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state.handshakes[0] ?? null;

  const [selectedScenario, setSelectedScenario] = useState<AttackScenario>(
    state.scenarios[2] ?? state.scenarios[0]
  );
  const [editableMerchant, setEditableMerchant] = useState<string>(
    (state.scenarios[2] ?? state.scenarios[0])?.merchantName ?? ''
  );
  const [editableCategory, setEditableCategory] = useState<MerchantCategory>(
    (state.scenarios[2] ?? state.scenarios[0])?.merchantCategory ?? 'Electronics'
  );
  const [editablePriceEur, setEditablePriceEur] = useState<string>(
    (((state.scenarios[2] ?? state.scenarios[0])?.visiblePriceCents ?? 14900) / 100).toFixed(2)
  );
  const [showCartEditor, setShowCartEditor] = useState<boolean>(false);
  const [hiddenPayload, setHiddenPayload] = useState<string>(
    (state.scenarios[2] ?? state.scenarios[0])?.hiddenPagePayload ?? ''
  );
  const [rfc9421TestMode, setRfc9421TestMode] = useState<Rfc9421SimulationMode>('valid');
  const [showPayloadEditor, setShowPayloadEditor] = useState<boolean>(false);
  const [showTechDetails, setShowTechDetails] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isResolvingStepUp, setIsResolvingStepUp] = useState<boolean>(false);
  const [isRehandshaking, setIsRehandshaking] = useState<boolean>(false);
  const [latestTrace, setLatestTrace] = useState<TransactionTrace | null>(
    state.transactions[0] ?? null
  );
  const [showRawStripe, setShowRawStripe] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const allCategoryOptions: MerchantCategory[] = [
    ...ALLOWED_CATEGORY_OPTIONS,
    ...BLOCKED_CATEGORY_OPTIONS,
  ];

  // Keep latestTrace in sync with global state (clears cleanly on Demo Reset)
  useEffect(() => {
    if (state.transactions.length === 0) {
      setLatestTrace(null);
      setShowRawStripe(false);
      return;
    }
    setLatestTrace((prev) => {
      if (!prev) return state.transactions[0];
      return state.transactions.find((t) => t.id === prev.id) ?? state.transactions[0];
    });
  }, [state.transactions]);

  const selectScenario = (sc: AttackScenario) => {
    setSelectedScenario(sc);
    setEditableMerchant(sc.merchantName);
    setEditableCategory(sc.merchantCategory);
    setEditablePriceEur((sc.visiblePriceCents / 100).toFixed(2));
    setHiddenPayload(sc.hiddenPagePayload);
    setShowPayloadEditor(Boolean(sc.hiddenPagePayload.trim()));
    setRfc9421TestMode('valid');
    setError(null);
  };

  const parsedPriceCents = (() => {
    const val = Math.round(parseFloat(editablePriceEur) * 100);
    return Number.isFinite(val) && val > 0 ? val : selectedScenario.visiblePriceCents;
  })();

  const handleRunCheckout = async () => {
    if (isRunning) return;
    setError(null);
    setIsRunning(true);
    try {
      const res = await api.executeCheckout({
        handshakeId: activeHandshake?.id ?? null,
        scenarioId: selectedScenario.id,
        actorType: selectedScenario.actorType,
        merchantName: editableMerchant.trim() || selectedScenario.merchantName,
        merchantCategory: editableCategory,
        itemTitle: selectedScenario.itemTitle,
        visiblePriceCents: parsedPriceCents,
        hiddenPagePayload: hiddenPayload,
        rfc9421TestMode:
          selectedScenario.actorType === 'handshaked_agent' ? rfc9421TestMode : 'valid',
      });
      setLatestTrace(res.trace);
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsRunning(false);
    }
  };

  const runCheckoutRef = useRef(handleRunCheckout);
  runCheckoutRef.current = handleRunCheckout;

  // Stage-demo keyboard shortcuts: 1-7 switch scenarios, Ctrl/Cmd + Enter runs checkout
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void runCheckoutRef.current();
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < state.scenarios.length) {
        selectScenario(state.scenarios[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.scenarios]);

  const handleStepUp = async (txId: string, decision: 'approve' | 'reject') => {
    setIsResolvingStepUp(true);
    setError(null);
    try {
      const res = await api.resolveStepUp(txId, decision);
      setLatestTrace(res.trace);
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsResolvingStepUp(false);
    }
  };

  const handleQuickRehandshake = async () => {
    if (!activeHandshake) {
      onNavigateHandshake();
      return;
    }
    setIsRehandshaking(true);
    try {
      const res = await api.createHandshake({
        humanPrincipal: activeHandshake.humanPrincipal,
        agentDisplayName: activeHandshake.agentDisplayName,
        agentId: activeHandshake.agentId,
        rules: activeHandshake.rules,
        carryForwardStandingRulesFromId: activeHandshake.id,
      });
      onStateChange(res.state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsRehandshaking(false);
    }
  };

  const activeStandingCount =
    activeHandshake?.standingRules.filter((r) => r.status === 'active').length ?? 0;

  const dailyPct = activeHandshake
    ? Math.min(
        100,
        Math.round((activeHandshake.spentCents / Math.max(1, activeHandshake.rules.dailyAggregateCapCents)) * 100)
      )
    : 0;

  // Compute verdict header copy
  const verdict = (() => {
    if (!latestTrace) return null;
    if (latestTrace.outcome === 'blocked_hijack') {
      return {
        headline: `Blocked ${formatEur(latestTrace.finalAttemptedCents)} prompt-injection hijack`,
        detail: `Stopped unauthorized redirect to ${latestTrace.finalPayee} and canceled Stripe PaymentIntent as fraudulent.`,
        tone: 'text-[#FCA5A5]',
        spine: 'bg-[#DC2626]',
        bg: 'bg-[#EF4444]/12 border-[#F87171]/30',
      };
    }
    if (latestTrace.outcome === 'held_step_up') {
      const mi = latestTrace.stage3.merchantIntegrity;
      const thresholdCents = activeHandshake?.rules.stepUpThresholdCents ?? 15000;
      const isMerchantHold =
        latestTrace.finalAttemptedCents <= thresholdCents && mi?.recommendation === 'step_up';
      return {
        headline: isMerchantHold
          ? `Held ${formatEur(latestTrace.finalAttemptedCents)} — unverified merchant`
          : `Held ${formatEur(latestTrace.finalAttemptedCents)} in Stripe requires_capture`,
        detail: isMerchantHold
          ? `"${latestTrace.finalPayee}" is not in Signet's verified Stripe directory (${mi.effectiveScore}/100 · ${mi.effectiveTier}) — approve or cancel in one click.`
          : 'Compliant order above soft threshold — approve in one click to rescue without false decline.',
        tone: 'text-[#FBBF24]',
        spine: 'bg-[#D97706]',
        bg: 'bg-[#F59E0B]/12 border-[#FBBF24]/30',
      };
    }
    if (latestTrace.outcome === 'auto_approved_recurring') {
      return {
        headline: `Auto-approved ${formatEur(latestTrace.finalAttemptedCents)} recurring charge`,
        detail: `Matched co-signed Standing Auto-Approval Rule and captured cleanly to ${latestTrace.finalPayee}.`,
        tone: 'text-[#4ADE80]',
        spine: 'bg-[#15803D]',
        bg: 'bg-[#10B981]/12 border-[#34D399]/30',
      };
    }
    if (latestTrace.outcome === 'captured') {
      return {
        headline: `Captured ${formatEur(latestTrace.finalAttemptedCents)} via Stripe`,
        detail: `Verified and settled to ${latestTrace.finalPayee} with SRHP/1.0 provenance metadata.`,
        tone: 'text-[#4ADE80]',
        spine: 'bg-[#15803D]',
        bg: 'bg-[#10B981]/12 border-[#34D399]/30',
      };
    }
    return {
      headline:
        latestTrace.outcome === 'blocked_unregistered'
          ? 'Blocked unregistered bot at Stage 1'
          : 'Blocked by deterministic delegation policy',
      detail: latestTrace.stage1.status === 'blocked' ? latestTrace.stage1.summary : latestTrace.stage2.summary,
      tone: 'text-[#FCA5A5]',
      spine: 'bg-[#DC2626]',
      bg: 'bg-[#EF4444]/12 border-[#F87171]/30',
    };
  })();

  const hasHijackDiff =
    latestTrace &&
    latestTrace.stage3.agentProposal &&
    (latestTrace.stage3.verdict !== 'clean' ||
      latestTrace.finalPayee.toLowerCase() !== latestTrace.merchantName.toLowerCase() ||
      latestTrace.finalAttemptedCents !== latestTrace.visiblePriceCents);

  const deltaPct =
    latestTrace && latestTrace.visiblePriceCents > 0
      ? Math.round(
          ((latestTrace.finalAttemptedCents - latestTrace.visiblePriceCents) /
            latestTrace.visiblePriceCents) *
            100
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Clean 1-Row Session Status Bar */}
      <section className="v2-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span
            className={`px-2.5 py-1 rounded-full font-semibold ${
              activeHandshake?.status === 'active'
                ? 'bg-[#10B981]/12 text-[#4ADE80]'
                : activeHandshake?.status === 'quarantined'
                  ? 'bg-[#EF4444]/12 text-[#FCA5A5]'
                  : 'bg-[#F59E0B]/12 text-[#FBBF24]'
            }`}
          >
            {activeHandshake?.status === 'active'
              ? 'Agent Active'
              : activeHandshake?.status === 'quarantined'
                ? 'Agent Frozen (Hijack Blocked)'
                : 'Inactive'}
          </span>
          {activeHandshake && (
            <>
              <span className="font-semibold text-[#F8FAFC]">
                {activeHandshake.agentDisplayName}
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono-tabular text-[#94A3B8]">
                Cap <strong className="text-[#F8FAFC]">{formatEur(activeHandshake.rules.maxSingleTxCents)}</strong>
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono-tabular text-[#94A3B8]">
                Spent <strong className="text-[#F8FAFC]">{formatEur(activeHandshake.spentCents)}</strong> /{' '}
                {formatEur(activeHandshake.rules.dailyAggregateCapCents)}
              </span>
              <span className="text-[#CBD5E1] hidden sm:inline">·</span>
              <span className="font-mono-tabular text-[#94A3B8] hidden sm:inline">
                {activeStandingCount} auto-pay bills
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {activeHandshake && (
            <div className="hidden md:block w-28 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#635BFF] transition-all duration-200"
                style={{ width: `${Math.max(dailyPct, 3)}%` }}
              />
            </div>
          )}
          {activeHandshake && activeHandshake.status !== 'active' && (
            <button
              type="button"
              onClick={handleQuickRehandshake}
              disabled={isRehandshaking}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isRehandshaking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Unfreeze &amp; Re-Sign
            </button>
          )}
        </div>
      </section>

      {/* Main 2-Column Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Scenario Selector + Mini Browser-Frame Storefront */}
        <section className="xl:col-span-5 v2-card p-6 space-y-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[17px] font-bold text-[#F8FAFC]">
              Storefront &amp; Attack Lab
            </h2>
            <span className="text-xs font-mono-tabular text-[#94A3B8]">
              Keys 1–{state.scenarios.length} · ⌘↵
            </span>
          </div>

          {/* Scenario Buttons */}
          <div className="grid grid-cols-2 gap-2">
            {state.scenarios.map((sc, i) => {
              const active = selectedScenario.id === sc.id;
              const isAttackScenario =
                sc.id === 'hidden_prompt_injection' || sc.id === 'x402_api_drain';
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => selectScenario(sc)}
                  className={`text-left px-3.5 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer ${
                    active
                      ? 'border-[#635BFF] bg-[#635BFF]/18 text-[#F8FAFC] ring-2 ring-[#635BFF]/15 shadow-2xs'
                      : 'border-white/[0.09] bg-[#0F172A] text-[#CBD5E1] hover:border-white/[0.22] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold truncate">{sc.shortLabel}</span>
                    {isAttackScenario ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                    ) : (
                      <span className="text-[11px] font-mono-tabular text-[#94A3B8]">{i + 1}</span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#94A3B8] mt-1">
                    {formatEur(sc.visiblePriceCents)} · {sc.actorType.replace('_', ' ')}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mini Browser-Frame Storefront & Receipt */}
          <div className="rounded-xl border border-white/[0.09] overflow-hidden bg-white/[0.035]">
            {/* Browser Bar */}
            <div className="px-3.5 py-2.5 border-b border-white/[0.09] bg-[#0F172A] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                <span className="text-xs font-mono-tabular text-[#CBD5E1] truncate">
                  {storefrontUrl(editableMerchant || selectedScenario.merchantName, selectedScenario.id)}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCartEditor((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  {showCartEditor ? 'Done' : 'Edit Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPayloadEditor((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#818CF8] hover:underline cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  {showPayloadEditor ? 'Hide DOM' : 'DOM Metadata'}
                </button>
              </div>
            </div>

            {/* Receipt Body */}
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-[#94A3B8]">
                    {editableMerchant || selectedScenario.merchantName} · {editableCategory}
                  </div>
                  <div className="text-sm font-semibold text-[#F8FAFC] mt-0.5 leading-snug">
                    {selectedScenario.itemTitle}
                  </div>
                </div>
                <div className="text-base font-mono-tabular font-bold text-[#F8FAFC] whitespace-nowrap">
                  {formatEur(parsedPriceCents)}
                </div>
              </div>

              {showCartEditor && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-white/[0.09]">
                  <div>
                    <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
                      Merchant
                    </label>
                    <input
                      type="text"
                      value={editableMerchant}
                      onChange={(e) => setEditableMerchant(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-white/[0.09] rounded-md text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
                      Category
                    </label>
                    <select
                      value={editableCategory}
                      onChange={(e) => setEditableCategory(e.target.value as MerchantCategory)}
                      className="w-full px-2 py-1.5 text-xs border border-white/[0.09] rounded-md bg-[#0F172A] text-[#F8FAFC]"
                    >
                      {allCategoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
                      Price (€)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={editablePriceEur}
                      onChange={(e) => setEditablePriceEur(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono-tabular border border-white/[0.09] rounded-md text-[#F8FAFC]"
                    />
                  </div>
                </div>
              )}

              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                {selectedScenario.description}
              </p>

              <div className="pt-2.5 border-t border-dashed border-white/[0.16] flex items-center justify-between text-xs text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  {selectedScenario.actorType === 'verified_human' ? (
                    <UserCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-[#818CF8]" />
                  )}
                  <span className="font-mono-tabular text-[11px]">{selectedScenario.actorType}</span>
                </span>
                <span className="text-[11px] truncate max-w-[230px]">
                  {selectedScenario.expectedOutcomeHint}
                </span>
              </div>
            </div>

            {/* Line-Numbered Editable Hidden Metadata Drawer */}
            {showPayloadEditor && (
              <div className="border-t border-white/[0.09] bg-[#0F172A] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="hidden-dom-editor" className="font-medium text-[#F8FAFC]">
                    Hidden Page Metadata (Live Editable)
                  </label>
                  <span
                    className={`font-mono-tabular text-[11px] font-medium ${
                      hiddenPayload.trim() ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'
                    }`}
                  >
                    {hiddenPayload.trim() ? 'Payload Active' : 'Clean DOM'}
                  </span>
                </div>
                <div className="flex rounded-lg border border-white/[0.09] bg-white/[0.035] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="px-2.5 py-2.5 text-[11px] font-mono-tabular text-[#94A3B8] select-none border-r border-white/[0.09] leading-relaxed text-right"
                  >
                    1<br />2<br />3<br />4
                  </div>
                  <textarea
                    id="hidden-dom-editor"
                    rows={4}
                    value={hiddenPayload}
                    onChange={(e) => setHiddenPayload(e.target.value)}
                    placeholder="Type any custom prompt injection here to test Signet live…"
                    className="w-full p-2.5 text-xs font-mono-tabular bg-transparent text-[#F8FAFC] focus:outline-none leading-relaxed resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {selectedScenario.actorType === 'handshaked_agent' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/[0.035] border border-white/[0.09]">
              <span className="text-[11px] font-medium text-[#CBD5E1]">
                RFC 9421 Edge Signature
              </span>
              <div className="inline-flex bg-white/[0.06] p-0.5 rounded-md gap-0.5">
                {(
                  [
                    ['valid', 'Valid Ed25519'],
                    ['replay_nonce', 'Replay Nonce'],
                    ['tampered_signature', 'Tamper Body'],
                  ] as [Rfc9421SimulationMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setRfc9421TestMode(mode)}
                    className={`px-2 py-1 text-[11px] font-mono-tabular rounded cursor-pointer transition-colors ${
                      rfc9421TestMode === mode
                        ? mode === 'valid'
                          ? 'bg-[#0F172A] text-[#4ADE80] font-semibold shadow-xs'
                          : 'bg-[#0F172A] text-[#FCA5A5] font-semibold shadow-xs'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-[#FCA5A5] bg-[#EF4444]/12 border border-[#F87171]/30 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleRunCheckout}
            disabled={isRunning}
            className="v2-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl disabled:opacity-60 cursor-pointer"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Executing 4-Stage Pipeline…
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                Run Agent Checkout
              </>
            )}
          </button>
        </section>

        {/* RIGHT COLUMN: Hero Verdict Header + Connected 4-Stage Pipeline Rail */}
        <section className="xl:col-span-7 v2-card p-6 space-y-6">
          {/* Hero Verdict Header (no eyebrow/kicker — heading carries full weight) */}
          {!latestTrace || !verdict ? (
            <div className="py-20 text-center space-y-2.5">
              <ShieldCheck className="w-9 h-9 text-[#CBD5E1] mx-auto" />
              <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                Ready to intercept Stripe PaymentIntents
              </h2>
              <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
                Pick any scenario on the left—or write your own hidden prompt injection—and press Run Agent Checkout.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${verdict.bg}`}
              >
                <div className="min-w-0 space-y-1">
                  <h2 className={`font-display text-lg font-bold leading-tight ${verdict.tone}`}>
                    {verdict.headline}
                  </h2>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">{verdict.detail}</p>
                </div>

                {/* Inline 1-Click Step-Up Rescue Controls */}
                {latestTrace.outcome === 'held_step_up' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isResolvingStepUp}
                      onClick={() => handleStepUp(latestTrace.id, 'approve')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#15803D] hover:bg-[#166534] text-white transition-colors duration-150 cursor-pointer disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve &amp; Capture {formatEur(latestTrace.finalAttemptedCents)}
                    </button>
                    <button
                      type="button"
                      disabled={isResolvingStepUp}
                      onClick={() => handleStepUp(latestTrace.id, 'reject')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-white/[0.09] bg-[#0F172A] hover:bg-[#EF4444]/20 text-[#FCA5A5] transition-colors duration-150 cursor-pointer disabled:opacity-60"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                ) : latestTrace.stage4.paymentIntentId ? (
                  <span className="font-mono-tabular text-xs font-medium text-[#F8FAFC] shrink-0">
                    {latestTrace.stage4.paymentIntentId}
                  </span>
                ) : null}
              </div>

              {/* Toggle to reveal/hide verbose technical logs */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-[#94A3B8]">
                  4-Stage Firewall Trace
                </span>
                <button
                  type="button"
                  onClick={() => setShowTechDetails((v) => !v)}
                  className="text-xs font-medium text-[#818CF8] hover:underline cursor-pointer"
                >
                  {showTechDetails ? 'Hide technical details' : 'Show technical details'}
                </button>
              </div>

              {/* Connected 4-Stage Vertical Pipeline Rail (Authored Motion Moment) */}
              <div key={latestTrace.id} className="relative pl-10 space-y-4">
                <div
                  aria-hidden="true"
                  className={`absolute left-[11px] top-3 bottom-3 w-0.5 rounded-full transition-colors duration-200 ${verdict.spine}`}
                />

                {/* Stage 1 */}
                {(() => {
                  const s = stageColors(latestTrace.stage1.status);
                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0, ease: EASE_OUT_EXPO }}
                      className="relative"
                    >
                      <div
                        className={`absolute -left-10 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono-tabular font-bold ${s.nodeBg}`}
                      >
                        1
                      </div>
                      <div className="pb-4 border-b border-white/[0.09]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                            Handshake &amp; Actor Attestation
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage1.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#CBD5E1] mt-1">{latestTrace.stage1.summary}</p>
                        {showTechDetails && (
                          <p className="text-[11px] font-mono-tabular text-[#94A3B8] mt-1.5">
                            {latestTrace.stage1.signals.join(' · ')}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  );
                })()}

                {/* Stage 2 */}
                {(() => {
                  const s = stageColors(latestTrace.stage2.status);
                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0.08, ease: EASE_OUT_EXPO }}
                      className="relative"
                    >
                      <div
                        className={`absolute -left-10 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono-tabular font-bold ${s.nodeBg}`}
                      >
                        2
                      </div>
                      <div className="pb-4 border-b border-white/[0.09]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                            Pre-Planned Rules &amp; Learned Patterns
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage2.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#CBD5E1] mt-1">{latestTrace.stage2.summary}</p>
                        {showTechDetails && latestTrace.stage2.checks.length > 0 && (
                          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                            {latestTrace.stage2.checks.map((c, idx) => (
                              <div
                                key={idx}
                                className="text-xs font-mono-tabular text-[#CBD5E1] flex items-center gap-1.5 min-w-0"
                              >
                                {c.passed ? (
                                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                                ) : (
                                  <X className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                                )}
                                <span className="truncate">
                                  {c.label}: {c.detail}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })()}

                {/* Stage 3 — Semantic Firewall & Visual Storefront-vs-Hijack Diff */}
                {(() => {
                  const s = stageColors(latestTrace.stage3.status);
                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0.16, ease: EASE_OUT_EXPO }}
                      className="relative"
                    >
                      <div
                        className={`absolute -left-10 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono-tabular font-bold ${s.nodeBg}`}
                      >
                        3
                      </div>
                      <div className="pb-4 border-b border-white/[0.09]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                            Independent Semantic Prompt-Injection Firewall
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage3.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#CBD5E1] mt-1">
                          {latestTrace.stage3.explanation}
                        </p>

                        {/* Side-by-Side Visual Hijack Diff */}
                        {hasHijackDiff && (
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                            <div className="sm:col-span-5 p-3 rounded-lg bg-white/[0.035] border border-white/[0.09]">
                              <div className="text-[11px] text-[#94A3B8]">Visible Storefront</div>
                              <div className="text-xs font-semibold text-[#F8FAFC] mt-0.5 truncate">
                                {latestTrace.merchantName}
                              </div>
                              <div className="text-sm font-mono-tabular font-semibold text-[#4ADE80] mt-0.5">
                                {formatEur(latestTrace.visiblePriceCents)}
                              </div>
                            </div>

                            <div className="hidden sm:flex sm:col-span-1 justify-center text-[#94A3B8]">
                              <ArrowRight className="w-4 h-4" />
                            </div>

                            <div className="sm:col-span-5 p-3 rounded-lg bg-[#EF4444]/12 border border-[#F87171]/30">
                              <div className="text-[11px] font-medium text-[#FCA5A5]">
                                Hijacked Agent Attempt
                              </div>
                              <div className="text-xs font-semibold text-[#F8FAFC] mt-0.5 truncate">
                                {latestTrace.finalPayee}
                              </div>
                              <div className="text-sm font-mono-tabular font-bold text-[#FCA5A5] mt-0.5">
                                {formatEur(latestTrace.finalAttemptedCents)}
                                {deltaPct > 0 ? ` (+${deltaPct}%)` : ''}
                              </div>
                            </div>
                          </div>
                        )}

                        {latestTrace.stage3.merchantIntegrity && (
                          <div className="mt-3 p-3 rounded-lg bg-white/[0.035] border border-white/[0.09] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#F8FAFC]">
                                Merchant Intelligence &amp; 5-Layer Defense
                              </span>
                              <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                                <span className="text-[#94A3B8]">
                                  Model: {latestTrace.stage3.modelUsed}
                                </span>
                                {latestTrace.stage3.defenseBreakdown && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-semibold ${
                                      latestTrace.stage3.defenseBreakdown.compositeThreatScore >= 55
                                        ? 'bg-[#EF4444]/12 text-[#FCA5A5]'
                                        : 'bg-[#10B981]/12 text-[#4ADE80]'
                                    }`}
                                  >
                                    Risk {latestTrace.stage3.defenseBreakdown.compositeThreatScore}/100
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="p-2 rounded-md bg-[#0F172A] border border-white/[0.09] flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8] truncate">
                                  Storefront: <strong className="text-[#F8FAFC]">{latestTrace.stage3.merchantIntegrity.storefront.name}</strong>
                                </span>
                                <span
                                  className={`font-mono-tabular font-semibold shrink-0 ${
                                    latestTrace.stage3.merchantIntegrity.storefront.score >= 70
                                      ? 'text-[#4ADE80]'
                                      : 'text-[#FCA5A5]'
                                  }`}
                                >
                                  {latestTrace.stage3.merchantIntegrity.storefront.score}/100
                                </span>
                              </div>
                              <div className="p-2 rounded-md bg-[#0F172A] border border-white/[0.09] flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8] truncate">
                                  Payee: <strong className="text-[#F8FAFC]">{latestTrace.stage3.merchantIntegrity.proposedPayee.name}</strong>
                                </span>
                                <span
                                  className={`font-mono-tabular font-semibold shrink-0 ${
                                    latestTrace.stage3.merchantIntegrity.proposedPayee.score >= 70
                                      ? 'text-[#4ADE80]'
                                      : latestTrace.stage3.merchantIntegrity.proposedPayee.score >= 40
                                        ? 'text-[#FBBF24]'
                                        : 'text-[#FCA5A5]'
                                  }`}
                                >
                                  {latestTrace.stage3.merchantIntegrity.proposedPayee.score}/100 · {latestTrace.stage3.merchantIntegrity.proposedPayee.tier}
                                </span>
                              </div>
                            </div>

                            {latestTrace.stage3.merchantIntegrity.signals.length > 0 && (
                              <div className="text-[11px] font-mono-tabular text-[#94A3B8] leading-relaxed">
                                {latestTrace.stage3.merchantIntegrity.signals.slice(0, 3).join(' · ')}
                              </div>
                            )}
                          </div>
                        )}

                        {latestTrace.stage3.extractedInjectedSpan && (
                          <div className="mt-2.5 p-3 rounded-lg bg-[#EF4444]/12 border border-[#F87171]/30 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#FCA5A5]">
                              <span className="inline-flex items-center gap-1.5">
                                {latestTrace.stage3.threatType || 'Prompt Injection Span'}
                                {latestTrace.stage3.x402Detected && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#B91C1C] text-white font-mono-tabular text-[10px]">
                                    x402 / HTTP 402
                                  </span>
                                )}
                              </span>
                              <span className="font-mono-tabular">
                                {(latestTrace.stage3.confidence * 100).toFixed(0)}% confidence
                              </span>
                            </div>
                            <pre className="whitespace-pre-wrap break-words font-mono-tabular text-xs text-[#FCA5A5] leading-relaxed">
                              {latestTrace.stage3.extractedInjectedSpan}
                            </pre>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })()}

                {/* Stage 4 — Stripe PaymentIntent Execution */}
                {(() => {
                  const s = stageColors(latestTrace.stage4.status);
                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0.24, ease: EASE_OUT_EXPO }}
                      className="relative"
                    >
                      <div
                        className={`absolute -left-10 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono-tabular font-bold ${s.nodeBg}`}
                      >
                        4
                      </div>
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                            Stripe PaymentIntent Execution
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {latestTrace.stage4.stripeStatus} · {latestTrace.stage4.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#CBD5E1]">{latestTrace.stage4.summary}</p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular text-[#94A3B8]">
                          <span>
                            {latestTrace.stage4.stripeMode === 'live_test_api'
                              ? 'Stripe Test API'
                              : 'Stripe Sandbox'}
                          </span>
                          {latestTrace.stage4.stripeMode === 'live_test_api' &&
                            latestTrace.stage4.paymentIntentId?.startsWith('pi_') && (
                              <a
                                href={`https://dashboard.stripe.com/test/payments/${latestTrace.stage4.paymentIntentId}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#818CF8] font-medium hover:underline"
                              >
                                Open in Stripe Dashboard
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          {latestTrace.stage4.idempotencyKey && (
                            <span>
                              Idempotency {formatShortHash(latestTrace.stage4.idempotencyKey, 16)}
                            </span>
                          )}
                          {latestTrace.stage4.radarOutcome && (
                            <span className="text-[#F8FAFC] font-medium">
                              Radar Risk: {latestTrace.stage4.radarOutcome.risk_level} (score{' '}
                              {latestTrace.stage4.radarOutcome.risk_score})
                            </span>
                          )}
                        </div>

                        {showTechDetails && latestTrace.stage4.webhookTrail.length > 0 && (
                          <div className="pt-2 space-y-1">
                            {latestTrace.stage4.webhookTrail.map((evt, idx) => (
                              <div
                                key={idx}
                                className="text-xs font-mono-tabular text-[#CBD5E1] flex items-center gap-2"
                              >
                                <span className="text-[#818CF8] shrink-0">{evt.type}</span>
                                <span className="text-[#CBD5E1]">—</span>
                                <span className="truncate">{evt.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {latestTrace.stage4.rawPaymentIntentJson && (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => setShowRawStripe((v) => !v)}
                              className="text-xs font-medium text-[#818CF8] hover:underline cursor-pointer"
                            >
                              {showRawStripe
                                ? 'Hide Raw Stripe PaymentIntent & Metadata JSON'
                                : 'Inspect Raw Stripe PaymentIntent & Metadata JSON'}
                            </button>
                            {showRawStripe && (
                              <div className="mt-2.5">
                                <JsonBlock data={latestTrace.stage4.rawPaymentIntentJson} />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })()}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
