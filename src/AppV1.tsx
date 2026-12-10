import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  FileText,
  Home,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { StudioState } from '@shared/types';
import { api } from './lib/api';
import {
  clearPersistedApprovedList,
  loadPersistedApprovedList,
} from './lib/approvedListStorage';
import { HomeShowcaseView } from './components/HomeShowcaseView';
import { HandshakeView } from './components/HandshakeView';
import { AttackStudioView } from './components/AttackStudioView';
import { LearnedPatternsView } from './components/LearnedPatternsView';
import { LedgerAuditView } from './components/LedgerAuditView';
import { SignetLogo } from './components/SignetLogo';

type NavView = 'home' | 'handshake' | 'attack' | 'patterns' | 'ledger';

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home Demo', title: 'Signet', Icon: Home },
  { id: 'attack', label: 'Attack Lab', title: 'Attack & Checkout Lab', Icon: ShieldAlert },
  { id: 'handshake', label: 'Spending Rules', title: 'Spending Rules & Handshake', Icon: KeyRound },
  { id: 'patterns', label: 'Auto-Pay Bills', title: 'Auto-Pay Recurring Bills', Icon: Sparkles },
  { id: 'ledger', label: 'History & Radar', title: 'Payment History & Stripe Radar', Icon: FileText },
];

