import type { LedgerData } from '../types/ledger';

const LOCAL_STORAGE_KEY = 'webull_tax_lot_ledger_v1';

export async function loadLedgerFromServer(): Promise<{
  data: LedgerData | null;
  storageMode: 'disk' | 'browser';
}> {
  try {
    const resp = await fetch('/api/ledger');
    if (resp.ok) {
      const json = (await resp.json()) as { exists: boolean; data: LedgerData | null };
      if (json.exists && json.data) {
        return { data: json.data, storageMode: 'disk' };
      }
      return { data: null, storageMode: 'disk' };
    }
  } catch {
    // Fallback to browser localStorage when running static preview without dev middleware
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      return { data: JSON.parse(raw) as LedgerData, storageMode: 'browser' };
    }
  } catch {
    // ignore
  }
  return { data: null, storageMode: 'browser' };
}

export async function saveLedgerToServer(
  ledger: LedgerData,
): Promise<'disk' | 'browser'> {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // ignore quota errors
  }

  try {
    const resp = await fetch('/api/ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ledger),
    });
    if (resp.ok) return 'disk';
  } catch {
    // ignore
  }
  return 'browser';
}

export interface WebullSyncResult {
  ok: boolean;
  data: LedgerData | null;
  addedEquity: number;
  addedOptions: number;
  addedAssignments: number;
  readOnlyVerified: boolean;
  syncedAt: string;
}

export async function syncWebullFromServer(): Promise<WebullSyncResult> {
  const resp = await fetch('/api/sync-webull', { method: 'POST' });
  const json = (await resp.json()) as WebullSyncResult & { error?: string };
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'Webull sync failed');
  }
  if (json.data) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(json.data));
    } catch {
      // ignore quota errors
    }
  }
  return json;
}

export async function fetchLiveQuotes(
  symbols: string[],
): Promise<{ quotes: Record<string, number>; failed: string[] }> {
  if (symbols.length === 0) return { quotes: {}, failed: [] };
  const query = encodeURIComponent(symbols.join(','));
  const resp = await fetch(`/api/quotes?symbols=${query}`);
  if (!resp.ok) {
    throw new Error('Quote service unavailable');
  }
  const data = (await resp.json()) as {
    quotes: Record<string, number>;
    failed: string[];
  };
  return data;
}
