<div align="center">

<img src="./docs/signet-logo.svg" alt="Signet Logo" width="68" height="68" />

# Signet

### **Trust, sealed before spend.**

**The Payment Control Plane every agentic company embeds before its AI touches money — built natively on Stripe.**

<br />

<img src="./docs/signet-demo.gif" alt="Signet live prototype — Storefront AI X-Ray & 5 red-team attacks, €720 scam blocked, €168 Stripe manual-capture Passkey Push rescue, Approved Store auto-pay, and Technical Studio" width="880" />

<br />

<a href="https://signet-eight-eta.vercel.app"><img src="https://img.shields.io/badge/Live%20Prototype-signet--eight--eta.vercel.app-0F766E?style=flat" height="18" alt="Live Prototype" /></a>
<img src="https://img.shields.io/badge/Signet-Payment%20Control%20Plane-09192B?style=flat" height="18" alt="Payment Control Plane" />
<a href="#stripe-native-capabilities"><img src="https://img.shields.io/badge/Stripe-ACP%20SPT%20%C2%B7%20Manual%20Capture%20%C2%B7%20Radar-0D9488?style=flat" height="18" alt="Stripe Native" /></a>

</div>

---

## Problem Statement

As AI agents move from *browsing* to **autonomous checkout**, traditional payment infrastructure breaks down across a fundamental **Agentic Commerce Trust Gap**:

> **Authentication does not equal intent.** Even when an AI shopping agent holds a legitimate card or a cryptographically valid key, **untrusted merchant pages can silently hijack its decision-making** — turning a routine €149 purchase into an unauthorized €720 payout to a shell payee, while rigid fraud filters simultaneously hard-decline legitimate borderline orders and legitimate AI shoppers.

Specifically, today's checkout stack fails in **five concrete ways** when AI agents transact on behalf of humans:

1. **Blind Payment Delegation:** Giving an agent a raw card number or an unrestricted token leaves no deterministic, co-signed boundary on *how much*, *which categories*, or *which merchants* the agent is actually allowed to pay.
2. **Invisible Webpage Hijacks (Prompt Injection & Rogue `x402` Drains):** Malicious or compromised storefronts can embed hidden HTML comments, CSS-hidden directives, invisible Unicode tag characters, Base64 payloads, or rogue `HTTP 402` (`x402`) payment challenges that trick a legitimate AI agent into inflating totals or swapping the settlement payee mid-checkout.
3. **Unverified, Spoofed & Disposable Merchants:** Agents cannot reliably distinguish a verified Stripe merchant from a lookalike typosquat, an offshore shell entity, or a synthetic/DGA gibberish domain (e.g., `dfghjklrghortyui.com`) before authorizing funds.
4. **False Declines vs. Friction Fatigue:** Binary "allow or block" fraud rules either kill valid borderline orders (e.g., a clean €168 express order crossing a €150 comfort limit) or interrupt users every month for routine recurring bills they already trust.
5. **No Human-vs-Agent Provenance or Dispute Proof:** Merchants cannot cleanly separate verified humans, authorized AI representatives, and spoofed bots — and when a cardholder later disputes an agent-initiated charge, neither party has a verifiable cryptographic audit trail proving what the human actually authorized.

**Signet** closes this gap directly on **Stripe** by pairing pre-spend cryptographic delegation (`SRHP/1.0` + scoped Stripe ACP `SharedPaymentIssuedToken`), real-time actor attestation (`RFC 9421` Ed25519), a **5-layer Prompt Injection & Merchant Intelligence Firewall**, and **Stripe Manual-Capture Step-Up Holds** (`requires_capture`).

---

## The Problem vs. Signet

Handing an AI agent a credit card breaks traditional payment security — because **even a cryptographically verified AI agent can be tricked by invisible text hidden on a webpage**.

| Scenario | Without Signet | With Signet × Stripe |
| :--- | :--- | :--- |
| **Hidden Webpage Scam (Prompt Injection)** | Store hides invisible HTML/Unicode text (`€149 → €720 to ShadowTech Offshore`). The AI obeys and wires **€720** using its real key. | **5-Layer Firewall** catches the hidden text & offshore payee, **cancels the Stripe `PaymentIntent` as `fraudulent`** before funds move, and freezes the token. |
| **Borderline Legitimate Purchase (€168)** | Strict rules hard-decline the card — frustrating the user and killing the merchant's sale. | Uses Stripe **`capture_method: "manual"`** to pause in `requires_capture` for **1-tap human rescue** — zero false declines. |
| **Spoofed / Replayed Bots** | Scripts spoof `User-Agent` headers or replay old checkout requests. | Blocked at Stage 1 via **Cloudflare RFC 9421 Ed25519** HTTP signatures (`/.well-known` JWKS) + replay nonce cache. |
| **Repeating Monthly Bills (€119 Hetzner)** | User gets interrupted every single month to re-approve the same routine bill. | Scans historical Stripe charges, spots stable cadences, and lets you co-sign a **Standing Auto-Approval Rule** (+10% buffer). |
| **"I Didn't Authorize My AI" Disputes** | Merchant eats the chargeback with no proof of human delegation. | 1-click **Stripe Dispute Evidence Bundle** (JSON) with mutual signatures, AP2 Cart Mandate hash, and firewall verdict. |

