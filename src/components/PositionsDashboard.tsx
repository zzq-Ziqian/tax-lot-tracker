import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { Account, LedgerData, PortfolioSnapshot } from '../types/ledger';
import {
  accountTypeLabel,
  formatCurrency,
  formatPercent,
  formatShares,
  txTypeLabel,
} from '../utils/format';

interface Props {
  ledger: LedgerData;
  snapshot: PortfolioSnapshot;
  onUpdatePrice: (symbol: string, price: number) => void;
  onRefreshQuotes: () => Promise<void>;
  refreshingQuotes: boolean;
  quoteStatus: string | null;
  onJumpToSimulator: (symbol: string) => void;
}

export const PositionsDashboard: React.FC<Props> = ({
  ledger,
  snapshot,
  onUpdatePrice,
  onRefreshQuotes,
  refreshingQuotes,
  quoteStatus,
  onJumpToSimulator,
}) => {
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [expandedTickers, setExpandedTickers] = useState<Record<string, boolean>>({});
  const [editingPriceSym, setEditingPriceSym] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');

  const accountsById = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of ledger.accounts) map.set(a.id, a);
    return map;
  }, [ledger.accounts]);

  const filteredTickers = useMemo(() => {
    const q = search.trim().toUpperCase();
    return snapshot.tickers
      .filter((t) => (!q ? true : t.symbol.includes(q)))
      .map((t) => {
        if (accountFilter === 'ALL') return t;
        const accs = t.byAccount.filter((a) => a.accountId === accountFilter);
        if (accs.length === 0) return null;
        const totShares = accs.reduce((s, a) => s + a.totalShares, 0);
        const ltShares = accs.reduce((s, a) => s + a.longTermShares, 0);
        const stShares = accs.reduce((s, a) => s + a.shortTermShares, 0);
        const totCost = accs.reduce((s, a) => s + a.totalCostBasis, 0);
        const marketValue = t.currentPrice !== null ? totShares * t.currentPrice : null;
        const unrealized = marketValue !== null ? marketValue - totCost : null;
        const ltUnreal =
          t.currentPrice !== null
            ? accs.reduce((s, a) => s + (a.longTermUnrealized ?? 0), 0)
            : null;
        const stUnreal =
          t.currentPrice !== null
            ? accs.reduce((s, a) => s + (a.shortTermUnrealized ?? 0), 0)
            : null;
        const nextAcc = accs
          .filter((a) => a.nextLongTermDays !== null)
          .sort((a, b) => (a.nextLongTermDays ?? 9999) - (b.nextLongTermDays ?? 9999))[0];
        return {
          ...t,
          totalShares: totShares,
          longTermShares: ltShares,
          shortTermShares: stShares,
          totalCostBasis: totCost,
          avgCostBasis: totShares > 0 ? totCost / totShares : 0,
          marketValue,
          unrealizedGainLoss: unrealized,
          longTermUnrealized: ltUnreal,
          shortTermUnrealized: stUnreal,
          nextLongTermDate: nextAcc?.nextLongTermDate ?? null,
          nextLongTermDays: nextAcc?.nextLongTermDays ?? null,
          nextLongTermShares: nextAcc?.nextLongTermShares ?? 0,
          byAccount: accs,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [snapshot.tickers, search, accountFilter]);

  const ltSharePct =
    snapshot.totals.totalMarketValue > 0
      ? snapshot.totals.longTermValue / snapshot.totals.totalMarketValue
      : 0;

  const toggleTicker = (sym: string) => {
    setExpandedTickers((prev) => ({ ...prev, [sym]: !prev[sym] }));
  };

  const commitPriceEdit = (sym: string) => {
    const num = Number(priceDraft);
    if (Number.isFinite(num) && num > 0) {
      onUpdatePrice(sym, num);
    }
    setEditingPriceSym(null);
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Tracked Value
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(snapshot.totals.totalMarketValue)}
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
            <span>Basis: {formatCurrency(snapshot.totals.totalCostBasis)}</span>
            <span
              className={
                snapshot.totals.totalUnrealized >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }
            >
              ({formatCurrency(snapshot.totals.totalUnrealized, true)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/20 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-emerald-400">
            <span>Long-Term Bucket (&gt;1 yr)</span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold">
              {formatPercent(ltSharePct)}
            </span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-emerald-300">
            {formatCurrency(snapshot.totals.longTermValue)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Unrealized:{' '}
            <span
              className={
                snapshot.totals.longTermUnrealized >= 0
                  ? 'text-emerald-400 font-medium'
                  : 'text-rose-400 font-medium'
              }
            >
              {formatCurrency(snapshot.totals.longTermUnrealized, true)}
            </span>{' '}
            · Est. {Math.round(ledger.taxRates.longTermRate * 100)}% rate
          </div>
        </div>

        <div className="rounded-xl border border-amber-900/60 bg-amber-950/20 p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-amber-400">
            <span>Short-Term Bucket (≤1 yr)</span>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold">
              {formatPercent(1 - ltSharePct)}
            </span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-amber-300">
            {formatCurrency(snapshot.totals.shortTermValue)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Unrealized:{' '}
            <span
              className={
                snapshot.totals.shortTermUnrealized >= 0
                  ? 'text-amber-300 font-medium'
                  : 'text-rose-400 font-medium'
              }
            >
              {formatCurrency(snapshot.totals.shortTermUnrealized, true)}
            </span>{' '}
            · Est. {Math.round(ledger.taxRates.shortTermRate * 100)}% rate
          </div>
        </div>

        <div className="rounded-xl border border-sky-900/60 bg-sky-950/20 p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-sky-400">
            <Clock className="h-3.5 w-3.5" />
            <span>Turning Long-Term ≤60d</span>
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-sky-300">
            {snapshot.upcomingLongTermLots.length}{' '}
            <span className="text-sm font-normal text-slate-400">
              {snapshot.upcomingLongTermLots.length === 1 ? 'lot' : 'lots'}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {snapshot.upcomingLongTermLots[0] ? (
              <>
                Next: <span className="font-medium text-sky-300">{snapshot.upcomingLongTermLots[0].symbol}</span>{' '}
                in {snapshot.upcomingLongTermLots[0].daysUntilLongTerm}d ({snapshot.upcomingLongTermLots[0].longTermDate})
              </>
            ) : (
              'No lots converting in the next 60 days'
            )}
          </div>
        </div>
      </div>

      {/* Missing Lot Anomaly Alerts */}
      {snapshot.anomalies.length > 0 && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div className="space-y-1 text-sm">
              <div className="font-semibold text-rose-300">
                Missing Historical Cost-Basis Lots Detected ({snapshot.anomalies.length})
              </div>
              <p className="text-xs text-rose-200/80">
                Some sell orders exceeded the open shares tracked in that account. This usually means
                you need to import an older Webull CSV export or add a Transfer-In opening lot.
              </p>
              <ul className="mt-2 space-y-1 text-xs text-rose-200">
                {snapshot.anomalies.slice(0, 5).map((a) => (
                  <li key={a.id}>• {a.message}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Turning Long-Term Soon Strip */}
      {snapshot.upcomingLongTermLots.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-sky-300">
            <Sparkles className="h-4 w-4" />
            <span>Upcoming Long-Term Conversions (Next 60 Days)</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {snapshot.upcomingLongTermLots.slice(0, 6).map((lot) => {
              const acct = accountsById.get(lot.accountId);
              const price = ledger.priceOverrides[lot.symbol];
              const unreal =
                price !== undefined
                  ? lot.remainingQuantity * (price - lot.costBasisPerShare)
                  : null;
              const estTaxSave =
                unreal !== null && unreal > 0 && acct?.accountType === 'taxable'
                  ? unreal * (ledger.taxRates.shortTermRate - ledger.taxRates.longTermRate)
                  : null;
              return (
                <div
                  key={lot.lotId}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{lot.symbol}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                        {formatShares(lot.remainingQuantity)} sh
                      </span>
                      <span className="text-xs text-slate-400">{acct?.name}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      Bought {lot.acquiredDate} → LT on{' '}
                      <span className="font-medium text-sky-300">{lot.longTermDate}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-semibold text-sky-300">
                      in {lot.daysUntilLongTerm}d
                    </div>
                    {estTaxSave !== null && estTaxSave > 1 && (
                      <div className="mt-1 text-[11px] text-emerald-400">
                        Save ~{formatCurrency(estTaxSave)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ticker (e.g. NVDA)..."
              className="w-56 rounded-lg border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
          >
            <option value="ALL">All Webull Accounts ({ledger.accounts.length})</option>
            {ledger.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.lotMethod})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          {quoteStatus && <span className="text-xs text-slate-400">{quoteStatus}</span>}
          <button
            onClick={onRefreshQuotes}
            disabled={refreshingQuotes || snapshot.tickers.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshingQuotes ? 'animate-spin' : ''}`} />
            {refreshingQuotes ? 'Fetching...' : 'Fetch Live Prices'}
          </button>
        </div>
      </div>

      {/* Positions Accordion Table */}
      {filteredTickers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center">
          <div className="text-base font-medium text-slate-300">No open positions found</div>
          <p className="mt-1 text-sm text-slate-500">
            Import your Webull Export Orders CSVs or add transactions in the Ledger tab to see your
            Long-Term vs Short-Term tax lots.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/70 text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Ticker</th>
                  <th className="px-4 py-3 text-right">Total Shares</th>
                  <th className="px-4 py-3">Long-Term vs Short-Term Bucket</th>
                  <th className="px-4 py-3 text-right">Avg Basis</th>
                  <th className="px-4 py-3 text-right">Price (click to edit)</th>
                  <th className="px-4 py-3 text-right">Unrealized P/L</th>
                  <th className="px-4 py-3 text-right">Next LT Flip</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredTickers.map((t) => {
                  const isOpen = !!expandedTickers[t.symbol];
                  const ltPct =
                    t.totalShares > 0 ? (t.longTermShares / t.totalShares) * 100 : 0;

                  return (
                    <React.Fragment key={t.symbol}>
                      <tr
                        onClick={() => toggleTicker(t.symbol)}
                        className="cursor-pointer transition hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-slate-400" />
                            )}
                            <div>
                              <div className="font-bold text-white">{t.symbol}</div>
                              <div className="text-[11px] text-slate-500">
                                {t.byAccount.length}{' '}
                                {t.byAccount.length === 1 ? 'account' : 'accounts'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-100">
                          {formatShares(t.totalShares)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="w-56">
                            <div className="mb-1 flex justify-between text-xs tabular-nums">
                              <span className="font-medium text-emerald-400">
                                LT: {formatShares(t.longTermShares)}
                              </span>
                              <span className="font-medium text-amber-400">
                                ST: {formatShares(t.shortTermShares)}
                              </span>
                            </div>
                            <div className="flex h-2 overflow-hidden rounded-full bg-amber-500/30">
                              <div
                                className="bg-emerald-500 transition-all"
                                style={{ width: `${ltPct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-slate-300">
                          {formatCurrency(t.avgCostBasis)}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right tabular-nums"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {editingPriceSym === t.symbol ? (
                            <input
                              type="number"
                              step="0.01"
                              autoFocus
                              value={priceDraft}
                              onChange={(e) => setPriceDraft(e.target.value)}
                              onBlur={() => commitPriceEdit(t.symbol)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitPriceEdit(t.symbol);
                                if (e.key === 'Escape') setEditingPriceSym(null);
                              }}
                              className="w-24 rounded border border-emerald-500 bg-slate-950 px-2 py-1 text-right text-sm text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              onClick={() => {
                                setEditingPriceSym(t.symbol);
                                setPriceDraft(
                                  t.currentPrice !== null ? String(t.currentPrice) : '',
                                );
                              }}
                              className="rounded px-2 py-0.5 text-slate-200 underline decoration-slate-600 decoration-dashed underline-offset-4 hover:bg-slate-800 hover:text-white"
                            >
                              {t.currentPrice !== null
                                ? formatCurrency(t.currentPrice)
                                : 'Set price'}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums">
                          {t.unrealizedGainLoss !== null ? (
                            <span
                              className={
                                t.unrealizedGainLoss >= 0
                                  ? 'font-medium text-emerald-400'
                                  : 'font-medium text-rose-400'
                              }
                            >
                              {formatCurrency(t.unrealizedGainLoss, true)}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs tabular-nums">
                          {t.nextLongTermDate ? (
                            <div>
                              <span className="font-medium text-sky-300">
                                {t.nextLongTermDays}d
                              </span>
                              <div className="text-[11px] text-slate-500">
                                {formatShares(t.nextLongTermShares)} sh · {t.nextLongTermDate}
                              </div>
                            </div>
                          ) : (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                              100% LT
                            </span>
                          )}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => onJumpToSimulator(t.symbol)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600/35"
                          >
                            Plan Sale
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Account & Tax Lot Breakdown */}
                      {isOpen && (
                        <tr className="bg-slate-950/60">
                          <td colSpan={8} className="px-6 py-4">
                            <div className="space-y-4">
                              {t.byAccount.map((acc) => (
                                <div
                                  key={acc.accountId}
                                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5"
                                >
                                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold text-white">
                                        {acc.accountName}
                                      </span>
                                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                                        {accountTypeLabel(acc.accountType)}
                                      </span>
                                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                                        {acc.lotMethod}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-4 text-xs tabular-nums">
                                      <span className="text-emerald-400">
                                        Long-Term: <strong>{formatShares(acc.longTermShares)} sh</strong>
                                      </span>
                                      <span className="text-amber-400">
                                        Short-Term: <strong>{formatShares(acc.shortTermShares)} sh</strong>
                                      </span>
                                      <span className="text-slate-400">
                                        Avg Basis: {formatCurrency(acc.avgCostBasis)}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                      <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-500">
                                        <tr>
                                          <th className="py-1.5 pr-3">Acquired</th>
                                          <th className="py-1.5 pr-3">Source</th>
                                          <th className="py-1.5 pr-3 text-right">Open Qty</th>
                                          <th className="py-1.5 pr-3 text-right">Adj. Basis/sh</th>
                                          <th className="py-1.5 pr-3 text-right">Total Basis</th>
                                          <th className="py-1.5 pr-3">Bucket</th>
                                          <th className="py-1.5 pr-3 text-right">Long-Term Date</th>
                                          <th className="py-1.5 text-right">Unrealized P/L</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-800/50">
                                        {acc.lots.map((lot) => {
                                          const lotUnreal =
                                            t.currentPrice !== null
                                              ? lot.remainingQuantity *
                                                (t.currentPrice - lot.costBasisPerShare)
                                              : null;
                                          return (
                                            <tr key={lot.lotId} className="text-slate-300">
                                              <td className="py-2 pr-3 font-mono">
                                                {lot.acquiredDate}
                                              </td>
                                              <td className="py-2 pr-3">
                                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                                  {txTypeLabel(lot.sourceType)}
                                                </span>
                                                {lot.splitMultiplier !== 1 && (
                                                  <span className="ml-1.5 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-300">
                                                    {lot.splitMultiplier}x split
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 pr-3 text-right tabular-nums font-medium text-white">
                                                {formatShares(lot.remainingQuantity)}
                                              </td>
                                              <td className="py-2 pr-3 text-right tabular-nums">
                                                {formatCurrency(lot.costBasisPerShare)}
                                              </td>
                                              <td className="py-2 pr-3 text-right tabular-nums">
                                                {formatCurrency(lot.totalCostBasis)}
                                              </td>
                                              <td className="py-2 pr-3">
                                                {lot.term === 'LONG' ? (
                                                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                                    LONG-TERM ({lot.daysHeld}d)
                                                  </span>
                                                ) : (
                                                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                                    SHORT-TERM ({lot.daysHeld}d)
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 pr-3 text-right font-mono text-slate-400">
                                                {lot.term === 'LONG' ? (
                                                  <span className="text-emerald-400/80">
                                                    Eligible ({lot.longTermDate})
                                                  </span>
                                                ) : (
                                                  <span className="text-sky-300">
                                                    {lot.longTermDate} ({lot.daysUntilLongTerm}d)
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 text-right tabular-nums">
                                                {lotUnreal !== null ? (
                                                  <span
                                                    className={
                                                      lotUnreal >= 0
                                                        ? 'text-emerald-400'
                                                        : 'text-rose-400'
                                                    }
                                                  >
                                                    {formatCurrency(lotUnreal, true)}
                                                  </span>
                                                ) : (
                                                  '—'
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
