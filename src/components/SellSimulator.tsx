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
import { useI18n } from '../i18n';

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
  const { lang, t } = useI18n();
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
      <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
        <div className="text-base font-medium text-zinc-300">{t.simulator.emptyTitle}</div>
        <p className="mt-1 text-sm text-zinc-500">{t.simulator.emptyDesc}</p>
      </div>
    );
  }

  const nextLtDateForTicker = activeTicker?.nextLongTermDate ?? null;

  return (
    <div className="space-y-6">
      {/* Control Panel */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">{t.simulator.title}</h2>
            <p className="text-xs text-zinc-400">{t.simulator.subtitle}</p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={includeIra}
              onChange={(e) => setIncludeIra(e.target.checked)}
              className="rounded border-zinc-600 bg-zinc-800 accent-emerald-500"
            />
            {t.simulator.includeIra}
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              {t.simulator.tickerLabel}
            </label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
            >
              {availableTickers.map((tkr) => (
                <option key={tkr.symbol} value={tkr.symbol}>
                  {t.simulator.tickerOption(
                    tkr.symbol,
                    formatShares(tkr.totalShares),
                    formatShares(tkr.longTermShares),
                  )}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              {t.simulator.sharesToSell}
            </label>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={sellQty}
              onChange={(e) => setSellQty(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm tabular-nums text-white focus:border-emerald-500 focus:outline-none"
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
                    {t.simulator.allLtBtn(formatShares(activeTicker.longTermShares))}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setSellQty(
                      String(Math.round((activeTicker.totalShares / 2) * 10000) / 10000),
                    )
                  }
                  className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSellQty(String(Math.round(activeTicker.totalShares * 10000) / 10000))
                  }
                  className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                >
                  100%
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              {t.simulator.expectedSellPrice}
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={sellPrice}
              onChange={(e) => setSellPrice(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm tabular-nums text-white focus:border-emerald-500 focus:outline-none"
            />
            {activeTicker?.currentPrice !== null && activeTicker && (
              <div className="mt-1 text-[11px] text-zinc-500">
                {t.simulator.trackedPrice(formatCurrency(activeTicker.currentPrice))}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-medium text-zinc-400">
              <Calendar className="h-3.5 w-3.5" />
              {t.simulator.plannedSellDate}
            </label>
            <input
              type="date"
              value={sellDate}
              onChange={(e) => setSellDate(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSellDate(todayISO())}
                className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
              >
                {t.simulator.today}
              </button>
              <button
                type="button"
                onClick={() => setSellDate(addDaysISO(todayISO(), 30))}
                className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
              >
                {t.simulator.plus30d}
              </button>
              {nextLtDateForTicker && (
                <button
                  type="button"
                  onClick={() => setSellDate(nextLtDateForTicker)}
                  className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/30"
                >
                  {t.simulator.nextLtBtn(nextLtDateForTicker)}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              {t.simulator.assumedTaxRates}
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
                  className="w-full rounded-lg border border-amber-800/60 bg-zinc-950 px-2.5 py-2 text-sm tabular-nums text-amber-300 focus:border-amber-500 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">
                  {t.simulator.stRateUnit}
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
                  className="w-full rounded-lg border border-emerald-800/60 bg-zinc-950 px-2.5 py-2 text-sm tabular-nums text-emerald-300 focus:border-emerald-500 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">
                  {t.simulator.ltRateUnit}
                </span>
              </div>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">{t.simulator.taxRateHint}</div>
          </div>
        </div>
      </div>

      {/* Results */}
      {plan && (
        <>
          {/* Optimal Multi-Account Split Summary */}
          <div className="rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/35 to-zinc-900/90 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <Layers className="h-4 w-4" />
                  <span>
                    {t.simulator.optimalTitle(
                      formatShares(plan.requestedShares),
                      plan.symbol,
                      formatCurrency(plan.sellPrice),
                      plan.sellDate,
                    )}
                  </span>
                </div>
                {!plan.optimalSplit.canFillFull ? (
                  <p className="text-xs text-amber-300">
                    {t.simulator.optimalPartialWarn(
                      formatShares(plan.totalAvailableAcrossAccounts),
                      formatShares(plan.requestedShares),
                    )}
                  </p>
                ) : (
                  <p className="text-xs text-zinc-300">{t.simulator.optimalDesc}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-right">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                    {t.simulator.optimalEstTax}
                  </div>
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatCurrency(plan.optimalSplit.totalEstimatedTax)}
                  </div>
                </div>
                {plan.optimalSplit.taxSavedVsWorstSingleAccount > 1 && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                      <TrendingDown className="h-3.5 w-3.5" />
                      {t.simulator.savedVsWorst}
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
                    className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{alloc.accountName}</span>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                        {t.simulator.sellSharesBadge(formatShares(alloc.sharesToSell))}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                      <span>
                        {t.common.lt}:{' '}
                        <strong className="text-emerald-400">
                          {formatShares(alloc.longTermShares)}
                        </strong>{' '}
                        · {t.common.st}:{' '}
                        <strong className="text-amber-400">
                          {formatShares(alloc.shortTermShares)}
                        </strong>
                      </span>
                      <span>
                        {t.simulator.estTaxLabel}{' '}
                        <strong className="text-zinc-200">
                          {formatCurrency(alloc.estimatedTax)}
                        </strong>
                      </span>
                    </div>
                    {alloc.washSaleWarnings.length > 0 && (
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-rose-400">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        {t.simulator.washSaleRiskBadge(alloc.washSaleWarnings.length)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Side-by-Side Single-Account Comparison Cards */}
          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
              {t.simulator.comparisonTitle(plan.perAccount.length)}
            </h3>
            {plan.perAccount.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-center text-sm text-zinc-400">
                {t.simulator.noTaxableHoldings(plan.symbol)}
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
                          ? 'border-emerald-500/50 bg-zinc-900/90 shadow-lg shadow-emerald-950/20'
                          : 'border-zinc-800 bg-zinc-900/50'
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
                                {t.simulator.lowestTaxBadge}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-zinc-400">
                            {accountTypeLabel(sim.accountType, lang)} · {sim.lotMethod} ·{' '}
                            {t.simulator.availableLabel}{' '}
                            <strong className="text-zinc-200">
                              {formatShares(sim.availableShares)} {t.common.sh}
                            </strong>
                            {!sim.canFillFull && (
                              <span className="ml-1.5 text-amber-400">
                                {t.simulator.partialInfo(
                                  formatShares(sim.sharesSold),
                                  formatShares(sim.requestedShares),
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-[11px] uppercase text-zinc-400">
                            {t.simulator.estTaxHeading}
                          </div>
                          <div
                            className={`text-xl font-bold tabular-nums ${
                              sim.estimatedTax <= 0 ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {formatCurrency(sim.estimatedTax)}
                          </div>
                          {sim.totalGainLoss > 0 && sim.accountType === 'taxable' && (
                            <div className="text-[11px] text-zinc-400">
                              {t.simulator.effRate(formatPercent(sim.effectiveTaxRateOnGain))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* ST vs LT Breakdown Strip */}
                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
                        <div>
                          <div className="text-zinc-400">{t.simulator.ltSold}</div>
                          <div className="mt-0.5 font-semibold tabular-nums text-emerald-400">
                            {formatShares(sim.longTermShares)} {t.common.sh}
                          </div>
                          <div className="text-[11px] tabular-nums text-zinc-400">
                            {t.simulator.plPrefix} {formatCurrency(sim.longTermGainLoss, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-zinc-400">{t.simulator.stSold}</div>
                          <div className="mt-0.5 font-semibold tabular-nums text-amber-400">
                            {formatShares(sim.shortTermShares)} {t.common.sh}
                          </div>
                          <div className="text-[11px] tabular-nums text-zinc-400">
                            {t.simulator.plPrefix} {formatCurrency(sim.shortTermGainLoss, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-zinc-400">{t.simulator.netGainLoss}</div>
                          <div
                            className={`mt-0.5 font-semibold tabular-nums ${
                              sim.totalGainLoss >= 0 ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {formatCurrency(sim.totalGainLoss, true)}
                          </div>
                          <div className="text-[11px] tabular-nums text-zinc-400">
                            {t.simulator.proceedsPrefix} {formatCurrency(sim.totalProceeds)}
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
                                {t.simulator.waitAndSaveTitle(
                                  sim.waitAndSave.daysToWait,
                                  sim.waitAndSave.targetDate,
                                  formatCurrency(sim.waitAndSave.estimatedTaxSaved),
                                )}
                              </div>
                              <div className="text-sky-200/80">
                                {t.simulator.waitAndSaveDesc(
                                  formatShares(sim.waitAndSave.sharesConvertingToLT),
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSellDate(sim.waitAndSave!.targetDate)}
                            className="shrink-0 rounded bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/35"
                          >
                            {t.simulator.testDate}
                          </button>
                        </div>
                      )}

                      {/* Cross-Account Wash-Sale Warning */}
                      {sim.washSaleWarnings.length > 0 && (
                        <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                            <AlertOctagon className="h-4 w-4 shrink-0" />
                            {t.simulator.washSaleHeading}
                          </div>
                          <p className="mt-1 text-rose-200/85">
                            {t.simulator.washSaleDesc(plan.symbol)}
                          </p>
                          <ul className="mt-1.5 space-y-1 text-rose-200">
                            {sim.washSaleWarnings.map((w) => (
                              <li key={w.purchaseTxId}>
                                • <strong>{w.purchaseAccountName}</strong>{' '}
                                {t.simulator.washSaleItemBought(
                                  formatShares(w.quantity),
                                  w.purchaseDate,
                                  Math.abs(w.daysApart),
                                  w.daysApart < 0,
                                )}
                                {w.isIraTrap && (
                                  <span className="ml-1.5 rounded bg-rose-500/30 px-1.5 py-0.5 font-bold text-rose-100">
                                    {t.simulator.iraTrapBadge}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Lot-by-Lot FIFO Consumption Table */}
                      <div className="mt-4">
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          {t.simulator.lotsConsumed(sim.lotMethod)}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-zinc-800 text-[10px] uppercase text-zinc-500">
                              <tr>
                                <th className="py-1 pr-2">{t.simulator.colAcquired}</th>
                                <th className="py-1 pr-2">{t.simulator.colSource}</th>
                                <th className="py-1 pr-2 text-right">{t.simulator.colQty}</th>
                                <th className="py-1 pr-2 text-right">
                                  {t.simulator.colBasisPerSh}
                                </th>
                                <th className="py-1 pr-2">{t.simulator.colTerm}</th>
                                <th className="py-1 text-right">{t.simulator.colGainLoss}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-800/50">
                              {sim.lotsUsed.map((u) => (
                                <tr key={u.lot.lotId} className="text-zinc-300">
                                  <td className="py-1.5 pr-2 font-mono">
                                    {u.lot.acquiredDate}
                                  </td>
                                  <td className="py-1.5 pr-2 text-[11px] text-zinc-400">
                                    {txTypeLabel(u.lot.sourceType, lang)}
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
                                        {t.common.lt}
                                      </span>
                                    ) : (
                                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                        {t.simulator.stDaysLeft(u.daysUntilLongTermAtSellDate)}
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
