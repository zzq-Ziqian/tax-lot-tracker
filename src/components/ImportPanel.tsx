import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HelpCircle,
  RotateCcw,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LedgerData, Transaction } from '../types/ledger';
import {
  GENERIC_TEMPLATE_CSV,
  parseWebullCsvFiles,
  type CsvColumnMapping,
} from '../engine/webullCsvParser';
import { formatCurrency, formatShares, txTypeLabel } from '../utils/format';

interface Props {
  ledger: LedgerData;
  onImportTransactions: (txs: Transaction[]) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  onRestoreBackup: (data: LedgerData) => void;
}

export const ImportPanel: React.FC<Props> = ({
  ledger,
  onImportTransactions,
  onLoadSampleData,
  onClearAllData,
  onRestoreBackup,
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    ledger.accounts[0]?.id ?? '',
  );
  const [stagedFiles, setStagedFiles] = useState<Array<{ name: string; text: string }>>([]);
  const [includeOptions, setIncludeOptions] = useState<boolean>(true);
  const [showMapper, setShowMapper] = useState<boolean>(false);
  const [overrideMapping, setOverrideMapping] = useState<Partial<CsvColumnMapping>>({});
  const [importBanner, setImportBanner] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const effectiveAccountId = ledger.accounts.some((a) => a.id === selectedAccountId)
    ? selectedAccountId
    : ledger.accounts[0]?.id ?? '';

  const parseSummary = useMemo(() => {
    if (stagedFiles.length === 0 || !effectiveAccountId) return null;
    return parseWebullCsvFiles(
      stagedFiles,
      effectiveAccountId,
      ledger.transactions,
      overrideMapping,
    );
  }, [stagedFiles, effectiveAccountId, ledger.transactions, overrideMapping]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImportBanner(null);
    const loaded: Array<{ name: string; text: string }> = [];
    for (const f of Array.from(fileList)) {
      const text = await f.text();
      loaded.push({ name: f.name, text });
    }
    setStagedFiles((prev) => [...prev, ...loaded]);
    setOverrideMapping({});
  };

  const handleCommitImport = () => {
    if (!parseSummary) return;
    const toAdd = includeOptions
      ? [...parseSummary.stockTransactions, ...parseSummary.optionTransactions]
      : [...parseSummary.stockTransactions];
    if (toAdd.length === 0) return;

    onImportTransactions(toAdd);
    setImportBanner(
      `Imported ${parseSummary.stockTransactions.length} stock/ETF fills${
        includeOptions && parseSummary.optionTransactions.length > 0
          ? ` and ${parseSummary.optionTransactions.length} option fills`
          : ''
      } into ${ledger.accounts.find((a) => a.id === effectiveAccountId)?.name ?? 'account'}.`,
    );
    setStagedFiles([]);
    setOverrideMapping({});
  };

  const downloadTemplate = () => {
    const blob = new Blob([GENERIC_TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'webull-tax-lot-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadJsonBackup = () => {
    const blob = new Blob([JSON.stringify(ledger, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `webull-tax-lots-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LedgerData;
      if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
        setImportBanner('Invalid backup JSON file.');
        return;
      }
      onRestoreBackup(parsed);
      setImportBanner(`Restored backup from "${file.name}" (${parsed.transactions.length} transactions).`);
    } catch {
      setImportBanner('Failed to parse JSON backup.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Step-by-step Webull 3-4 Year Export Guide */}
      <div className="rounded-xl border border-sky-900/50 bg-sky-950/20 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
          <HelpCircle className="h-4 w-4" />
          <span>How to Get 3–4 Years of History Out of Webull</span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-4 text-xs text-slate-300 md:grid-cols-3">
          <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
            <div className="font-semibold text-white">1. Export Orders CSV (Per Account)</div>
            <p className="mt-1.5 leading-relaxed text-slate-400">
              In Webull Desktop (<strong className="text-slate-200">Account → Orders → ☰ → Export Orders</strong>) or Mobile (<strong className="text-slate-200">Account → History → Export</strong>), request CSVs in{' '}
              <strong className="text-slate-200">90-day or 1-year date chunks</strong> going back 3–4 years. Webull emails each CSV to you.
              <br />
              <span className="text-emerald-400">
                Tip: Drop ALL chunks for an account at once below — overlapping rows &amp; cancelled orders are auto-deduplicated!
              </span>
            </p>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
            <div className="font-semibold text-white">2. Older Positions / Missing History</div>
            <p className="mt-1.5 leading-relaxed text-slate-400">
              If any open shares were bought earlier than Webull&apos;s CSV history window (or transferred in via ACAT), check your earliest{' '}
              <strong className="text-slate-200">Monthly Account Statement PDF</strong> (Account → Documents → Statements) and add them once as{' '}
              <strong className="text-slate-200">Transfer In</strong> lots in the Ledger tab.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
            <div className="font-semibold text-white">3. Splits &amp; Options Assignments</div>
            <p className="mt-1.5 leading-relaxed text-slate-400">
              Apply any stock splits (e.g., <strong className="text-slate-200">NVDA 10:1</strong>,{' '}
              <strong className="text-slate-200">TSLA 3:1</strong>) with one click in{' '}
              <strong className="text-slate-200">Ledger → Stock Splits</strong>. For assigned short puts or covered calls, open{' '}
              <strong className="text-slate-200">Ledger → Options</strong> and click{' '}
              <strong className="text-emerald-300">Record Assignment</strong> so option premiums automatically adjust your IRS cost basis / proceeds!
            </p>
          </div>
        </div>
      </div>

      {/* Main CSV Import Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Import Webull Export Orders CSVs
            </h2>
            <p className="text-xs text-slate-400">
              Select which Webull account these CSV files belong to, then drop one or multiple CSVs.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download Generic CSV Template
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-4">
          <div className="min-w-[260px]">
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Target Webull Account
            </label>
            <select
              value={effectiveAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              {ledger.accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.lotMethod})
                </option>
              ))}
            </select>
          </div>

          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeOptions}
              onChange={(e) => setIncludeOptions(e.target.checked)}
              className="rounded border-slate-600 accent-emerald-500"
            />
            Also import detected OCC option fills into Options Ledger (for 1-click assignment linking)
          </label>
        </div>

        {/* Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleFilesSelected(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
            dragOver
              ? 'border-emerald-400 bg-emerald-950/30'
              : 'border-slate-700 bg-slate-950/50 hover:border-slate-500'
          }`}
        >
          <Upload className="h-8 w-8 text-emerald-400" />
          <div className="mt-2 text-sm font-medium text-slate-200">
            Drop one or more Webull CSV files here, or click to browse
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Supports multiple 90-day / 1-year CSV chunks at once · Auto-filters &ldquo;Filled&rdquo;
            orders &amp; removes duplicates
          </div>
          <input
            type="file"
            accept=".csv,text/csv"
            multiple
            onChange={(e) => void handleFilesSelected(e.target.files)}
            className="hidden"
          />
        </label>

        {importBanner && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {importBanner}
          </div>
        )}

        {/* Staged Preview */}
        {parseSummary && (
          <div className="mt-5 space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                <span>
                  Parsed {stagedFiles.length}{' '}
                  {stagedFiles.length === 1 ? 'file' : 'files'} ({parseSummary.totalRows} rows)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMapper((s) => !s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {showMapper ? 'Hide Column Mapping' : 'Adjust Column Mapping'}
                </button>
                <button
                  type="button"
                  onClick={() => setStagedFiles([])}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-400 hover:text-rose-300"
                >
                  Clear Files
                </button>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-lg bg-emerald-950/40 p-2.5 text-center">
                <div className="text-lg font-bold text-emerald-400">
                  {parseSummary.stockTransactions.length}
                </div>
                <div className="text-[11px] text-slate-400">New Stock Fills</div>
              </div>
              <div className="rounded-lg bg-sky-950/40 p-2.5 text-center">
                <div className="text-lg font-bold text-sky-400">
                  {parseSummary.optionTransactions.length}
                </div>
                <div className="text-[11px] text-slate-400">New Option Fills</div>
              </div>
              <div className="rounded-lg bg-slate-900 p-2.5 text-center">
                <div className="text-lg font-bold text-slate-300">
                  {parseSummary.skippedNonFilled}
                </div>
                <div className="text-[11px] text-slate-500">Cancelled / Unfilled</div>
              </div>
              <div className="rounded-lg bg-slate-900 p-2.5 text-center">
                <div className="text-lg font-bold text-slate-300">
                  {parseSummary.skippedDuplicates}
                </div>
                <div className="text-[11px] text-slate-500">Duplicates Skipped</div>
              </div>
              <div className="rounded-lg bg-slate-900 p-2.5 text-center">
                <div className="text-lg font-bold text-amber-400">
                  {parseSummary.skippedInvalid}
                </div>
                <div className="text-[11px] text-slate-500">Invalid Rows</div>
              </div>
            </div>

            {parseSummary.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                {parseSummary.warnings.map((w, idx) => (
                  <div key={idx}>• {w}</div>
                ))}
              </div>
            )}

            {/* Editable Column Mapper */}
            {showMapper && parseSummary.headers.length > 0 && (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs sm:grid-cols-4">
                {(
                  [
                    ['symbol', 'Symbol'],
                    ['side', 'Side (Buy/Sell)'],
                    ['status', 'Status'],
                    ['filledQty', 'Filled Qty'],
                    ['avgPrice', 'Avg Price'],
                    ['filledTime', 'Filled Time'],
                    ['orderId', 'Order ID'],
                    ['fees', 'Fees'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="mb-1 block text-[11px] text-slate-400">{label}</label>
                    <select
                      value={overrideMapping[field] ?? parseSummary.mapping[field] ?? ''}
                      onChange={(e) =>
                        setOverrideMapping((prev) => ({
                          ...prev,
                          [field]: e.target.value,
                        }))
                      }
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                    >
                      <option value="">(None)</option>
                      {parseSummary.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {/* Preview Table */}
            {(parseSummary.stockTransactions.length > 0 ||
              parseSummary.optionTransactions.length > 0) && (
              <div className="max-h-60 overflow-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Symbol</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Price</th>
                      <th className="px-3 py-2">Order ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {[
                      ...parseSummary.stockTransactions,
                      ...(includeOptions ? parseSummary.optionTransactions : []),
                    ]
                      .slice(0, 40)
                      .map((tx) => (
                        <tr key={tx.id} className="text-slate-300">
                          <td className="px-3 py-1.5 font-mono">{tx.date}</td>
                          <td className="px-3 py-1.5 font-semibold text-white">
                            {tx.optionSymbol ?? tx.symbol}
                          </td>
                          <td className="px-3 py-1.5">
                            {tx.type === 'OPTION_TRADE'
                              ? `Option ${tx.optionSide}`
                              : txTypeLabel(tx.type)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {formatShares(tx.quantity)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {formatCurrency(tx.price)}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-slate-500">
                            {tx.orderId ?? '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={
                  parseSummary.stockTransactions.length === 0 &&
                  (!includeOptions || parseSummary.optionTransactions.length === 0)
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
              >
                Import{' '}
                {parseSummary.stockTransactions.length +
                  (includeOptions ? parseSummary.optionTransactions.length : 0)}{' '}
                Transactions
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Backup / Restore / Sample Data Controls */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
        <h3 className="text-sm font-semibold text-white">Local Data &amp; Backups</h3>
        <p className="mt-1 text-xs text-slate-400">
          Your ledger automatically saves locally to{' '}
          <code className="rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">
            data/ledger.json
          </code>{' '}
          (never leaves your Mac). You can also export/restore full JSON snapshots here.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={downloadJsonBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700">
            <Upload className="h-3.5 w-3.5" />
            Restore JSON Backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleRestoreJson(e)}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={onLoadSampleData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-800/70 bg-sky-950/40 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-900/40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Load Demo Data
          </button>

          <button
            type="button"
            onClick={onClearAllData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-900/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All &amp; Start Fresh
          </button>
        </div>
      </div>
    </div>
  );
};
