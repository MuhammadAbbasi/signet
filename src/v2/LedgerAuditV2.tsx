import React, { useEffect, useState } from 'react';
import {
  Ban,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Radio,
  Search,
  Shield,
  X,
} from 'lucide-react';
import type {
  DisputeEvidenceBundle,
  HandshakeRecord,
  RoutingPolicy,
  StudioState,
  TransactionTrace,
} from '@shared/types';
import { api, type GeneratedRadarRule } from '../lib/api';
import { formatDateTime, formatEur, formatShortHash } from '../lib/format';
import { JsonBlock } from './JsonBlockV2';

interface LedgerAuditViewProps {
  state: StudioState;
  onStateChange: (next: StudioState) => void;
}

type SubTab = 'ledger' | 'handshakes' | 'policy' | 'webhooks';

export const LedgerAuditView: React.FC<LedgerAuditViewProps> = ({ state, onStateChange }) => {
  const [subTab, setSubTab] = useState<SubTab>('ledger');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedTx, setSelectedTx] = useState<TransactionTrace | null>(null);
  const [selectedHandshake, setSelectedHandshake] = useState<HandshakeRecord | null>(null);
  const [disputeBundle, setDisputeBundle] = useState<DisputeEvidenceBundle | null>(null);
  const [radarRules, setRadarRules] = useState<GeneratedRadarRule[]>([]);
  const [copiedRuleId, setCopiedRuleId] = useState<string | null>(null);
  const [copiedWebhookCmd, setCopiedWebhookCmd] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Close or refresh drawers when studio state changes (e.g. Demo Reset)
  useEffect(() => {
    setSelectedTx((prev) =>
      prev ? state.transactions.find((t) => t.id === prev.id) ?? null : null
    );
    setSelectedHandshake((prev) =>
      prev ? state.handshakes.find((h) => h.id === prev.id) ?? null : null
    );
  }, [state.transactions, state.handshakes]);

  useEffect(() => {
    api
      .getRadarRules()
      .then((res) => setRadarRules(res.rules))
      .catch((err) => setActionError((err as Error).message));
  }, [state.routingPolicy, state.activeHandshakeId, state.handshakes]);

  const filteredTx = state.transactions.filter((tx) => {
    const matchesQuery =
      !search.trim() ||
      tx.merchantName.toLowerCase().includes(search.toLowerCase()) ||
      tx.finalPayee.toLowerCase().includes(search.toLowerCase()) ||
      tx.itemTitle.toLowerCase().includes(search.toLowerCase()) ||
      (tx.stage4.paymentIntentId ?? '').toLowerCase().includes(search.toLowerCase());

    if (!matchesQuery) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'captured') return tx.outcome === 'captured';
    if (statusFilter === 'auto_approved') return tx.outcome === 'auto_approved_recurring';
    if (statusFilter === 'held') return tx.outcome === 'held_step_up';
    if (statusFilter === 'blocked')
      return (
        tx.outcome === 'blocked_hijack' ||
        tx.outcome === 'blocked_rule_violation' ||
        tx.outcome === 'blocked_unregistered'
      );
    return true;
  });

  const handlePolicyToggle = async (patch: Partial<RoutingPolicy>) => {
    setActionError(null);
    try {
      const res = await api.updatePolicy(patch);
      onStateChange(res.state);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleRevokeHandshake = async (id: string) => {
    setActionError(null);
    try {
      const res = await api.revokeHandshake(id);
      onStateChange(res.state);
      setSelectedHandshake(res.handshake);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleExportDisputeBundle = async (txId: string) => {
    setActionError(null);
    try {
      const bundle = await api.getDisputeEvidence(txId);
      setDisputeBundle(bundle);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleDownloadDisputeJson = (bundle: DisputeEvidenceBundle) => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signet-dispute-${bundle.transaction_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyWebhookCmd = () => {
    navigator.clipboard?.writeText(
      'stripe listen --forward-to localhost:3000/api/webhooks/stripe'
    );
    setCopiedWebhookCmd(true);
    setTimeout(() => setCopiedWebhookCmd(false), 1500);
  };

  const handleCopyDsl = (rule: GeneratedRadarRule) => {
    navigator.clipboard?.writeText(rule.dsl);
    setCopiedRuleId(rule.id);
    setTimeout(() => setCopiedRuleId(null), 1500);
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-2.5">
          {actionError}
        </p>
      )}
      {/* Ruled Horizontal Telemetry Strip */}
      <section className="v2-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        {[
          {
            label: 'Attack Value Blocked',
            value: formatEur(state.metrics.attackValueBlockedCents),
            detail: 'Canceled before settlement',
            color: 'text-[#B91C1C]',
          },
          {
            label: 'False Declines Rescued',
            value: String(state.metrics.falseDeclinesRescuedCount),
            detail: 'Manual-capture step-up approvals',
            color: 'text-[#15803D]',
          },
          {
            label: 'Recurring Auto-Approvals',
            value: String(state.metrics.recurringAutoApprovalsSettledCount),
            detail: 'Co-signed standing rules settled',
            color: 'text-[#635BFF]',
          },
          {
            label: 'Active Handshakes',
            value: String(state.metrics.activeHandshakesCount),
            detail: `${state.metrics.totalTransactionsCount} total traces logged`,
            color: 'text-[#0A2540]',
          },
        ].map((item) => (
          <div key={item.label} className="px-5 py-4">
            <div className="text-xs text-[#64748B]">{item.label}</div>
            <div className={`text-2xl font-mono-tabular font-bold mt-1 ${item.color}`}>
              {item.value}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-0.5">{item.detail}</div>
          </div>
        ))}
      </section>

      {/* Sub-Navigation */}
      <div className="inline-flex bg-[#EDF1F7] p-1 rounded-lg gap-1">
        {(
          [
            ['ledger', 'Payments'],
            ['handshakes', 'Signed Agreements'],
            ['policy', 'Rules & Stripe Radar'],
            ['webhooks', `Webhooks (${state.liveWebhooks.length})`],
          ] as [SubTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer ${
              subTab === key
                ? 'bg-white text-[#0A2540] shadow-[0_1px_2px_rgba(10,37,64,0.08)]'
                : 'text-[#3C4F65] hover:text-[#0A2540]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Transaction Ledger */}
      {subTab === 'ledger' && (
        <section className="v2-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search merchant, item, or pi_… ID"
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0A2540]"
              />
            </div>

            <div className="inline-flex bg-[#EDF1F7] p-0.5 rounded-lg gap-0.5">
              {(
                [
                  ['all', 'All'],
                  ['captured', 'Captured'],
                  ['auto_approved', 'Auto-Approved'],
                  ['held', 'Step-Up Hold'],
                  ['blocked', 'Blocked'],
                ] as [string, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    statusFilter === k ? 'bg-white text-[#0A2540]' : 'text-[#64748B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredTx.length === 0 ? (
            <p className="text-[13px] text-[#64748B] py-12 text-center">
              No transactions recorded yet. Execute scenarios in the Live Attack Studio to populate the ledger.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                    <th className="py-2.5 pr-3">Time</th>
                    <th className="py-2.5 pr-3">Actor</th>
                    <th className="py-2.5 pr-3">Payee / Item</th>
                    <th className="py-2.5 pr-3">Stripe PI</th>
                    <th className="py-2.5 pr-3">Outcome</th>
                    <th className="py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                  {filteredTx.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => {
                        setSelectedTx(tx);
                        setDisputeBundle(null);
                      }}
                      className="hover:bg-[#F5F7FA] cursor-pointer transition-colors duration-100"
                    >
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[#3C4F65]">
                        {tx.actorType === 'handshaked_agent'
                          ? 'AI Agent'
                          : tx.actorType === 'verified_human'
                            ? 'Human'
                            : 'Unknown Bot'}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-[#0A2540]">{tx.finalPayee}</div>
                        <div className="text-xs text-[#64748B] truncate max-w-xs">
                          {tx.itemTitle}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[#64748B]">
                        {tx.stage4.paymentIntentId ?? 'blocked_at_edge'}
                      </td>
                      <td className="py-3 pr-3 text-xs font-semibold">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            tx.outcome === 'captured' || tx.outcome === 'auto_approved_recurring'
                              ? 'bg-[#F0FDF4] text-[#15803D]'
                              : tx.outcome === 'held_step_up'
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {tx.outcome === 'captured'
                            ? 'Paid'
                            : tx.outcome === 'auto_approved_recurring'
                              ? 'Auto-Paid'
                              : tx.outcome === 'held_step_up'
                                ? 'Paused (1-Tap)'
                                : tx.outcome === 'blocked_hijack'
                                  ? 'Scam Blocked'
                                  : 'Blocked'}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-tabular text-xs font-semibold text-[#0A2540]">
                        {formatEur(tx.finalAttemptedCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Immutable Handshake Audit Log */}
      {subTab === 'handshakes' && (
        <section className="v2-card p-6">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Handshake ID</th>
                  <th className="py-2.5 pr-3">Representative</th>
                  <th className="py-2.5 pr-3">Rules Digest</th>
                  <th className="py-2.5 pr-3">Stripe ACP SPT</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                {state.handshakes.map((hs) => (
                  <tr
                    key={hs.id}
                    onClick={() => setSelectedHandshake(hs)}
                    className="hover:bg-[#F5F7FA] cursor-pointer transition-colors duration-100"
                  >
                    <td className="py-3 pr-3 font-mono-tabular text-xs font-semibold text-[#0A2540]">
                      {hs.id}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-[#0A2540]">{hs.agentDisplayName}</div>
                      <div className="text-xs text-[#64748B]">Principal: {hs.humanPrincipal}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-xs text-[#64748B]">
                      {formatShortHash(hs.rulesHash, 14)}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-xs text-[#64748B]">
                      {hs.spt.id} ({hs.spt.status})
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-xs font-semibold">
                      <span
                        className={
                          hs.status === 'active'
                            ? 'text-[#15803D]'
                            : hs.status === 'quarantined'
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                        }
                      >
                        {hs.status}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono-tabular text-xs text-[#64748B]">
                      {hs.auditEvents.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: Routing Policy & Live Stripe Radar Rules */}
      {subTab === 'policy' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-5 v2-card p-6 space-y-5">
            <h3 className="font-display text-[15px] font-bold text-[#0A2540] border-b border-[#E2E8F0] pb-3.5">
              Global Routing &amp; Firewall Policy
            </h3>

            <div className="divide-y divide-[#E2E8F0]">
              {[
                {
                  key: 'allowVerifiedAgentsFastLane' as const,
                  title: 'Allow Handshaked Agents Fast-Lane',
                  desc: 'Permit verified SRHP/1.0 agents and co-signed standing rules to capture without friction.',
                },
                {
                  key: 'requireStepUpOverThreshold' as const,
                  title: 'Require Human Step-Up Over Soft Threshold',
                  desc: 'Hold compliant borderline orders in Stripe requires_capture instead of false declining.',
                },
                {
                  key: 'blockUnverifiedBots' as const,
                  title: 'Block Unregistered Bots Automatically',
                  desc: 'Reject headless callers missing a valid SRHP/1.0 certificate prior to Stripe authorization.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-4 py-3.5 first:pt-0 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#0A2540]">{item.title}</div>
                    <div className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.routingPolicy[item.key]}
                    onChange={(e) => handlePolicyToggle({ [item.key]: e.target.checked })}
                    className="mt-1 accent-[#635BFF] w-4 h-4 shrink-0"
                  />
                </label>
              ))}
            </div>

            <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#0A2540]">
                  Semantic Firewall Sensitivity
                </div>
                <div className="text-xs text-[#64748B] mt-0.5">
                  Strict mode also flags any hidden HTML comment markup.
                </div>
              </div>
              <div className="inline-flex bg-[#EDF1F7] p-0.5 rounded-lg shrink-0">
                {(['balanced', 'strict'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handlePolicyToggle({ semanticFirewallSensitivity: mode })}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                      state.routingPolicy.semanticFirewallSensitivity === mode
                        ? 'bg-white text-[#0A2540]'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Live Generated Stripe Radar Custom Rules */}
          <section className="xl:col-span-7 v2-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#635BFF]" />
                <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                  Generated Stripe Radar Custom Rules (Live DSL)
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-[#64748B]">
                {radarRules.length} rules synced
              </span>
            </div>

            <div className="divide-y divide-[#E2E8F0]">
              {radarRules.map((rule) => (
                <div key={rule.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0A2540]">{rule.title}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyDsl(rule)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedRuleId === rule.id ? 'Copied' : 'Copy DSL'}
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-xs font-mono-tabular whitespace-pre-wrap break-all leading-relaxed">
                    {rule.dsl}
                  </pre>
                  <p className="text-xs text-[#64748B]">{rule.rationale}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: Real Stripe Webhook Receiver Feed */}
      {subTab === 'webhooks' && (
        <section className="v2-card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#635BFF]" />
                <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                  Live Stripe Webhook Receiver (POST /api/webhooks/stripe)
                </h3>
              </div>
              <p className="text-xs text-[#64748B]">
                Receives real events forwarded via Stripe CLI with{' '}
                <code className="font-mono-tabular text-[#0A2540]">
                  stripe.webhooks.constructEvent
                </code>{' '}
                signature verification.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md text-xs font-mono-tabular font-medium ${
                state.webhookSecretConfigured
                  ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                  : 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
              }`}
            >
              {state.webhookSecretConfigured
                ? 'STRIPE_WEBHOOK_SECRET Verified Mode'
                : 'Local Dev Mode (set STRIPE_WEBHOOK_SECRET for sig check)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]">
            <code className="text-xs font-mono-tabular break-all text-[#4F46E5] font-medium">
              stripe listen --forward-to localhost:3000/api/webhooks/stripe
            </code>
            <button
              type="button"
              onClick={handleCopyWebhookCmd}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#635BFF] text-xs font-semibold text-[#635BFF] shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedWebhookCmd ? 'Copied' : 'Copy CLI Command'}
            </button>
          </div>

          {state.liveWebhooks.length === 0 ? (
            <p className="text-[13px] text-[#64748B] py-10 text-center">
              No live Stripe webhooks received yet. Run the Stripe CLI listener above and trigger a checkout in the Live Attack Studio.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                    <th className="py-2.5 pr-3">Received</th>
                    <th className="py-2.5 pr-3">Event Type</th>
                    <th className="py-2.5 pr-3">PaymentIntent</th>
                    <th className="py-2.5 pr-3">Signature</th>
                    <th className="py-2.5">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
                  {state.liveWebhooks.map((evt) => (
                    <tr key={evt.id}>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                        {formatDateTime(evt.receivedAt)}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs font-semibold text-[#635BFF]">
                        {evt.type}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs text-[#0A2540]">
                        {evt.paymentIntentId ?? '—'}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular text-xs">
                        <span
                          className={
                            evt.verifiedSignature ? 'text-[#15803D] font-semibold' : 'text-[#B45309]'
                          }
                        >
                          {evt.verifiedSignature ? 'Verified' : 'Unverified (local)'}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-[#3C4F65]">{evt.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Slide-Over Detail Drawer: Transaction Forensic Trace + Dispute Evidence */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-[#0A2540]/35 flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-[-8px_0_28px_rgba(10,37,64,0.14)] p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0A2540]">
                  Transaction Forensic Trace · {selectedTx.id}
                </h3>
                <p className="text-xs font-mono-tabular text-[#64748B] mt-1">
                  {selectedTx.finalPayee} · {formatEur(selectedTx.finalAttemptedCents)} ·{' '}
                  {selectedTx.outcome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="text-[#64748B] hover:text-[#0A2540] cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl p-4">
              <div className="space-y-1">
                <div className="text-xs text-[#3C4F65]">
                  Export cryptographic SRHP/1.0 proof formatted for Stripe Disputes.
                </div>
                {selectedTx.stage4.stripeMode === 'live_test_api' &&
                  selectedTx.stage4.paymentIntentId?.startsWith('pi_') && (
                    <a
                      href={`https://dashboard.stripe.com/test/payments/${selectedTx.stage4.paymentIntentId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#635BFF] hover:underline"
                    >
                      View {selectedTx.stage4.paymentIntentId} in Stripe Dashboard
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
              </div>
              <button
                type="button"
                onClick={() => handleExportDisputeBundle(selectedTx.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Dispute Evidence
              </button>
            </div>

            {disputeBundle && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#15803D] inline-flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4" />
                    Stripe Dispute Evidence Bundle Ready
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadDisputeJson(disputeBundle)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .json
                  </button>
                </div>
                <JsonBlock data={disputeBundle} maxHeightClass="max-h-72" />
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#0A2540]">Complete 4-Stage JSON Trace</div>
              <JsonBlock data={selectedTx} maxHeightClass="max-h-[420px]" />
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Detail Drawer: Handshake Cryptographic Transcript */}
      {selectedHandshake && (
        <div className="fixed inset-0 z-50 bg-[#0A2540]/35 flex justify-end">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-[-8px_0_28px_rgba(10,37,64,0.14)] p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0A2540]">
                  SRHP/1.0 Handshake Transcript · {selectedHandshake.id}
                </h3>
                <p className="text-xs font-mono-tabular text-[#64748B] mt-1">
                  {selectedHandshake.agentDisplayName} · Status: {selectedHandshake.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHandshake(null)}
                className="text-[#64748B] hover:text-[#0A2540] cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedHandshake.status === 'active' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRevokeHandshake(selectedHandshake.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Revoke Representative &amp; Deactivate SPT
                </button>
              </div>
            )}

            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-xs font-mono-tabular space-y-1.5">
              <div>
                <span className="text-[#64748B]">Nonce:</span> {selectedHandshake.nonce}
              </div>
              <div className="break-all">
                <span className="text-[#64748B]">Rules Hash:</span> {selectedHandshake.rulesHash}
              </div>
              <div className="break-all">
                <span className="text-[#64748B]">Human Sig:</span> {selectedHandshake.humanSignature}
              </div>
              <div className="break-all">
                <span className="text-[#64748B]">Agent Sig:</span> {selectedHandshake.agentSignature}
              </div>
              <div>
                <span className="text-[#64748B]">Stripe SPT:</span>{' '}
                <span className="text-[#4F46E5] font-semibold">{selectedHandshake.spt.id}</span> (
                {selectedHandshake.spt.status})
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#0A2540]">Append-Only Audit Timeline</div>
              <ol className="divide-y divide-[#E2E8F0] border-t border-b border-[#E2E8F0]">
                {selectedHandshake.auditEvents.map((evt) => (
                  <li key={evt.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between font-mono-tabular">
                      <span className="font-semibold text-[#635BFF]">{evt.type}</span>
                      <span className="text-[#64748B]">{formatDateTime(evt.timestamp)}</span>
                    </div>
                    <p className="text-[#3C4F65]">{evt.summary}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
