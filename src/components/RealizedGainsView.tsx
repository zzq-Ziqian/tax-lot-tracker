import React, { useMemo, useState } from 'react';
import { AlertOctagon } from 'lucide-react';
import type { LedgerData, PortfolioSnapshot } from '../types/ledger';
import { formatCurrency, formatShares, txTypeLabel } from '../utils/format';

interface Props {
  ledger: LedgerData;
  snapshot: PortfolioSnapshot;
}

export const RealizedGainsView: React.FC<Props> = ({ ledger, snapshot }) => {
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
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            Realized Capital Gains &amp; 1099-B Cross-Check
          </h2>
          <p className="text-xs text-slate-400">
            Review closed lots by tax year to reconcile with your Webull Consolidated 1099-B.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Tax Years</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                Tax Year {y}
              </option>
            ))}
          </select>

          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Accounts</option>
            {ledger.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-900/50 bg-amber-950/20 p-4">
          <div className="text-xs uppercase tracking-wider text-amber-400">
            Taxable Short-Term Net
          </div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              summary.stNet >= 0 ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {formatCurrency(summary.stNet, true)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-4">
          <div className="text-xs uppercase tracking-wider text-emerald-400">
            Taxable Long-Term Net
          </div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              summary.ltNet >= 0 ? 'text-emerald-300' : 'text-rose-400'
            }`}
          >
            {formatCurrency(summary.ltNet, true)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs uppercase tracking-wider text-slate-400">
            Est. Realized Tax
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {formatCurrency(summary.estTax)}
          </div>
        </div>
        <div className="rounded-xl border border-rose-900/50 bg-rose-950/20 p-4">
          <div className="text-xs uppercase tracking-wider text-rose-400">
            Wash-Sale Flagged Lots
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-rose-300">
            {summary.washCount}
          </div>
        </div>
      </div>

      {/* Closed Lots Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Sold Date</th>
                <th className="px-4 py-3">Acquired</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Ticker</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Basis</th>
                <th className="px-4 py-3 text-right">Proceeds</th>
                <th className="px-4 py-3 text-right">Gain/Loss</th>
                <th className="px-4 py-3">Term</th>
                <th className="px-4 py-3">Wash Sale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((r) => (
                <tr key={r.id} className="text-slate-300 hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-mono">{r.soldDate}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">
                    {r.acquiredDate}
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">
                    {accountsById.get(r.accountId)?.name ?? r.accountId}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-white">{r.symbol}</td>
                  <td className="px-4 py-2.5 text-slate-400">
                    {txTypeLabel(r.sellType)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-white">
                    {formatShares(r.quantity)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatCurrency(r.totalCostBasis)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatCurrency(r.totalProceeds)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                    <span
                      className={
                        r.gainLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {formatCurrency(r.gainLoss, true)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.term === 'LONG' ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        LT ({r.daysHeld}d)
                      </span>
                    ) : (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        ST ({r.daysHeld}d)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.washSaleMatches.length > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                        <AlertOctagon className="h-3 w-3" />
                        {r.washSaleMatches.some((m) => m.isIraTrap)
                          ? 'IRA Trap'
                          : `${r.washSaleMatches.length} match`}
                      </span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-500">
                    No realized disposals for this filter.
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