---

## Built for All 3 *Hack the Transaction* Challenges

1. **Let an AI agent shop and pay while staying in control** → Solved by **`SRHP/1.0` Mutual Handshake** (human + AI co-sign spending caps & categories), scoped **Stripe ACP Shared Payment Tokens (`spt_test_*`)**, and opt-in **Learned Auto-Pay Rules**.
2. **Catch fraud without blocking legitimate customers** → Solved by our **5-Layer Prompt Injection & Merchant Intelligence Firewall** paired with **Stripe Manual-Capture Step-Up Holds** (`requires_capture`).
3. **Tell a human from an AI agent, and treat each appropriately** → Solved by **Stage 1 Actor Attestation** routing Verified Humans (standard Stripe flow), Handshaked AI Representatives (Ed25519 + SPT fast-lane), and Unregistered Bots (blocked before Stripe).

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

## Stripe-Native Capabilities

- **Manual-Capture Step-Up Holds (`capture_method: "manual"`):** Borderline compliant purchases (`€150.01–€180.00`) pause in `requires_capture` for 1-tap approval instead of false declines.
- **Stripe ACP Shared Payment Tokens (`SharedPaymentIssuedToken`):** Scoped `spt_test_*` tokens enforcing `usage_limits.max_amount`, `expires_at`, and `seller_details` with instant `deactivated` revocation on hijack.
- **Live Stripe Radar Custom Rules DSL:** Stamps structured `signet_*`, `rfc9421_*`, and `ap2_*` fields into `PaymentIntent.metadata`, surfaces `latest_charge.outcome` (`risk_level`, `risk_score`), and dynamically generates copy-pasteable Radar rules.
- **Verified Stripe Webhooks (`/api/webhooks/stripe`):** Raw-body `stripe.webhooks.constructEvent` verification for live `stripe listen` events.
- **Chargeback Defense (`DisputeEvidenceBundle`):** 1-click downloadable JSON tying `PaymentIntent` ID, `SRHP/1.0` co-signatures, AP2 Intent/Cart hashes, and firewall verdict directly to Stripe Disputes.
- **Idempotency Keys & Zero-Break Dual Mode:** Deterministic `idempotencyKey` prevents agent retry double-charges; runs real **Stripe Test Mode API** when `STRIPE_SECRET_KEY` is set and falls back cleanly to an identical-schema **Built-In Sandbox** when omitted.

---

## 5-Layer Prompt Injection & Merchant Intelligence Defense

| Layer | Mechanism | What It Catches |
| :--- | :--- | :--- |
| **1. De-obfuscation** | Strips Unicode Tag blocks (`U+E0000–U+E007F`), zero-width/BiDi controls, HTML entities, hidden CSS (`display:none`, `opacity:0`), and embedded Base64 | Invisible character smuggling & hidden DOM prompts |
| **2. Structural & AP2 Cart Divergence** | Weighted injection scoring + SHA-256 comparison of visible storefront vs. agent-proposed checkout (`AP2 Cart Mandate`) | Price inflation (`€149 → €720`), payee swaps, rogue `HTTP 402` / `x402` drains |
| **3. Merchant Intelligence (5D)** | Scores storefront & payee across Verified Stripe Connect registry, historical baseline, offshore/shell signals, Levenshtein typosquatting, and dynamic threat memory | Lookalike domains, offshore shell payees, repeat hijack endpoints |
| **4. Isolated Semantic LLM Firewall** | Zero-shared-context classifier powered by **Gemini** (`gemini-3.5-flash-lite` with `ThinkingLevel.MINIMAL` + automatic Flash-Lite failover) & **OpenRouter Free Models** (`openrouter/free`) | Novel natural-language prompt injections & social-engineering overrides |
| **5. Composite Risk Fusion** | Fuses deterministic, merchant-integrity, and LLM verdicts with fail-safe override rules | Guarantees deterministic tampers or high-risk payees can never slip through |

---

## Deep-Dive Protocol Diagrams

<details>
<summary><strong>Protocol A — SRHP/1.0 Mutual Handshake & Ed25519 Key Registration</strong></summary>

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

</details>

<details>
<summary><strong>Protocol C — 4-Stage Checkout Defense & Stripe Manual-Capture Flow</strong></summary>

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

</details>

---

## Interactive Studio Views

Signet opens on a zero-clutter **Home Demo** and expands into a 4-tab **Technical Studio**:

