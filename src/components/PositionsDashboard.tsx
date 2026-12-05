import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { LedgerData, PortfolioSnapshot } from '../types/ledger';
import {
  formatCurrency,
  formatPercent,
  formatShares,
  txTypeLabel,
} from '../utils/format';
import { useI18n } from '../i18n';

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
  const { lang, t } = useI18n();
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [expandedTickers, setExpandedTickers] = useState<Record<string, boolean>>({});
  const [editingPriceSym, setEditingPriceSym] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [showAnomalies, setShowAnomalies] = useState(false);

  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );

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
      {/* Clean 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="text-xs text-zinc-400">{t.dashboard.portfolioValue}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(snapshot.totals.totalMarketValue)}
          </div>
          <div className="mt-1 text-xs tabular-nums text-zinc-500">
            {t.dashboard.basis} {formatCurrency(snapshot.totals.totalCostBasis)}{' '}
            <span
              className={
                snapshot.totals.totalUnrealized >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }
            >
              ({formatCurrency(snapshot.totals.totalUnrealized, true)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t.dashboard.longTermTitle}</span>
            <span className="tabular-nums text-emerald-400">{formatPercent(ltSharePct)}</span>
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(snapshot.totals.longTermValue)}
          </div>
          <div className="mt-1 text-xs tabular-nums text-zinc-500">
            {t.dashboard.pl}{' '}
            <span
              className={
                snapshot.totals.longTermUnrealized >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }
            >
              {formatCurrency(snapshot.totals.longTermUnrealized, true)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t.dashboard.shortTermTitle}</span>
            <span className="tabular-nums text-amber-400">{formatPercent(1 - ltSharePct)}</span>
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(snapshot.totals.shortTermValue)}
          </div>
          <div className="mt-1 text-xs tabular-nums text-zinc-500">
            {t.dashboard.pl}{' '}
            <span
              className={
                snapshot.totals.shortTermUnrealized >= 0 ? 'text-amber-300' : 'text-rose-400'
              }
            >
              {formatCurrency(snapshot.totals.shortTermUnrealized, true)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            <span>{t.dashboard.turningLtTitle}</span>
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {snapshot.upcomingLongTermLots.length}{' '}
            <span className="text-sm font-normal text-zinc-500">
              {snapshot.upcomingLongTermLots.length === 1
                ? t.dashboard.lotSingular
                : t.dashboard.lotPlural}
            </span>
          </div>
          <div className="mt-1 truncate text-xs text-zinc-500">
            {snapshot.upcomingLongTermLots[0]
              ? t.dashboard.nextTurningLt(
                  snapshot.upcomingLongTermLots[0].symbol,
                  snapshot.upcomingLongTermLots[0].daysUntilLongTerm,
                )
              : t.dashboard.noneWithin60Days}
          </div>
        </div>
      </div>

      {/* Compact Upcoming Long-Term Strip */}
      {snapshot.upcomingLongTermLots.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/35 px-4 py-3 text-xs">
          <span className="mr-1 font-medium text-zinc-400">{t.dashboard.turningLtSoon}</span>
          {snapshot.upcomingLongTermLots.slice(0, 6).map((lot) => (
            <span
              key={lot.lotId}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300"
            >
              <strong className="text-white">{lot.symbol}</strong>
              <span className="tabular-nums text-zinc-400">
                {formatShares(lot.remainingQuantity)} {t.common.sh}
              </span>
              <span className="text-sky-400">{t.dashboard.inDays(lot.daysUntilLongTerm)}</span>
              <span className="text-zinc-500">({lot.longTermDate})</span>
            </span>
          ))}
        </div>
      )}

      {/* Minimal Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.dashboard.filterTickerPlaceholder}
              className="w-48 rounded-lg border border-zinc-800 bg-zinc-900/70 py-1.5 pl-8 pr-3 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-sm text-zinc-200 focus:border-zinc-600 focus:outline-none"
          >
            <option value="ALL">{t.common.allAccountsCount(ledger.accounts.length)}</option>
            {ledger.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          {quoteStatus && <span className="text-xs text-zinc-500">{quoteStatus}</span>}
          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={refreshingQuotes || snapshot.tickers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingQuotes ? 'animate-spin' : ''}`} />
            {t.dashboard.refreshPrices}
          </button>
        </div>
      </div>

      {/* Positions Table */}
      {filteredTickers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-500">
          {t.dashboard.emptyPositionsPrefix}{' '}
          <strong className="text-zinc-300">{t.sync.button}</strong>{' '}
          {t.dashboard.emptyPositionsSuffix}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800/80 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{t.dashboard.colTicker}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colShares}</th>
                  <th className="px-4 py-3">{t.dashboard.colLtSt}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colAvgBasis}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colPrice}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colUnrealizedPl}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colNextLt}</th>
                  <th className="px-4 py-3 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredTickers.map((tkr) => {
                  const isOpen = !!expandedTickers[tkr.symbol];
                  const ltPct =
                    tkr.totalShares > 0 ? (tkr.longTermShares / tkr.totalShares) * 100 : 0;

                  return (
                    <React.Fragment key={tkr.symbol}>
                      <tr
                        onClick={() => toggleTicker(tkr.symbol)}
                        className="cursor-pointer transition hover:bg-zinc-800/40"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-zinc-500" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-zinc-500" />
                            )}
                            <div>
                              <div className="font-semibold text-white">{tkr.symbol}</div>
                              {tkr.byAccount.length > 1 && (
                                <div className="text-[11px] text-zinc-500">
                                  {t.dashboard.accountsCount(tkr.byAccount.length)}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right font-medium tabular-nums text-zinc-100">
                          {formatShares(tkr.totalShares)}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="w-48">
                            <div className="mb-1 flex justify-between text-xs tabular-nums">
                              <span className="text-emerald-400">
                                {t.common.lt} {formatShares(tkr.longTermShares)}
                              </span>
                              <span className="text-amber-400">
                                {t.common.st} {formatShares(tkr.shortTermShares)}
                              </span>
                            </div>
                            <div className="flex h-1.5 overflow-hidden rounded-full bg-amber-500/25">
                              <div
                                className="bg-emerald-500 transition-all"
                                style={{ width: `${ltPct}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right tabular-nums text-zinc-400">
                          {formatCurrency(tkr.avgCostBasis)}
                        </td>

                        <td
                          className="px-4 py-3.5 text-right tabular-nums"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {editingPriceSym === tkr.symbol ? (
                            <input
                              type="number"
                              step="0.01"
                              autoFocus
                              value={priceDraft}
                              onChange={(e) => setPriceDraft(e.target.value)}
                              onBlur={() => commitPriceEdit(tkr.symbol)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitPriceEdit(tkr.symbol);
                                if (e.key === 'Escape') setEditingPriceSym(null);
                              }}
                              className="w-24 rounded border border-zinc-600 bg-zinc-950 px-2 py-0.5 text-right text-sm text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPriceSym(tkr.symbol);
                                setPriceDraft(
                                  tkr.currentPrice !== null ? String(tkr.currentPrice) : '',
                                );
                              }}
                              title={t.dashboard.clickToEditPrice}
                              className="text-zinc-200 underline decoration-zinc-700 decoration-dashed underline-offset-4 hover:text-white"
                            >
                              {tkr.currentPrice !== null
                                ? formatCurrency(tkr.currentPrice)
                                : t.dashboard.setPrice}
                            </button>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right tabular-nums">
                          {tkr.unrealizedGainLoss !== null ? (
                            <span
                              className={
                                tkr.unrealizedGainLoss >= 0
                                  ? 'font-medium text-emerald-400'
                                  : 'font-medium text-rose-400'
                              }
                            >
                              {formatCurrency(tkr.unrealizedGainLoss, true)}
                            </span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right text-xs tabular-nums">
                          {tkr.nextLongTermDate && tkr.nextLongTermDays !== null ? (
                            <span className="text-sky-400">
                              {t.common.daysShort(tkr.nextLongTermDays)}
                            </span>
                          ) : (
                            <span className="text-emerald-400">{t.dashboard.allLt}</span>
                          )}
                        </td>

                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToSimulator(tkr.symbol)}
                            className="rounded-md border border-zinc-700/80 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
                          >
                            {t.dashboard.simulate}
                          </button>
                        </td>
                      </tr>

                      {/* Flat Expanded Lot Breakdown */}
                      {isOpen && (
                        <tr className="bg-zinc-950/70">
                          <td colSpan={8} className="px-6 py-4">
                            <div className="space-y-4">
                              {tkr.byAccount.map((acc) => (
                                <div key={acc.accountId}>
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium text-zinc-200">
                                        {acc.accountName}
                                      </span>
                                      <span className="text-zinc-500">{acc.lotMethod}</span>
                                    </div>
                                    <div className="flex items-center gap-4 tabular-nums text-zinc-400">
                                      <span>
                                        {t.common.lt}:{' '}
                                        <strong className="text-emerald-400">
                                          {formatShares(acc.longTermShares)}
                                        </strong>
                                      </span>
                                      <span>
                                        {t.common.st}:{' '}
                                        <strong className="text-amber-400">
                                          {formatShares(acc.shortTermShares)}
                                        </strong>
                                      </span>
                                    </div>
                                  </div>

                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                      <thead className="border-b border-zinc-800/80 text-zinc-500">
                                        <tr>
                                          <th className="py-1.5 pr-3 font-medium">
                                            {t.dashboard.lotAcquired}
                                          </th>
                                          <th className="py-1.5 pr-3 font-medium">
                                            {t.dashboard.lotSource}
                                          </th>
                                          <th className="py-1.5 pr-3 text-right font-medium">
                                            {t.dashboard.lotQty}
                                          </th>
                                          <th className="py-1.5 pr-3 text-right font-medium">
                                            {t.dashboard.lotBasisPerSh}
                                          </th>
                                          <th className="py-1.5 pr-3 font-medium">
                                            {t.dashboard.lotTerm}
                                          </th>
                                          <th className="py-1.5 pr-3 text-right font-medium">
                                            {t.dashboard.lotLongTermDate}
                                          </th>
                                          <th className="py-1.5 text-right font-medium">
                                            {t.dashboard.lotPl}
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-zinc-900">
                                        {acc.lots.map((lot) => {
                                          const lotUnreal =
                                            tkr.currentPrice !== null
                                              ? lot.remainingQuantity *
                                                (tkr.currentPrice - lot.costBasisPerShare)
                                              : null;
                                          return (
                                            <tr key={lot.lotId} className="text-zinc-300">
                                              <td className="py-2 pr-3 font-mono text-zinc-400">
                                                {lot.acquiredDate}
                                              </td>
                                              <td className="py-2 pr-3 text-zinc-400">
                                                {txTypeLabel(lot.sourceType, lang)}
                                              </td>
                                              <td className="py-2 pr-3 text-right tabular-nums text-white">
                                                {formatShares(lot.remainingQuantity)}
                                              </td>
                                              <td className="py-2 pr-3 text-right tabular-nums">
                                                {formatCurrency(lot.costBasisPerShare)}
                                              </td>
                                              <td className="py-2 pr-3">
                                                {lot.term === 'LONG' ? (
                                                  <span className="text-emerald-400">
                                                    {t.common.lt} · {t.common.daysShort(lot.daysHeld)}
                                                  </span>
                                                ) : (
                                                  <span className="text-amber-400">
                                                    {t.common.st} · {t.common.daysShort(lot.daysHeld)}
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 pr-3 text-right font-mono text-zinc-400">
                                                {lot.term === 'LONG'
                                                  ? lot.longTermDate
                                                  : `${lot.longTermDate} (${t.common.daysShort(lot.daysUntilLongTerm)})`}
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

      {/* Subtle Collapsible Historical Closed-Lot Notice */}
      {snapshot.anomalies.length > 0 && (
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 px-4 py-2.5 text-xs text-zinc-400">
          <button
            type="button"
            onClick={() => setShowAnomalies((v) => !v)}
            className="flex w-full items-center justify-between text-left hover:text-zinc-200"
          >
            <span>{t.dashboard.anomaliesBanner(snapshot.anomalies.length)}</span>
            {showAnomalies ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
          {showAnomalies && (
            <ul className="mt-2.5 space-y-1 border-t border-zinc-800/80 pt-2.5 text-zinc-500">
              {snapshot.anomalies.map((a) => (
                <li key={a.id}>
                  •{' '}
                  {t.dashboard.anomalyMessage(
                    a.soldQty,
                    a.symbol,
                    a.date,
                    a.shortfallQty,
                    accountsById.get(a.accountId)?.name ?? a.accountId,
                    a.message,
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
