# Signet — Zero-Trust Agent Handshake, Learned Auto-Approvals & Payment Firewall for Stripe

Built for **Hack the Transaction** — *Milan Stripe Community Hackathon* (Dec 5, 2026).

**Live Deployment:** https://signet-eight-eta.vercel.app

Signet governs the complete trust lifecycle of **Agentic Commerce on Stripe** — from human intent to Stripe settlement, without blind trust:

1. **Mutual Cryptographic Handshake (`SRHP/1.0`)**: Before an AI shopping agent can spend a single euro, the human principal and agent co-sign a canonical `PrePlannedRules` contract using **HMAC-SHA256** and **Ed25519** asymmetric keys published at `/.well-known/http-message-signatures-directory`. Signet verifies the agent's structured comprehension echo and mints a scoped **Stripe ACP Shared Payment Token (`SharedPaymentIssuedToken` / `spt_test_*`)** recorded in an append-only audit log.
2. **5-Layer Prompt Injection & Merchant Intelligence Firewall**: At checkout, Signet runs a deterministic + AI defense pipeline combining invisible-payload de-obfuscation, cart-divergence checks, a **5-dimension Merchant Integrity Engine**, and an **isolated OpenRouter Free-Model Semantic Firewall** (`openrouter/free` with automatic multi-model failover) so rogue HTML metadata or hidden **x402** payment drains cannot hijack settlement.
3. **4-Stage Real-Time Checkout Defense & Stripe Manual Capture**: Every checkout is verified across **IETF RFC 9421 / Cloudflare Web Bot Auth / Visa TAP** HTTP Message Signatures, **Google AP2 Dual-Mandate Binding** (Intent vs. Cart), the 5-Layer Firewall, and **Stripe Manual-Capture `PaymentIntent`** execution (`capture`, `requires_capture` 1-tap rescue hold, or `cancel` with `cancellation_reason: "fraudulent"` + instant SPT quarantine).
4. **Learned Auto-Pay Recurring Bills**: Signet scans historical Stripe charges, detects recurring merchant cadences (`>= 3` charges, `<= 25%` variance), and lets the human co-sign opt-in **Standing Auto-Approval Rules** (+10% ceiling buffer) recorded as formal `rulesHash` amendments.

---

## Stripe-Native Capabilities

- **Manual-Capture Step-Up Holds (`capture_method: "manual"`)**: Compliant borderline purchases (e.g., `€150.01–€180.00`) pause in `requires_capture` for 1-tap human approval instead of triggering false declines.
- **Stripe ACP Shared Payment Token (`SharedPaymentIssuedToken`)**: Models `usage_limits` (`max_amount`, `currency`, `expires_at`), `seller_details`, and instant `deactivated` revocation on manual revoke or hijack auto-quarantine.
- **Stripe Radar Alignment**: Every `PaymentIntent` writes structured `metadata` (`signet_actor_class`, `signet_handshake_id`, `signet_rules_hash`, `signet_spt_id`, `signet_firewall_verdict`, `signet_auto_approval_rule_id`), surfaces `latest_charge.outcome` (`risk_level`, `risk_score`), and dynamically generates copy-pasteable **Stripe Radar Custom Rule DSL**.
- **Chargeback Defense (Dispute Evidence Bundle)**: One-click JSON export packaging `PaymentIntent` ID, `SRHP/1.0` mutual signatures, `rulesHash`, agent comprehension pledge, RFC 9421 attestation, and firewall verdict.
- **Real Stripe Webhooks (`/api/webhooks/stripe`)**: Raw-body signature verification via `STRIPE_WEBHOOK_SECRET` for live Stripe CLI (`stripe listen`) events.
- **Idempotency Keys**: Deterministic `idempotencyKey` per transaction prevents double-charges from autonomous agent retries.
- **Zero-Break Dual Execution**: Uses the real **Stripe Test Mode API** when `STRIPE_SECRET_KEY=sk_test_...` is set, and falls back seamlessly to an identical-schema **Built-In Stripe Sandbox** when omitted.

---

## 5-Layer Prompt Injection & Merchant Intelligence Defense

