import React, { useMemo, useState } from 'react';
import type { LedgerData, PortfolioSnapshot } from '../types/ledger';
import { formatCurrency, formatShares, txTypeLabel } from '../utils/format';
import { useI18n } from '../i18n';

interface Props {
  ledger: LedgerData;
  snapshot: PortfolioSnapshot;
}

export const RealizedGainsView: React.FC<Props> = ({ ledger, snapshot }) => {
  const { lang, t } = useI18n();
  const years = useMemo(() => {
    const set = new Set<number>();
    for (const r of snapshot.realized) set.add(r.taxYear);
    return Array.from(set).sort((a, b) => b - a);
  }, [snapshot.realized]);

  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedAccount, setSelectedAccount] = useState<string>('ALL');

  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );

  const filtered = useMemo(() => {
    return snapshot.realized.filter((r) => {
      if (selectedYear !== 'ALL' && String(r.taxYear) !== selectedYear) return false;
      if (selectedAccount !== 'ALL' && r.accountId !== selectedAccount) return false;
      return true;
    });
  }, [snapshot.realized, selectedYear, selectedAccount]);

  const summary = useMemo(() => {
    let stNet = 0;
    let ltNet = 0;
    let washCount = 0;
    for (const r of filtered) {
      const isTaxable =
        (accountsById.get(r.accountId)?.accountType ?? 'taxable') === 'taxable';
      if (isTaxable) {
        if (r.term === 'LONG') ltNet += r.gainLoss;
        else stNet += r.gainLoss;
      }
      if (r.washSaleMatches.length > 0) washCount++;
    }
    const estTax =
      Math.max(0, stNet) * ledger.taxRates.shortTermRate +
      Math.max(0, ltNet) * ledger.taxRates.longTermRate;
    return { stNet, ltNet, estTax, washCount };
  }, [filtered, accountsById, ledger.taxRates]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-white">{t.realized.title}</h2>

        <div className="flex flex-wrap gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-sm text-zinc-200 focus:border-zinc-600 focus:outline-none"
          >
            <option value="ALL">{t.realized.allYears}</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>

          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-sm text-zinc-200 focus:border-zinc-600 focus:outline-none"
          >
            <option value="ALL">{t.common.allAccounts}</option>
            {ledger.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="text-xs text-zinc-400">{t.realized.stNet}</div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              summary.stNet >= 0 ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {formatCurrency(summary.stNet, true)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="text-xs text-zinc-400">{t.realized.ltNet}</div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              summary.ltNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(summary.ltNet, true)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="text-xs text-zinc-400">{t.realized.estTax}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(summary.estTax)}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
          <div className="text-xs text-zinc-400">{t.realized.washFlags}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {summary.washCount}
          </div>
        </div>
      </div>

      {/* Closed Lots Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800/80 text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">{t.realized.colSold}</th>
                <th className="px-4 py-3 font-medium">{t.realized.colAcquired}</th>
                <th className="px-4 py-3 font-medium">{t.realized.colTicker}</th>
                <th className="px-4 py-3 font-medium">{t.realized.colEvent}</th>
                <th className="px-4 py-3 text-right font-medium">{t.realized.colQty}</th>
                <th className="px-4 py-3 text-right font-medium">{t.realized.colBasis}</th>
                <th className="px-4 py-3 text-right font-medium">{t.realized.colProceeds}</th>
                <th className="px-4 py-3 text-right font-medium">{t.realized.colGainLoss}</th>
                <th className="px-4 py-3 font-medium">{t.realized.colTerm}</th>
                <th className="px-4 py-3 font-medium">{t.realized.colWash}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {filtered.map((r) => (
                <tr key={r.id} className="text-zinc-300 hover:bg-zinc-800/30">
                  <td className="px-4 py-2.5 font-mono text-zinc-400">{r.soldDate}</td>
                  <td className="px-4 py-2.5 font-mono text-zinc-500">{r.acquiredDate}</td>
                  <td className="px-4 py-2.5 font-semibold text-white">{r.symbol}</td>
                  <td className="px-4 py-2.5 text-zinc-400">{txTypeLabel(r.sellType, lang)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-zinc-100">
                    {formatShares(r.quantity)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-zinc-400">
                    {formatCurrency(r.totalCostBasis)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-zinc-400">
                    {formatCurrency(r.totalProceeds)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                    <span className={r.gainLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {formatCurrency(r.gainLoss, true)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={r.term === 'LONG' ? 'text-emerald-400' : 'text-amber-400'}>
                      {r.term === 'LONG' ? t.common.lt : t.common.st} ({t.common.daysShort(r.daysHeld)})
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.washSaleMatches.length > 0 ? (
                      <span className="text-rose-400">
                        {r.washSaleMatches.some((m) => m.isIraTrap)
                          ? t.realized.iraTrap
                          : `${r.washSaleMatches.length}`}
                      </span>
                    ) : (
                      <span className="text-zinc-700">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-zinc-500">
                    {t.realized.empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
