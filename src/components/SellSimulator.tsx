import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Award,
  Calendar,
  Clock,
  Layers,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import type { LedgerData, PortfolioSnapshot } from '../types/ledger';
import {
  addDaysISO,
  simulateMultiAccountSale,
  todayISO,
} from '../engine/taxEngine';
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
  initialSymbol?: string | null;
  onUpdateTaxRates: (shortTermRate: number, longTermRate: number) => void;
}

export const SellSimulator: React.FC<Props> = ({
  ledger,
  snapshot,
  initialSymbol,
  onUpdateTaxRates,
}) => {
  const availableTickers = snapshot.tickers;
  const [symbol, setSymbol] = useState<string>(
    initialSymbol && availableTickers.some((t) => t.symbol === initialSymbol)
      ? initialSymbol
      : availableTickers[0]?.symbol ?? '',
  );
  const [sellQty, setSellQty] = useState<string>('100');
  const [sellPrice, setSellPrice] = useState<string>('');
  const [sellDate, setSellDate] = useState<string>(todayISO());
  const [includeIra, setIncludeIra] = useState<boolean>(false);

  // Sync when user clicks "Plan Sale" from Dashboard
  useEffect(() => {
    if (initialSymbol && availableTickers.some((t) => t.symbol === initialSymbol)) {
      setSymbol(initialSymbol);
    } else if (!symbol && availableTickers[0]) {
      setSymbol(availableTickers[0].symbol);
    }
  }, [initialSymbol, availableTickers, symbol]);

  const activeTicker = useMemo(
    () => availableTickers.find((t) => t.symbol === symbol) ?? null,
    [availableTickers, symbol],
  );

  // Sync default sell price when ticker changes
  useEffect(() => {
    if (!activeTicker) return;
    const defaultPrice =
      activeTicker.currentPrice ?? Number(activeTicker.avgCostBasis.toFixed(2));
    setSellPrice(String(defaultPrice));
    const defaultQty =
      activeTicker.longTermShares > 0
        ? Math.min(100, Math.round(activeTicker.longTermShares * 100) / 100)
        : Math.min(100, Math.round(activeTicker.totalShares * 100) / 100);
    setSellQty(String(defaultQty || 10));
  }, [activeTicker?.symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredLedgerAndLots = useMemo(() => {
    if (includeIra) {
      return {
        filteredLedger: ledger,
        filteredLots: snapshot.openLots,
      };
    }
    const taxableAccountIds = new Set(
      ledger.accounts.filter((a) => a.accountType === 'taxable').map((a) => a.id),
    );
    return {
      // Keep ALL transactions & accounts in ledger for cross-account IRA wash-sale detection,
      // only filter openLots eligible for sale comparison!
      filteredLedger: ledger,
      filteredLots: snapshot.openLots.filter((l) => taxableAccountIds.has(l.accountId)),
    };
  }, [ledger, snapshot.openLots, includeIra]);

  const parsedQty = Number(sellQty);
  const parsedPrice = Number(sellPrice);

  const plan = useMemo(() => {
    if (
      !symbol ||
      !Number.isFinite(parsedQty) ||
      parsedQty <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      return null;
    }
    return simulateMultiAccountSale(
      filteredLedgerAndLots.filteredLedger,
      filteredLedgerAndLots.filteredLots,
      {
        symbol,
        requestedShares: parsedQty,
        sellPrice: parsedPrice,
        sellDate,
      },
    );
  }, [filteredLedgerAndLots, symbol, parsedQty, parsedPrice, sellDate]);

  if (availableTickers.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center">
        <div className="text-base font-medium text-slate-300">No open positions to simulate</div>
        <p className="mt-1 text-sm text-slate-500">
          Import Webull CSVs or add transactions first to compare tax impact across your accounts.
        </p>
      </div>
    );
  }

  const nextLtDateForTicker = activeTicker?.nextLongTermDate ?? null;

  return (
    <div className="space-y-6">
      {/* Control Panel */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Pre-Sell Multi-Account Tax Simulator
            </h2>
            <p className="text-xs text-slate-400">
              Preview exact FIFO tax-lot consumption, compare every Webull account side-by-side,
              and check cross-account 30-day wash-sale risks before placing your sell order.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeIra}
              onChange={(e) => setIncludeIra(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800 accent-emerald-500"
            />
            Include IRA accounts in sell options
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Ticker</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
            >
              {availableTickers.map((t) => (
                <option key={t.symbol} value={t.symbol}>
                  {t.symbol} ({formatShares(t.totalShares)} sh · LT: {formatShares(t.longTermShares)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Shares to Sell
            </label>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={sellQty}
              onChange={(e) => setSellQty(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm tabular-nums text-white focus:border-emerald-500 focus:outline-none"
            />
            {activeTicker && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {activeTicker.longTermShares > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSellQty(String(Math.round(activeTicker.longTermShares * 10000) / 10000))
                    }
                    className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                  >
                    All LT ({formatShares(activeTicker.longTermShares)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setSellQty(
                      String(Math.round((activeTicker.totalShares / 2) * 10000) / 10000),
                    )
                  }
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSellQty(String(Math.round(activeTicker.totalShares * 10000) / 10000))
                  }
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700"
                >
                  100%
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Expected Sell Price ($)
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={sellPrice}
              onChange={(e) => setSellPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm tabular-nums text-white focus:border-emerald-500 focus:outline-none"
            />
            {activeTicker?.currentPrice !== null && activeTicker && (
              <div className="mt-1 text-[11px] text-slate-500">
                Tracked price: {formatCurrency(activeTicker.currentPrice)}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-400">
              <Calendar className="h-3.5 w-3.5" />
              Planned Sell Date
            </label>
            <input
              type="date"
              value={sellDate}
              onChange={(e) => setSellDate(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSellDate(todayISO())}
                className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSellDate(addDaysISO(todayISO(), 30))}
                className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700"
              >
                +30d
              </button>
              {nextLtDateForTicker && (
                <button
                  type="button"
                  onClick={() => setSellDate(nextLtDateForTicker)}
                  className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/30"
                >
                  Next LT ({nextLtDateForTicker})
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Assumed Tax Rates (ST / LT)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="number"
                  min="0"
                  max="60"
                  step="1"
                  value={Math.round(ledger.taxRates.shortTermRate * 100)}
                  onChange={(e) =>
                    onUpdateTaxRates(
                      Math.max(0, Math.min(0.6, Number(e.target.value) / 100)),
                      ledger.taxRates.longTermRate,
                    )
                  }
                  className="w-full rounded-lg border border-amber-800/60 bg-slate-950 px-2.5 py-2 text-sm tabular-nums text-amber-300 focus:border-amber-500 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
                  % ST
                </span>
              </div>
              <div className="relative flex-1">
                <input
                  type="number"
                  min="0"
                  max="40"
                  step="1"
                  value={Math.round(ledger.taxRates.longTermRate * 100)}
                  onChange={(e) =>
                    onUpdateTaxRates(
                      ledger.taxRates.shortTermRate,
                      Math.max(0, Math.min(0.4, Number(e.target.value) / 100)),
                    )
                  }
                  className="w-full rounded-lg border border-emerald-800/60 bg-slate-950 px-2.5 py-2 text-sm tabular-nums text-emerald-300 focus:border-emerald-500 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
                  % LT
                </span>
              </div>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Include federal + state + NIIT
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      {plan && (
        <>
          {/* Optimal Multi-Account Split Summary */}
          <div className="rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/35 to-slate-900/90 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <Layers className="h-4 w-4" />
                  <span>
                    Optimal Tax-Minimizing Plan for {formatShares(plan.requestedShares)}{' '}
                    {plan.symbol} @ {formatCurrency(plan.sellPrice)} on {plan.sellDate}
                  </span>
                </div>
                {!plan.optimalSplit.canFillFull ? (
                  <p className="text-xs text-amber-300">
                    Only {formatShares(plan.totalAvailableAcrossAccounts)} shares available across
                    selected accounts (requested {formatShares(plan.requestedShares)}).
                  </p>
                ) : (
                  <p className="text-xs text-slate-300">
                    Minimizes estimated tax by prioritizing Long-Term lots & tax-loss lots across
                    your accounts while respecting each account&apos;s FIFO queue.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-right">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">
                    Optimal Est. Tax
                  </div>
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatCurrency(plan.optimalSplit.totalEstimatedTax)}
                  </div>
                </div>
                {plan.optimalSplit.taxSavedVsWorstSingleAccount > 1 && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                      <TrendingDown className="h-3.5 w-3.5" />
                      Saved vs Worst Account
                    </div>
                    <div className="text-base font-bold tabular-nums text-emerald-200">
                      {formatCurrency(plan.optimalSplit.taxSavedVsWorstSingleAccount)}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {plan.optimalSplit.allocations.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {plan.optimalSplit.allocations.map((alloc) => (
                  <div
                    key={alloc.accountId}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{alloc.accountName}</span>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                        Sell {formatShares(alloc.sharesToSell)} sh
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400 tabular-nums">
                      <span>
                        LT: <strong className="text-emerald-400">{formatShares(alloc.longTermShares)}</strong> · ST:{' '}
                        <strong className="text-amber-400">{formatShares(alloc.shortTermShares)}</strong>
                      </span>
                      <span>
                        Est. Tax:{' '}
                        <strong className="text-slate-200">
                          {formatCurrency(alloc.estimatedTax)}
                        </strong>
                      </span>
                    </div>
                    {alloc.washSaleWarnings.length > 0 && (
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-rose-400">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        Wash-sale risk ({alloc.washSaleWarnings.length} match)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Side-by-Side Single-Account Comparison Cards */}
          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
              Account-by-Account Comparison ({plan.perAccount.length})
            </h3>
            {plan.perAccount.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
                No taxable accounts hold {plan.symbol}. Check &ldquo;Include IRA accounts&rdquo; above to
                inspect IRA holdings.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {plan.perAccount.map((sim) => {
                  const isBest = sim.accountId === plan.bestSingleAccountId;
                  return (
                    <div
                      key={sim.accountId}
                      className={`rounded-xl border p-5 transition ${
                        isBest
                          ? 'border-emerald-500/50 bg-slate-900/90 shadow-lg shadow-emerald-950/20'
                          : 'border-slate-800 bg-slate-900/50'
                      }`}
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-base font-bold text-white">
                              {sim.accountName}
                            </h4>
                            {isBest && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                                <Award className="h-3 w-3" />
                                Lowest Tax Single Account
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-400">
                            {accountTypeLabel(sim.accountType)} · {sim.lotMethod} · Available:{' '}
                            <strong className="text-slate-200">
                              {formatShares(sim.availableShares)} sh
                            </strong>
                            {!sim.canFillFull && (
                              <span className="ml-1.5 text-amber-400">
                                (Partial: only {formatShares(sim.sharesSold)} of{' '}
                                {formatShares(sim.requestedShares)})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-[11px] uppercase text-slate-400">Est. Tax</div>
                          <div
                            className={`text-xl font-bold tabular-nums ${
                              sim.estimatedTax <= 0 ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {formatCurrency(sim.estimatedTax)}
                          </div>
                          {sim.totalGainLoss > 0 && sim.accountType === 'taxable' && (
                            <div className="text-[11px] text-slate-400">
                              Eff. rate: {formatPercent(sim.effectiveTaxRateOnGain)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* ST vs LT Breakdown Strip */}
                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                        <div>
                          <div className="text-slate-400">Long-Term Sold</div>
                          <div className="mt-0.5 font-semibold tabular-nums text-emerald-400">
                            {formatShares(sim.longTermShares)} sh
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-400">
                            P/L: {formatCurrency(sim.longTermGainLoss, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Short-Term Sold</div>
                          <div className="mt-0.5 font-semibold tabular-nums text-amber-400">
                            {formatShares(sim.shortTermShares)} sh
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-400">
                            P/L: {formatCurrency(sim.shortTermGainLoss, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Net Gain/Loss</div>
                          <div
                            className={`mt-0.5 font-semibold tabular-nums ${
                              sim.totalGainLoss >= 0 ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {formatCurrency(sim.totalGainLoss, true)}
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-400">
                            Proceeds: {formatCurrency(sim.totalProceeds)}
                          </div>
                        </div>
                      </div>

                      {/* Wait & Save Callout */}
                      {sim.waitAndSave && (
                        <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-sky-500/35 bg-sky-950/35 px-3.5 py-2.5 text-xs">
                          <div className="flex items-start gap-2">
                            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                            <div>
                              <div className="font-semibold text-sky-300">
                                Wait {sim.waitAndSave.daysToWait} days (until{' '}
                                {sim.waitAndSave.targetDate}) &amp; Save ~
                                {formatCurrency(sim.waitAndSave.estimatedTaxSaved)}
                              </div>
                              <div className="text-sky-200/80">
                                {formatShares(sim.waitAndSave.sharesConvertingToLT)} short-term
                                shares in this sale will convert to Long-Term capital gains.
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSellDate(sim.waitAndSave!.targetDate)}
                            className="shrink-0 rounded bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/35"
                          >
                            Test Date
                          </button>
                        </div>
                      )}

                      {/* Cross-Account Wash-Sale Warning */}
                      {sim.washSaleWarnings.length > 0 && (
                        <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                            <AlertOctagon className="h-4 w-4 shrink-0" />
                            Cross-Account Wash-Sale Risk Detected!
                          </div>
                          <p className="mt-1 text-rose-200/85">
                            This sale realizes a loss, and you purchased {plan.symbol} within ±30
                            days in another transaction:
                          </p>
                          <ul className="mt-1.5 space-y-1 text-rose-200">
                            {sim.washSaleWarnings.map((w) => (
                              <li key={w.purchaseTxId}>
                                • <strong>{w.purchaseAccountName}</strong> bought{' '}
                                {formatShares(w.quantity)} sh on {w.purchaseDate} (
                                {Math.abs(w.daysApart)}d{' '}
                                {w.daysApart < 0 ? 'before' : 'after'} sell date)
                                {w.isIraTrap && (
                                  <span className="ml-1.5 rounded bg-rose-500/30 px-1.5 py-0.5 font-bold text-rose-100">
                                    IRA TRAP — LOSS PERMANENTLY DISALLOWED!
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Lot-by-Lot FIFO Consumption Table */}
                      <div className="mt-4">
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Lots Consumed ({sim.lotMethod} order)
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                              <tr>
                                <th className="py-1 pr-2">Acquired</th>
                                <th className="py-1 pr-2">Source</th>
                                <th className="py-1 pr-2 text-right">Qty</th>
                                <th className="py-1 pr-2 text-right">Basis/sh</th>
                                <th className="py-1 pr-2">Term</th>
                                <th className="py-1 text-right">Gain/Loss</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/50">
                              {sim.lotsUsed.map((u) => (
                                <tr key={u.lot.lotId} className="text-slate-300">
                                  <td className="py-1.5 pr-2 font-mono">
                                    {u.lot.acquiredDate}
                                  </td>
                                  <td className="py-1.5 pr-2 text-[11px] text-slate-400">
                                    {txTypeLabel(u.lot.sourceType)}
                                  </td>
                                  <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-white">
                                    {formatShares(u.sharesSold)}
                                  </td>
                                  <td className="py-1.5 pr-2 text-right tabular-nums">
                                    {formatCurrency(u.lot.costBasisPerShare)}
                                  </td>
                                  <td className="py-1.5 pr-2">
                                    {u.termAtSellDate === 'LONG' ? (
                                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                        LT
                                      </span>
                                    ) : (
                                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                        ST ({u.daysUntilLongTermAtSellDate}d left)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 text-right tabular-nums">
                                    <span
                                      className={
                                        u.gainLoss >= 0
                                          ? 'text-emerald-400'
                                          : 'text-rose-400'
                                      }
                                    >
                                      {formatCurrency(u.gainLoss, true)}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