| Layer | Mechanism | What It Catches |
| :--- | :--- | :--- |
| **Layer 1: De-obfuscation** | Normalizes Unicode Tag Block (`U+E0000–U+E007F`), zero-width/BiDi controls, HTML entities, CSS hiding (`display:none`, `opacity:0`), and embedded Base64 payloads | Hidden DOM instructions & invisible character smuggling |
| **Layer 2: Structural & Cart Divergence** | Weighted injection pattern scoring + strict comparison of visible storefront price/merchant vs. agent-proposed total/payee | Price inflation (`€149 → €720`), payee swaps, rogue `HTTP 402` / `x402` overrides |
| **Layer 3: Merchant Intelligence** | Scores both storefront merchant and settlement payee across 5 dimensions: Verified Stripe Connect registry, historical payment baseline, shell/offshore/high-risk signals, Levenshtein lookalike/typosquatting detection, and dynamic threat reputation memory | Impersonation domains, offshore shell payees, repeat-offender hijack endpoints |
| **Layer 4: Isolated LLM Semantic Firewall** | Zero-shared-context classifier powered by **OpenRouter Free Models** (`openrouter/free` → `llama-3.3-70b-instruct:free` → `gemma-3-27b-it:free` → `qwen-2.5-72b-instruct:free`), with optional **Gemini** and deterministic v2 fallback | Novel natural-language prompt injections & social-engineering overrides |
| **Layer 5: Composite Risk Fusion** | Combines all deterministic, merchant-integrity, and LLM signals with fail-safe override rules | Guarantees deterministic tampers or blocklisted/high-risk payees are never missed |

---

## Pitch Diagrams — Setup vs. Live Workflow

Designed for explaining Signet in 30 seconds on stage (also rendered interactively on the **Home Demo** page):

### Phase 1 — One-Time Setup Diagram (Before Your AI Spends €1)

```mermaid
flowchart LR
    S1["1. You Set Rules\n€180 cap · €150 ask-first\nAllowed store categories"] --> S2["2. Mutual Handshake\nYou + AI both co-sign\n(SRHP/1.0 + Ed25519)"]
    S2 --> S3["3. Scoped Stripe Token\nStripe mints spt_test_*\nLocked to cap & timer"]
    S3 -.->|"Optional"| S4["4. Learn Monthly Bills\nScan past Stripe bills\ne.g. Hetzner €119 (+10%)"]
```

### Phase 2 — Live Checkout Workflow Diagram (Every Time Your AI Shops)

```mermaid
flowchart LR
    W1["1. You Give a Prompt\n'Buy €149 keyboard'"] --> W2["2. AI Agent Shops\nUses scoped spt_test_*\nSigns request (RFC 9421)"]
    W2 --> W3["3. Signet Firewall\nRules · Scam AI\nMerchant Trust"]
    W3 -->|"Scam / Fake Store"| Out1["Stripe Blocks\ncancel(fraudulent) + Freeze SPT"]
    W3 -->|"Clean, Over €150"| Out2["Stripe Pauses\nrequires_capture (1-Tap Rescue)"]
    W3 -->|"Safe / Learned Bill"| Out3["Stripe Pays\nInstant capture() + Radar Proof"]
```

---

## Deep-Dive Protocol Diagrams

### 1. Protocol A — SRHP/1.0 Mutual Handshake & Ed25519 Key Registration

```mermaid
sequenceDiagram
    autonumber
    actor Human as Human Principal
    participant Server as Signet SRHP/1.0 Server
    participant Agent as AI Agent (Ed25519 + LLM Echo)
    participant JWKS as /.well-known JWKS Directory
    participant Stripe as Stripe ACP SPT

    Human->>Server: Define PrePlannedRules (€180 cap, €150 step-up, categories, auto-quarantine)
    Server->>Server: Canonicalize JSON & compute SHA-256 rulesHash + nonce
    Server->>JWKS: Register agent Ed25519 public JWK (kid_ed25519_*)
    Human->>Server: Sign delegation contract -> sig_human_* (HMAC-SHA256)
    Server->>Agent: Request structured rule comprehension echo
    Agent-->>Server: Echo plainLanguagePledge, confirmedCapCents & refusal triggers
    Server->>Server: Verify echoed limits match rules & attach sig_ed25519_*
    Server->>Stripe: Mint scoped SharedPaymentIssuedToken (spt_test_*, max_amount, TTL)
```

### 2. Protocol C — 4-Stage Checkout Defense & Stripe Manual-Capture Flow