1. **Home Demo (`/`)** — Clean light-theme 2-column front door pairing a natural-language shopping prompt, **Visual Storefront + AI X-Ray Simulator** (5 one-click red-team attacks: HTML Comment, Invisible Unicode, Hidden Base64, Lookalike Typosquat, Rogue `x402`), **Live Session Impact Bar**, **1-Click 60s Guided Demo**, and **Mobile Passkey Push** approval popup on the left with an interactive **`localStorage`-persisted Your Approved List** decision panel on the right. *(An alternate obsidian dark-theme frontend is also available at `/v2`.)*
2. **Attack Lab** — 7 checkout scenarios (*Clean Purchase*, *Recurring Rule*, *Hidden Prompt Injection*, *Step-Up Hold*, *Spoofed Bot*, *Verified Human*, *Hidden x402 API Drain*) with editable hidden DOM payloads and live RFC 9421 tamper/replay testing.
3. **Spending Rules** — `SRHP/1.0` Mutual Handshake builder, Ed25519 co-signature transcript, and Stripe ACP SPT JSON inspector.
4. **Auto-Pay Bills** — Historical Stripe charge scanner (`CV <= 25%`), live charge injector, and opt-in Standing Auto-Approval co-signing.
5. **History & Radar** — Forensic trace ledger, auto-generated **Stripe Radar Custom Rules DSL**, 1-click **Dispute Evidence JSON** download, and live Stripe webhook monitor.

---

## Quick Start

```bash
npm install
cp .env.example .env   # Optional: add STRIPE_SECRET_KEY, GEMINI_API_KEY / OPENROUTER_API_KEY
npm run dev            # Runs Express API + Vite HMR at http://localhost:3000
```

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start local Express API + Vite dev server on port `3000` |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) across `src/`, `server/`, `shared/`, `api/` |
| `npm run build` | Build production frontend bundle to `dist/` |
| `npm start` | Serve production build locally (`NODE_ENV=production tsx server/index.ts`) |

<details>
<summary><strong>Environment Variables, Vercel Deployment & Core API Endpoints</strong></summary>

### Environment Variables *(all optional — deterministic fallbacks keep demos 100% live)*
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | — | **Primary AI defense:** live Google Gemini (`@google/genai`, sub-second latency) for SRHP comprehension & isolated Semantic Firewall |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Fastest reliable Gemini Flash-Lite model with `ThinkingLevel.MINIMAL` + automatic failover |
| `OPENROUTER_API_KEY` | — | **Secondary AI fallback:** OpenRouter Free-Model (`openrouter/free`) multi-model failover chain |
| `STRIPE_SECRET_KEY` | Sandbox | Stripe Test Mode key (`sk_test_...`) for real manual-capture `PaymentIntent`s & Customers |
| `STRIPE_WEBHOOK_SECRET` | — | Stripe CLI webhook signing secret (`whsec_...`) for `POST /api/webhooks/stripe` |
| `SIGNET_SIGNING_SECRET` | Random | Persistent HMAC-SHA256 signing secret across serverless cold starts |
| `APP_URL` | `http://localhost:3000` | Public deployment URL |

### Vercel Deployment
- Live production app: **https://signet-eight-eta.vercel.app**
- [api/index.ts](./api/index.ts) exports `createApiApp()` from [server/app.ts](./server/app.ts) as a Vercel Serverless Function.
- [vercel.json](./vercel.json) builds Vite to `dist/` and routes `/api/*` and `/.well-known/http-message-signatures-directory` to `api/index.ts`.

### Core REST Endpoints
- `GET /api/health` · `GET /api/state` · `GET /.well-known/http-message-signatures-directory`
- `POST /api/handshakes` · `POST /api/handshakes/:id/revoke`
- `POST /api/checkout/execute` · `POST /api/checkout/:txId/step-up`
- `POST /api/patterns/scan` · `POST /api/patterns/history` · `POST /api/patterns/:proposalId/decide` · `POST /api/patterns/rules` · `POST /api/patterns/rules/:ruleId/revoke`
- `GET /api/radar-rules` · `GET /api/transactions/:txId/dispute-evidence` · `POST /api/webhooks/stripe` · `POST /api/demo/reset`

</details>

---

## Further Documentation & Showcase Assets

- [docs/index.html](./docs/index.html) — Standalone Signet product showcase webpage (with embedded prototype walkthrough & LinkedIn share kit).
- [docs/signet-linkedin-post.jpg](./docs/signet-linkedin-post.jpg) — Ready-to-share LinkedIn post graphic summarizing Signet's architecture and capabilities.
- [PROTOCOLS.md](./PROTOCOLS.md) — Deep dive into `SRHP/1.0`, Cloudflare Web Bot Auth (RFC 9421), Visa TAP, Google AP2 Dual-Mandates, x402, Mastercard Agent Pay, and Stripe ACP SPTs.
- [HANDOFF.md](./HANDOFF.md) — Architecture map, service wiring, and engineering invariants.
