import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Languages, RefreshCw } from 'lucide-react';
import type { Account, LedgerData, StockSplit, Transaction } from './types/ledger';
import { computePortfolio, todayISO } from './engine/taxEngine';
import { createEmptyLedger } from './data/sampleLedger';
import {
  fetchLiveQuotes,
  loadLedgerFromServer,
  saveLedgerToServer,
  syncWebullFromServer,
} from './services/storageApi';
import { PositionsDashboard } from './components/PositionsDashboard';
import { SellSimulator } from './components/SellSimulator';
import { LedgerManager } from './components/LedgerManager';
import { RealizedGainsView } from './components/RealizedGainsView';
import { useI18n } from './i18n';

type TabKey = 'dashboard' | 'simulator' | 'ledger' | 'realized';

const TAB_KEYS: readonly TabKey[] = ['dashboard', 'simulator', 'ledger', 'realized'];

type SyncBannerState =
  | { tone: 'ok'; totalNew: number; readOnlyVerified: boolean }
  | { tone: 'error'; message?: string };

type QuoteBannerState =
  | { kind: 'updated' }
  | { kind: 'partial'; count: number; failed: string[] }
  | { kind: 'unavailable' };

export const App: React.FC = () => {
  const { t, toggleLang } = useI18n();
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [simulatorSymbol, setSimulatorSymbol] = useState<string | null>(null);
  const [syncingWebull, setSyncingWebull] = useState(false);
  const [syncState, setSyncState] = useState<SyncBannerState | null>(null);
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);
  const [quoteState, setQuoteState] = useState<QuoteBannerState | null>(null);
  const initializedRef = useRef(false);
  const skipNextSaveRef = useRef(false);

  // Load saved ledger from local disk API
  useEffect(() => {
    let cancelled = false;
    loadLedgerFromServer().then(({ data }) => {
      if (cancelled) return;
      setLedger(data ?? createEmptyLedger());
      initializedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save whenever ledger changes locally
  useEffect(() => {
    if (!initializedRef.current || !ledger) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void saveLedgerToServer(ledger);
    }, 250);
    return () => clearTimeout(timer);
  }, [ledger]);

  const snapshot = useMemo(() => {
    if (!ledger) return null;
    return computePortfolio(ledger, todayISO());
  }, [ledger]);

  const updateLedger = useCallback((updater: (prev: LedgerData) => LedgerData) => {
    setLedger((prev) => (prev ? updater(prev) : prev));
  }, []);

  const handleSyncWebull = useCallback(async () => {
    setSyncingWebull(true);
    setSyncState(null);
    try {
      const res = await syncWebullFromServer();
      if (res.data) {
        skipNextSaveRef.current = true;
        setLedger(res.data);
      }
      const totalNew = res.addedEquity + res.addedOptions + res.addedAssignments;
      setSyncState({
        tone: 'ok',
        totalNew,
        readOnlyVerified: Boolean(res.readOnlyVerified),
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : undefined;
      setSyncState({
        tone: 'error',
        message: raw ? (raw.length > 90 ? `${raw.slice(0, 90)}…` : raw) : undefined,
      });
    } finally {
      setSyncingWebull(false);
    }
  }, []);

  const handleUpdatePrice = useCallback(
    (symbol: string, price: number) => {
      updateLedger((prev) => ({
        ...prev,
        priceOverrides: { ...prev.priceOverrides, [symbol]: price },
      }));
    },
    [updateLedger],
  );

  const handleRefreshQuotes = useCallback(async () => {
    if (!snapshot || snapshot.tickers.length === 0) return;
    setRefreshingQuotes(true);
    setQuoteState(null);
    try {
      const syms = snapshot.tickers.map((t) => t.symbol);
      const { quotes, failed } = await fetchLiveQuotes(syms);
      const count = Object.keys(quotes).length;
      if (count > 0) {
        updateLedger((prev) => ({
          ...prev,
          priceOverrides: { ...prev.priceOverrides, ...quotes },
        }));
      }
      setQuoteState(
        failed.length > 0 ? { kind: 'partial', count, failed } : { kind: 'updated' },
      );
    } catch {
      setQuoteState({ kind: 'unavailable' });
    } finally {
      setRefreshingQuotes(false);
    }
  }, [snapshot, updateLedger]);

  const syncMessage = useMemo(() => {
    if (!syncState) return null;
    if (syncState.tone === 'error') {
      return { tone: 'error' as const, text: syncState.message ?? t.sync.failed };
    }
    const summary =
      syncState.totalNew > 0 ? t.sync.syncedNew(syncState.totalNew) : t.sync.upToDate;
    return {
      tone: 'ok' as const,
      text: syncState.readOnlyVerified ? `${summary}${t.sync.readOnlySuffix}` : summary,
    };
  }, [syncState, t]);

  const quoteStatus = useMemo(() => {
    if (!quoteState) return null;
    if (quoteState.kind === 'updated') return t.quotes.updated;
    if (quoteState.kind === 'partial') {
      return t.quotes.updatedPartial(quoteState.count, quoteState.failed);
    }
    return t.quotes.unavailable;
  }, [quoteState, t]);

  const handleJumpToSimulator = useCallback((symbol: string) => {
    setSimulatorSymbol(symbol);
    setActiveTab('simulator');
  }, []);

  const handleUpdateTaxRates = useCallback(
    (shortTermRate: number, longTermRate: number) => {
      updateLedger((prev) => ({
        ...prev,
        taxRates: { shortTermRate, longTermRate },
      }));
    },
    [updateLedger],
  );

  const handleAddTransaction = useCallback(
    (tx: Transaction) => {
      updateLedger((prev) => ({
        ...prev,
        isSampleData: false,
        transactions: [...prev.transactions, tx],
      }));
    },
    [updateLedger],
  );

  const handleDeleteTransaction = useCallback(
    (txId: string) => {
      updateLedger((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== txId),
      }));
    },
    [updateLedger],
  );

  const handleAddSplit = useCallback(
    (split: StockSplit) => {
      updateLedger((prev) => ({
        ...prev,
        splits: [...prev.splits, split],
      }));
    },
    [updateLedger],
  );

  const handleDeleteSplit = useCallback(
    (splitId: string) => {
      updateLedger((prev) => ({
        ...prev,
        splits: prev.splits.filter((s) => s.id !== splitId),
      }));
    },
    [updateLedger],
  );

  const handleAddAccount = useCallback(
    (account: Account) => {
      updateLedger((prev) => ({
        ...prev,
        accounts: [...prev.accounts, account],
      }));
    },
    [updateLedger],
  );

  const handleUpdateAccount = useCallback(
    (account: Account) => {
      updateLedger((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? account : a)),
      }));
    },
    [updateLedger],
  );

  const handleDeleteAccount = useCallback(
    (accountId: string) => {
      updateLedger((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
        transactions: prev.transactions.filter((t) => t.accountId !== accountId),
      }));
    },
    [updateLedger],
  );

  if (!ledger || !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-500">
        {t.loadingLedger}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
      {/* Compact Single-Bar Header */}
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <span className="text-sm font-semibold tracking-tight text-white">
              {t.brand}
            </span>

            <nav className="flex items-center gap-1">
              {TAB_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`rounded-md px-3 py-1.5 text-sm transition ${
                    activeTab === key
                      ? 'bg-zinc-800 font-medium text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t.tabs[key]}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {syncMessage && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs ${
                  syncMessage.tone === 'error' ? 'text-rose-400' : 'text-zinc-400'
                }`}
              >
                {syncMessage.tone === 'ok' && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                {syncMessage.text}
              </span>
            )}
            <button
              type="button"
              onClick={toggleLang}
              title={t.switchLangTitle}
              aria-label={t.switchLangTitle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
            >
              <Languages className="h-3.5 w-3.5 text-zinc-400" />
              {t.switchLangLabel}
            </button>
            <button
              type="button"
              onClick={handleSyncWebull}
              disabled={syncingWebull}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingWebull ? 'animate-spin' : ''}`} />
              {syncingWebull ? t.sync.syncing : t.sync.button}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {activeTab === 'dashboard' && (
          <PositionsDashboard
            ledger={ledger}
            snapshot={snapshot}
            onUpdatePrice={handleUpdatePrice}
            onRefreshQuotes={handleRefreshQuotes}
            refreshingQuotes={refreshingQuotes}
            quoteStatus={quoteStatus}
            onJumpToSimulator={handleJumpToSimulator}
          />
        )}

        {activeTab === 'simulator' && (
          <SellSimulator
            ledger={ledger}
            snapshot={snapshot}
            initialSymbol={simulatorSymbol}
            onUpdateTaxRates={handleUpdateTaxRates}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerManager
            ledger={ledger}
            onAddTransaction={handleAddTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onAddSplit={handleAddSplit}
            onDeleteSplit={handleDeleteSplit}
            onAddAccount={handleAddAccount}
            onUpdateAccount={handleUpdateAccount}
            onDeleteAccount={handleDeleteAccount}
          />
        )}

        {activeTab === 'realized' && (
          <RealizedGainsView ledger={ledger} snapshot={snapshot} />
        )}

        <footer className="mt-14 border-t border-zinc-900 pt-4 text-center text-xs text-zinc-600">
          {t.footer}
        </footer>
      </main>
    </div>
  );
};

export default App;
