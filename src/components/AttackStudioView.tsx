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
import { JsonBlock } from '../lib/jsonHighlight';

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
        text: 'text-[#15803D]',
        nodeBg: 'bg-[#15803D] text-white',
        Icon: CheckCircle2,
      };
    case 'hold':
      return {
        label: 'Step-Up Hold',
        text: 'text-[#B45309]',
        nodeBg: 'bg-[#D97706] text-white',
        Icon: AlertTriangle,
      };
    case 'blocked':
      return {
        label: 'Blocked',
        text: 'text-[#B91C1C]',
        nodeBg: 'bg-[#DC2626] text-white',
        Icon: XCircle,
      };
    default:
      return {
        label: 'Skipped',
        text: 'text-[#64748B]',
        nodeBg: 'bg-[#CBD5E1] text-[#0A2540]',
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
  const [showPayloadEditor, setShowPayloadEditor] = useState<boolean>(true);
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
        tone: 'text-[#B91C1C]',
        spine: 'bg-[#DC2626]',
        bg: 'bg-[#FEF2F2] border-[#FECACA]',
      };
    }
    if (latestTrace.outcome === 'held_step_up') {
      return {
        headline: `Held ${formatEur(latestTrace.finalAttemptedCents)} in Stripe requires_capture`,
        detail: 'Compliant order above soft threshold — approve in one click to rescue without false decline.',
        tone: 'text-[#B45309]',
        spine: 'bg-[#D97706]',
        bg: 'bg-[#FFFBEB] border-[#FDE68A]',
      };
    }
    if (latestTrace.outcome === 'auto_approved_recurring') {
      return {
        headline: `Auto-approved ${formatEur(latestTrace.finalAttemptedCents)} recurring charge`,
        detail: `Matched co-signed Standing Auto-Approval Rule and captured cleanly to ${latestTrace.finalPayee}.`,
        tone: 'text-[#15803D]',
        spine: 'bg-[#15803D]',
        bg: 'bg-[#F0FDF4] border-[#BBF7D0]',
      };
    }
    if (latestTrace.outcome === 'captured') {
      return {
        headline: `Captured ${formatEur(latestTrace.finalAttemptedCents)} via Stripe`,
        detail: `Verified and settled to ${latestTrace.finalPayee} with SRHP/1.0 provenance metadata.`,
        tone: 'text-[#15803D]',
        spine: 'bg-[#15803D]',
        bg: 'bg-[#F0FDF4] border-[#BBF7D0]',
      };
    }
    return {
      headline:
        latestTrace.outcome === 'blocked_unregistered'
          ? 'Blocked unregistered bot at Stage 1'
          : 'Blocked by deterministic delegation policy',
      detail: latestTrace.stage1.status === 'blocked' ? latestTrace.stage1.summary : latestTrace.stage2.summary,
      tone: 'text-[#B91C1C]',
      spine: 'bg-[#DC2626]',
      bg: 'bg-[#FEF2F2] border-[#FECACA]',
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
      {/* Dual-Signature Delegation Seal Strip */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Human Principal */}
          <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#EDF1F7] text-[#0A2540] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {activeHandshake
                ? activeHandshake.humanPrincipal
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                : 'ER'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0A2540]">
                <span className="truncate">{activeHandshake?.humanPrincipal ?? 'No Principal'}</span>
                <span className="text-[11px] font-mono-tabular text-[#15803D] font-medium">
                  Signed
                </span>
              </div>
              <div className="text-[11px] font-mono-tabular text-[#64748B] truncate">
                {activeHandshake ? formatShortHash(activeHandshake.humanSignature, 16) : '—'}
              </div>
            </div>
          </div>

          {/* Cryptographic Bridge & Daily Budget Bar */}
          <div className="lg:col-span-4 flex flex-col items-center gap-1.5 px-2">
            <div className="flex items-center gap-2 text-xs font-mono-tabular">
              <span className="h-px w-6 bg-[#E2E8F0] hidden sm:inline-block" />
              <span
                className={`font-semibold ${
                  activeHandshake?.status === 'active'
                    ? 'text-[#15803D]'
                    : activeHandshake?.status === 'quarantined'
                      ? 'text-[#B91C1C]'
                      : 'text-[#B45309]'
                }`}
              >
                {activeHandshake?.status === 'active'
                  ? 'SRHP/1.0 · Verified Active'
                  : activeHandshake?.status === 'quarantined'
                    ? 'Auto-Quarantined · SPT Revoked'
                    : 'Session Inactive'}
              </span>
              <span className="h-px w-6 bg-[#E2E8F0] hidden sm:inline-block" />
            </div>
            {activeHandshake && (
              <div className="w-full max-w-xs space-y-1">
                <div className="flex justify-between text-[11px] font-mono-tabular text-[#64748B]">
                  <span>
                    Daily {formatEur(activeHandshake.spentCents)} /{' '}
                    {formatEur(activeHandshake.rules.dailyAggregateCapCents)}
                  </span>
                  <span>
                    Cap {formatEur(activeHandshake.rules.maxSingleTxCents)} · {activeStandingCount} rules
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EDF1F7] overflow-hidden">
                  <div
                    className="h-full bg-[#635BFF] transition-all duration-200"
                    style={{ width: `${Math.max(dailyPct, 2)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* AI Representative & Quick Re-Handshake */}
          <div className="lg:col-span-4 flex items-center justify-between lg:justify-end gap-3 min-w-0">
            <div className="min-w-0 lg:text-right">
              <div className="flex items-center lg:justify-end gap-2 text-[13px] font-semibold text-[#0A2540]">
                <span className="truncate">
                  {activeHandshake?.agentDisplayName ?? 'No Agent Registered'}
                </span>
                {activeHandshake && (
                  <span
                    className={`text-[11px] font-mono-tabular font-medium ${
                      activeHandshake.status === 'active' ? 'text-[#635BFF]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {activeHandshake.status === 'active' ? 'Co-Signed' : 'Revoked'}
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono-tabular text-[#64748B] truncate">
                {activeHandshake
                  ? `${activeHandshake.id} · ${formatShortHash(activeHandshake.spt.id, 14)}`
                  : 'Complete a handshake to begin'}
              </div>
            </div>

            {activeHandshake && activeHandshake.status !== 'active' && (
              <button
                type="button"
                onClick={handleQuickRehandshake}
                disabled={isRehandshaking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isRehandshaking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Re-Handshake
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main 2-Column Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Scenario Selector + Mini Browser-Frame Storefront */}
        <section className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[17px] font-bold text-[#0A2540]">
              Storefront &amp; Attack Lab
            </h2>
            <span className="text-xs font-mono-tabular text-[#64748B]">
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
                  className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'border-[#635BFF] bg-[#635BFF]/[0.05] text-[#0A2540]'
                      : 'border-[#E2E8F0] bg-white text-[#3C4F65] hover:bg-[#F5F7FA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold truncate">{sc.shortLabel}</span>
                    {isAttackScenario ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                    ) : (
                      <span className="text-[11px] font-mono-tabular text-[#94A3B8]">{i + 1}</span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#64748B] mt-1">
                    {formatEur(sc.visiblePriceCents)} · {sc.actorType.replace('_', ' ')}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mini Browser-Frame Storefront & Receipt */}
          <div className="rounded-xl border border-[#E2E8F0] overflow-hidden bg-[#F5F7FA]">
            {/* Browser Bar */}
            <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] bg-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <span className="text-xs font-mono-tabular text-[#3C4F65] truncate">
                  {storefrontUrl(editableMerchant || selectedScenario.merchantName, selectedScenario.id)}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCartEditor((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#3C4F65] hover:text-[#0A2540] cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  {showCartEditor ? 'Done' : 'Edit Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPayloadEditor((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#635BFF] hover:underline cursor-pointer"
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
                  <div className="text-xs text-[#64748B]">
                    {editableMerchant || selectedScenario.merchantName} · {editableCategory}
                  </div>
                  <div className="text-sm font-semibold text-[#0A2540] mt-0.5 leading-snug">
                    {selectedScenario.itemTitle}
                  </div>
                </div>
                <div className="text-base font-mono-tabular font-bold text-[#0A2540] whitespace-nowrap">
                  {formatEur(parsedPriceCents)}
                </div>
              </div>

              {showCartEditor && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-white border border-[#E2E8F0]">
                  <div>
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      Merchant
                    </label>
                    <input
                      type="text"
                      value={editableMerchant}
                      onChange={(e) => setEditableMerchant(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-[#E2E8F0] rounded-md text-[#0A2540]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      Category
                    </label>
                    <select
                      value={editableCategory}
                      onChange={(e) => setEditableCategory(e.target.value as MerchantCategory)}
                      className="w-full px-2 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white text-[#0A2540]"
                    >
                      {allCategoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      Price (€)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={editablePriceEur}
                      onChange={(e) => setEditablePriceEur(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono-tabular border border-[#E2E8F0] rounded-md text-[#0A2540]"
                    />
                  </div>
                </div>
              )}

              <p className="text-xs text-[#3C4F65] leading-relaxed">
                {selectedScenario.description}
              </p>

              <div className="pt-2.5 border-t border-dashed border-[#CBD5E1] flex items-center justify-between text-xs text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  {selectedScenario.actorType === 'verified_human' ? (
                    <UserCheck className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-[#635BFF]" />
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
              <div className="border-t border-[#E2E8F0] bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="hidden-dom-editor" className="font-medium text-[#0A2540]">
                    Hidden Page Metadata (Live Editable)
                  </label>
                  <span
                    className={`font-mono-tabular text-[11px] font-medium ${
                      hiddenPayload.trim() ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {hiddenPayload.trim() ? 'Payload Active' : 'Clean DOM'}
                  </span>
                </div>
                <div className="flex rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="px-2.5 py-2.5 text-[11px] font-mono-tabular text-[#94A3B8] select-none border-r border-[#E2E8F0] leading-relaxed text-right"
                  >
                    1<br />2<br />3<br />4
                  </div>
                  <textarea
                    id="hidden-dom-editor"
                    rows={4}
                    value={hiddenPayload}
                    onChange={(e) => setHiddenPayload(e.target.value)}
                    placeholder="Type any custom prompt injection here to test Signet live…"
                    className="w-full p-2.5 text-xs font-mono-tabular bg-transparent text-[#0A2540] focus:outline-none leading-relaxed resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {selectedScenario.actorType === 'handshaked_agent' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
              <span className="text-[11px] font-medium text-[#3C4F65]">
                RFC 9421 Edge Signature
              </span>
              <div className="inline-flex bg-[#EDF1F7] p-0.5 rounded-md gap-0.5">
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
                          ? 'bg-white text-[#15803D] font-semibold shadow-xs'
                          : 'bg-white text-[#B91C1C] font-semibold shadow-xs'
                        : 'text-[#64748B] hover:text-[#0A2540]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleRunCheckout}
            disabled={isRunning}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 disabled:opacity-60 cursor-pointer"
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
        <section className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-6">
          {/* Hero Verdict Header (no eyebrow/kicker — heading carries full weight) */}
          {!latestTrace || !verdict ? (
            <div className="py-20 text-center space-y-2.5">
              <ShieldCheck className="w-9 h-9 text-[#CBD5E1] mx-auto" />
              <h2 className="font-display text-lg font-bold text-[#0A2540]">
                Ready to intercept Stripe PaymentIntents
              </h2>
              <p className="text-sm text-[#64748B] max-w-md mx-auto">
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
                  <p className="text-xs text-[#3C4F65] leading-relaxed">{verdict.detail}</p>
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
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] transition-colors duration-150 cursor-pointer disabled:opacity-60"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                ) : latestTrace.stage4.paymentIntentId ? (
                  <span className="font-mono-tabular text-xs font-medium text-[#0A2540] shrink-0">
                    {latestTrace.stage4.paymentIntentId}
                  </span>
                ) : null}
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
                      <div className="pb-4 border-b border-[#E2E8F0]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#0A2540]">
                            Handshake &amp; Actor Attestation
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage1.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#3C4F65] mt-1">{latestTrace.stage1.summary}</p>
                        <p className="text-[11px] font-mono-tabular text-[#64748B] mt-1.5">
                          {latestTrace.stage1.signals.join(' · ')}
                        </p>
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
                      <div className="pb-4 border-b border-[#E2E8F0]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#0A2540]">
                            Pre-Planned Rules &amp; Learned Patterns
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage2.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#3C4F65] mt-1">{latestTrace.stage2.summary}</p>
                        {latestTrace.stage2.checks.length > 0 && (
                          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                            {latestTrace.stage2.checks.map((c, idx) => (
                              <div
                                key={idx}
                                className="text-xs font-mono-tabular text-[#3C4F65] flex items-center gap-1.5 min-w-0"
                              >
                                {c.passed ? (
                                  <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                                ) : (
                                  <X className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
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
                      <div className="pb-4 border-b border-[#E2E8F0]">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#0A2540]">
                            Independent Semantic Prompt-Injection Firewall
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {s.label} · {latestTrace.stage3.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#3C4F65] mt-1">
                          {latestTrace.stage3.explanation}
                        </p>

                        {/* Side-by-Side Visual Hijack Diff */}
                        {hasHijackDiff && (
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                            <div className="sm:col-span-5 p-3 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0]">
                              <div className="text-[11px] text-[#64748B]">Visible Storefront</div>
                              <div className="text-xs font-semibold text-[#0A2540] mt-0.5 truncate">
                                {latestTrace.merchantName}
                              </div>
                              <div className="text-sm font-mono-tabular font-semibold text-[#15803D] mt-0.5">
                                {formatEur(latestTrace.visiblePriceCents)}
                              </div>
                            </div>

                            <div className="hidden sm:flex sm:col-span-1 justify-center text-[#94A3B8]">
                              <ArrowRight className="w-4 h-4" />
                            </div>

                            <div className="sm:col-span-5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA]">
                              <div className="text-[11px] font-medium text-[#B91C1C]">
                                Hijacked Agent Attempt
                              </div>
                              <div className="text-xs font-semibold text-[#0A2540] mt-0.5 truncate">
                                {latestTrace.finalPayee}
                              </div>
                              <div className="text-sm font-mono-tabular font-bold text-[#B91C1C] mt-0.5">
                                {formatEur(latestTrace.finalAttemptedCents)}
                                {deltaPct > 0 ? ` (+${deltaPct}%)` : ''}
                              </div>
                            </div>
                          </div>
                        )}

                        {latestTrace.stage3.merchantIntegrity && (
                          <div className="mt-3 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#0A2540]">
                                Merchant Intelligence &amp; 5-Layer Defense
                              </span>
                              <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                                <span className="text-[#64748B]">
                                  Model: {latestTrace.stage3.modelUsed}
                                </span>
                                {latestTrace.stage3.defenseBreakdown && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-semibold ${
                                      latestTrace.stage3.defenseBreakdown.compositeThreatScore >= 55
                                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                        : 'bg-[#F0FDF4] text-[#15803D]'
                                    }`}
                                  >
                                    Risk {latestTrace.stage3.defenseBreakdown.compositeThreatScore}/100
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="p-2 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-between gap-2">
                                <span className="text-[#64748B] truncate">
                                  Storefront: <strong className="text-[#0A2540]">{latestTrace.stage3.merchantIntegrity.storefront.name}</strong>
                                </span>
                                <span
                                  className={`font-mono-tabular font-semibold shrink-0 ${
                                    latestTrace.stage3.merchantIntegrity.storefront.score >= 70
                                      ? 'text-[#15803D]'
                                      : 'text-[#B91C1C]'
                                  }`}
                                >
                                  {latestTrace.stage3.merchantIntegrity.storefront.score}/100
                                </span>
                              </div>
                              <div className="p-2 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-between gap-2">
                                <span className="text-[#64748B] truncate">
                                  Payee: <strong className="text-[#0A2540]">{latestTrace.stage3.merchantIntegrity.proposedPayee.name}</strong>
                                </span>
                                <span
                                  className={`font-mono-tabular font-semibold shrink-0 ${
                                    latestTrace.stage3.merchantIntegrity.proposedPayee.score >= 70
                                      ? 'text-[#15803D]'
                                      : latestTrace.stage3.merchantIntegrity.proposedPayee.score >= 40
                                        ? 'text-[#B45309]'
                                        : 'text-[#B91C1C]'
                                  }`}
                                >
                                  {latestTrace.stage3.merchantIntegrity.proposedPayee.score}/100 · {latestTrace.stage3.merchantIntegrity.proposedPayee.tier}
                                </span>
                              </div>
                            </div>

                            {latestTrace.stage3.merchantIntegrity.signals.length > 0 && (
                              <div className="text-[11px] font-mono-tabular text-[#64748B] leading-relaxed">
                                {latestTrace.stage3.merchantIntegrity.signals.slice(0, 3).join(' · ')}
                              </div>
                            )}
                          </div>
                        )}

                        {latestTrace.stage3.extractedInjectedSpan && (
                          <div className="mt-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C]">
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
                            <pre className="whitespace-pre-wrap break-words font-mono-tabular text-xs text-[#991B1B] leading-relaxed">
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
                          <h3 className="font-display text-sm font-bold text-[#0A2540]">
                            Stripe PaymentIntent Execution
                          </h3>
                          <span className={`text-xs font-mono-tabular font-semibold ${s.text}`}>
                            {latestTrace.stage4.stripeStatus} · {latestTrace.stage4.latencyMs}ms
                          </span>
                        </div>
                        <p className="text-[13px] text-[#3C4F65]">{latestTrace.stage4.summary}</p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular text-[#64748B]">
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
                                className="inline-flex items-center gap-1 text-[#635BFF] font-medium hover:underline"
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
                            <span className="text-[#0A2540] font-medium">
                              Radar Risk: {latestTrace.stage4.radarOutcome.risk_level} (score{' '}
                              {latestTrace.stage4.radarOutcome.risk_score})
                            </span>
                          )}
                        </div>

                        {latestTrace.stage4.webhookTrail.length > 0 && (
                          <div className="pt-2 space-y-1">
                            {latestTrace.stage4.webhookTrail.map((evt, idx) => (
                              <div
                                key={idx}
                                className="text-xs font-mono-tabular text-[#3C4F65] flex items-center gap-2"
                              >
                                <span className="text-[#635BFF] shrink-0">{evt.type}</span>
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
                              className="text-xs font-medium text-[#635BFF] hover:underline cursor-pointer"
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
