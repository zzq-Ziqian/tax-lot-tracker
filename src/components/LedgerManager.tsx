import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  GitBranch,
  Plus,
  Repeat2,
  Trash2,
} from 'lucide-react';
import type {
  Account,
  AccountType,
  LedgerData,
  LotMethod,
  StockSplit,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { POPULAR_STOCK_SPLITS } from '../data/popularSplits';
import { todayISO } from '../engine/taxEngine';
import {
  accountTypeLabel,
  formatCurrency,
  formatShares,
  txTypeLabel,
} from '../utils/format';

interface Props {
  ledger: LedgerData;
  onAddTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onAddSplit: (split: StockSplit) => void;
  onDeleteSplit: (splitId: string) => void;
  onAddAccount: (account: Account) => void;
  onUpdateAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => void;
}

type SubTab = 'transactions' | 'options' | 'splits' | 'accounts';

export const LedgerManager: React.FC<Props> = ({
  ledger,
  onAddTransaction,
  onDeleteTransaction,
  onAddSplit,
  onDeleteSplit,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('transactions');

  // --- Add Transaction form state ---
  const [txAccountId, setTxAccountId] = useState(ledger.accounts[0]?.id ?? '');
  const [txDate, setTxDate] = useState(todayISO());
  const [txSymbol, setTxSymbol] = useState('');
  const [txType, setTxType] = useState<TransactionType>('BUY');
  const [txQty, setTxQty] = useState('100');
  const [txPrice, setTxPrice] = useState('');
  const [txPremium, setTxPremium] = useState('0');
  const [txFees, setTxFees] = useState('0');
  const [txNotes, setTxNotes] = useState('');
  const [txFilterAccount, setTxFilterAccount] = useState('ALL');
  const [txFilterSymbol, setTxFilterSymbol] = useState('');

  // --- Split form state ---
  const [splitSymbol, setSplitSymbol] = useState('');
  const [splitDate, setSplitDate] = useState(todayISO());
  const [splitNum, setSplitNum] = useState('10');
  const [splitDen, setSplitDen] = useState('1');
  const [splitNotes, setSplitNotes] = useState('');

  // --- Account form state ---
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('taxable');
  const [accMethod, setAccMethod] = useState<LotMethod>('FIFO');
  const [accNotes, setAccNotes] = useState('');

  const accountsById = useMemo(
    () => new Map(ledger.accounts.map((a) => [a.id, a])),
    [ledger.accounts],
  );

  const effectiveTxAccountId = ledger.accounts.some((a) => a.id === txAccountId)
    ? txAccountId
    : ledger.accounts[0]?.id ?? '';

  const equityTransactions = useMemo(() => {
    const symQ = txFilterSymbol.trim().toUpperCase();
    return ledger.transactions
      .filter((t) => t.type !== 'OPTION_TRADE')
      .filter((t) => (txFilterAccount === 'ALL' ? true : t.accountId === txFilterAccount))
      .filter((t) => (!symQ ? true : t.symbol.toUpperCase().includes(symQ)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [ledger.transactions, txFilterAccount, txFilterSymbol]);

  const optionTransactions = useMemo(
    () =>
      ledger.transactions
        .filter((t) => t.type === 'OPTION_TRADE')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [ledger.transactions],
  );

  const linkedOptionIds = useMemo(
    () =>
      new Set(
        ledger.transactions
          .map((t) => t.linkedOptionTxId)
          .filter((x): x is string => Boolean(x)),
      ),
    [ledger.transactions],
  );

  const isOptionEvent =
    txType === 'PUT_ASSIGNED' ||
    txType === 'CALL_ASSIGNED' ||
    txType === 'CALL_EXERCISED' ||
    txType === 'PUT_EXERCISED';

  // Live IRS basis/proceeds preview for options assignments
  const numericPrice = Number(txPrice) || 0;
  const numericPrem = Number(txPremium) || 0;
  const effectiveAdjustedPerShare =
    txType === 'PUT_ASSIGNED'
      ? Math.max(0, numericPrice - numericPrem)
      : txType === 'CALL_ASSIGNED'
        ? numericPrice + numericPrem
        : txType === 'CALL_EXERCISED'
          ? numericPrice + numericPrem
          : txType === 'PUT_EXERCISED'
            ? Math.max(0, numericPrice - numericPrem)
            : numericPrice;

  const handleCreateTx = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = txSymbol.trim().toUpperCase();
    const qty = Number(txQty);
    const price = Number(txPrice);
    const prem = isOptionEvent ? Math.abs(Number(txPremium) || 0) : undefined;
    const fees = Math.abs(Number(txFees) || 0);
    if (!effectiveTxAccountId || !sym || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
      return;
    }

    onAddTransaction({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId: effectiveTxAccountId,
      date: txDate,
      symbol: sym,
      type: txType,
      quantity: qty,
      price,
      optionPremium: prem,
      fees,
      source: 'manual',
      notes: txNotes.trim() || undefined,
    });

    setTxSymbol('');
    setTxPrice('');
    setTxPremium('0');
    setTxFees('0');
    setTxNotes('');
  };

  const handleConvertOptionToAssignment = (optTx: Transaction) => {
    const details = optTx.optionDetails;
    if (!details) return;
    const isShort = optTx.optionSide === 'SELL';
    const mappedType: TransactionType =
      details.right === 'PUT'
        ? isShort
          ? 'PUT_ASSIGNED'
          : 'PUT_EXERCISED'
        : isShort
          ? 'CALL_ASSIGNED'
          : 'CALL_EXERCISED';

    const shares = optTx.quantity * 100;
    onAddTransaction({
      id: `assign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId: optTx.accountId,
      date: details.expiry,
      symbol: details.underlying,
      type: mappedType,
      quantity: shares,
      price: details.strike,
      optionPremium: optTx.price,
      optionSymbol: details.occSymbol,
      linkedOptionTxId: optTx.id,
      fees: 0,
      source: 'option_converted',
      notes: `${txTypeLabel(mappedType)} from ${details.occSymbol} (premium $${optTx.price.toFixed(2)}/sh)`,
    });
    setSubTab('transactions');
  };

  const handleCreateSplit = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = splitSymbol.trim().toUpperCase();
    const num = Number(splitNum);
    const den = Number(splitDen);
    if (!sym || !splitDate || !Number.isFinite(num) || num <= 0 || !Number.isFinite(den) || den <= 0) {
      return;
    }
    onAddSplit({
      id: `split_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      symbol: sym,
      date: splitDate,
      numerator: num,
      denominator: den,
      notes: splitNotes.trim() || `${sym} ${num}:${den} stock split`,
    });
    setSplitSymbol('');
    setSplitNotes('');
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const name = accName.trim();
    if (!name) return;
    onAddAccount({
      id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      broker: 'Webull',
      accountType: accType,
      lotMethod: accMethod,
      notes: accNotes.trim() || undefined,
    });
    setAccName('');
    setAccNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {(
          [
            ['transactions', 'Transactions & Assignments', ArrowRightLeft, equityTransactions.length],
            ['options', 'Options Ledger (1-Click Assign)', Repeat2, optionTransactions.length],
            ['splits', 'Stock Splits', GitBranch, ledger.splits.length],
            ['accounts', 'Webull Accounts', Building2, ledger.accounts.length],
          ] as const
        ).map(([key, label, Icon, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              subTab === key
                ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            <span className="rounded-full bg-slate-950/70 px-1.5 py-0.5 text-[10px] tabular-nums">
              {count}
            </span>
          </button>
        ))}
      </div>

      {/* SUBTAB 1: Transactions & Option Assignment Entry */}
      {subTab === 'transactions' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateTx}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
          >
            <h3 className="text-sm font-semibold text-white">
              Add Transaction, Opening Lot, or Option Assignment
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Record regular buys/sells, Transfer-In opening lots, or Short Put / Covered Call
              assignments with automatic IRS option-premium basis adjustments.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Account</label>
                <select
                  value={effectiveTxAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  {ledger.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">Transaction Type</label>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as TransactionType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="BUY">Buy Stock / ETF</option>
                  <option value="SELL">Sell Stock / ETF</option>
                  <option value="PUT_ASSIGNED">Short Put Assigned (Buy Shares)</option>
                  <option value="CALL_ASSIGNED">Short Call Assigned (Sell Covered Call)</option>
                  <option value="CALL_EXERCISED">Long Call Exercised (Buy Shares)</option>
                  <option value="PUT_EXERCISED">Long Put Exercised (Sell Shares)</option>
                  <option value="TRANSFER_IN">Transfer In / Opening Balance Lot</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  {isOptionEvent ? 'Assignment / Exercise Date' : 'Trade / Acquired Date'}
                </label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">Ticker Symbol</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NVDA"
                  value={txSymbol}
                  onChange={(e) => setTxSymbol(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm uppercase text-white placeholder-slate-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Shares {isOptionEvent ? '(e.g. 100 per contract)' : ''}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.0001"
                  required
                  value={txQty}
                  onChange={(e) => setTxQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm tabular-nums text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  {isOptionEvent ? 'Option Strike Price ($/sh)' : 'Price per Share ($)'}
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  required
                  placeholder="0.00"
                  value={txPrice}
                  onChange={(e) => setTxPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm tabular-nums text-white"
                />
              </div>

              {isOptionEvent ? (
                <div>
                  <label className="mb-1 block text-xs text-emerald-300">
                    Option Premium ($/sh, e.g. 3.50)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={txPremium}
                    onChange={(e) => setTxPremium(e.target.value)}
                    className="w-full rounded-lg border border-emerald-700/70 bg-slate-950 px-3 py-2 text-sm tabular-nums text-emerald-200"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Total Fees ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={txFees}
                    onChange={(e) => setTxFees(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm tabular-nums text-white"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs text-slate-400">Notes (optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Wheel put assigned"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600"
                />
              </div>
            </div>

            {isOptionEvent && numericPrice > 0 && (
              <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-3.5 py-2 text-xs text-emerald-200">
                {txType === 'PUT_ASSIGNED' && (
                  <>
                    <strong>IRS Short Put Assignment Rule:</strong> Acquires {txQty || 0} shares on{' '}
                    <strong>{txDate}</strong> (holding period starts on assignment date) with
                    adjusted cost basis{' '}
                    <strong>
                      {formatCurrency(numericPrice)} − {formatCurrency(numericPrem)} ={' '}
                      {formatCurrency(effectiveAdjustedPerShare)}/sh
                    </strong>
                    .
                  </>
                )}
                {txType === 'CALL_ASSIGNED' && (
                  <>
                    <strong>IRS Covered Call Assignment Rule:</strong> Sells {txQty || 0} shares
                    via FIFO on <strong>{txDate}</strong> with effective proceeds{' '}
                    <strong>
                      {formatCurrency(numericPrice)} + {formatCurrency(numericPrem)} ={' '}
                      {formatCurrency(effectiveAdjustedPerShare)}/sh
                    </strong>
                    . Long-Term vs Short-Term depends on the underlying stock lot&apos;s acquisition
                    date!
                  </>
                )}
                {txType === 'CALL_EXERCISED' && (
                  <>
                    <strong>IRS Long Call Exercise Rule:</strong> Acquires {txQty || 0} shares with
                    adjusted cost basis{' '}
                    <strong>
                      {formatCurrency(numericPrice)} + {formatCurrency(numericPrem)} ={' '}
                      {formatCurrency(effectiveAdjustedPerShare)}/sh
                    </strong>
                    .
                  </>
                )}
                {txType === 'PUT_EXERCISED' && (
                  <>
                    <strong>IRS Long Put Exercise Rule:</strong> Sells {txQty || 0} shares with
                    effective proceeds{' '}
                    <strong>
                      {formatCurrency(numericPrice)} − {formatCurrency(numericPrem)} ={' '}
                      {formatCurrency(effectiveAdjustedPerShare)}/sh
                    </strong>
                    .
                  </>
                )}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                Add to Ledger
              </button>
            </div>
          </form>

          {/* Transaction History Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Equity &amp; Assignment History ({equityTransactions.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Filter ticker..."
                  value={txFilterSymbol}
                  onChange={(e) => setTxFilterSymbol(e.target.value)}
                  className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
                <select
                  value={txFilterAccount}
                  onChange={(e) => setTxFilterAccount(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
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

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3 text-right">Qty</th>
                    <th className="py-2 pr-3 text-right">Price / Strike</th>
                    <th className="py-2 pr-3 text-right">Opt. Prem</th>
                    <th className="py-2 pr-3">Notes</th>
                    <th className="py-2 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {equityTransactions.map((tx) => (
                    <tr key={tx.id} className="text-slate-300 hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-mono">{tx.date}</td>
                      <td className="py-2 pr-3 text-slate-400">
                        {accountsById.get(tx.accountId)?.name ?? tx.accountId}
                      </td>
                      <td className="py-2 pr-3 font-bold text-white">{tx.symbol}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            tx.type === 'BUY' ||
                            tx.type === 'PUT_ASSIGNED' ||
                            tx.type === 'CALL_EXERCISED' ||
                            tx.type === 'TRANSFER_IN'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {txTypeLabel(tx.type)}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-white">
                        {formatShares(tx.quantity)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {formatCurrency(tx.price)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-sky-300">
                        {tx.optionPremium ? formatCurrency(tx.optionPremium) : '—'}
                      </td>
                      <td className="max-w-[240px] truncate py-2 pr-3 text-slate-500">
                        {tx.notes ?? '—'}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-950/60 hover:text-rose-400"
                          title="Delete transaction"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {equityTransactions.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No transactions yet. Import Webull CSVs or add a trade above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: Options Ledger with 1-Click Assignment Conversion */}
      {subTab === 'options' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h3 className="text-sm font-semibold text-white">
            Imported Option Trades — 1-Click Assignment / Exercise Helper
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Webull&apos;s CSV records option fills separately from share delivery on assignment.
            When a short put or covered call gets assigned, click{' '}
            <strong className="text-emerald-300">Record Assignment</strong> below to automatically
            create the stock lot with the IRS premium-adjusted cost basis / proceeds.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Fill Date</th>
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">Contract (OCC)</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3 text-right">Contracts</th>
                  <th className="py-2 pr-3 text-right">Strike</th>
                  <th className="py-2 pr-3 text-right">Premium/sh</th>
                  <th className="py-2 pr-3">Expiry</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {optionTransactions.map((opt) => {
                  const alreadyLinked = linkedOptionIds.has(opt.id);
                  const d = opt.optionDetails;
                  return (
                    <tr key={opt.id} className="text-slate-300">
                      <td className="py-2.5 pr-3 font-mono">{opt.date}</td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        {accountsById.get(opt.accountId)?.name ?? opt.accountId}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-white">
                        {opt.optionSymbol ?? opt.symbol}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            opt.optionSide === 'SELL'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {opt.optionSide === 'SELL' ? 'SHORT' : 'LONG'} {d?.right ?? ''}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {formatShares(opt.quantity)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {d ? formatCurrency(d.strike) : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-emerald-300">
                        {formatCurrency(opt.price)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{d?.expiry ?? '—'}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {alreadyLinked ? (
                            <span className="rounded bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-400">
                              Assigned ✓
                            </span>
                          ) : (
                            d && (
                              <button
                                type="button"
                                onClick={() => handleConvertOptionToAssignment(opt)}
                                className="rounded-lg bg-emerald-600/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-600/40"
                              >
                                Record {opt.optionSide === 'SELL' ? 'Assignment' : 'Exercise'}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(opt.id)}
                            className="rounded p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {optionTransactions.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No option trades imported yet. You can also record assignments directly in the
                      Transactions tab.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: Stock Splits */}
      {subTab === 'splits' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h3 className="text-sm font-semibold text-white">
              One-Click Popular Stock Splits (2020–2026)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Splits automatically scale shares &amp; per-share cost basis for lots bought BEFORE
              the split date across all accounts while preserving original acquisition dates.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {POPULAR_STOCK_SPLITS.map((preset) => {
                const exists = ledger.splits.some(
                  (s) => s.symbol === preset.symbol && s.date === preset.date,
                );
                return (
                  <button
                    key={`${preset.symbol}_${preset.date}`}
                    type="button"
                    disabled={exists}
                    onClick={() =>
                      onAddSplit({
                        id: `split_${preset.symbol}_${preset.date}`,
                        symbol: preset.symbol,
                        date: preset.date,
                        numerator: preset.numerator,
                        denominator: preset.denominator,
                        notes: preset.label,
                      })
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      exists
                        ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-400 opacity-70'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-violet-500 hover:text-violet-200'
                    }`}
                  >
                    {preset.label} {exists ? '✓' : '+'}
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleCreateSplit}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
          >
            <h3 className="text-sm font-semibold text-white">Add Custom Forward / Reverse Split</h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Ticker</label>
                <input
                  type="text"
                  required
                  placeholder="NVDA"
                  value={splitSymbol}
                  onChange={(e) => setSplitSymbol(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm uppercase text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Effective Date</label>
                <input
                  type="date"
                  required
                  value={splitDate}
                  onChange={(e) => setSplitDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">New Shares (Numerator)</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={splitNum}
                  onChange={(e) => setSplitNum(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Old Shares (Denominator)
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={splitDen}
                  onChange={(e) => setSplitDen(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-500"
                >
                  Apply Split
                </button>
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">
              Active Stock Splits ({ledger.splits.length})
            </h3>
            {ledger.splits.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No splits added yet. Click any preset above or add a custom split.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {ledger.splits
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-white">{s.symbol}</span>
                        <span className="rounded bg-violet-500/20 px-2 py-0.5 text-xs font-semibold text-violet-300">
                          {s.numerator}:{s.denominator}
                        </span>
                        <span className="font-mono text-xs text-slate-400">{s.date}</span>
                        {s.notes && (
                          <span className="text-xs text-slate-500">{s.notes}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSplit(s.id)}
                        className="rounded p-1 text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: Webull Accounts */}
      {subTab === 'accounts' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateAccount}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
          >
            <h3 className="text-sm font-semibold text-white">Add Webull Brokerage Account</h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Account Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Webull Individual #3"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Tax Type</label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as AccountType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="taxable">Taxable Brokerage</option>
                  <option value="ira">Traditional IRA</option>
                  <option value="roth_ira">Roth IRA</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Tax-Lot Method</label>
                <select
                  value={accMethod}
                  onChange={(e) => setAccMethod(e.target.value as LotMethod)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="FIFO">FIFO (Webull Default)</option>
                  <option value="LIFO">LIFO</option>
                  <option value="HIFO">HIFO (Highest Cost First)</option>
                  <option value="MINTAX">MinTax</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                >
                  Add Account
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {ledger.accounts.map((acc) => {
              const txCount = ledger.transactions.filter(
                (t) => t.accountId === acc.id,
              ).length;
              return (
                <div
                  key={acc.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{acc.name}</div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {accountTypeLabel(acc.accountType)} · {txCount} transactions
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={acc.lotMethod}
                        onChange={(e) =>
                          onUpdateAccount({
                            ...acc,
                            lotMethod: e.target.value as LotMethod,
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="FIFO">FIFO</option>
                        <option value="LIFO">LIFO</option>
                        <option value="HIFO">HIFO</option>
                        <option value="MINTAX">MinTax</option>
                      </select>
                      {ledger.accounts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteAccount(acc.id)}
                          className="rounded p-1 text-slate-500 hover:text-rose-400"
                          title="Delete account"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
