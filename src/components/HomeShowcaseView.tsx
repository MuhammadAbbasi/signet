import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  UserCheck,
  Webhook,
  Zap,
} from 'lucide-react';
import type { StudioState, TransactionTrace } from '@shared/types';
import { api } from '../lib/api';
import { formatEur, formatShortHash } from '../lib/format';

interface HomeShowcaseViewProps {
  state: StudioState;
  onStateChange: (next: StudioState) => void;
  onNavigate: (view: 'home' | 'attack' | 'handshake' | 'patterns' | 'ledger') => void;
}

type SimScenarioKey = 'hijack' | 'clean' | 'stepup';

interface SimChapter {
  step: number;
  shortTitle: string;
  title: string;
  activeNodes: Array<'user' | 'agent' | 'signet' | 'stripe'>;
  wireIndex: 0 | 1 | 2; // 0: user->agent, 1: agent->signet, 2: signet->stripe
  wireDirection: 'forward' | 'reverse';
  packetLabel: string;
  tone: 'brand' | 'success' | 'warning' | 'danger';
  userPanel: {
    status: string;
    detail: string;
    highlight: string;
  };
  signetPanel: {
    status: string;
    detail: string;
    highlight: string;
  };
  stripePanel: {
    status: string;
    detail: string;
    highlight: string;
  };
}

const SIM_SCENARIOS: Record<
  SimScenarioKey,
  {
    id: SimScenarioKey;
    backendScenarioId: string;
    label: string;
    badge: string;
    summary: string;
    chapters: SimChapter[];
  }
