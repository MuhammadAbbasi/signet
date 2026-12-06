# Agentic Commerce & Authentication Protocols — Reference & Resistance Map for Signet

This document maps the real-world **2025–2026 agent identity, authorization, and payment protocols** implemented by **Cloudflare, Stripe, Visa, Mastercard, Google, and Coinbase** directly into Signet’s architecture to make the system cryptographically resistant against bot spoofing, replay attacks, indirect prompt injection, and chargeback disputes.

---

## 1. Layered Protocol Stack (How Industry Standards Fit Together)

```mermaid
flowchart TB
    L1["Layer 1: Edge Identity & Anti-Spoofing — Cloudflare Web Bot Auth (RFC 9421) + Visa TAP"]
    L2["Layer 2: Human Intent & Authorization — Google AP2 Mandates + Signet SRHP/1.0"]
    L3["Layer 3: Scoped Payment Credentials — Stripe ACP Shared Payment Tokens (SPT) + Mastercard Agent Pay"]
    L4["Layer 4: Settlement & Risk Enforcement — Stripe PaymentIntents (Manual Capture) + Stripe Radar + x402"]

    L1 --> L2 --> L3 --> L4
```

---

## 2. Protocol Reference Matrix

| Protocol | Backing Org(s) | Core Cryptographic / Technical Mechanism | Attack Class It Defeats | Exact Integration Point in Signet |
| :--- | :--- | :--- | :--- | :--- |
| **Web Bot Auth (RFC 9421)** | Cloudflare, IETF, OpenAI, Google, Akamai | Asymmetric **Ed25519** / **ML-DSA-44** HTTP Message Signatures (`Signature-Input`, `Signature`, `Signature-Agent` headers) verified against `https://<operator>/.well-known/http-message-signatures-directory` (JWKS). | Spoofed `User-Agent` strings, stolen IP allowlists, headless scraper impersonation, header/body tampering in transit. | **Stage 1 (`server/store.ts` & `server/services/crypto.ts`)**: Verify RFC 9421 HTTP signatures + `created`/`expires` timestamps + `nonce` before accepting any agent checkout call. |
| **Visa Trusted Agent Protocol (TAP)** | Visa + Cloudflare | Built on RFC 9421; binds verified agent identity to consumer session & checkout intent (`browse` vs `checkout`) at the merchant edge. | Credential-stuffing bots masquerading as legitimate shopping assistants; false-blocking good AI agents. | **Stage 1 Actor Attestation**: Maps directly to Signet’s 3-way router (`verified_human` vs `handshaked_agent` vs `unregistered_bot`). |
| **Google Agent Payments Protocol (AP2)** | Google + 60+ partners (Stripe, Mastercard, PayPal) | Dual signed **Digital Mandates**: an **Intent Mandate** (pre-planned rules/caps) and a **Cart Mandate** (exact verified merchant, SKU, and total at checkout). | Scope drift, hidden price/quantity inflation, "I never authorized my AI to buy that" friendly fraud. | **Protocol A (`PrePlannedRules` = Intent Mandate)** + **Stage 2/3 Verification (Cart Mandate diff)** + **Dispute Evidence Bundle (`server/services/radarRules.ts`)**. |
| **Agentic Commerce Protocol (ACP) & SPT** | Stripe + OpenAI | **Shared Payment Tokens** (`/v1/shared_payment/issued_tokens` -> `SharedPaymentGrantedToken`): single-merchant (`seller_details`), amount-capped (`usage_limits.max_amount`), short-TTL (`expires_at`) payment grants; revocable via `/revoke`. | Credential leakage (raw PAN/CVV exposure), token reuse at an attacker’s merchant account (`ShadowTech Offshore Ltd`), stale token replay. | **Protocol A & Stage 4 (`server/services/stripeService.ts`)**: Already modeled as `SharedPaymentIssuedToken` (`spt_test_*`); auto-quarantine sets `status: "deactivated"`. |
| **Mastercard Agent Pay** | Mastercard | **Agentic Tokens** — network-level remote commerce tokenization binding a card credential to a specific registered agent instance and spend limit. | Unauthorized card-on-file reuse across rogue agents; weak chargeback liability proof. | **Stage 4 & Dispute Evidence**: Backs the underlying `payment_method` inside Stripe SPTs and strengthens network liability-shift proof. |
| **x402 Protocol** | Cloudflare + Coinbase (x402 Foundation) | Revives HTTP `402 Payment Required` for instant per-request machine-to-machine micro-payments (APIs, MCP tools, data feeds) with signed payment payloads and programmable wallet caps. | Wallet-draining via hidden paid API/MCP calls triggered by indirect prompt injection on untrusted pages. | **Stage 3 (`server/services/geminiService.ts`) & Attack Lab**: Live rogue `HTTP 402` / `x402` drain detection (`x402Detected`) blocking hidden USDC/facilitator drains before Stripe or wallet settlement. |

