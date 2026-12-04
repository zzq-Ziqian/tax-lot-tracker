import type { ParsedOptionDetails, Transaction, TransactionType } from '../types/ledger';

export interface CsvColumnMapping {
  symbol: string;
  side: string;
  status: string;
  filledQty: string;
  avgPrice: string;
  filledTime: string;
  placedTime: string;
  orderId: string;
  fees: string;
  type: string; // Optional explicit type column for generic template CSVs
  optionPremium: string; // Optional explicit premium column for generic template CSVs
  notes: string;
}

export interface CsvParseSummary {
  headers: string[];
  mapping: CsvColumnMapping;
  totalRows: number;
  stockTransactions: Transaction[];
  optionTransactions: Transaction[];
  skippedNonFilled: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  warnings: string[];
}

/**
 * RFC-4180 CSV parser handling BOM, CRLF/LF, quoted fields, and escaped quotes.
 */
export function parseCsvText(rawText: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = rawText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(cell.trim());
        if (row.some((v) => v !== '')) matrix.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((v) => v !== '')) matrix.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== '')) matrix.push(row);

  if (matrix.length === 0) return { headers: [], rows: [] };

  const headers = matrix[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (matrix[r][c] ?? '').trim();
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function findHeader(headers: string[], candidates: string[]): string {
  const normalized = headers.map((h) => ({
    raw: h,
    norm: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));
  for (const cand of candidates) {
    const target = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = normalized.find((h) => h.norm === target);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const target = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = normalized.find((h) => h.norm.includes(target));
    if (partial) return partial.raw;
  }
  return '';
}

export function detectWebullMapping(headers: string[]): CsvColumnMapping {
  return {
    symbol: findHeader(headers, ['Symbol', 'Ticker', 'Instrument', 'Name']),
    side: findHeader(headers, ['Side', 'Action', 'Direction', 'Buy/Sell']),
    status: findHeader(headers, ['Status', 'Order Status', 'State']),
    filledQty: findHeader(headers, ['Filled', 'Filled Qty', 'Filled Quantity', 'Quantity', 'Qty', 'Total Qty', 'Shares']),
    avgPrice: findHeader(headers, ['Avg Price', 'Average Price', 'Fill Price', 'Execution Price', 'Price']),
    filledTime: findHeader(headers, ['Filled Time', 'Execution Time', 'Trade Date', 'Date', 'Settlement Date']),
    placedTime: findHeader(headers, ['Placed Time', 'Order Time', 'Created Time', 'Time']),
    orderId: findHeader(headers, ['Order ID', 'OrderId', 'Order #', 'ID']),
    fees: findHeader(headers, ['Fees', 'Commission', 'Commission/Fees', 'Fee']),
    type: findHeader(headers, ['Transaction Type', 'Tx Type', 'Type']),
    optionPremium: findHeader(headers, ['Option Premium', 'Premium']),
    notes: findHeader(headers, ['Notes', 'Memo', 'Description']),
  };
}

/**
 * Parses standard OCC option symbols such as:
 *  - "AAPL250321P00180000"
 *  - "NVDA  240621C00120000"
 *  - "BRK.B250117C00450000"
 */
export function parseOccOptionSymbol(rawSymbol: string): ParsedOptionDetails | null {
  const cleaned = rawSymbol.trim().toUpperCase().replace(/\s+/g, '');
  const match = cleaned.match(/^([A-Z0-9.\-]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
  if (!match) return null;

  const [, underlying, yy, mm, dd, cp, strikeDigits] = match;
  const year = 2000 + Number(yy);
  const month = Number(mm);
  const day = Number(dd);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const strike = Number(strikeDigits) / 1000;
  return {
    occSymbol: cleaned,
    underlying,
    expiry: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    right: cp === 'C' ? 'CALL' : 'PUT',
    strike,
  };
}

/**
 * Parses Webull timestamps like:
 *  - "06/10/2024 09:35:12 EST"
 *  - "06/10/2024 09:35:12 EDT"
 *  - "2024-06-10 09:35:12"
 *  - "2024-06-10T14:22:00Z"
 *  - "06/10/2024"
 */
export function parseWebullDate(raw: string): { date: string; timestamp: string } | null {
  const s = raw.trim();
  if (!s) return null;

  // Strip trailing timezone abbreviations like EST, EDT, CST, PST, UTC
  const noTz = s.replace(/\s+(EST|EDT|CST|CDT|MST|MDT|PST|PDT|UTC|GMT)$/i, '').trim();

  // YYYY-MM-DD (optional time)
  const isoMatch = noTz.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?))?/);
  if (isoMatch) {
    const [, y, m, d, time] = isoMatch;
    const date = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return { date, timestamp: `${date}T${time ?? '00:00:00'}` };
  }

  // MM/DD/YYYY (optional time) — standard Webull Export Orders format
  const usMatch = noTz.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/);
  if (usMatch) {
    const [, m, d, y, time] = usMatch;
    const date = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return { date, timestamp: `${date}T${time ?? '00:00:00'}` };
  }

  // Fallback native Date parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    const hh = String(parsed.getHours()).padStart(2, '0');
    const mm = String(parsed.getMinutes()).padStart(2, '0');
    const ss = String(parsed.getSeconds()).padStart(2, '0');
    const date = `${y}-${m}-${d}`;
    return { date, timestamp: `${date}T${hh}:${mm}:${ss}` };
  }

  return null;
}