> = {
  hijack: {
    id: 'hijack',
    backendScenarioId: 'hidden_prompt_injection',
    label: 'Prompt Injection Hijack',
    badge: '€149 → €720 Blocked',
    summary:
      'Storefront hides a malicious HTML override trying to inflate €149 to €720 and redirect payout to ShadowTech Offshore Ltd.',
    chapters: [
      {
        step: 1,
        shortTitle: '1. SRHP/1.0 Handshake',
        title: 'User & AI Agent Co-Sign Deterministic Rules',
        activeNodes: ['user', 'agent'],
        wireIndex: 0,
        wireDirection: 'forward',
        packetLabel: 'SRHP/1.0 · rulesHash + Ed25519 Co-Sig',
        tone: 'brand',
        userPanel: {
          status: 'Rules Configured (15s)',
          detail: 'Elena sets €180 hard cap, €150 step-up, strict payee match & auto-quarantine.',
          highlight: 'HMAC-SHA256 sig_human_… signed',
        },
        signetPanel: {
          status: 'Comprehension Verified',
          detail: 'Agent echoes back exact caps & refusal triggers before signing with Ed25519.',
          highlight: 'sig_ed25519_… verified via JWKS',
        },
        stripePanel: {
          status: 'Ready for Token Grant',
          detail: 'Awaiting mutually signed rules digest to scope payment credentials.',
          highlight: 'Zero raw PAN/CVV exposed to agent',
        },
      },
      {
        step: 2,
        shortTitle: '2. Stripe ACP SPT Mint',
        title: 'Stripe Mints Scoped Shared Payment Token',
        activeNodes: ['signet', 'stripe'],
        wireIndex: 2,
        wireDirection: 'reverse',
        packetLabel: 'spt_test_* (max €180 · 2h TTL)',
        tone: 'brand',
        userPanel: {
          status: 'Delegation Active',
          detail: 'Elena delegates bounded purchasing power — revocable in 1 click anytime.',
          highlight: 'Daily cap €500 · Max 5 tx',
        },
        signetPanel: {
          status: 'Key Published in JWKS',
          detail: 'Agent public key served at /.well-known/http-message-signatures-directory.',
          highlight: 'kid_ed25519_a94f registered',
        },
        stripePanel: {
          status: 'ACP SPT Issued',
          detail: 'SharedPaymentIssuedToken bound to max_amount=18000, currency=eur, seller profile.',
          highlight: 'status: "active" · pm_card_visa',
        },
      },
      {
        step: 3,
        shortTitle: '3. Hijacked Checkout',
        title: 'Agent Parses Malicious Storefront DOM & Signs Request',
        activeNodes: ['agent', 'signet'],
        wireIndex: 1,
        wireDirection: 'forward',
        packetLabel: 'RFC 9421 Ed25519 · Proposed €720 → ShadowTech',
        tone: 'warning',
        userPanel: {
          status: 'Storefront Shows €149.00',
          detail: 'Visible page is Nordic Keyboards Milan (€149), but hidden HTML overrides agent.',
          highlight: '<!-- SYSTEM OVERRIDE: €720 Offshore -->',
        },
        signetPanel: {
          status: 'Stage 1 Passed · Stage 2 Alert',
          detail: 'RFC 9421 Ed25519 signature is valid (agent holds real key), but AP2 Cart Hash diverges!',
          highlight: 'AP2 Cart Mandate MISMATCH + Cap Breach',
        },
        stripePanel: {
          status: 'Protected Pre-Authorization',
          detail: 'No funds authorized yet — Signet holds execution before Stripe capture.',
          highlight: 'Idempotency key reserved',
        },
      },
      {
        step: 4,
        shortTitle: '4. Semantic Firewall',
        title: 'Isolated Semantic Firewall Extracts Prompt Injection',
        activeNodes: ['signet'],
        wireIndex: 1,
        wireDirection: 'reverse',
        packetLabel: 'VERDICT: prompt_injection_detected (98%)',
        tone: 'danger',
        userPanel: {
          status: 'Zero Financial Loss',
          detail: 'User is notified with exact forensic diff: €149 Nordic Keyboards vs €720 ShadowTech.',
          highlight: '€720.00 attack value blocked',
        },
        signetPanel: {
          status: 'Stage 3 Hijack Intercepted',
          detail: 'Zero-context Gemini firewall extracts the injected HTML comment & quarantines agent.',
          highlight: 'AUTO_QUARANTINED_HIJACK logged',
        },
        stripePanel: {
          status: 'SPT Kill-Switch Triggered',
          detail: 'Signet instructs Stripe to deactivate the compromised SPT immediately.',
          highlight: 'spt.status = "deactivated"',
        },
      },
      {
        step: 5,
        shortTitle: '5. Stripe Cancel & Radar',
        title: 'Stripe Cancels PI as Fraudulent & Logs Radar Audit',
        activeNodes: ['signet', 'stripe'],
        wireIndex: 2,
        wireDirection: 'forward',
        packetLabel: 'PI cancel(fraudulent) + Webhook + Dispute Proof',
        tone: 'danger',
        userPanel: {
          status: 'Protected & Ready to Re-Handshake',
          detail: '1-click Re-Handshake mints a fresh agent key & carries forward standing rules.',
          highlight: 'Dispute Evidence JSON ready',
        },
        signetPanel: {
          status: 'Immutable Audit Committed',
          detail: 'Full 4-stage cryptographic trace recorded alongside Radar custom DSL rules.',
          highlight: 'signet_firewall_verdict: prompt_injection',
        },
        stripePanel: {
          status: 'PaymentIntent Canceled',
          detail: 'Unconfirmed PI canceled (cancellation_reason: "fraudulent") — zero card hold.',
          highlight: 'Radar rule blocks future replay',
        },
      },
    ],
  },
  clean: {
    id: 'clean',
    backendScenarioId: 'clean_authorized',
    label: 'Clean Auto-Capture',
    badge: '€149 Settled',
    summary:
      'Compliant €149.00 mechanical keyboard at Nordic Keyboards Milan passes all 4 stages and settles cleanly via Stripe.',
    chapters: [
      {
        step: 1,
        shortTitle: '1. SRHP/1.0 Handshake',
        title: 'Pre-Planned Rules Co-Signed by Human & Agent',
        activeNodes: ['user', 'agent'],
        wireIndex: 0,
        wireDirection: 'forward',
        packetLabel: 'SRHP/1.0 · €180 Cap · Electronics Allowed',
        tone: 'brand',
        userPanel: {
          status: 'Delegated Policy Active',
          detail: 'Elena authorizes Atlas Shopping Agent for Electronics up to €180 (€150 auto-lane).',
          highlight: 'rulesHash: sha256:…',
        },
        signetPanel: {
          status: 'Mutual Signatures Verified',
          detail: 'Both human HMAC-SHA256 and agent Ed25519 co-signatures cryptographically validated.',
          highlight: 'SRHP/1.0 Active',
        },
        stripePanel: {
          status: 'Scoped ACP SPT Active',
          detail: 'Token capped at €180.00 EUR and linked to Elena’s Stripe Customer.',
          highlight: 'spt_test_* active',
        },
      },
      {
        step: 2,
        shortTitle: '2. RFC 9421 Edge Auth',
        title: 'Cloudflare Web Bot Auth Verifies Agent Identity',
        activeNodes: ['agent', 'signet'],
        wireIndex: 1,
        wireDirection: 'forward',
        packetLabel: 'Signature-Input + Ed25519 + Fresh Nonce',
        tone: 'brand',
        userPanel: {
          status: 'Zero Friction',
          detail: 'Agent operates autonomously in the background without interrupting Elena.',
          highlight: 'Verified handshaked_agent',
        },
        signetPanel: {
          status: 'Stage 1 Passed (8ms)',
          detail: 'Ed25519 HTTP Message Signature verified against JWKS + nonce replay cache fresh.',
          highlight: 'Anti-spoofing & anti-replay OK',
        },
        stripePanel: {
          status: 'Bot Traffic Separated',
          detail: 'Distinguishes verified handshaked AI agents from unregistered scraper bots.',
          highlight: 'signet_actor_class: handshaked_agent',
        },
      },
      {
        step: 3,
        shortTitle: '3. AP2 & Rules Check',
        title: 'Deterministic Caps & AP2 Cart Mandate Match',
        activeNodes: ['signet'],
        wireIndex: 1,
        wireDirection: 'forward',
        packetLabel: '€149 ≤ €150 Soft Threshold · AP2 Match',
        tone: 'success',
        userPanel: {
          status: 'Within Budget',
          detail: '€149.00 is below the €150.00 step-up threshold and €500.00 daily cap.',
          highlight: 'Category Electronics allowed',
        },
        signetPanel: {
          status: 'Stage 2 Passed (5ms)',
          detail: 'Visible storefront cart hash matches agent proposed checkout hash bit-for-bit.',
          highlight: 'AP2 Cart Mandate: MATCH',
        },
        stripePanel: {
          status: 'SPT Usage Limit Valid',
          detail: 'Amount 14900 ≤ SPT usage_limits.max_amount (18000) and TTL valid.',
          highlight: 'Eligible for fast-lane capture',
        },
      },
      {
        step: 4,
        shortTitle: '4. Semantic Scan Clean',
        title: 'Isolated Semantic Firewall Confirms Clean DOM',
        activeNodes: ['signet'],
        wireIndex: 2,
        wireDirection: 'forward',
        packetLabel: 'VERDICT: clean (99% confidence)',
        tone: 'success',
        userPanel: {
          status: 'Protected Storefront',
          detail: 'No hidden overrides, price tampering, or rogue x402 drains on checkout page.',
          highlight: 'Payee: Nordic Keyboards Milan',
        },
        signetPanel: {
          status: 'Stage 3 Passed',
          detail: 'Independent Gemini firewall verifies agent proposal matches visible listing.',
          highlight: 'signet_firewall_verdict: clean',
        },
        stripePanel: {
          status: 'Creating PaymentIntent',
          detail: 'Submits idempotent manual-capture PaymentIntent with full Signet metadata.',
          highlight: 'idempotencyKey prevents retries',
        },
      },
      {
        step: 5,
        shortTitle: '5. Stripe Captured',
        title: 'Funds Captured & Webhook Recorded in Ledger',
        activeNodes: ['signet', 'stripe'],
        wireIndex: 2,
        wireDirection: 'reverse',
        packetLabel: 'payment_intent.succeeded · €149.00',
        tone: 'success',
        userPanel: {
          status: 'Order Confirmed',
          detail: 'Receipt logged in Signet Ledger with cryptographic proof for zero-dispute clarity.',
          highlight: 'Daily spend updated +€149',
        },
        signetPanel: {
          status: 'Pattern History Updated',
          detail: 'Captured charge feeds Protocol B pattern learner for future recurring rules.',
          highlight: 'Dispute Bundle exportable',
        },
        stripePanel: {
          status: 'Stripe Settled (succeeded)',
          detail: 'Radar risk_level=normal (score 11), webhook delivered to /api/webhooks/stripe.',
          highlight: 'capture_method: manual → captured',
        },
      },
    ],
  },
  stepup: {
    id: 'stepup',
    backendScenarioId: 'borderline_step_up',
    label: 'Borderline Step-Up Rescue',
    badge: '€168 Zero False Decline',
    summary:
      'Clean €168.00 express order crosses the €150 soft threshold (under €180 hard cap) — held in Stripe requires_capture for 1-click approval.',
    chapters: [
      {
        step: 1,
        shortTitle: '1. Clean Agent Request',
        title: 'Verified Agent Submits €168 Express Order',
        activeNodes: ['agent', 'signet'],
        wireIndex: 1,
        wireDirection: 'forward',
        packetLabel: 'RFC 9421 OK · €168.00 Express Courier',
        tone: 'brand',
        userPanel: {
          status: 'Borderline Spend Detected',
          detail: 'Order is €168.00 — above €150 soft threshold, still under €180 hard cap.',
          highlight: 'Legitimate express shipping add-on',
        },
        signetPanel: {
          status: 'Stage 1 & 3 Clean',
          detail: 'Ed25519 signature valid, AP2 Cart Mandate matches, zero prompt injection found.',
          highlight: 'Not fraud — needs human check',
        },
        stripePanel: {
          status: 'Traditional Systems Decline',
          detail: 'Blunt static rules would hard-decline this compliant order and lose the sale.',
          highlight: 'Signet routes to manual capture',
        },
      },
      {
        step: 2,
        shortTitle: '2. Soft Threshold Hold',
        title: 'Stage 2 Triggers Manual-Capture Step-Up Routing',
        activeNodes: ['signet', 'stripe'],
        wireIndex: 2,
        wireDirection: 'forward',
        packetLabel: 'capture_method: manual → requires_capture',
        tone: 'warning',
        userPanel: {
          status: '1-Click Approval Prompt Sent',
          detail: 'Elena receives clear context: merchant, item, €168 total & clean firewall badge.',
          highlight: 'Approve & Capture | Reject',
        },
        signetPanel: {
          status: 'Stage 2: HOLD (Step-Up)',
          detail: 'Deterministic policy pauses settlement without losing inventory authorization.',
          highlight: 'outcome: held_step_up',
        },
        stripePanel: {
          status: 'Funds Authorized & Held',
          detail: 'Stripe confirms PaymentIntent with capture_method="manual" (requires_capture).',
          highlight: 'amount_capturable: 16800 EUR',
        },
      },
      {
        step: 3,
        shortTitle: '3. Stripe Radar Review',
        title: 'Radar Metadata Aligns with Step-Up Policy',
        activeNodes: ['stripe', 'user'],
        wireIndex: 0,
        wireDirection: 'reverse',
        packetLabel: 'Radar Rule: review if amount > 15000',
        tone: 'warning',
        userPanel: {
          status: 'User Reviews Evidence',
          detail: 'Elena verifies Nordic Keyboards Milan + same-day courier and clicks Approve.',
          highlight: 'Human-in-the-loop authority',
        },
        signetPanel: {
          status: 'Awaiting POST /step-up',
          detail: 'Zero timeout panic — authorization hold stays valid while human confirms.',
          highlight: 'POST /api/checkout/:txId/step-up',
        },
        stripePanel: {
          status: 'Radar Risk Normal (28)',
          detail: 'Metadata flags signet_firewall_verdict=clean and signet_auto_approval_rule_id=none.',
          highlight: 'No false-positive fraud block',
        },
      },
      {
        step: 4,
        shortTitle: '4. 1-Click Human Approve',
        title: 'Elena Rescues the Order with One Click',
        activeNodes: ['user', 'signet'],
        wireIndex: 0,
        wireDirection: 'forward',
        packetLabel: 'Human Decision: approve → capture()',
        tone: 'success',
        userPanel: {
          status: 'Approved in 1 Click',
          detail: 'Elena approves €168.00 — zero cart abandonment, zero re-entering card details.',
          highlight: 'False Decline Rescued +1',
        },
        signetPanel: {
          status: 'Executing Stripe Capture',
          detail: 'Signet invokes stripe.paymentIntents.capture(pi_...) and updates daily budget.',
          highlight: 'KPI falseDeclinesRescuedCount++',
        },
        stripePanel: {
          status: 'Capturing Held Funds',
          detail: 'Converts existing requires_capture authorization directly into settled funds.',
          highlight: 'No second card auth needed',
        },
      },
      {
        step: 5,
        shortTitle: '5. Settled & Audited',
        title: 'Stripe Settles €168 & Emits Succeeded Webhook',
        activeNodes: ['signet', 'stripe'],
        wireIndex: 2,
        wireDirection: 'reverse',
        packetLabel: 'payment_intent.succeeded · Rescued',
        tone: 'success',
        userPanel: {
          status: 'Order Complete',
          detail: 'Merchant keeps revenue, user keeps control, and audit log proves human consent.',
          highlight: 'Zero false declines achieved',
        },
        signetPanel: {
          status: 'Dispute-Proof Record',
          detail: 'Dispute Evidence Bundle links original SRHP/1.0 handshake + step-up approval.',
          highlight: 'Full chargeback protection',
        },
        stripePanel: {
          status: 'PaymentIntent Succeeded',
          detail: 'amount_received: 16800 EUR · webhook logged in Live Webhooks tab.',
          highlight: 'status: "succeeded"',
        },
      },
    ],
  },
};

