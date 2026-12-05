# Signet — Zero-Trust Agent Handshake, Learned Auto-Approvals & Payment Firewall for Stripe

Built for **Hack the Transaction** — *Milan Stripe Community Hackathon* (Dec 5, 2026).

Signet governs the complete trust lifecycle of **Agentic Commerce on Stripe**:
1. **Mutual Cryptographic Handshake (`SRHP/1.0`)**: Before an AI shopping agent can touch a single euro, human and agent co-sign a canonical `PrePlannedRules` contract, verify the agent’s structured comprehension echo, and mint a scoped **Stripe ACP Shared Payment Token (`SharedPaymentIssuedToken` / `spt_test_...`)** recorded in an append-only audit log.
2. **Historical Pattern Learning**: Signet scans historical Stripe charges, detects recurring merchant cadences (`>= 3` charges, `<= 25%` variance), and asks the user to co-sign opt-in **Standing Auto-Approval Rules** (+10% variance buffer) recorded as formal handshake rule amendments.
3. **4-Stage Real-Time Checkout Firewall**: At checkout, Signet separates **Verified Humans**, **Handshaked AI Representatives**, and **Unregistered / Spoofed Bots**, catches hidden storefront prompt injections via an isolated Semantic Firewall, and executes **Stripe Manual-Capture `PaymentIntent`** decisions (`capture`, `requires_capture` step-up hold, or `cancel` with `cancellation_reason: "fraudulent"`).

---

## Stripe-Native Capabilities

- **Manual-Capture Step-Up Holds (`capture_method: "manual"`)**: Compliant borderline purchases pause in `requires_capture` for 1-click human approval instead of triggering false declines.
- **Stripe ACP Shared Payment Token (`SharedPaymentIssuedToken`)**: Models `usage_limits` (`max_amount`, `currency`, `expires_at`), `seller_details`, and instant `deactivated` revocation on manual revoke or hijack auto-quarantine.
- **Stripe Radar Alignment**: Every `PaymentIntent` writes structured `metadata` (`signet_actor_class`, `signet_handshake_id`, `signet_rules_hash`, `signet_spt_id`, `signet_firewall_verdict`, `signet_auto_approval_rule_id`), surfaces real `latest_charge.outcome` (`risk_level`, `risk_score`), and dynamically generates copy-pasteable **Stripe Radar Custom Rule DSL**.
- **Chargeback Defense (Dispute Evidence Bundle)**: One-click JSON export packaging `PaymentIntent` ID, `SRHP/1.0` mutual signatures, `rulesHash`, agent comprehension pledge, and firewall attestation.
- **Idempotency Keys**: Deterministic `idempotencyKey` per transaction prevents double-charges from autonomous agent retries.
- **Zero-Break Dual Execution**: Uses real **Stripe Test Mode API** when `STRIPE_SECRET_KEY=sk_test_...` is set, and falls back seamlessly to an identical-schema **Built-In Stripe Sandbox** when unset.

---

## Workflow Diagrams

### 1. End-to-End Signet × Stripe Trust Architecture

```mermaid
flowchart LR
    Human["Human Principal (Elena Rossi)"] --> HS["1. SRHP/1.0 Mutual Handshake"]
    HS -->|"Co-signed rulesHash"| SPT["Stripe ACP SharedPaymentIssuedToken (spt_test_*)"]
    History["Stripe Historical Charges"] --> PL["2. Pattern Learning Engine"]
    PL -->|"Opt-in Co-Sign"| Amend["Standing Auto-Approval Amendment"]
    Amend -->|"Updates rulesHash"| HS

    Store["Merchant Storefront + Hidden Metadata"] --> FW["3. 4-Stage Checkout Firewall"]
    SPT --> FW
    FW -->|"Verified / Auto-Approved"| PI_Cap["Stripe PaymentIntent: capture() -> succeeded"]
    FW -->|"Borderline > €150"| PI_Hold["Stripe PaymentIntent: requires_capture (1-Click Step-Up)"]
    FW -->|"Prompt Injection Hijack"| PI_Cancel["Stripe PaymentIntent: cancel(fraudulent) + SPT deactivated"]
    FW -->|"Metadata + Policy"| Radar["Stripe Radar Custom Rules DSL & Dispute Evidence"]
```

### 2. Protocol A — SRHP/1.0 Mutual Handshake & Stripe ACP SPT Minting

```mermaid
sequenceDiagram
    autonumber
    actor Human as Human Principal
    participant Server as Signet SRHP/1.0 Server
    participant Agent as AI Agent (Gemini Echo)
    participant Audit as Immutable Audit Log
    participant Stripe as Stripe ACP SPT

    Human->>Server: Define PrePlannedRules (€180 cap, €150 step-up, categories, auto-quarantine)
    Server->>Server: Canonicalize JSON & compute SHA-256 rulesHash + random nonce
    Server->>Human: Issue challenge (CHALLENGE_ISSUED)
    Human->>Server: Sign contract -> sig_human_* (HUMAN_SIGNED)
    Server->>Agent: Send PrePlannedRules JSON for structured comprehension check
    Agent-->>Server: Echo plainLanguagePledge, confirmedCapCents & refusal triggers
    Server->>Server: Verify echoed limits match rules & attach sig_agent_*
    Server->>Stripe: Mint scoped SharedPaymentIssuedToken (spt_test_*, max_amount, expires_at)
    Server->>Audit: Commit HANDSHAKE_ESTABLISHED + cryptographic transcript
```

