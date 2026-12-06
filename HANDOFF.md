# Signet — Agent & Engineering Handoff Guide

This document is written so another AI agent or engineer can take over Signet immediately with zero context loss.

---

## 1. Current Build Status

- **Live Production URL**: `https://signet-eight-eta.vercel.app` (Vercel Serverless Express + Vite static build).
- **Stack**: React 19 + Vite 6 + Tailwind CSS v4 + TypeScript (`strict: true`) + Express 4 + `stripe` SDK + `@google/genai` SDK (with OpenRouter Free fallback).
- **AI Defense Runtime**: Primary Google Gemini **`gemini-3.1-flash-lite-preview`** with `ThinkingLevel.MINIMAL` (~850–970 ms end-to-end checkout), secondary OpenRouter Free (`openrouter/free`), and always-on deterministic 5-Layer Defense + Merchant Intelligence engine.
- **State**: Fully typechecked (`npm run typecheck`), production-built (`npm run build`), verified end-to-end locally & on Vercel.
- **Server Port**: `3000` locally (configurable via `PORT` in `.env`).
- **Secrets Policy**: `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `SIGNET_SIGNING_SECRET` are strictly server-side (`process.env`). Never commit `.env` or expose secrets to `src/`.

---

## 2. Repository Map

```text
signet/
├── api/
│   └── index.ts                     # Vercel Serverless entrypoint exporting createApiApp()
├── shared/
│   └── types.ts                     # Single source of truth for all domain, SRHP/1.0, ACP SPT, Merchant Intel & API types
├── server/
│   ├── app.ts                       # Shared Express API routes (/api/*, /api/webhooks/stripe, /.well-known JWKS)
│   ├── index.ts                     # Local Node server (Vite dev middleware & prod static serving on port 3000)
│   ├── seed.ts                      # Default active handshake (hs_milan_001), 14 historical Stripe charges, 7 scenarios
│   ├── store.ts                     # In-memory SignetStore + 4-Stage Checkout Defense Pipeline + Step-Up & Approved Stores
│   └── services/
│       ├── crypto.ts                # Canonical JSON, SHA-256 rulesHash, real Ed25519 RFC 9421 sign/verify, AP2 mandates, SPT minting
│       ├── geminiService.ts         # 5-Layer Prompt Injection Defense + Gemini 3.1 Flash-Lite (MINIMAL) + OpenRouter fallback
│       ├── openRouterService.ts     # Resilient OpenRouter :free multi-model failover client
│       ├── merchantIntel.ts         # 5-Dimension Merchant Intelligence & Brand Impersonation (Levenshtein + reputation)
│       ├── stripeService.ts         # Real Stripe Test Mode API (manual capture, Customer, Radar outcome, webhooks) + Sandbox
│       ├── patternEngine.ts         # Parallel deterministic cadence/CV clustering (>=3 charges, <=25% CV, +10% buffer)
│       └── radarRules.ts            # Live Stripe Radar DSL generator (incl. Merchant Integrity rule) + Dispute Evidence Builder
├── src/
│   ├── main.tsx                     # React entry point
│   ├── index.css                    # Tailwind v4 + Stripe studio CSS variables, typography, no-spinner inputs
│   ├── App.tsx                      # Full-screen Home front door + 4-tab Technical Studio shell & Reset Demo button
│   ├── lib/
│   │   ├── api.ts                   # Typed fetch wrapper for all /api/* endpoints
│   │   └── format.ts                # Euro currency, short hash, timestamp formatters
│   └── components/
│       ├── HomeShowcaseView.tsx     # Home Demo (/): 2-col Prompt + Active Agent Protection + live Your Approved List + Phase 1/2 diagrams
│       ├── v2/                      # Alternate obsidian dark-theme frontend served at /v2
│       ├── AttackStudioView.tsx     # Tab 1 (Attack Lab): 7 scenarios, editable hidden payload, RFC 9421 tamper/replay, 4-stage trace
│       ├── HandshakeView.tsx        # Tab 2 (Spending Rules): SRHP/1.0 builder, Ed25519 co-signature transcript & ACP SPT JSON
│       ├── LearnedPatternsView.tsx  # Tab 3 (Auto-Pay Bills): Historical Stripe ledger, Scan History, Add Charge, Standing Rules
│       └── LedgerAuditView.tsx      # Tab 4 (History & Radar): KPIs, Transaction Ledger, Dispute JSON export, Webhooks, Radar DSL
├── docs/
│   └── signet-demo.gif              # Pitch demo recording embedded in README.md
├── vercel.json                      # Vercel Vite build + /api/* & /.well-known rewrites
├── PROTOCOLS.md                     # Cloudflare Web Bot Auth (RFC 9421), Visa TAP, AP2, ACP, Agent Pay & x402 reference
├── .env.example                     # Environment variable template
├── README.md                        # Judge-facing overview, pitch diagrams & setup guide
└── HANDOFF.md                       # This engineering takeover guide
```

---

## 3. Data Flow & Service Interaction Diagram

```mermaid
flowchart TB
    subgraph Client["React 19 Studio (src/)"]
        V0["HomeShowcaseView.tsx (Prompt + Approved List)"]
        V1["AttackStudioView.tsx"]
        V2["HandshakeView.tsx"]
        V3["LearnedPatternsView.tsx"]
        V4["LedgerAuditView.tsx"]
        API["src/lib/api.ts"]
        V0 & V1 & V2 & V3 & V4 --> API
    end

    subgraph Server["Express API (server/app.ts · Local & Vercel)"]
        Store["SignetStore (server/store.ts)"]
        Crypto["crypto.ts (SRHP/1.0 + Ed25519 RFC 9421 + AP2 + SPT)"]
        Intel["merchantIntel.ts (5D Merchant Integrity)"]
        Pattern["patternEngine.ts"]
        Radar["radarRules.ts (DSL + Disputes)"]
        Gemini["geminiService.ts (5-Layer Defense)"]
        StripeSvc["stripeService.ts (Test API / Sandbox / Webhooks)"]

        API -->|"REST JSON /api/*"| Store
        Store --> Crypto
        Store --> Intel
        Store --> Pattern
        Store --> Gemini
        Store --> StripeSvc
        Pattern --> Gemini
        Store --> Radar
    end

    StripeSvc -->|"sk_test_* (optional)"| StripeAPI["Stripe Test Mode API (PaymentIntents + Customer + Webhooks)"]
    Gemini -->|"GEMINI_API_KEY (primary)"| GeminiAPI["Google Gemini API (gemini-3.1-flash-lite-preview · MINIMAL)"]
    Gemini -.->|"OPENROUTER_API_KEY (fallback)"| OpenRouterAPI["OpenRouter Free Models"]