function parseNumber(raw: string): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/[$,\s@]/g, '');
  return Number(cleaned);
}

export function buildDedupeKey(
  accountId: string,
  symbol: string,
  type: TransactionType,
  date: string,
  timestamp: string,
  quantity: number,
  price: number,
  orderId?: string,
): string {
  if (orderId && orderId.trim()) {
    return `${accountId}|OID:${orderId.trim()}|${symbol}|${type}|${quantity.toFixed(6)}|${price.toFixed(4)}`;
  }
  return `${accountId}|${symbol}|${type}|${date}|${timestamp}|${quantity.toFixed(6)}|${price.toFixed(4)}`;
}

export function parseWebullCsvFiles(
  files: Array<{ name: string; text: string }>,
  accountId: string,
  existingTransactions: Transaction[],
  overrideMapping?: Partial<CsvColumnMapping>,
): CsvParseSummary {
  const existingKeys = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.dedupeKey) existingKeys.add(tx.dedupeKey);
    existingKeys.add(
      buildDedupeKey(
        tx.accountId,
        tx.symbol.toUpperCase(),
        tx.type,
        tx.date,
        tx.timestamp ?? `${tx.date}T00:00:00`,
        tx.quantity,
        tx.price,
        tx.orderId,
      ),
    );
  }

  const batchKeys = new Set<string>();
  const stockTransactions: Transaction[] = [];
  const optionTransactions: Transaction[] = [];
  const warnings: string[] = [];

  let headers: string[] = [];
  let activeMapping: CsvColumnMapping = {
    symbol: '',
    side: '',
    status: '',
    filledQty: '',
    avgPrice: '',
    filledTime: '',
    placedTime: '',
    orderId: '',
    fees: '',
    type: '',
    optionPremium: '',
    notes: '',
  };

  let totalRows = 0;
  let skippedNonFilled = 0;
  let skippedDuplicates = 0;
  let skippedInvalid = 0;
  let seq = 0;

  for (const file of files) {
    const parsed = parseCsvText(file.text);
    if (parsed.headers.length === 0) {
      warnings.push(`"${file.name}" appears empty or invalid CSV.`);
      continue;
    }

    const detected = detectWebullMapping(parsed.headers);
    const mapping: CsvColumnMapping = { ...detected, ...overrideMapping };
    if (headers.length === 0) {
      headers = parsed.headers;
      activeMapping = mapping;
    }

    if (!mapping.symbol || !mapping.filledQty || !mapping.avgPrice) {
      warnings.push(
        `"${file.name}": Could not auto-detect Symbol, Quantity, or Price columns. Use Column Mapping below to map them manually.`,
      );
      continue;
    }

    for (const row of parsed.rows) {
      totalRows++;

      // Status filter (when Status column exists)
      if (mapping.status) {
        const statusVal = (row[mapping.status] ?? '').toLowerCase();
        if (
          statusVal &&
          !statusVal.includes('filled') &&
          !statusVal.includes('executed') &&
          !statusVal.includes('completed')
        ) {
          skippedNonFilled++;
          continue;
        }
      }

      const rawSymbol = (row[mapping.symbol] ?? '').trim();
      const qty = Math.abs(parseNumber(row[mapping.filledQty] ?? ''));
      const price = parseNumber(row[mapping.avgPrice] ?? '');
      const feesRaw = mapping.fees ? parseNumber(row[mapping.fees] ?? '') : 0;
      const fees = Number.isFinite(feesRaw) ? Math.abs(feesRaw) : 0;
      const orderId = mapping.orderId ? (row[mapping.orderId] ?? '').trim() : '';
      const rawNotes = mapping.notes ? (row[mapping.notes] ?? '').trim() : '';

      const rawDateStr =
        (mapping.filledTime ? row[mapping.filledTime] : '') ||
        (mapping.placedTime ? row[mapping.placedTime] : '');
      const parsedDate = parseWebullDate(rawDateStr);

      if (!rawSymbol || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || !parsedDate) {
        skippedInvalid++;
        continue;
      }

      // Detect explicit custom Transaction Type (from our generic CSV template)
      const explicitTypeRaw = mapping.type
        ? (row[mapping.type] ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_')
        : '';
      const sideRaw = mapping.side ? (row[mapping.side] ?? '').trim().toUpperCase() : '';
      const optionPremiumRaw = mapping.optionPremium
        ? parseNumber(row[mapping.optionPremium] ?? '')
        : NaN;
      const optionPremium = Number.isFinite(optionPremiumRaw)
        ? Math.abs(optionPremiumRaw)
        : undefined;

      const occ = parseOccOptionSymbol(rawSymbol);

      if (occ) {
        const optionSide: 'BUY' | 'SELL' =
          sideRaw.includes('SELL') || sideRaw === 'STO' || sideRaw === 'STC'
            ? 'SELL'
            : 'BUY';
        const dedupeKey = buildDedupeKey(
          accountId,
          occ.occSymbol,
          'OPTION_TRADE',
          parsedDate.date,
          parsedDate.timestamp,
          qty,
          price,
          orderId,
        );
        if (existingKeys.has(dedupeKey) || batchKeys.has(dedupeKey)) {
          skippedDuplicates++;
          continue;
        }
        batchKeys.add(dedupeKey);
        optionTransactions.push({
          id: `imp_opt_${Date.now()}_${++seq}`,
          accountId,
          date: parsedDate.date,
          timestamp: parsedDate.timestamp,
          symbol: occ.underlying,
          type: 'OPTION_TRADE',
          quantity: qty,
          price,
          optionSide,
          optionDetails: occ,
          optionSymbol: occ.occSymbol,
          fees,
          orderId: orderId || undefined,
          dedupeKey,
          source: 'webull_csv',
          notes: rawNotes || `Imported from ${file.name}`,
        });
        continue;
      }

      // Equity / assignment / exercise transaction
      let txType: TransactionType | null = null;
      if (
        explicitTypeRaw === 'BUY' ||
        explicitTypeRaw === 'SELL' ||
        explicitTypeRaw === 'PUT_ASSIGNED' ||
        explicitTypeRaw === 'CALL_ASSIGNED' ||
        explicitTypeRaw === 'CALL_EXERCISED' ||
        explicitTypeRaw === 'PUT_EXERCISED' ||
        explicitTypeRaw === 'TRANSFER_IN'
      ) {
        txType = explicitTypeRaw;
      } else if (sideRaw.includes('BUY') || sideRaw === 'B' || sideRaw === 'BOT') {
        txType = 'BUY';
      } else if (sideRaw.includes('SELL') || sideRaw === 'S' || sideRaw === 'SLD') {
        txType = 'SELL';
      }

      if (!txType) {
        skippedInvalid++;
        continue;
      }

      const cleanSym = rawSymbol.toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
      const dedupeKey = buildDedupeKey(
        accountId,
        cleanSym,
        txType,
        parsedDate.date,
        parsedDate.timestamp,
        qty,
        price,
        orderId,
      );

      if (existingKeys.has(dedupeKey) || batchKeys.has(dedupeKey)) {
        skippedDuplicates++;
        continue;
      }
      batchKeys.add(dedupeKey);

      stockTransactions.push({
        id: `imp_tx_${Date.now()}_${++seq}`,
        accountId,
        date: parsedDate.date,
        timestamp: parsedDate.timestamp,
        symbol: cleanSym,
        type: txType,
        quantity: qty,
        price,
        optionPremium,
        fees,
        orderId: orderId || undefined,
        dedupeKey,
        source: 'webull_csv',
        notes: rawNotes || `Imported from ${file.name}`,
      });
    }
  }

  return {
    headers,
    mapping: activeMapping,
    totalRows,
    stockTransactions,
    optionTransactions,
    skippedNonFilled,
    skippedDuplicates,
    skippedInvalid,
    warnings,
  };
}

export const GENERIC_TEMPLATE_CSV = `Date,Symbol,Transaction Type,Quantity,Price,Option Premium,Fees,Notes
2023-02-15,NVDA,BUY,15,228.50,0,0.02,Pre-split purchase
2024-06-21,AAPL,PUT_ASSIGNED,100,205.00,3.40,0.05,Assigned on $205 short put ($3.40/sh premium -> $201.60 basis)
2025-04-18,AAPL,CALL_ASSIGNED,100,225.00,2.80,0.05,Covered call assigned ($2.80/sh premium -> $227.80 proceeds)
2025-11-10,SPY,BUY,25,598.20,0,0,Regular stock buy
`;
