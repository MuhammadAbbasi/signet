# Signet — Agent & Engineering Handoff Guide

This document is written so another AI agent or engineer can take over Signet immediately with zero context loss.

---

## 1. Current Build Status

- **Stack**: React 19 + Vite 6 + Tailwind CSS v4 + TypeScript (`strict: true`) + Express 4 + `stripe` SDK + `@google/genai` SDK.
- **State**: Fully scaffolded, typechecked (`npm run typecheck`), built (`npm run build`), and end-to-end verified against live HTTP endpoints.
- **Server Port**: `3000` (configurable via `PORT` in `.env`).
- **Secrets Policy**: `STRIPE_SECRET_KEY`, `GEMINI_API_KEY`, and `SIGNET_SIGNING_SECRET` are strictly server-side (`process.env`). Never expose them to `src/`.

---

## 2. Repository Map

```text
c:\Users\me\signet\
├── shared/
│   └── types.ts                     # Single source of truth for all domain, SRHP/1.0, ACP SPT & API types
├── server/
│   ├── index.ts                     # Express app, all /api/* routes, Vite dev middleware & prod static serving
│   ├── seed.ts                      # Default active handshake (hs_milan_001), 14 synthetic Stripe charges, 6 scenarios
│   ├── store.ts                     # In-memory SignetStore + 4-Stage Checkout Defense Pipeline + Step-Up resolution
│   └── services/
│       ├── crypto.ts                # Canonical JSON, SHA-256 rulesHash, HMAC-SHA256 co-signatures, SPT minting
│       ├── geminiService.ts         # 4 isolated Gemini roles + deterministic fallbacks when GEMINI_API_KEY is unset
│       ├── stripeService.ts         # Real Stripe Test Mode API (manual capture, Customer, Radar outcome) + Sandbox
│       ├── patternEngine.ts         # Deterministic cadence/CV clustering (>=3 charges, <=25% CV, +10% buffer)
│       └── radarRules.ts            # Live Stripe Radar DSL generator + Stripe Dispute Evidence Bundle builder
├── src/
│   ├── main.tsx                     # React entry point
│   ├── index.css                    # Tailwind v4 + Stripe studio CSS variables & typography
│   ├── App.tsx                      # 240px sidebar, 3-zone top bar, view routing, Reset Demo button
│   ├── lib/
│   │   ├── api.ts                   # Typed fetch wrapper for all /api/* endpoints
│   │   └── format.ts                # Euro currency, short hash, timestamp formatters
│   └── components/
│       ├── HandshakeView.tsx        # View 1: SRHP/1.0 Pre-Planned Rules builder & 4-step ceremony transcript
│       ├── AttackStudioView.tsx     # View 2: 6 scenarios, editable hidden payload, live 4-stage trace & step-up
│       ├── LearnedPatternsView.tsx  # View 3: Historical Stripe ledger, Scan History, Add Charge, Standing Rules
│       └── LedgerAuditView.tsx      # View 4: KPIs, Transaction Ledger + Dispute Export, Audit Log, Radar DSL
├── implementation_plan.md           # Original hackathon blueprint
├── PROTOCOLS.md                     # Cloudflare Web Bot Auth (RFC 9421), Visa TAP, AP2, ACP, Agent Pay & x402 reference
├── .env.example                     # Environment variable template
├── README.md                        # Judge-facing overview & 3-minute demo script
└── HANDOFF.md                       # This engineering takeover guide
```

---

## 3. Data Flow & Service Interaction Diagram

```mermaid
flowchart TB
    subgraph Client["React 19 Studio (src/)"]
        V1["HandshakeView.tsx"]
        V2["AttackStudioView.tsx"]
        V3["LearnedPatternsView.tsx"]
        V4["LedgerAuditView.tsx"]
        API["src/lib/api.ts"]
        V1 & V2 & V3 & V4 --> API
    end

    subgraph Server["Express Server (server/index.ts · Port 3000)"]
        Store["SignetStore (server/store.ts)"]
        Crypto["crypto.ts (SRHP/1.0 + SPT)"]
        Pattern["patternEngine.ts"]
        Radar["radarRules.ts (DSL + Disputes)"]
        Gemini["geminiService.ts (4 Isolated Roles)"]
        StripeSvc["stripeService.ts (Test API / Sandbox)"]

        API -->|"REST JSON /api/*"| Store
        Store --> Crypto
        Store --> Pattern
        Store --> Gemini
        Store --> StripeSvc
        Pattern --> Gemini
        Store --> Radar
    end

    StripeSvc -->|"sk_test_* (optional)"| StripeAPI["Stripe Test Mode API (PaymentIntents + Customer)"]
    Gemini -->|"GEMINI_API_KEY (optional)"| GeminiAPI["Google Gemini API (@google/genai)"]
```

