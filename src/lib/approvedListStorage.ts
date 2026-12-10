import type { MerchantCategory, PrePlannedRules } from '@shared/types';

export const APPROVED_LIST_STORAGE_KEY = 'signet_approved_list_v1';

export interface PersistedApprovedStore {
  merchantName: string;
  merchantCategory: MerchantCategory;
  maxApprovedAmountCents: number;
}

export interface PersistedApprovedList {
  rules: Pick<
    PrePlannedRules,
    'maxSingleTxCents' | 'stepUpThresholdCents' | 'dailyAggregateCapCents' | 'allowedCategories'
  >;
  approvedStores: PersistedApprovedStore[];
  savedAt: string;
}

export function loadPersistedApprovedList(): PersistedApprovedList | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(APPROVED_LIST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedApprovedList;
    if (!parsed || !parsed.rules || !Array.isArray(parsed.rules.allowedCategories)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedApprovedList(data: Omit<PersistedApprovedList, 'savedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedApprovedList = {
      ...data,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(APPROVED_LIST_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearPersistedApprovedList(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(APPROVED_LIST_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
