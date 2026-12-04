import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Database,
  FileSpreadsheet,
  HardDrive,
  LayoutDashboard,
  ReceiptText,
  Sparkles,
} from 'lucide-react';
import type { Account, LedgerData, StockSplit, Transaction } from './types/ledger';
import { computePortfolio, todayISO } from './engine/taxEngine';
import { createEmptyLedger, createSampleLedger } from './data/sampleLedger';
import {
  fetchLiveQuotes,
  loadLedgerFromServer,
  saveLedgerToServer,
} from './services/storageApi';
import { PositionsDashboard } from './components/PositionsDashboard';
import { SellSimulator } from './components/SellSimulator';
import { ImportPanel } from './components/ImportPanel';
import { LedgerManager } from './components/LedgerManager';
import { RealizedGainsView } from './components/RealizedGainsView';

type TabKey = 'dashboard' | 'simulator' | 'import' | 'ledger' | 'realized';

export const App: React.FC = () => {
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [simulatorSymbol, setSimulatorSymbol] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<'disk' | 'browser'>('disk');
  const [saveIndicator, setSaveIndicator] = useState<string>('Loading...');
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);
  const [quoteStatus, setQuoteStatus] = useState<string | null>(null);
  const initializedRef = useRef(false);

  // Load saved ledger from local disk API (or seed with sample data on first run)
  useEffect(() => {
    let cancelled = false;
    loadLedgerFromServer().then(({ data, storageMode: mode }) => {
      if (cancelled) return;
      setStorageMode(mode);
      if (data) {
        setLedger(data);
        setSaveIndicator(mode === 'disk' ? 'Saved to data/ledger.json' : 'Saved locally');
      } else {
        setLedger(createSampleLedger());
        setSaveIndicator('Demo dataset loaded');
      }
      initializedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save whenever ledger changes (debounced lightly)
  useEffect(() => {
    if (!initializedRef.current || !ledger) return;
    setSaveIndicator('Saving...');
    const timer = setTimeout(() => {
      saveLedgerToServer(ledger).then((mode) => {
        setStorageMode(mode);
        setSaveIndicator(
          mode === 'disk' ? 'Saved to data/ledger.json' : 'Saved in browser',
        );
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [ledger]);

  const snapshot = useMemo(() => {
    if (!ledger) return null;
    return computePortfolio(ledger, todayISO());
  }, [ledger]);

  const updateLedger = useCallback(
    (updater: (prev: LedgerData) => LedgerData) => {
      setLedger((prev) => (prev ? updater(prev) : prev));
    },
    [],
  );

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
    setQuoteStatus(null);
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
      setQuoteStatus(
        failed.length > 0
          ? `Updated ${count} prices (${failed.join(', ')} unavailable)`
          : `Updated ${count} live prices`,
      );
    } catch {
      setQuoteStatus('Could not reach live quote API (you can edit prices manually)');
    } finally {
      setRefreshingQuotes(false);
    }
  }, [snapshot, updateLedger]);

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

  const handleImportTransactions = useCallback(
    (txs: Transaction[]) => {
      updateLedger((prev) => ({
        ...prev,
        isSampleData: false,
        transactions: [...prev.transactions, ...txs],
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
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Loading local tax-lot ledger...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                Webull Tax-Lot Tracker
              </h1>
              <div className="text-[11px] text-slate-400">
                Multi-Account Short-Term vs Long-Term Planner · Default FIFO · Splits &amp; Options
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-slate-400">
              <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
              {saveIndicator}
              {storageMode === 'disk' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {(
              [
                ['dashboard', 'Positions & Lots', LayoutDashboard],
                ['simulator', 'Pre-Sell Simulator', Calculator],
                ['import', 'Import Webull CSV', FileSpreadsheet],
                ['ledger', 'Ledger, Options & Splits', Database],
                ['realized', 'Realized Gains (1099)', ReceiptText],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === key
                    ? 'border-emerald-400 text-emerald-300'
                    : 'border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Sample Data Notice Banner */}
        {ledger.isSampleData && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>Viewing Demo Data</strong> (3 Webull accounts, NVDA 10:1 split, AAPL
                put/call assignments, TSLA cross-account wash sale). Ready to use your real Webull
                trades?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="rounded-lg bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/35"
              >
                Import My Webull CSVs
              </button>
              <button
                type="button"
                onClick={() => {
                  setLedger(createEmptyLedger());
                  setActiveTab('import');
                }}
                className="rounded-lg border border-amber-500/40 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-950/60"
              >
                Clear Demo &amp; Start Fresh
              </button>
            </div>
          </div>
        )}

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

        {activeTab === 'import' && (
          <ImportPanel
            ledger={ledger}
            onImportTransactions={handleImportTransactions}
            onLoadSampleData={() => setLedger(createSampleLedger())}
            onClearAllData={() => setLedger(createEmptyLedger())}
            onRestoreBackup={(restored) => setLedger(restored)}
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

        {/* Footer Disclaimer */}
        <footer className="mt-12 border-t border-slate-900 pt-4 text-center text-[11px] text-slate-600">
          For personal tax-lot planning and estimation only — not formal tax advice. Always
          reconcile with your official Webull Consolidated Form 1099-B before filing.
        </footer>
      </main>
    </div>
  );
};
export default App;
