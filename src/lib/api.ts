import type {
  CreateHandshakeRequest,
  DisputeEvidenceBundle,
  ExecuteCheckoutRequest,
  HandshakeRecord,
  MerchantCategory,
  PatternProposal,
  RoutingPolicy,
  StudioState,
  TransactionTrace,
} from '@shared/types';

export interface GeneratedRadarRule {
  id: string;
  action: 'block' | 'review' | 'allow';
  title: string;
  dsl: string;
  rationale: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => requestJson<StudioState>('/api/state'),

  getRadarRules: () => requestJson<{ rules: GeneratedRadarRule[] }>('/api/radar-rules'),

  createHandshake: (payload: CreateHandshakeRequest) =>
    requestJson<{ handshake: HandshakeRecord; state: StudioState }>('/api/handshakes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeHandshake: (id: string) =>
    requestJson<{ handshake: HandshakeRecord; state: StudioState }>(
      `/api/handshakes/${encodeURIComponent(id)}/revoke`,
      { method: 'POST' }
    ),

  executeCheckout: (payload: ExecuteCheckoutRequest) =>
    requestJson<{ trace: TransactionTrace; state: StudioState }>('/api/checkout/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resolveStepUp: (txId: string, decision: 'approve' | 'reject') =>
    requestJson<{ trace: TransactionTrace; state: StudioState }>(
      `/api/checkout/${encodeURIComponent(txId)}/step-up`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    ),

  getDisputeEvidence: (txId: string) =>
    requestJson<DisputeEvidenceBundle>(
      `/api/transactions/${encodeURIComponent(txId)}/dispute-evidence`
    ),

  scanPatterns: () =>
    requestJson<{ proposals: PatternProposal[]; state: StudioState }>('/api/patterns/scan', {
      method: 'POST',
    }),

  addHistoricalCharge: (payload: {
    merchantName: string;
    merchantCategory: MerchantCategory;
    amountCents: number;
    date: string;
  }) =>
    requestJson<{ state: StudioState }>('/api/patterns/history', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideProposal: (proposalId: string, decision: 'approve' | 'dismiss') =>
    requestJson<{ proposal: PatternProposal; state: StudioState }>(
      `/api/patterns/${encodeURIComponent(proposalId)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    ),

  addStandingRule: (payload: {
    merchantName: string;
    merchantCategory?: MerchantCategory;
    maxApprovedAmountCents: number;
    cadence?: 'weekly' | 'biweekly' | 'monthly';
  }) =>
    requestJson<{ state: StudioState }>('/api/patterns/rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeStandingRule: (ruleId: string) =>
    requestJson<{ state: StudioState }>(
      `/api/patterns/rules/${encodeURIComponent(ruleId)}/revoke`,
      { method: 'POST' }
    ),

  updatePolicy: (patch: Partial<RoutingPolicy>) =>
    requestJson<{ policy: RoutingPolicy; state: StudioState }>('/api/policy', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  resetDemo: () =>
    requestJson<{ ok: boolean; state: StudioState }>('/api/demo/reset', {
      method: 'POST',
    }),
};