---

## 4. Complete REST API Contract (`/api/*`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check (`{ ok: true, service: "signet" }`). |
| `GET /.well-known/http-message-signatures-directory` | Live **Cloudflare Web Bot Auth / Visa TAP (RFC 9421)** Ed25519 JWKS directory (`application/http-message-signatures-directory+json`). |
| `GET /api/state` | Full hydrated `StudioState` snapshot (handshakes, transactions, history, proposals, policy, metrics, scenarios). |
| `GET /api/radar-rules` | Dynamically generated Stripe Radar Custom Rules DSL from current `RoutingPolicy` + active handshake. |
| `POST /api/handshakes` | Runs 4-step `SRHP/1.0` ceremony (`{ humanPrincipal, agentDisplayName, agentId, rules }`) and mints `spt_test_*`. |
| `POST /api/handshakes/:id/revoke` | Manually revokes handshake & sets `spt.status = "deactivated"`. |
| `POST /api/checkout/execute` | Runs full 4-Stage Pipeline (`Attestation -> Rules -> AI Shopping + Firewall -> Stripe PI`). |
| `POST /api/checkout/:txId/step-up` | Resolves `held_step_up` (`{ decision: "approve" \| "reject" }`) via Stripe `capture()` or `cancel()`. |
| `GET /api/transactions/:txId/dispute-evidence` | Returns `DisputeEvidenceBundle` JSON formatted for Stripe Disputes. |
| `POST /api/patterns/scan` | Runs deterministic cadence/variance detection + Gemini rationale copy over `historicalPayments`. |
| `POST /api/patterns/history` | Appends a simulated historical charge (`{ merchantName, merchantCategory, amountCents, date }`). |
| `POST /api/patterns/:proposalId/decide` | `{ decision: "approve" \| "dismiss" }`. On approve, appends `RULE_AMENDMENT_COSIGNED` & recomputes `rulesHash`. |
| `POST /api/patterns/rules/:ruleId/revoke` | Revokes an active `StandingAutoApprovalRule` and logs `RULE_REVOKED`. |
| `PATCH /api/policy` | Updates `RoutingPolicy` flags & `semanticFirewallSensitivity` (`balanced` \| `strict`). |
| `POST /api/demo/reset` | Resets all in-memory state cleanly to initial seeded state. |

---

## 5. Key Architectural Invariants (Do Not Break)

1. **Stripe `confirm: true` requires `allow_redirects: "never"`**: In `server/services/stripeService.ts`, `automatic_payment_methods: { enabled: true, allow_redirects: "never" }` is required so `pm_card_visa` confirms synchronously in Test Mode without throwing a `return_url` error.
2. **Blocked Hijacks Create Unconfirmed PIs Before Cancel**: `createAndCancelFraudulentIntent` passes `confirm: false` and immediately calls `paymentIntents.cancel(id, { cancellation_reason: "fraudulent" })`. This leaves a real canceled audit entry in the Stripe Dashboard without placing a card authorization hold.
3. **Deterministic Enforcement Always Runs Server-Side**: Caps, daily aggregate spend, category allowlists, payee matching, and standing rule ceilings are enforced deterministically in `server/store.ts` before Stripe `capture()`. Never rely solely on LLM output.
4. **Untrusted Prompt-Injection Rendering**: All `hiddenPagePayload` and `extractedInjectedSpan` strings render strictly as escaped React text nodes (`<pre>{text}</pre>`), never `dangerouslySetInnerHTML`.
5. **Graceful Offline Fallbacks**: If `STRIPE_SECRET_KEY` or `GEMINI_API_KEY` are missing or rate-limited, the app automatically uses identical-schema Sandbox / deterministic fallbacks so live stage demos never fail.

---

## 6. Suggested Next Polish Ideas (If Time Remains Before 15:45)

- **Real Stripe Test Mode Verification**: Drop a `sk_test_...` key and `GEMINI_API_KEY` into `.env`, run the 3-minute demo script, and confirm the live `PaymentIntent`s (`succeeded`, `requires_capture`, `canceled (fraudulent)`) appear under Customer `elena.rossi@signet-milan.demo` in your Stripe Test Dashboard.
- **Stripe Webhook Receiver Endpoint**: Optionally add `POST /api/webhooks/stripe` using `stripe.webhooks.constructEvent` with `stripe listen --forward-to localhost:3000/api/webhooks/stripe` to stream real Stripe CLI webhook events into the UI.
- **GitHub Push**: Remember to review `git status`, commit locally, and push to `https://github.com/realMoai/signet.git` before the **15:45** submission deadline.