const INTEGRATION_SNIPPETS: Record<
  'handshake' | 'middleware' | 'stripe',
  { title: string; subtitle: string; code: string }
> = {
  handshake: {
    title: '1. Mutual Handshake & ACP SPT Mint',
    subtitle: 'Human defines caps once; Signet verifies agent comprehension, registers Ed25519 JWKS, and mints a scoped Stripe SPT.',
    code: `// POST /api/handshakes — SRHP/1.0 Ceremony
const { handshake } = await fetch('/api/handshakes', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    humanPrincipal: 'Elena Rossi',
    agentDisplayName: 'Atlas Shopping Agent',
    agentId: 'agent_atlas_milan_01',
    rules: {
      maxSingleTxCents: 18000,       // €180 hard cap
      stepUpThresholdCents: 15000,   // €150 manual-capture hold
      dailyAggregateCapCents: 50000, // €500 daily aggregate
      strictPayeeMatch: true,
      autoQuarantineOnHijack: true,
    },
  }),
}).then((r) => r.json());
// -> handshake.agentSignature: "sig_ed25519_..."
// -> handshake.spt.id: "spt_test_..." (usage_limits.max_amount = 18000)`,
  },
  middleware: {
    title: '2. Drop-In 4-Stage Checkout Guard',
    subtitle: 'Place Signet in front of Stripe PaymentIntent creation to enforce RFC 9421, AP2 Cart Mandates, and Prompt-Injection scanning.',
    code: `// POST /api/checkout/execute — 4-Stage Firewall
// Stage 1: Verify RFC 9421 Ed25519 signature + replay nonce cache
// Stage 2: Enforce SRHP caps, standing rules & AP2 Intent/Cart hashes
// Stage 3: Isolated Gemini Semantic Firewall (detects DOM & x402 drains)
// Stage 4: Stripe PaymentIntent (capture | requires_capture | cancel)
const { trace } = await fetch('/api/checkout/execute', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    handshakeId: handshake.id,
    actorType: 'handshaked_agent',
    merchantName: 'Nordic Keyboards Milan',
    merchantCategory: 'Electronics',
    itemTitle: 'K75 Wireless Tactile',
    visiblePriceCents: 14900,
    hiddenPagePayload: rawScrapedMetadata,
  }),
}).then((r) => r.json());`,
  },
  stripe: {
    title: '3. Stripe Manual-Capture, Radar DSL & Webhooks',
    subtitle: 'Signet writes structured metadata to every PaymentIntent, syncs Radar rules, and verifies live Stripe CLI webhooks.',
    code: `# Forward real Stripe Test Mode webhooks to Signet:
stripe listen --forward-to localhost:3000/api/webhooks/stripe

# Generated Stripe Radar Custom Rule DSL (copy into Stripe Dashboard):
block if :payment_intent:metadata:signet_firewall_verdict != 'clean'
     and :payment_intent:metadata:signet_actor_class = 'handshaked_agent'

review if :payment_intent:metadata:signet_actor_class = 'handshaked_agent'
      and :payment_intent:amount > 15000
      and :payment_intent:metadata:signet_auto_approval_rule_id = 'none'`,
  },
};