```

---

## 4. Complete REST API Contract (`/api/*`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check (`{ ok: true, service: "signet" }`). |
| `GET /.well-known/http-message-signatures-directory` | Live **Cloudflare Web Bot Auth / Visa TAP (RFC 9421)** Ed25519 JWKS directory (`application/http-message-signatures-directory+json`). |
| `GET /api/state` | Full hydrated `StudioState` snapshot (handshakes, transactions, history, proposals, policy, metrics, scenarios, liveWebhooks). |
| `GET /api/radar-rules` | Dynamically generated Stripe Radar Custom Rules DSL (including Merchant Integrity rule) from current `RoutingPolicy` + active handshake. |
| `POST /api/handshakes` | Runs 4-step `SRHP/1.0` ceremony (`{ humanPrincipal, agentDisplayName, agentId, rules, carryForwardStandingRulesFromId }`) and mints `spt_test_*`. |
| `POST /api/handshakes/:id/revoke` | Manually revokes handshake & sets `spt.status = "deactivated"`. |
| `POST /api/checkout/execute` | Runs full 4-Stage Pipeline (`RFC 9421 Attestation -> Rules & AP2 -> 5-Layer Firewall & Merchant Intel -> Stripe PI`). |
| `POST /api/checkout/:txId/step-up` | Resolves `held_step_up` (`{ decision: "approve" \| "reject" }`) via Stripe `capture()` or `cancel()`. |
| `GET /api/transactions/:txId/dispute-evidence` | Returns `DisputeEvidenceBundle` JSON formatted for Stripe Disputes. |
| `POST /api/patterns/scan` | Runs parallel deterministic cadence/variance detection + AI rationale copy over `historicalPayments`. |
| `POST /api/patterns/history` | Appends a simulated historical charge (`{ merchantName, merchantCategory, amountCents, date }`). |
| `POST /api/patterns/:proposalId/decide` | `{ decision: "approve" \| "dismiss" }`. On approve, appends `RULE_AMENDMENT_COSIGNED` & recomputes `rulesHash`. |
| `POST /api/patterns/rules` | Directly adds/updates a user-approved trusted store (`{ merchantName, merchantCategory, maxApprovedAmountCents }`) from the homepage Approved List. |
| `POST /api/patterns/rules/:ruleId/revoke` | Revokes an active `StandingAutoApprovalRule` and logs `RULE_REVOKED`. |
| `POST /api/webhooks/stripe` | Real Stripe Webhook receiver with raw-body `stripe.webhooks.constructEvent` signature verification. |
| `PATCH /api/policy` | Updates `RoutingPolicy` flags & `semanticFirewallSensitivity` (`balanced` \| `strict`). |
| `POST /api/demo/reset` | Resets all in-memory state cleanly to initial seeded state. |

---

## 5. Key Architectural Invariants (Do Not Break)

1. **Stripe `confirm: true` requires `allow_redirects: "never"`**: In `server/services/stripeService.ts`, `automatic_payment_methods: { enabled: true, allow_redirects: "never" }` is required so `pm_card_visa` confirms synchronously in Test Mode without throwing a `return_url` error.
2. **Blocked Hijacks Create Unconfirmed PIs Before Cancel**: `createAndCancelFraudulentIntent` passes `confirm: false` and immediately calls `paymentIntents.cancel(id, { cancellation_reason: "fraudulent" })`. This leaves a real canceled audit entry in the Stripe Dashboard without placing a card authorization hold.
3. **Deterministic Enforcement Always Runs Server-Side**: Caps, daily aggregate spend, category allowlists, AP2 Cart Mandate hashes, Merchant Integrity blocks, payee matching, and standing rule ceilings are enforced deterministically in `server/store.ts` before Stripe `capture()`. Never rely solely on LLM output.
4. **Gemini 3 Low-Latency Configuration**: Always keep `thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }` (never legacy `thinkingBudget`) and capped `maxOutputTokens` on `gemini-3.1-flash-lite-preview` calls in `server/services/geminiService.ts` to maintain sub-second checkout responses.
5. **Untrusted Prompt-Injection Rendering**: All `hiddenPagePayload` and `extractedInjectedSpan` strings render strictly as escaped React text nodes, never `dangerouslySetInnerHTML`.
6. **Graceful Offline Fallbacks**: If `STRIPE_SECRET_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY` are missing or rate-limited, the app automatically falls back to identical-schema Sandbox / deterministic defense so live demos never break.
