import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileText,
  Home,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { StudioState } from '@shared/types';
import { api } from '../lib/api';
import { HomeShowcaseView } from './HomeShowcaseV2';
import { HandshakeView } from './HandshakeV2';
import { AttackStudioView } from './AttackStudioV2';
import { LearnedPatternsView } from './LearnedPatternsV2';
import { LedgerAuditView } from './LedgerAuditV2';

type NavView = 'home' | 'handshake' | 'attack' | 'patterns' | 'ledger';

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'home',
    label: 'Home',
    title: 'Signet',
    subtitle: 'Interactive agent payment demo & pitch flow',
    Icon: Home,
  },
  {
    id: 'attack',
    label: 'Attack Lab',
    title: 'Attack & Checkout Lab',
    subtitle: '7 live checkout scenarios, RFC 9421 signatures, and 5-layer prompt defense',
    Icon: ShieldAlert,
  },
  {
    id: 'handshake',
    label: 'Spending Rules',
    title: 'Spending Rules & Mutual Handshake',
    subtitle: 'Co-sign SRHP/1.0 spending caps and mint scoped Stripe ACP tokens',
    Icon: KeyRound,
  },
  {
    id: 'patterns',
    label: 'Auto-Pay Bills',
    title: 'Auto-Pay Recurring Bills',
    subtitle: 'Learn repeating Stripe charges and co-sign +10% fast-lane rules',
    Icon: Sparkles,
  },
  {
    id: 'ledger',
    label: 'History & Radar',
    title: 'Payment History & Stripe Radar',
    subtitle: 'Transaction ledger, Radar DSL rules, dispute bundles, and live webhooks',
    Icon: FileText,
  },
];

export default function AppV2({ onSwitchToV1 }: { onSwitchToV1?: () => void }) {
  const [state, setState] = useState<StudioState | null>(null);
  const [activeView, setActiveView] = useState<NavView>('home');
  const [isResetting, setIsResetting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getState()
      .then((snap) => setState(snap))
      .catch((err) => setLoadError((err as Error).message));
  }, []);

  const handleReset = async () => {
    setIsResetting(true);
    try {
      const res = await api.resetDemo();
      setState(res.state);
    } finally {
      setIsResetting(false);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];
  const activeHandshake =
    state?.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state?.handshakes[0] ?? null;

  return (
    <div className="v2-dark min-h-screen flex flex-col text-[#F8FAFC] relative">
      {/* Subtle architectural dot-grid backdrop at top of page */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[440px] v2-dot-grid z-0"
        aria-hidden="true"
      />

      {/* Unified Obsidian Frosted-Glass Top Bar */}
      <header className="sticky top-0 z-40 bg-[#080D1A]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0 group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#635BFF] to-[#38BDF8] flex items-center justify-center text-white shadow-[0_6px_18px_-4px_rgba(99,91,255,0.7)] group-hover:scale-[1.03] transition-transform">
              <ShieldCheck className="w-4 h-4 stroke-[2.3]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-display text-[16px] font-extrabold tracking-tight text-white">
                Signet
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-[#635BFF]/20 text-[#A5B4FC] font-mono-tabular text-[10px] font-bold">
                v2
              </span>
            </div>
          </button>

          {/* Center Pill Navigation (Desktop) */}
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]"
          >
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="signet-v2-nav-pill"
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-lg bg-[#635BFF]/22 border border-[#818CF8]/35 shadow-[0_2px_12px_-4px_rgba(99,91,255,0.5)]"
                    />
                  )}
                  <Icon
                    className={`w-3.5 h-3.5 relative z-10 ${
                      active ? 'text-[#A5B4FC]' : 'text-[#64748B]'
                    }`}
                  />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Minimal Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {activeHandshake && (
              <button
                type="button"
                onClick={() => setActiveView('handshake')}
                title="View active Stripe ACP token"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tabular text-[#CBD5E1] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    activeHandshake.status === 'active'
                      ? 'bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]'
                      : 'bg-[#F87171]'
                  }`}
                />
                <span>{activeHandshake.status === 'active' ? 'Live' : 'Frozen'}</span>
              </button>
            )}

            {onSwitchToV1 && (
              <button
                type="button"
                onClick={onSwitchToV1}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                v1
              </button>
            )}

            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting}
              title="Reset demo state"
              aria-label="Reset demo state"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact Nav Strip */}
        <div className="lg:hidden border-t border-white/[0.06] bg-[#080D1A]/90 px-4 py-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#635BFF]/20 text-[#A5B4FC] border border-[#818CF8]/35'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-7 lg:py-9">
        {/* Crisp Page Title Banner on Studio Sub-Views */}
        {activeView !== 'home' && (
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
                {currentNav.title}
              </h1>
              <p className="text-xs sm:text-[13px] text-[#94A3B8] mt-0.5">{currentNav.subtitle}</p>
            </div>
            {state?.stripeCustomerId && (
              <span className="font-mono-tabular text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.09] text-[#94A3B8]">
                Customer: <strong className="text-white">{state.stripeCustomerId}</strong>
              </span>
            )}
          </div>
        )}

        {loadError ? (
          <div className="v2-card border-[#F87171]/35 bg-[#EF4444]/10 p-6 text-sm text-[#FCA5A5]">
            Unable to reach Signet API ({loadError}). Ensure the Express server is running on port
            3000.
          </div>
        ) : !state ? (
          <div className="space-y-6 animate-pulse" aria-label="Loading Signet">
            <div className="h-10 w-2/3 max-w-xl rounded-xl bg-white/[0.06]" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="h-56 rounded-2xl bg-white/[0.04] border border-white/[0.07]" />
                <div className="h-44 rounded-2xl bg-white/[0.04] border border-white/[0.07]" />
              </div>
              <div className="lg:col-span-5 h-[420px] rounded-2xl bg-white/[0.04] border border-white/[0.07]" />
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'home' && (
                <HomeShowcaseView
                  state={state}
                  onStateChange={setState}
                  onNavigate={(view) => setActiveView(view)}
                />
              )}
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
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Clean Minimal Dark Footer */}
      <footer className="relative z-10 border-t border-white/[0.06]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-between text-[11px] text-[#64748B]">
          <span>Signet · Milan Stripe Hackathon 2026</span>
          <span className="font-mono-tabular hidden sm:inline">
            Stripe {state?.stripeMode === 'live_test_api' ? 'Test API' : 'Sandbox'} ·{' '}
            {state?.geminiMode === 'openrouter_free' ? 'OpenRouter Free' : 'Local Defense v2'}
          </span>
        </div>
      </footer>
    </div>
  );
}
