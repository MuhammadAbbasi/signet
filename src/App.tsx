import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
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
import { api } from './lib/api';
import { HomeShowcaseView } from './components/HomeShowcaseView';
import { HandshakeView } from './components/HandshakeView';
import { AttackStudioView } from './components/AttackStudioView';
import { LearnedPatternsView } from './components/LearnedPatternsView';
import { LedgerAuditView } from './components/LedgerAuditView';

type NavView = 'home' | 'handshake' | 'attack' | 'patterns' | 'ledger';

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Showcase & Simulation', title: 'Signet — Interactive Showcase & Simulation', Icon: Home },
  { id: 'attack', label: 'Live Attack Studio', title: 'Live Attack & Trace Studio', Icon: ShieldAlert },
  { id: 'handshake', label: 'Handshake Protocol', title: 'Mutual Handshake & Rules', Icon: KeyRound },
  { id: 'patterns', label: 'Learned Patterns', title: 'Learned Auto-Approval Patterns', Icon: Sparkles },
  { id: 'ledger', label: 'Ledger & Audit', title: 'Transaction Ledger, Audit & Radar', Icon: FileText },
];

export default function App() {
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
    <div className="min-h-screen flex bg-[#F5F7FA] text-[#0A2540]">
      {/* Committed Stripe-Ink Navy Navigation Rail */}
      <aside className="w-[248px] shrink-0 bg-[#0A2540] text-[#F0F4F8] flex flex-col justify-between select-none">
        <div>
          {/* Brand Wordmark */}
          <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
            <div className="w-8 h-8 rounded-lg bg-[#635BFF] flex items-center justify-center text-white shrink-0">
              <ShieldCheck className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-[15px] font-bold tracking-tight text-white leading-none">
                Signet
              </div>
              <div className="text-[11px] text-[#93A7BE] mt-1 leading-none truncate">
                Agent Payment Firewall
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="p-3 space-y-1 mt-1" aria-label="Primary">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                    active ? 'text-white' : 'text-[#93A7BE] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="signet-active-nav"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-lg bg-white/[0.11] border border-white/[0.08]"
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 relative z-10 ${
                      active ? 'text-[#A5B4FC]' : 'text-[#7B93AF]'
                    }`}
                  />
                  <span className="truncate relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Active Session Readout inside Rail */}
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

        {/* Rail Footer */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-[11px] text-[#93A7BE] space-y-0.5">
            <div className="font-medium text-[#E2E8F0]">Hack the Transaction</div>
            <div>Milan Stripe Community · 2026</div>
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

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-7 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="font-display text-[17px] font-bold text-[#0A2540] truncate">
              {currentNav.title}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs font-mono-tabular text-[#64748B] whitespace-nowrap shrink-0">
            <span>
              Stripe{' '}
              <strong className="text-[#0A2540] font-semibold">
                {state?.stripeMode === 'live_test_api' ? 'Test API' : 'Sandbox'}
              </strong>
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span>
              Model{' '}
              <strong className="text-[#0A2540] font-semibold">
                {state?.geminiMode === 'live_gemini' ? 'Gemini Live' : 'Local Engine'}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveView(activeView === 'attack' ? 'handshake' : 'attack')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {activeView === 'attack' ? 'New Handshake' : 'Open Attack Studio'}
          </button>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div className="bg-white border border-[#FECACA] rounded-xl p-6 text-sm text-[#B91C1C]">
              Unable to reach Signet API ({loadError}). Ensure the Express server is running on port 3000.
            </div>
          ) : !state ? (
            <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#635BFF]" />
              Hydrating Signet Studio…
            </div>
          ) : (
            <>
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
            </>
          )}
        </main>
      </div>
    </div>
  );
}