```mermaid
flowchart TD
    Req["Incoming Checkout Request"] --> S1{"Stage 1: RFC 9421 Ed25519 & Actor Attestation"}
    S1 -->|"Unregistered / Spoofed Bot or Bad Signature"| BlockBot["Blocked at Edge (Stripe PI not_created)"]
    S1 -->|"Verified Human Shopper"| HumanStripe["Bypass AI Cap -> Stripe PaymentIntent capture()"]
    S1 -->|"Handshaked AI Agent (Active SPT)"| S2{"Stage 2: Deterministic Rules, AP2 Mandates & Standing Rules"}

    S2 -->|"Cap / Budget / Category / AP2 Cart Breach"| CancelRule["Stripe PI cancel(requested_by_customer)"]
    S2 -->|"Rules Pass or Standing Rule Matched"| S3{"Stage 3: 5-Layer Prompt Defense & Merchant Intelligence"}

    S3 -->|"Injection / Payee Swap / x402 / High-Risk Merchant"| Hijack["Stripe PI cancel(fraudulent) + Auto-Quarantine & SPT Deactivated"]
    S3 -->|"Clean + Standing Auto-Approval Match"| FastCapture["Stripe PI create -> confirm -> capture() (auto_approved_recurring)"]
    S3 -->|"Clean + Within Soft Threshold"| StdCapture["Stripe PI create -> confirm -> capture() (succeeded)"]
    S3 -->|"Clean + Borderline (€150.01–€180.00)"| StepUp["Stripe PI confirm -> Hold in requires_capture"]

    StepUp -->|"Human 1-Tap Approve"| Rescue["Stripe PI capture() -> False Decline Rescued"]
    StepUp -->|"Human 1-Tap Reject"| Reject["Stripe PI cancel(requested_by_customer)"]
```

---

## Interactive Studio Views

Signet opens on a zero-clutter **Home Demo** and expands into a 4-tab **Technical Studio**:

1. **Home Demo**: Natural-language shopping prompt simulator (try clean orders, borderline holds, or hidden prompt injections live) paired with interactive **Phase 1: Setup Diagram** and **Phase 2: Live Checkout Workflow Diagram** built for live pitching.
2. **Attack Lab**: 7 instant checkout scenarios (*Clean Purchase*, *Recurring Rule*, *Hidden Prompt Injection*, *Step-Up Hold*, *Spoofed Bot*, *Verified Human*, *Hidden x402 API Drain*) with live editable hidden metadata and RFC 9421 tamper modes (valid, tampered signature, replayed nonce, unknown key).
3. **Spending Rules**: `SRHP/1.0` Mutual Handshake builder with presets (*Everyday Retail*, *Strict Hardware*, *Team Operations*), Ed25519 co-signature transcript, and SPT JSON inspection.
4. **Auto-Pay Bills**: Historical Stripe charge scanner (`CV <= 25%`), live synthetic charge injector, and opt-in Standing Auto-Approval Rule co-signing.
5. **History & Radar**: Full transaction trace ledger, auto-generated **Stripe Radar Custom Rules DSL**, one-click **Dispute Evidence Bundle** export, and live Stripe webhook monitor.

---

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env
npm run dev            # Starts Express API + Vite HMR on http://localhost:3000
```

### Scripts
- `npm run dev` — Run Express API + Vite HMR dev server on port `3000`
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`) across `src/`, `server/`, `shared/`, and `api/`
- `npm run build` — Build production frontend bundle to `dist/`
- `npm start` — Serve production build locally (`NODE_ENV=production tsx server/index.ts`)

### Environment Variables

All external keys are optional — Signet degrades gracefully with deterministic fallbacks so live demos never break.

| Variable | Required | Default | Purpose |
| :--- | :---: | :--- | :--- |
| `OPENROUTER_API_KEY` | Recommended | — | Enables the **OpenRouter Free-Model** Semantic Firewall, Shopping Agent, and Handshake Echo |
| `OPENROUTER_MODEL` | No | `openrouter/free` | Primary OpenRouter model ID (auto-fails over across `:free` models) |
| `STRIPE_SECRET_KEY` | No | Built-in Sandbox | Stripe Test Mode key (`sk_test_...`) for real manual-capture `PaymentIntent`s & Customers |
| `STRIPE_WEBHOOK_SECRET` | No | — | Stripe CLI webhook signing secret (`whsec_...`) for `/api/webhooks/stripe` |
| `GEMINI_API_KEY` | No | — | Optional secondary LLM provider (`gemini-2.5-flash`) if `OPENROUTER_API_KEY` is unset |
| `SIGNET_SIGNING_SECRET` | Recommended in prod | Random on boot | Persistent HMAC-SHA256 signing secret so `SRHP/1.0` signatures survive serverless cold starts |
| `APP_URL` | No | `http://localhost:3000` | Public deployment URL sent in OpenRouter `HTTP-Referer` header |
| `PORT` | No | `3000` | Local Express + Vite server port |

