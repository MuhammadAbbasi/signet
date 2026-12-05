import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileText,
  Home,
  KeyRound,
  Loader2,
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
    <div className="min-h-screen flex flex-col v2-canvas text-[#0F172A] relative">
      {/* Subtle architectural dot-grid backdrop at top of page */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] v2-dot-grid z-0"
        aria-hidden="true"
      />

      {/* Unified Luminous Glass Top Bar (No Heavy Dark Sidebar) */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-xl border-b border-[#E2E8F0]/80">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0 group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#635BFF] to-[#4F46E5] flex items-center justify-center text-white shadow-[0_6px_16px_-4px_rgba(99,91,255,0.65)] group-hover:scale-[1.03] transition-transform">
              <ShieldCheck className="w-4 h-4 stroke-[2.3]" />
            </div>
            <div className="text-left leading-none">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-[16px] font-extrabold tracking-tight text-[#0F172A]">
                  Signet
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#EEF2FF] text-[#4F46E5] font-mono-tabular text-[9px] font-bold uppercase tracking-wider">
                  v2
                </span>
              </div>
              <div className="text-[10px] text-[#64748B] font-medium mt-0.5 hidden sm:block">
                Stripe Agent Firewall
              </div>
            </div>
          </button>

          {/* Center Pill Navigation (Desktop) */}
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F9]/90 border border-[#E2E8F0]/80"
          >
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'text-[#0F172A]' : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="signet-v2-nav-pill"
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08),0_1px_1px_rgba(15,23,42,0.04)] border border-[#E2E8F0]/80"
                    />
                  )}
                  <Icon
                    className={`w-3.5 h-3.5 relative z-10 ${
                      active ? 'text-[#635BFF]' : 'text-[#94A3B8]'
                    }`}
                  />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Live Telemetry + Reset */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]/90 text-[11px] font-mono-tabular text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                <span>
                  Stripe{' '}
                  <strong className="text-[#0F172A] font-semibold">
                    {state?.stripeMode === 'live_test_api' ? 'Test API' : 'Sandbox'}
                  </strong>
                </span>
              </span>
              <span className="text-[#CBD5E1]">|</span>
              <span>
                AI{' '}
                <strong className="text-[#4F46E5] font-semibold">
                  {state?.geminiMode === 'openrouter_free'
                    ? 'OpenRouter'
                    : state?.geminiMode === 'live_gemini'
                      ? 'Gemini'
                      : 'Local v2'}
                </strong>
              </span>
            </div>

            {activeHandshake && (
              <button
                type="button"
                onClick={() => setActiveView('handshake')}
                title="View active delegation token"
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeHandshake.status === 'active'
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D] hover:bg-[#DCFCE7]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    activeHandshake.status === 'active' ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                  }`}
                />
                <span className="font-mono-tabular">
                  {activeHandshake.status === 'active' ? 'SPT Active' : 'SPT Frozen'}
                </span>
              </button>
            )}

            {onSwitchToV1 && (
              <button
                type="button"
                onClick={onSwitchToV1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A] text-xs font-semibold transition-colors cursor-pointer"
              >
                v1
              </button>
            )}

            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting}
              title="Reset demo state"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A] text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact Nav Strip */}
        <div className="lg:hidden border-t border-[#E2E8F0]/70 bg-white/90 px-4 py-2 overflow-x-auto">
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
                      ? 'bg-[#EEF2FF] text-[#4F46E5] border border-[#C7D2FE]'
                      : 'text-[#64748B] hover:text-[#0F172A]'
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
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F172A]">
                {currentNav.title}
              </h1>
              <p className="text-xs sm:text-[13px] text-[#64748B] mt-0.5">{currentNav.subtitle}</p>
            </div>
            {state?.stripeCustomerId && (
              <span className="font-mono-tabular text-[11px] px-2.5 py-1 rounded-lg bg-white border border-[#E2E8F0] text-[#64748B]">
                Customer: <strong className="text-[#0F172A]">{state.stripeCustomerId}</strong>
              </span>
            )}
          </div>
        )}

        {loadError ? (
          <div className="v2-card border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]">
            Unable to reach Signet API ({loadError}). Ensure the Express server is running on port
            3000.
          </div>
        ) : !state ? (
          <div className="space-y-6 animate-pulse" aria-label="Loading Signet">
            <div className="h-10 w-2/3 max-w-xl rounded-xl bg-[#E2E8F0]/70" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="h-56 rounded-2xl bg-white border border-[#E2E8F0]" />
                <div className="h-44 rounded-2xl bg-white border border-[#E2E8F0]" />
              </div>
              <div className="lg:col-span-5 h-[420px] rounded-2xl bg-white border border-[#E2E8F0]" />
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

      {/* Clean Minimal Footer */}
      <footer className="relative z-10 border-t border-[#E2E8F0]/70 bg-white/60 backdrop-blur-sm">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-[#0F172A]">Signet</span>
            <span>·</span>
            <span>Hack the Transaction — Milan Stripe Community Hackathon 2026</span>
          </div>
          <div className="font-mono-tabular">
            SRHP/1.0 · RFC 9421 Ed25519 · Google AP2 · Stripe ACP SPT
          </div>
        </div>
      </footer>
    </div>
  );
}