---

## 3. Concrete Hardening Blueprint for Signet

If another agent or engineer is hardening Signet from hackathon prototype to production-grade Stripe infrastructure, apply these 4 protocol upgrades in order:

### A. Upgrade Stage 1 to Cloudflare Web Bot Auth (RFC 9421)
- Require every `handshaked_agent` request to `POST /api/checkout/execute` to carry:
  - `Signature-Agent: "https://agents.signet.example"` (structured string, per Cloudflare’s strict validation rule)
  - `Signature-Input: sig1=("@method" "@authority" "@path" "content-digest" "signature-agent");created=...;expires=...;keyid="kid_ed25519_a94f";alg="ed25519";nonce="..."`
  - `Signature: sig1=:<base64_ed25519_sig>:`
- Avoid unsupported Cloudflare RFC 9421 parameters (`@query-params`, `@status`, `sf`, `bs`, `req`)—sign `@query` as a whole when needed.
- Resolve the public key from `/.well-known/http-message-signatures-directory` (JWKS) and reject replayed nonces or expired signatures (`expires < now`).

### B. Enforce AP2 Dual-Mandate Binding (Intent Mandate vs. Cart Mandate)
- Treat `HandshakeRecord.rulesHash` as the signed **AP2 Intent Mandate**.
- At checkout, compute a canonical **Cart Mandate hash** from the visible storefront `(merchantName, itemTitle, visiblePriceCents)` *before* the shopping agent parses untrusted page metadata, and verify that the agent’s submitted checkout matches both mandates.
- Include both hashes in `PaymentIntent.metadata` and in `GET /api/transactions/:txId/dispute-evidence`.

### C. Bind Stripe ACP SPT `seller_details` Strictly to Visible Storefront
- When minting `spt_test_*` per checkout (or session), lock `seller_details.network_business_profile` and `usage_limits.max_amount` to the verified merchant and approved cap.
- Even if a compromised agent bypasses local checks and forwards the SPT to `ShadowTech Offshore Ltd` for `€720.00`, Stripe’s infrastructure enforces `seller_details` + `max_amount` and returns HTTP `402` with `decline_code` before funds move.

### D. Layer Stripe Radar Custom Rules + Semantic Firewall
- Keep Signet’s isolated Stage 3 Semantic Firewall to catch **indirect prompt injections** (which cryptographic signatures alone *cannot* stop, because a hijacked agent still holds its valid private key!).
- Sync Signet’s `PaymentIntent.metadata` (`signet_actor_class`, `signet_handshake_id`, `signet_firewall_verdict`, `signet_auto_approval_rule_id`) with the live **Stripe Radar Custom Rules DSL** generated by `server/services/radarRules.ts` for defense-in-depth.

---

## 4. Primary References

- **IETF RFC 9421 (HTTP Message Signatures)** — Core cryptographic request-signing standard used by Cloudflare Web Bot Auth and Visa TAP.
- **Cloudflare Web Bot Auth & Verified Bots** — `.well-known/http-message-signatures-directory` JWKS + `Signature-Agent` header specification (`developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/`).
- **Stripe Agentic Commerce Protocol (ACP) & Shared Payment Tokens (SPT)** — `/v1/shared_payment/issued_tokens`, `SharedPaymentGrantedToken`, and `agenticcommerce.dev`.
- **Google Agent Payments Protocol (AP2)** — Open standard for cryptographic Intent & Cart Mandates (`ap2-protocol.org`).
- **Visa Trusted Agent Protocol (TAP)** & **Mastercard Agent Pay** — Card-network agent identity attestation and remote agentic tokenization frameworks.
- **Cloudflare / Coinbase x402 Protocol** — HTTP `402 Payment Required` standard for autonomous per-request API & MCP tool settlement.