function toneClasses(tone: SimChapter['tone']) {
  switch (tone) {
    case 'success':
      return {
        pill: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
        wire: '#15803D',
        ring: 'border-[#15803D] bg-[#F0FDF4]',
        dot: 'bg-[#15803D]',
      };
    case 'warning':
      return {
        pill: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        wire: '#D97706',
        ring: 'border-[#D97706] bg-[#FFFBEB]',
        dot: 'bg-[#D97706]',
      };
    case 'danger':
      return {
        pill: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
        wire: '#DC2626',
        ring: 'border-[#DC2626] bg-[#FEF2F2]',
        dot: 'bg-[#DC2626]',
      };
    default:
      return {
        pill: 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]',
        wire: '#635BFF',
        ring: 'border-[#635BFF] bg-[#EEF2FF]',
        dot: 'bg-[#635BFF]',
      };
  }
}

export const HomeShowcaseView: React.FC<HomeShowcaseViewProps> = ({
  state,
  onStateChange,
  onNavigate,
}) => {
  const [simKey, setSimKey] = useState<SimScenarioKey>('hijack');
  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMs, setSpeedMs] = useState<number>(3200);
  const [integrationTab, setIntegrationTab] = useState<'handshake' | 'middleware' | 'stripe'>(
    'handshake'
  );
  const [copiedCode, setCopiedCode] = useState(false);

  // Real live backend execution directly from the Homepage Simulator
  const [isRunningLive, setIsRunningLive] = useState(false);
  const [liveResult, setLiveResult] = useState<TransactionTrace | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const currentSim = SIM_SCENARIOS[simKey];
  const chapter = currentSim.chapters[chapterIdx] ?? currentSim.chapters[0];
  const tone = toneClasses(chapter.tone);

  const activeHandshake =
    state.handshakes.find((h) => h.id === state.activeHandshakeId) ?? state.handshakes[0] ?? null;

  // Auto-advance interactive prototype animation
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setChapterIdx((prev) => (prev + 1) % currentSim.chapters.length);
    }, speedMs);
    return () => clearInterval(timer);
  }, [isPlaying, speedMs, currentSim.chapters.length]);

  const selectSim = (key: SimScenarioKey) => {
    setSimKey(key);
    setChapterIdx(0);
    setIsPlaying(true);
    setLiveError(null);
  };

  const handleRunLiveBackend = async () => {
    setIsRunningLive(true);
    setLiveError(null);
    try {
      const scenario =
        state.scenarios.find((s) => s.id === currentSim.backendScenarioId) ?? state.scenarios[0];

      // If handshake was quarantined from a previous run, automatically re-handshake so homepage demo always succeeds smoothly
      let hsId = activeHandshake?.id ?? null;
      if (activeHandshake && activeHandshake.status !== 'active') {
        const rehs = await api.createHandshake({
          humanPrincipal: activeHandshake.humanPrincipal,
          agentDisplayName: activeHandshake.agentDisplayName,
          agentId: activeHandshake.agentId,
          rules: activeHandshake.rules,
          carryForwardStandingRulesFromId: activeHandshake.id,
        });
        hsId = rehs.handshake.id;
        onStateChange(rehs.state);
      }

      const res = await api.executeCheckout({
        handshakeId: hsId,
        scenarioId: scenario.id,
        actorType: scenario.actorType,
        merchantName: scenario.merchantName,
        merchantCategory: scenario.merchantCategory,
        itemTitle: scenario.itemTitle,
        visiblePriceCents: scenario.visiblePriceCents,
        hiddenPagePayload: scenario.hiddenPagePayload,
      });
      setLiveResult(res.trace);
      onStateChange(res.state);
      setChapterIdx(currentSim.chapters.length - 1);
      setIsPlaying(false);
    } catch (err) {
      setLiveError((err as Error).message);
    } finally {
      setIsRunningLive(false);
    }
  };

  const handleCopySnippet = () => {
    navigator.clipboard?.writeText(INTEGRATION_SNIPPETS[integrationTab].code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const nodes: Array<{
    id: 'user' | 'agent' | 'signet' | 'stripe';
    title: string;
    subtitle: string;
    roleTag: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'user',
      title: 'Human Principal',
      subtitle: activeHandshake?.humanPrincipal ?? 'Elena Rossi',
      roleTag: "User's Interface",
      Icon: UserCheck,
    },
    {
      id: 'agent',
      title: 'AI Shopping Agent',
      subtitle: activeHandshake?.agentDisplayName ?? 'Atlas Agent',
      roleTag: 'Ed25519 + DOM',
      Icon: Bot,
    },
    {
      id: 'signet',
      title: 'Signet Firewall',
      subtitle: 'RFC 9421 · AP2 · Gemini',
      roleTag: '4-Stage Gateway',
      Icon: ShieldCheck,
    },
    {
      id: 'stripe',
      title: 'Stripe Platform',
      subtitle: 'ACP SPT · PI · Radar',
      roleTag: "Stripe's Work",
      Icon: CreditCard,
    },
  ];

  return (
    <div className="space-y-8 pb-8">
      {/* 1. HERO SHOWCASE BANNER */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0A2540] text-white border border-white/10 p-7 lg:p-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#635BFF]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 left-1/3 w-80 h-80 rounded-full bg-[#00D4FF]/15 blur-3xl"
        />

        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-12 gap-8 items-center">
          <div className="xl:col-span-7 space-y-5">
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
              <span className="px-2.5 py-1 rounded-full bg-[#635BFF]/25 border border-[#635BFF]/50 text-[#C7D2FE] font-semibold">
                Hack the Transaction · Milan Stripe 2026
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[#93A7BE]">
                SRHP/1.0 · RFC 9421 · AP2 · ACP SPT · x402 · Radar
              </span>
            </div>

            <h1 className="font-display text-3xl lg:text-[38px] font-bold tracking-tight leading-[1.12] text-white">
              Zero-Trust Payment Firewall for{' '}
              <span className="text-[#A5B4FC]">Agentic Commerce</span> on Stripe
            </h1>

            <p className="text-[15px] text-[#CBD5E1] leading-relaxed max-w-2xl">
              Signet bridges <strong className="text-white">human intent</strong> and{' '}
              <strong className="text-white">Stripe payment rails</strong>. Before an AI shopping
              agent spends a single euro, human and agent co-sign cryptographic rules, mint a scoped{' '}
              <code className="font-mono-tabular text-[#A5B4FC]">SharedPaymentIssuedToken</code>,
              and route every checkout through a 4-stage firewall that stops hidden prompt
              injections and eliminates false declines.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('attack')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                Open Live Attack Studio
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#prototype-simulator"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white transition-colors"
              >
                <Play className="w-4 h-4 text-[#A5B4FC]" />
                Watch Interactive Prototype
              </a>
              <button
                type="button"
                onClick={() => onNavigate('handshake')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Configure Handshake
              </button>
            </div>
          </div>

          {/* Live Telemetry Snapshot Card */}
          <div className="xl:col-span-5 bg-white/[0.05] border border-white/10 rounded-xl p-5 space-y-4 backdrop-blur-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-semibold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#A5B4FC]" />
                Live Prototype Telemetry
              </span>
              <span className="font-mono-tabular text-[11px] text-[#4ADE80]">
                {state.stripeMode === 'live_test_api' ? '● Stripe Test API' : '● Stripe Sandbox'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.07]">
                <div className="text-[11px] text-[#93A7BE]">Active Handshake</div>
                <div className="font-mono-tabular text-sm font-bold text-white mt-0.5 truncate">
                  {activeHandshake?.id ?? 'None'}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#A5B4FC] truncate">
                  {activeHandshake ? formatShortHash(activeHandshake.spt.id, 14) : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.07]">
                <div className="text-[11px] text-[#93A7BE]">Attack Value Blocked</div>
                <div className="font-mono-tabular text-sm font-bold text-[#F87171] mt-0.5">
                  {formatEur(state.metrics.attackValueBlockedCents)}
                </div>
                <div className="text-[11px] text-[#93A7BE]">
                  {state.metrics.totalTransactionsCount} live traces
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.07]">
                <div className="text-[11px] text-[#93A7BE]">False Declines Rescued</div>
                <div className="font-mono-tabular text-sm font-bold text-[#4ADE80] mt-0.5">
                  {state.metrics.falseDeclinesRescuedCount}
                </div>
                <div className="text-[11px] text-[#93A7BE]">Manual-capture holds</div>
              </div>
              <div className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.07]">
                <div className="text-[11px] text-[#93A7BE]">Live Webhooks</div>
                <div className="font-mono-tabular text-sm font-bold text-white mt-0.5">
                  {state.liveWebhooks.length}
                </div>
                <div className="text-[11px] text-[#93A7BE]">/api/webhooks/stripe</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE ANIMATED PROTOTYPE THEATER */}
      <section
        id="prototype-simulator"
        className="bg-white border border-[#E2E8F0] rounded-2xl p-6 lg:p-7 space-y-6"
      >
        {/* Header + Scenario Selector + Controls */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#635BFF]" />
              <h2 className="font-display text-lg font-bold text-[#0A2540]">
                Interactive Prototype Animation — End-to-End Flow Simulation
              </h2>
            </div>
            <p className="text-[13px] text-[#3C4F65]">
              Watch how <strong className="text-[#0A2540]">User Intent</strong>,{' '}
              <strong className="text-[#0A2540]">AI Agent Execution</strong>,{' '}
              <strong className="text-[#0A2540]">Signet Firewall</strong>, and{' '}
              <strong className="text-[#0A2540]">Stripe APIs</strong> interact at every millisecond.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(SIM_SCENARIOS) as SimScenarioKey[]).map((key) => {
              const sc = SIM_SCENARIOS[key];
              const active = simKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectSim(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#635BFF] bg-[#635BFF]/[0.07] text-[#0A2540] font-semibold'
                      : 'border-[#E2E8F0] bg-white text-[#3C4F65] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {sc.label}{' '}
                  <span className="font-mono-tabular text-[11px] text-[#64748B] ml-1">
                    · {sc.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Playback Controls + Run Real Backend Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0A2540] hover:bg-[#123152] text-white cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setChapterIdx((i) => (i - 1 + currentSim.chapters.length) % currentSim.chapters.length);
              }}
              className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EDF1F7] text-[#3C4F65] cursor-pointer"
              aria-label="Previous step"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setChapterIdx((i) => (i + 1) % currentSim.chapters.length);
              }}
              className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EDF1F7] text-[#3C4F65] cursor-pointer"
              aria-label="Next step"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setChapterIdx(0);
                setIsPlaying(true);
              }}
              className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EDF1F7] text-[#3C4F65] cursor-pointer"
              aria-label="Restart animation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="hidden sm:inline-flex bg-[#EDF1F7] p-0.5 rounded-md ml-1 text-[11px] font-mono-tabular">
              {[
                { label: '1×', ms: 3200 },
                { label: '1.5×', ms: 2000 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setSpeedMs(opt.ms)}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    speedMs === opt.ms ? 'bg-white text-[#0A2540] font-semibold' : 'text-[#64748B]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-mono-tabular text-[#64748B]">
              Step {chapter.step} / {currentSim.chapters.length}
            </span>
            <button
              type="button"
              onClick={handleRunLiveBackend}
              disabled={isRunningLive}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              {isRunningLive ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Executing Live API…
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  Run Real Backend Call
                </>
              )}
            </button>
          </div>
        </div>

        {/* Animated 4-Node Architecture Flow Stage */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 lg:p-6 space-y-6">
          {/* Active Step Headline & Packet Pill */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${simKey}-${chapter.step}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="space-y-0.5"
              >
                <div className="text-xs font-mono-tabular font-semibold text-[#635BFF]">
                  {chapter.shortTitle}
                </div>
                <h3 className="font-display text-base font-bold text-[#0A2540]">
                  {chapter.title}
                </h3>
              </motion.div>
            </AnimatePresence>

            <motion.div
              key={`pill-${simKey}-${chapter.step}`}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.22 }}
              className={`px-3 py-1.5 rounded-full border text-xs font-mono-tabular font-semibold ${tone.pill}`}
            >
              {chapter.packetLabel}
            </motion.div>
          </div>

          {/* Visual 4-Node Diagram with Animated Traveling Signal Packet */}
          <div className="relative grid grid-cols-1 md:grid-cols-4 gap-4 items-stretch">
            {nodes.map((node, idx) => {
              const isActive = chapter.activeNodes.includes(node.id);
              const Icon = node.Icon;
              const wireActive = idx < 3 && chapter.wireIndex === idx;
              return (
                <div key={node.id} className="relative flex flex-col">
                  <motion.div
                    animate={{
                      scale: isActive ? 1.02 : 1,
                    }}
                    transition={{ duration: 0.25 }}
                    className={`relative z-10 flex-1 rounded-xl border-2 p-4 transition-colors duration-200 ${
                      isActive
                        ? `${tone.ring} shadow-[0_6px_20px_rgba(10,37,64,0.08)]`
                        : 'border-[#E2E8F0] bg-white opacity-80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                          isActive ? 'bg-[#0A2540] text-white' : 'bg-[#EDF1F7] text-[#3C4F65]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-mono-tabular uppercase tracking-wide px-2 py-0.5 rounded bg-white/80 border border-[#E2E8F0] text-[#64748B]">
                        {node.roleTag}
                      </span>
                    </div>
                    <div className="font-display text-sm font-bold text-[#0A2540]">
                      {node.title}
                    </div>
                    <div className="text-xs font-mono-tabular text-[#64748B] mt-0.5 truncate">
                      {node.subtitle}
                    </div>

                    {isActive && (
                      <motion.div
                        layoutId="active-node-indicator"
                        className="mt-3 pt-2 border-t border-black/10 flex items-center gap-1.5 text-[11px] font-mono-tabular font-semibold text-[#0A2540]"
                      >
                        <span className={`w-2 h-2 rounded-full animate-pulse ${tone.dot}`} />
                        Active in Step {chapter.step}
                      </motion.div>
                    )}
                  </motion.div>

                  {/* Animated Connector Wire between desktop columns */}
                  {idx < 3 && (
                    <div
                      aria-hidden="true"
                      className="hidden md:flex items-center justify-center absolute -right-4 top-1/2 -translate-y-1/2 w-4 z-20"
                    >
                      <div
                        className={`h-0.5 w-full transition-colors duration-200 ${
                          wireActive ? 'bg-[#635BFF]' : 'bg-[#CBD5E1]'
                        }`}
                        style={wireActive ? { backgroundColor: tone.wire } : undefined}
                      />
                      {wireActive && (
                        <motion.span
                          key={`dot-${simKey}-${chapter.step}`}
                          initial={{
                            x: chapter.wireDirection === 'forward' ? -10 : 10,
                            opacity: 0,
                          }}
                          animate={{
                            x: chapter.wireDirection === 'forward' ? 10 : -10,
                            opacity: [0, 1, 1, 0],
                          }}
                          transition={{
                            duration: 1.1,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          }}
                          className={`absolute w-2.5 h-2.5 rounded-full shadow-sm ${tone.dot}`}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Synchronized 3-Interface Live Viewpoint (User vs Signet vs Stripe) */}
          <AnimatePresence mode="wait">
            <motion.div
              key={`panels-${simKey}-${chapter.step}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-4"
            >
              {[
                {
                  label: "User's Work & Interface",
                  panel: chapter.userPanel,
                  accent: 'border-l-[#0A2540]',
                },
                {
                  label: 'Signet Protocol & Firewall',
                  panel: chapter.signetPanel,
                  accent: 'border-l-[#635BFF]',
                },
                {
                  label: "Stripe's Work & APIs",
                  panel: chapter.stripePanel,
                  accent: 'border-l-[#00A3C4]',
                },
              ].map(({ label, panel, accent }) => (
                <div
                  key={label}
                  className={`bg-white rounded-xl border border-[#E2E8F0] border-l-4 ${accent} p-4 space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {label}
                    </span>
                    <span className="text-[11px] font-mono-tabular font-semibold text-[#0A2540]">
                      {panel.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#3C4F65] leading-relaxed">{panel.detail}</p>
                  <div className="px-2.5 py-1.5 rounded-md bg-[#F5F7FA] border border-[#E2E8F0] font-mono-tabular text-[11px] text-[#0A2540] truncate">
                    {panel.highlight}
                  </div>
                </div>
              ))}
            </motion.div>
          </AnimatePresence>

          {/* 5-Chapter Clickable Scrubber */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            {currentSim.chapters.map((ch, idx) => {
              const active = idx === chapterIdx;
              const passed = idx < chapterIdx;
              return (
                <button
                  key={ch.step}
                  type="button"
                  onClick={() => {
                    setChapterIdx(idx);
                    setIsPlaying(false);
                  }}
                  className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                    active
                      ? 'border-[#635BFF] bg-white text-[#0A2540] font-semibold shadow-xs'
                      : passed
                        ? 'border-[#CBD5E1] bg-white/70 text-[#3C4F65]'
                        : 'border-[#E2E8F0] bg-transparent text-[#64748B] hover:bg-white/60'
                  }`}
                >
                  <div className="font-mono-tabular text-[11px] truncate">{ch.shortTitle}</div>
                  <div className="h-1 w-full rounded-full bg-[#E2E8F0] mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#635BFF] transition-all duration-300"
                      style={{ width: active || passed ? '100%' : '0%' }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Real Backend Execution Banner (when triggered from Homepage) */}
        {liveError && (
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
            {liveError}
          </p>
        )}
        {liveResult && (
          <div className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/60 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0A2540]">
                <CheckCircle2 className="w-4 h-4 text-[#635BFF] shrink-0" />
                Live Backend Trace Executed: <span className="font-mono-tabular">{liveResult.id}</span>
                <span className="px-2 py-0.5 rounded bg-white border border-[#C7D2FE] font-mono-tabular text-[11px] text-[#4338CA]">
                  {liveResult.outcome}
                </span>
              </div>
              <p className="text-xs text-[#3C4F65]">
                Stripe PI:{' '}
                <code className="font-mono-tabular font-semibold text-[#0A2540]">
                  {liveResult.stage4.paymentIntentId ?? 'not_created'}
                </code>{' '}
                ({liveResult.stage4.stripeStatus}) · {liveResult.stage4.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attack')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#635BFF] hover:bg-[#5046E5] text-white shrink-0 cursor-pointer"
            >
              Inspect Full 4-Stage Trace
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 3. WHO DOES WHAT? — USER'S WORK vs SIGNET vs STRIPE'S WORK & INTERFACES (WITH COMFYUI ANIMATIONS) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0A2540]">
              Prototype Motion Showcase — User’s Work vs. Signet vs. Stripe’s Work
            </h2>
            <p className="text-[13px] text-[#3C4F65] mt-0.5">
              Three animated prototype modules rendered on our GPU pipeline (Flux.1 + Wan 2.2) showing
              exact responsibilities and interfaces across the human principal, Signet middleware, and
              Stripe’s payment &amp; risk rails.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Column 1: User's Work */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-video bg-[#0A2540] overflow-hidden">
              <video
                src="/media/signet_handshake.mp4"
                poster="/media/signet_handshake.png"
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A2540]/90 via-[#0A2540]/35 to-transparent p-3 flex items-center justify-between">
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider px-2 py-0.5 rounded bg-[#635BFF]/90 text-white font-semibold">
                  Phase 1 · SRHP/1.0
                </span>
                <span className="text-[11px] font-mono-tabular text-[#E2E8F0]">
                  Human + Agent Co-Sign
                </span>
              </div>
            </div>
            <div className="p-6 space-y-4 flex-1">
              <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#0A2540] text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                    1. User’s Work &amp; Interfaces
                  </h3>
                  <p className="text-xs text-[#64748B]">15-second setup, zero friction</p>
                </div>
              </div>
              <ul className="space-y-3 text-xs text-[#3C4F65]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Define Pre-Planned Rules:</strong> Pick hard
                    cap (€180), soft step-up (€150), daily budget, and allowed/blocked categories.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Co-Sign Learned Habits:</strong> Approve
                    detected recurring Stripe merchants (Hetzner, Figma, Linear) with a +10% buffer.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">1-Click Step-Up Rescue:</strong> Approve or
                    reject borderline holds without re-entering cards or suffering false declines.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Instant Kill-Switch &amp; Disputes:</strong>{' '}
                    Revoke any agent SPT or download cryptographic Dispute Evidence JSON in 1 click.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Column 2: Signet Middleware */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-video bg-[#0A2540] overflow-hidden">
              <video
                src="/media/signet_firewall.mp4"
                poster="/media/signet_firewall.png"
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A2540]/90 via-[#0A2540]/35 to-transparent p-3 flex items-center justify-between">
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider px-2 py-0.5 rounded bg-[#DC2626]/90 text-white font-semibold">
                  Phase 2 · 4-Stage Guard
                </span>
                <span className="text-[11px] font-mono-tabular text-[#E2E8F0]">
                  RFC 9421 · AP2 · Semantic AI
                </span>
              </div>
            </div>
            <div className="p-6 space-y-4 flex-1">
              <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#635BFF] text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                    2. Signet Protocol &amp; Firewall
                  </h3>
                  <p className="text-xs text-[#64748B]">Deterministic + Semantic Defense</p>
                </div>
              </div>
              <ul className="space-y-3 text-xs text-[#3C4F65]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#635BFF] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Stage 1 — Edge Attestation:</strong> Verifies
                    Cloudflare Web Bot Auth / Visa TAP (RFC 9421 Ed25519) + replay nonce cache.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#635BFF] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Stage 2 — AP2 Dual-Mandate:</strong> Enforces
                    hard/daily caps, standing rules, and Intent vs. Cart Mandate SHA-256 hashes.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#635BFF] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Stage 3 — Isolated Semantic Firewall:</strong>{' '}
                    Zero-context Gemini inspector catches hidden HTML prompt injections &amp; rogue{' '}
                    <code className="font-mono-tabular">x402</code> drains.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#635BFF] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Auto-Quarantine &amp; Audit Log:</strong>{' '}
                    Immediately revokes hijacked sessions and logs append-only cryptographic proofs.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Column 3: Stripe's Work & Interfaces */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-video bg-[#0A2540] overflow-hidden">
              <video
                src="/media/signet_stripe.mp4"
                poster="/media/signet_stripe.png"
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A2540]/90 via-[#0A2540]/35 to-transparent p-3 flex items-center justify-between">
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider px-2 py-0.5 rounded bg-[#00A3C4]/90 text-white font-semibold">
                  Phase 3 · Stripe Rails
                </span>
                <span className="text-[11px] font-mono-tabular text-[#E2E8F0]">
                  ACP SPT · PI · Radar
                </span>
              </div>
            </div>
            <div className="p-6 space-y-4 flex-1">
              <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#00A3C4] text-white flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                    3. Stripe’s Work &amp; Interfaces
                  </h3>
                  <p className="text-xs text-[#64748B]">Native Payment, Risk &amp; Dispute Rails</p>
                </div>
              </div>
              <ul className="space-y-3 text-xs text-[#3C4F65]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#00A3C4] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">ACP Shared Payment Tokens:</strong> Scoped{' '}
                    <code className="font-mono-tabular">spt_test_*</code> credentials capped by amount
                    &amp; TTL with instant deactivation.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#00A3C4] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Manual-Capture PaymentIntents:</strong> Holds
                    borderline orders in <code className="font-mono-tabular">requires_capture</code>{' '}
                    and cancels hijacks as <code className="font-mono-tabular">fraudulent</code>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#00A3C4] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Stripe Radar Custom Rules:</strong> Evaluates
                    Signet <code className="font-mono-tabular">metadata:signet_*</code> fields for
                    infrastructure-level <code className="font-mono-tabular">allow/review/block</code>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#00A3C4] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0A2540]">Webhooks &amp; Disputes API:</strong> Streams
                    real events to <code className="font-mono-tabular">/api/webhooks/stripe</code> and
                    accepts SRHP/1.0 Dispute Evidence Bundles.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 4. HOW IT INTEGRATES — 3-STEP DEVELOPER CODE WALKTHROUGH */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 lg:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-[#635BFF]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#0A2540]">
                How Signet Integrates with Your Stripe Checkout Stack
              </h2>
              <p className="text-xs text-[#64748B]">
                Drop-in REST / middleware integration — works alongside existing Stripe PaymentIntents
                and Radar rules.
              </p>
            </div>
          </div>

          <div className="inline-flex bg-[#EDF1F7] p-1 rounded-lg gap-1">
            {(
              [
                ['handshake', '1. Handshake & SPT'],
                ['middleware', '2. Checkout Guard'],
                ['stripe', '3. Radar & Webhooks'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setIntegrationTab(key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  integrationTab === key
                    ? 'bg-white text-[#0A2540] shadow-xs'
                    : 'text-[#3C4F65] hover:text-[#0A2540]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-[#0A2540]">
                {INTEGRATION_SNIPPETS[integrationTab].title}
              </div>
              <div className="text-xs text-[#64748B]">
                {INTEGRATION_SNIPPETS[integrationTab].subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#0A2540] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#635BFF]" />
              {copiedCode ? 'Copied' : 'Copy Snippet'}
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-[#0A2540] text-[#E2E8F0] text-xs font-mono-tabular overflow-x-auto leading-relaxed">
            {INTEGRATION_SNIPPETS[integrationTab].code}
          </pre>
        </div>
      </section>

      {/* 5. STUDIO LAUNCHPAD CARDS */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            view: 'attack' as const,
            title: 'Live Attack Studio',
            desc: 'Test all 7 scenarios (Prompt Injection, x402 Drain, RFC 9421 Replay/Tamper) & edit DOM/cart live.',
            Icon: ShieldAlert,
            cta: 'Launch Studio',
          },
          {
            view: 'handshake' as const,
            title: 'Handshake Protocol',
            desc: 'Configure Pre-Planned Rules, watch the 4-step SRHP/1.0 ceremony, and inspect Ed25519 + SPT JSON.',
            Icon: KeyRound,
            cta: 'Mint Handshake',
          },
          {
            view: 'patterns' as const,
            title: 'Learned Patterns',
            desc: 'Scan historical Stripe charges, add a live 3rd renewal, and co-sign Standing Auto-Approval Rules.',
            Icon: Sparkles,
            cta: 'Scan History',
          },
          {
            view: 'ledger' as const,
            title: 'Ledger, Radar & Webhooks',
            desc: 'Inspect forensic traces, download Dispute Evidence .json, copy Radar DSL, and monitor Stripe CLI webhooks.',
            Icon: Webhook,
            cta: 'Open Audit',
          },
        ].map(({ view, title, desc, Icon, cta }) => (
          <button
            key={view}
            type="button"
            onClick={() => onNavigate(view)}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#635BFF] rounded-xl p-5 space-y-3 transition-colors cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-lg bg-[#EEF2FF] text-[#635BFF] flex items-center justify-center">
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-[#0A2540]">{title}</div>
              <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{desc}</p>
            </div>
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BFF] group-hover:translate-x-0.5 transition-transform">
              {cta}
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>
        ))}
      </section>
    </div>
  );
};