### 3. Protocol C — 4-Stage Checkout Defense & Stripe Manual-Capture Flow

```mermaid
flowchart TD
    Req["Incoming Checkout Request"] --> S1{"Stage 1: Actor Attestation"}
    S1 -->|"Unregistered / Spoofed Bot"| BlockBot["Blocked at Edge (Stripe PI not_created)"]
    S1 -->|"Verified Human Shopper"| HumanStripe["Bypass AI Cap -> Stripe PaymentIntent capture()"]
    S1 -->|"Handshaked AI Agent (Active SPT)"| S2{"Stage 2: Deterministic Rules & Standing Auto-Approvals"}

    S2 -->|"Cap / Budget / Category / Payee Breach"| CancelRule["Stripe PI cancel(requested_by_customer)"]
    S2 -->|"Rules Pass or Standing Rule Matched"| S3{"Stage 3: Isolated Semantic Prompt-Injection Firewall"}

    S3 -->|"Prompt Injection / Payee Swap Detected"| Hijack["Stripe PI cancel(fraudulent) + Auto-Quarantine & SPT deactivated"]
    S3 -->|"Clean + Standing Auto-Approval Match"| FastCapture["Stripe PI create -> confirm -> capture() (auto_approved_recurring)"]
    S3 -->|"Clean + Within Soft Threshold"| StdCapture["Stripe PI create -> confirm -> capture() (succeeded)"]
    S3 -->|"Clean + Borderline (€150.01 - €180.00)"| StepUp["Stripe PI confirm -> Hold in requires_capture"]

    StepUp -->|"Human 1-Click Approve"| Rescue["Stripe PI capture() -> False Decline Rescued"]
    StepUp -->|"Human 1-Click Reject"| Reject["Stripe PI cancel(requested_by_customer)"]
```

### 4. Protocol B — Historical Pattern Learning & Opt-In Auto-Approval Loop

```mermaid
flowchart LR
    Ledger["Historical Stripe Charges (>= 3 per merchant)"] --> Stats["Deterministic Cadence & Variance Engine (CV <= 25%)"]
    Stats -->|"Avg + 10% Ceiling Buffer"| AI["Gemini Rationale & Anomaly Note"]
    AI --> Proposal["Pending Auto-Approval Proposal"]
    Proposal -->|"User Clicks Dismiss"| Dismissed["Dismissed (No Auto-Approval)"]
    Proposal -->|"User Clicks Approve & Co-Sign"| Amend["Log RULE_AMENDMENT_COSIGNED & Recompute rulesHash"]
    Amend --> FastLane["Stage 2 Fast-Lane Eligible (Still Enforces Stage 3 Firewall)"]
```

---

## Quick Start

```bash
npm install
cp .env.example .env   # Optional: add STRIPE_SECRET_KEY (sk_test_...) & GEMINI_API_KEY
npm run dev            # Starts Express + Vite on http://localhost:3000
```

### Scripts
- `npm run dev` — Run Express API + Vite HMR dev server on port `3000`
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Build production frontend bundle to `dist/`
- `npm start` — Serve production build (`NODE_ENV=production tsx server/index.ts`)

---

## 3-Minute Live Jury Demo Flow

1. **0:00–0:45 — Mutual Handshake (`Handshake Protocol`)**: Review pre-planned rules (`€180` hard cap, `€150` step-up, auto-quarantine ON). Click **Initiate Mutual Handshake** to watch the 4-step `SRHP/1.0` ceremony mint a scoped `spt_test_...` token.
2. **0:45–1:30 — Learned Auto-Approvals (`Learned Patterns`)**: Click **Scan Payment History**, approve **Hetzner Cloud Europe (€119/mo)** to co-sign a `RULE_AMENDMENT_COSIGNED` event, or add the pre-filled 3rd **Linear Software (€24)** charge and re-scan to discover a new habit live.
3. **1:30–2:30 — Live Prompt-Injection Hijack (`Live Attack Studio`)**: Run **Clean Purchase (€149)** first, then switch to **Prompt Injection** (or let a judge edit the hidden metadata box live). Click **Run Agent Checkout** — watch the shopping agent get hijacked into proposing `€720` to `ShadowTech Offshore Ltd`, and watch Signet extract the exact injected span, cancel the Stripe `PaymentIntent` as `fraudulent`, and auto-quarantine the agent SPT.
4. **2:30–3:00 — Zero False Declines & Stripe Audit (`Attack Studio` → `Ledger & Audit`)**: Re-handshake cleanly, run **Step-Up Hold (€168)**, click **Approve & Capture**, then inspect the **Generated Stripe Radar Rules** and export a **Stripe Dispute Evidence Bundle**.

---

## Engineering Handoff

See [HANDOFF.md](./HANDOFF.md) for the complete architecture map, REST API contract, design invariants, and next-step checklist for any agent or engineer taking over.