export default function AppV1({ onSwitchToV2 }: { onSwitchToV2?: () => void }) {
  const [state, setState] = useState<StudioState | null>(null);
  const [activeView, setActiveView] = useState<NavView>('home');
  const [isResetting, setIsResetting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getState()
      .then(async (snap) => {
        if (cancelled) return;
        const saved = loadPersistedApprovedList();
        const hs =
          snap.handshakes.find((h) => h.id === snap.activeHandshakeId) ?? snap.handshakes[0];
        if (!saved || !hs) {
          setState(snap);
          return;
        }

        // Rehydrate saved custom Approved List (limits, categories, approved stores) across refreshes
        let latestState = snap;
        const rulesDiffer =
          saved.rules.maxSingleTxCents !== hs.rules.maxSingleTxCents ||
          saved.rules.stepUpThresholdCents !== hs.rules.stepUpThresholdCents ||
          saved.rules.dailyAggregateCapCents !== hs.rules.dailyAggregateCapCents ||
          saved.rules.allowedCategories.join('|') !== hs.rules.allowedCategories.join('|');

        try {
          if (rulesDiffer) {
            const refreshed = await api.createHandshake({
              humanPrincipal: hs.humanPrincipal,
              agentDisplayName: hs.agentDisplayName,
              agentId: hs.agentId,
              rules: {
                ...hs.rules,
                maxSingleTxCents: saved.rules.maxSingleTxCents,
                stepUpThresholdCents: saved.rules.stepUpThresholdCents,
                dailyAggregateCapCents: saved.rules.dailyAggregateCapCents,
                allowedCategories: saved.rules.allowedCategories,
              },
              carryForwardStandingRulesFromId: hs.id,
            });
            latestState = refreshed.state;
          }

          const currentHs =
            latestState.handshakes.find((h) => h.id === latestState.activeHandshakeId) ??
            latestState.handshakes[0];
          const activeNames = new Set(
            (currentHs?.standingRules ?? [])
              .filter((r) => r.status === 'active')
              .map((r) => r.merchantName.toLowerCase())
          );

          for (const store of saved.approvedStores) {
            if (!activeNames.has(store.merchantName.toLowerCase())) {
              const res = await api.addStandingRule({
                merchantName: store.merchantName,
                merchantCategory: store.merchantCategory,
                maxApprovedAmountCents: store.maxApprovedAmountCents,
              });
              latestState = res.state;
            }
          }
        } catch {
          // Non-fatal: fall back to server snapshot if rehydration fails
        }

        if (!cancelled) setState(latestState);
      })
      .catch((err) => {
        if (!cancelled) setLoadError((err as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleReset = async () => {
    setIsResetting(true);
    try {
      clearPersistedApprovedList();
      const res = await api.resetDemo();
      setState(res.state);
    } finally {
      setIsResetting(false);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];
  const activeHandshake =
    state?.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state?.handshakes[0] ?? null;

  // Full-screen, zero-clutter Front Door when on Home Demo
  if (activeView === 'home') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F6F9FC] bg-signet-grid text-[#09192B]">
        <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] sticky top-0 z-30">
          <div className="max-w-[1220px] h-full mx-auto px-6 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setActiveView('home')}
              className="flex items-center gap-2.5 cursor-pointer group"
            >
              <SignetLogo size={34} className="shrink-0 transition-transform duration-150 group-hover:scale-[1.03]" />
              <div className="text-left">
                <div className="font-display text-[17px] font-extrabold tracking-tight text-[#09192B] leading-none">
                  Signet
                </div>
                <div className="text-[10px] font-medium tracking-wide text-[#0F766E] mt-0.5 leading-none">
                  Trust, sealed before spend.
                </div>
              </div>
            </button>

            <div className="flex items-center gap-3 sm:gap-4">
              <div className="hidden md:flex items-center gap-2.5 text-xs font-mono-tabular text-[#64748B]">
                <span>
                  Stripe{' '}
                  <strong className="text-[#09192B] font-semibold">
                    {state?.stripeMode === 'live_test_api' ? 'Test API' : 'Sandbox'}
                  </strong>
                </span>
                <span className="text-[#CBD5E1]">·</span>
                <span>
                  AI{' '}
                  <strong className="text-[#09192B] font-semibold">
                    {state?.geminiMode === 'live_gemini'
                      ? 'Gemini Live'
                      : state?.geminiMode === 'openrouter_free'
                        ? 'OpenRouter'
                        : '5-Layer Local'}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('attack')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#E2E8F0] bg-white hover:border-[#0D9488] hover:bg-[#F0FDFA] text-[#09192B] transition-colors cursor-pointer"
              >
                Technical Studio
                <ArrowRight className="w-3.5 h-3.5 text-[#0F766E]" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1220px] mx-auto px-6 py-8 lg:py-10">
          {loadError ? (
            <div className="bg-white border border-[#FECACA] rounded-xl p-6 text-sm text-[#B91C1C]">
              Unable to reach Signet API ({loadError}). Ensure the Express server is running on port 3000.
            </div>
          ) : !state ? (
            <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
              Loading Signet…
            </div>
          ) : (
            <HomeShowcaseView
              state={state}
              onStateChange={setState}
              onNavigate={(view) => setActiveView(view)}
            />
          )}
        </main>
      </div>
    );
  }

  // Full Technical Studio Shell (Obsidian Seal Navigation Rail)
  return (
    <div className="min-h-screen flex bg-[#F6F9FC] text-[#09192B]">
      <aside className="w-[248px] shrink-0 bg-[#09192B] text-[#F0F6FA] flex flex-col justify-between select-none">
        <div>
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="w-full h-16 px-5 flex items-center gap-3 border-b border-white/10 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <SignetLogo size={32} className="shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-[15px] font-bold tracking-tight text-white leading-none">
                Signet
              </div>
              <div className="text-[10.5px] text-[#5EEAD4] mt-1 leading-none truncate">
                Trust, sealed before spend.
              </div>
            </div>
          </button>

          <nav className="p-3 space-y-1 mt-1" aria-label="Primary">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                    active ? 'text-white' : 'text-[#8FA8BE] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="signet-active-nav"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-lg bg-[#0D9488]/20 border border-[#5EEAD4]/25"
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 relative z-10 ${
                      active ? 'text-[#5EEAD4]' : 'text-[#7B93AF]'
                    }`}
                  />
                  <span className="truncate relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>

          {activeHandshake && (
            <div className="mx-3 mt-4 p-3.5 rounded-lg bg-white/[0.05] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#93A7BE]">Active Delegation</span>
                <span
                  className={`font-mono-tabular font-medium ${
                    activeHandshake.status === 'active'
                      ? 'text-[#4ADE80]'
                      : activeHandshake.status === 'quarantined'
                        ? 'text-[#F87171]'
                        : 'text-[#FBBF24]'
                  }`}
                >
                  {activeHandshake.status === 'active'
                    ? 'Verified'
                    : activeHandshake.status === 'quarantined'
                      ? 'Quarantined'
                      : activeHandshake.status}
                </span>
              </div>
              <div className="text-xs font-medium text-white truncate">
                {activeHandshake.agentDisplayName}
              </div>
              <div className="text-[11px] font-mono-tabular text-[#93A7BE] truncate">
                {activeHandshake.id} · {activeHandshake.spt.id.slice(0, 14)}…
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-[11px] text-[#8FA8BE] space-y-0.5">
            <div className="font-semibold text-[#F0F6FA]">Signet Control Plane</div>
            <div className="text-[#5EEAD4]">Trust, sealed before spend.</div>
            {state?.stripeCustomerId && (
              <div className="font-mono-tabular text-[#7B93AF] truncate pt-0.5">
                {state.stripeCustomerId}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleReset}
            disabled={isResetting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[#E2E8F0] transition-colors duration-150 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
            Reset Demo State
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-7 flex items-center justify-between gap-4 shrink-0">
          <h1 className="font-display text-[17px] font-bold text-[#09192B] truncate">
            {currentNav.title}
          </h1>

          <div className="hidden md:flex items-center gap-3 text-xs font-mono-tabular text-[#64748B] whitespace-nowrap shrink-0">
            <span>
              Stripe{' '}
              <strong className="text-[#09192B] font-semibold">
                {state?.stripeMode === 'live_test_api' ? 'Test API' : 'Sandbox'}
              </strong>
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span>
              Defense{' '}
              <strong className="text-[#09192B] font-semibold">
                {state?.geminiMode === 'openrouter_free'
                  ? 'OpenRouter Free'
                  : state?.geminiMode === 'live_gemini'
                    ? 'Gemini Live'
                    : '5-Layer Local'}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView(activeView === 'attack' ? 'handshake' : 'attack')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeView === 'attack' ? 'New Handshake' : 'Open Attack Studio'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div className="bg-white border border-[#FECACA] rounded-xl p-6 text-sm text-[#B91C1C]">
              Unable to reach Signet API ({loadError}). Ensure the Express server is running on port 3000.
            </div>
          ) : !state ? (
            <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
              Hydrating Signet Studio…
            </div>
          ) : (
            <>
              {activeView === 'attack' && (
                <AttackStudioView
                  state={state}
                  onStateChange={setState}
                  onNavigateHandshake={() => setActiveView('handshake')}
                />
              )}
              {activeView === 'handshake' && (
                <HandshakeView
                  state={state}
                  onStateChange={setState}
                  onNavigateAttackStudio={() => setActiveView('attack')}
                />
              )}
              {activeView === 'patterns' && (
                <LearnedPatternsView state={state} onStateChange={setState} />
              )}
              {activeView === 'ledger' && (
                <LedgerAuditView state={state} onStateChange={setState} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