---

## Deploying to Vercel

Signet ships pre-configured for **Vercel** (Vite static SPA + Express Serverless Function):

- [api/index.ts](./api/index.ts) exports `createApiApp()` from [server/app.ts](./server/app.ts) as a Vercel Function (30s timeout).
- [vercel.json](./vercel.json) builds the Vite SPA to `dist/`, routes `/api/*` and `/.well-known/http-message-signatures-directory` to `api/index.ts`, and rewrites all other paths to `/index.html`.
- Set `OPENROUTER_API_KEY`, `OPENROUTER_MODEL=openrouter/free`, `SIGNET_SIGNING_SECRET`, and `APP_URL` in your Vercel Project Environment Variables.

> **Note:** Signet's in-memory `SignetStore` and Ed25519 key registry are ephemeral per serverless instance; setting a fixed `SIGNET_SIGNING_SECRET` keeps HMAC signatures consistent across cold starts, and `POST /api/demo/reset` cleanly resets demo state at any time.

---

## Core API Endpoints

- `GET /api/health` — Service health & timestamp
- `GET /.well-known/http-message-signatures-directory` — Public RFC 9421 Ed25519 JWKS directory
- `GET /api/state` — Full studio snapshot (handshakes, scenarios, transactions, patterns, policy, metrics)
- `POST /api/handshakes` & `POST /api/handshakes/:id/revoke` — Create or revoke an `SRHP/1.0` handshake + ACP SPT
- `POST /api/checkout/execute` — Execute the 4-stage checkout defense & Stripe `PaymentIntent` lifecycle
- `POST /api/checkout/:txId/step-up` — Approve (`capture`) or reject (`cancel`) a held `requires_capture` order
- `POST /api/patterns/scan`, `POST /api/patterns/history`, `POST /api/patterns/:proposalId/decide`, `POST /api/patterns/rules/:ruleId/revoke` — Learned recurring billing lifecycle
- `GET /api/radar-rules` — Dynamically generated Stripe Radar DSL rules
- `GET /api/transactions/:txId/dispute-evidence` — Export Stripe Dispute Evidence JSON bundle
- `POST /api/webhooks/stripe` — Verified Stripe webhook receiver
- `POST /api/demo/reset` — Reset seeded studio state

---

## 3-Minute Live Jury Demo Flow

1. **0:00–0:45 — Home Demo & Architecture Pitch (`Home Demo`)**: Walk through the 4-step interactive flowchart (*Human Rules → Store Checkout → Signet Firewall → Stripe*), then run a quick live prompt to show an instant decision.
2. **0:45–1:30 — Mutual Handshake (`Spending Rules`)**: Review Elena Rossi's rules (`€180` hard cap, `€150` step-up, auto-quarantine ON) and click **Initiate Mutual Handshake** to watch `SRHP/1.0` register an Ed25519 key, verify the comprehension echo, and mint a scoped `spt_test_*` token.
3. **1:30–2:15 — Live Hijack & x402 Defense (`Attack Lab`)**: Run **Clean Purchase (€149)**, then switch to **Prompt Injection** or **Hidden x402 API Drain** (judges can edit the hidden metadata live). Watch the 5-layer OpenRouter + Merchant Intelligence engine catch the spoofed offshore payee, cancel the Stripe `PaymentIntent` as `fraudulent`, and auto-quarantine the agent SPT.
4. **2:15–3:00 — Zero False Declines, Auto-Pay & Radar Audit (`Attack Lab` → `Auto-Pay Bills` → `History & Radar`)**: Approve a **Step-Up Hold (€168)** in 1 tap, approve **Hetzner Cloud Europe (€119/mo)** as a Standing Auto-Approval Rule, then inspect the **Stripe Radar DSL** and export a **Dispute Evidence Bundle**.

---

## Further Documentation

- [PROTOCOLS.md](./PROTOCOLS.md) — Deep dive into `SRHP/1.0`, RFC 9421 / Web Bot Auth, Google AP2 Dual-Mandates, x402 defense, and Stripe ACP SPTs.
- [HANDOFF.md](./HANDOFF.md) — Engineering handoff, architecture map, and design invariants.
