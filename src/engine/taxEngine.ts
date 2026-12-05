import type {
  Account,
  AccountSellSimulation,
  HoldingTerm,
  LedgerAnomaly,
  LedgerData,
  LotMethod,
  MultiAccountSellPlan,
  OpenTaxLot,
  OptimalSplitAllocation,
  PortfolioSnapshot,
  PositionAccountSummary,
  RealizedDisposal,
  SimulatedLotConsumption,
  StockSplit,
  TaxRates,
  TickerSummary,
  Transaction,
  WashSaleMatch,
} from '../types/ledger';

const EPSILON = 1e-8;

// ---------- Date Helpers (Calendar-exact, timezone-safe UTC YYYY-MM-DD) ----------

export function parseDateUTC(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(isoDate: string, days: number): string {
  const dt = parseDateUTC(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

export function diffDaysISO(startDate: string, endDate: string): number {
  const msPerDay = 86_400_000;
  return Math.round(
    (parseDateUTC(endDate).getTime() - parseDateUTC(startDate).getTime()) / msPerDay,
  );
}

/**
 * Exact IRS Pub 550 holding period rule:
 * Long-term capital gain requires holding MORE than 1 year.
 * An asset acquired on YYYY-MM-DD becomes Long-Term on (YYYY+1)-MM-DD + 1 day.
 * Leap-year edge case: acquired on Feb 29 (e.g. 2024-02-29) -> 1-year anniversary is
 * Feb 28, 2025 -> becomes Long-Term on Mar 1, 2025.
 */
export function getLongTermDate(acquiredDate: string): string {
  const [y, m, d] = acquiredDate.slice(0, 10).split('-').map(Number);
  const nextYear = y + 1;
  // Last day of that month in nextYear (handles Feb 29 -> Feb 28)
  const maxDayNextYear = new Date(Date.UTC(nextYear, m, 0)).getUTCDate();
  const anniversaryDay = Math.min(d, maxDayNextYear);
  const anniversary = new Date(Date.UTC(nextYear, m - 1, anniversaryDay));
  anniversary.setUTCDate(anniversary.getUTCDate() + 1);
  return formatDateUTC(anniversary);
}

export function isLongTermAt(acquiredDate: string, asOfDate: string): boolean {
  return asOfDate.slice(0, 10) >= getLongTermDate(acquiredDate);
}

export function getTermAt(acquiredDate: string, asOfDate: string): HoldingTerm {
  return isLongTermAt(acquiredDate, asOfDate) ? 'LONG' : 'SHORT';
}

export function daysUntilLongTermAt(acquiredDate: string, asOfDate: string): number {
  const ltDate = getLongTermDate(acquiredDate);
  const diff = diffDaysISO(asOfDate.slice(0, 10), ltDate);
  return diff > 0 ? diff : 0;
}

// ---------- Transaction Classification Helpers ----------

export function isAcquisitionType(
  type: Transaction['type'],
): type is 'BUY' | 'PUT_ASSIGNED' | 'CALL_EXERCISED' | 'TRANSFER_IN' {
  return (
    type === 'BUY' ||
    type === 'PUT_ASSIGNED' ||
    type === 'CALL_EXERCISED' ||
    type === 'TRANSFER_IN'
  );
}

export function isDisposalType(
  type: Transaction['type'],
): type is 'SELL' | 'CALL_ASSIGNED' | 'PUT_EXERCISED' {
  return type === 'SELL' || type === 'CALL_ASSIGNED' || type === 'PUT_EXERCISED';
}

/**
 * Effective cost basis per share for an acquisition transaction:
 * - BUY / TRANSFER_IN: price + fees/qty
 * - PUT_ASSIGNED (short put assigned): strike - optionPremium + fees/qty
 * - CALL_EXERCISED (long call exercised): strike + optionPremium + fees/qty
 */
export function computeAcquisitionCostPerShare(tx: Transaction): number {
  const qty = Math.max(tx.quantity, EPSILON);
  const premium = tx.optionPremium ?? 0;
  const feesPerShare = (tx.fees ?? 0) / qty;
  if (tx.type === 'PUT_ASSIGNED') {
    return Math.max(0, tx.price - premium + feesPerShare);
  }
  if (tx.type === 'CALL_EXERCISED') {
    return Math.max(0, tx.price + premium + feesPerShare);
  }
  return Math.max(0, tx.price + feesPerShare);
}

/**
 * Effective sale proceeds per share for a disposal transaction:
 * - SELL: price - fees/qty
 * - CALL_ASSIGNED (covered call assigned): strike + optionPremium - fees/qty
 * - PUT_EXERCISED (long put exercised): strike - optionPremium - fees/qty
 */
export function computeDisposalProceedsPerShare(tx: Transaction): number {
  const qty = Math.max(tx.quantity, EPSILON);
  const premium = tx.optionPremium ?? 0;
  const feesPerShare = (tx.fees ?? 0) / qty;
  if (tx.type === 'CALL_ASSIGNED') {
    return Math.max(0, tx.price + premium - feesPerShare);
  }
  if (tx.type === 'PUT_EXERCISED') {
    return Math.max(0, tx.price - premium - feesPerShare);
  }
  return Math.max(0, tx.price - feesPerShare);
}

// ---------- Lot Ordering by Account Tax-Lot Method ----------

interface InternalLot {
  lotId: string;
  transactionId: string;
  accountId: string;
  symbol: string;
  acquiredDate: string;
  sequence: number;
  sourceType: 'BUY' | 'PUT_ASSIGNED' | 'CALL_EXERCISED' | 'TRANSFER_IN';
  originalQuantity: number;
  remainingQuantity: number;
  costBasisPerShare: number;
  splitMultiplier: number;
  notes?: string;
}

function orderLotsForSale<T extends { acquiredDate: string; costBasisPerShare: number; sequence?: number; lotId: string }>(
  lots: T[],
  method: LotMethod,
  sellDate: string,
  sellPrice: number,
  taxRates: TaxRates,
): T[] {
  const copy = [...lots];
  switch (method) {
    case 'FIFO':
      return copy.sort(
        (a, b) =>
          a.acquiredDate.localeCompare(b.acquiredDate) ||
          (a.sequence ?? 0) - (b.sequence ?? 0) ||
          a.lotId.localeCompare(b.lotId),
      );
    case 'LIFO':
      return copy.sort(
        (a, b) =>
          b.acquiredDate.localeCompare(a.acquiredDate) ||
          (b.sequence ?? 0) - (a.sequence ?? 0) ||
          b.lotId.localeCompare(a.lotId),
      );
    case 'HIFO':
      return copy.sort(
        (a, b) =>
          b.costBasisPerShare - a.costBasisPerShare ||
          a.acquiredDate.localeCompare(b.acquiredDate),
      );
    case 'MINTAX': {
      // Minimize estimated tax per share:
      // 1. Short-term losses first (most negative tax impact), then long-term losses
      // 2. Long-term gains (lower rate), smallest gain first
      // 3. Short-term gains (highest rate), smallest gain first
      const taxPerShare = (lot: T) => {
        const gain = sellPrice - lot.costBasisPerShare;
        const rate = isLongTermAt(lot.acquiredDate, sellDate)
          ? taxRates.longTermRate
          : taxRates.shortTermRate;
        return gain * rate;
      };
      return copy.sort(
        (a, b) =>
          taxPerShare(a) - taxPerShare(b) ||
          a.acquiredDate.localeCompare(b.acquiredDate),
      );
    }
  }
}

// ---------- Cross-Account Wash-Sale Detection (IRS 61-Day Window) ----------

export function findCrossAccountWashSales(
  symbol: string,
  saleDate: string,
  allTransactions: Transaction[],
  accountsById: Map<string, Account>,
  excludeTxId?: string,
): WashSaleMatch[] {
  const upperSym = symbol.toUpperCase();
  const matches: WashSaleMatch[] = [];

  for (const tx of allTransactions) {
    if (tx.id === excludeTxId) continue;
    if (tx.symbol.toUpperCase() !== upperSym) continue;
    if (!isAcquisitionType(tx.type)) continue;
    // Transfer-ins represent shares originally bought earlier; skip unless acquired within window
    const daysApart = diffDaysISO(saleDate, tx.date);
    if (Math.abs(daysApart) <= 30) {
      const acct = accountsById.get(tx.accountId);
      const acctType = acct?.accountType ?? 'taxable';
      matches.push({
        purchaseTxId: tx.id,
        purchaseAccountId: tx.accountId,
        purchaseAccountName: acct?.name ?? tx.accountId,
        purchaseAccountType: acctType,
        purchaseDate: tx.date,
        daysApart,
        quantity: tx.quantity,
        isIraTrap: acctType === 'ira' || acctType === 'roth_ira',
      });
    }
  }

  return matches.sort((a, b) => Math.abs(a.daysApart) - Math.abs(b.daysApart));
}

// ---------- Main Portfolio & Tax-Lot Computation Engine ----------

type TimelineEvent =
  | { kind: 'SPLIT'; date: string; sortRank: number; split: StockSplit }
  | { kind: 'TX'; date: string; sortRank: number; timestamp: string; index: number; tx: Transaction };

export function computePortfolio(
  ledger: LedgerData,
  asOfDate: string = todayISO(),
): PortfolioSnapshot {
  const accountsById = new Map<string, Account>();
  for (const acc of ledger.accounts) {
    accountsById.set(acc.id, acc);
  }

  // Build unified chronological timeline:
  // On the same date: SPLIT (rank 0) -> ACQUISITION (rank 1) -> DISPOSAL (rank 2)
  // This ensures same-day buys can cover same-day sells, and splits occur at market open before trades.
  const events: TimelineEvent[] = [];

  for (const split of ledger.splits) {
    if (split.numerator > 0 && split.denominator > 0) {
      events.push({
        kind: 'SPLIT',
        date: split.date.slice(0, 10),
        sortRank: 0,
        split,
      });
    }
  }

  ledger.transactions.forEach((tx, index) => {
    if (tx.type === 'OPTION_TRADE') return;
    const rank = isAcquisitionType(tx.type) ? 1 : 2;
    events.push({
      kind: 'TX',
      date: tx.date.slice(0, 10),
      sortRank: rank,
      timestamp: tx.timestamp ?? `${tx.date.slice(0, 10)}T00:00:00`,
      index,
      tx,
    });
  });

  events.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
    if (a.kind === 'TX' && b.kind === 'TX') {
      const tsCmp = a.timestamp.localeCompare(b.timestamp);
      if (tsCmp !== 0) return tsCmp;
      return a.index - b.index;
    }
    return 0;
  });

  // Open lots keyed by `${accountId}::${symbol}`
  const lotsMap = new Map<string, InternalLot[]>();
  const realized: RealizedDisposal[] = [];
  const anomalies: LedgerAnomaly[] = [];
  let lotSequence = 0;

  for (const ev of events) {
    if (ev.kind === 'SPLIT') {
      const sym = ev.split.symbol.toUpperCase();
      const ratio = ev.split.numerator / ev.split.denominator;
      for (const lots of lotsMap.values()) {
        for (const lot of lots) {
          if (lot.symbol === sym && lot.remainingQuantity > EPSILON) {
            lot.originalQuantity *= ratio;
            lot.remainingQuantity *= ratio;
            lot.costBasisPerShare /= ratio;
            lot.splitMultiplier *= ratio;
          }
        }
      }
      continue;
    }

    const tx = ev.tx;
    const sym = tx.symbol.toUpperCase();
    const key = `${tx.accountId}::${sym}`;
    const account = accountsById.get(tx.accountId);
    const method: LotMethod = account?.lotMethod ?? 'FIFO';

    if (isAcquisitionType(tx.type)) {
      if (tx.quantity <= EPSILON) continue;
      const costPerShare = computeAcquisitionCostPerShare(tx);
      const list = lotsMap.get(key) ?? [];
      list.push({
        lotId: `lot_${tx.id}`,
        transactionId: tx.id,
        accountId: tx.accountId,
        symbol: sym,
        acquiredDate: tx.date.slice(0, 10),
        sequence: ++lotSequence,
        sourceType: tx.type,
        originalQuantity: tx.quantity,
        remainingQuantity: tx.quantity,
        costBasisPerShare: costPerShare,
        splitMultiplier: 1,
        notes: tx.notes,
      });
      lotsMap.set(key, list);
    } else if (isDisposalType(tx.type)) {
      if (tx.quantity <= EPSILON) continue;
      const proceedsPerShare = computeDisposalProceedsPerShare(tx);
      const existingLots = (lotsMap.get(key) ?? []).filter(
        (l) => l.remainingQuantity > EPSILON,
      );
      const ordered = orderLotsForSale(
        existingLots,
        method,
        tx.date.slice(0, 10),
        proceedsPerShare,
        ledger.taxRates,
      );

      let remainingToSell = tx.quantity;
      let disposalIdx = 0;

      for (const lot of ordered) {
        if (remainingToSell <= EPSILON) break;
        const take = Math.min(lot.remainingQuantity, remainingToSell);
        lot.remainingQuantity -= take;
        if (lot.remainingQuantity < EPSILON) lot.remainingQuantity = 0;
        remainingToSell -= take;

        const totalCostBasis = take * lot.costBasisPerShare;
        const totalProceeds = take * proceedsPerShare;
        const gainLoss = totalProceeds - totalCostBasis;
        const soldDate = tx.date.slice(0, 10);
        const term = getTermAt(lot.acquiredDate, soldDate);
        const daysHeld = diffDaysISO(lot.acquiredDate, soldDate);

        // Wash sale check only applies to realized losses in taxable accounts
        const isTaxable = (account?.accountType ?? 'taxable') === 'taxable';
        const washSaleMatches =
          isTaxable && gainLoss < -EPSILON
            ? findCrossAccountWashSales(
                sym,
                soldDate,
                ledger.transactions,
                accountsById,
                tx.id,
              )
            : [];

        realized.push({
          id: `real_${tx.id}_${++disposalIdx}`,
          sellTxId: tx.id,
          lotId: lot.lotId,
          accountId: tx.accountId,
          symbol: sym,
          sellType: tx.type,
          acquiredDate: lot.acquiredDate,
          soldDate,
          quantity: take,
          costBasisPerShare: lot.costBasisPerShare,
          proceedsPerShare,
          totalCostBasis,
          totalProceeds,
          gainLoss,
          term,
          daysHeld,
          taxYear: Number(soldDate.slice(0, 4)),
          washSaleMatches,
        });
      }

      if (remainingToSell > 1e-4) {
        anomalies.push({
          id: `anom_${tx.id}`,
          accountId: tx.accountId,
          symbol: sym,
          date: tx.date.slice(0, 10),
          shortfallQty: Number(remainingToSell.toFixed(4)),
          soldQty: tx.quantity,
          message: `Sold ${tx.quantity} ${sym} on ${tx.date.slice(0, 10)}, but ${remainingToSell.toFixed(4)} shares had no matching prior buy lot in ${account?.name ?? tx.accountId}. You may be missing an older Webull CSV export or an opening Transfer-In lot.`,
        });
      }
    }
  }

  // Materialize OpenTaxLot[]
  const openLots: OpenTaxLot[] = [];
  for (const lots of lotsMap.values()) {
    for (const lot of lots) {
      if (lot.remainingQuantity <= 1e-5) continue;
      const longTermDate = getLongTermDate(lot.acquiredDate);
      const term = getTermAt(lot.acquiredDate, asOfDate);
      const daysHeld = Math.max(0, diffDaysISO(lot.acquiredDate, asOfDate));
      const daysUntilLongTerm = daysUntilLongTermAt(lot.acquiredDate, asOfDate);

      openLots.push({
        lotId: lot.lotId,
        transactionId: lot.transactionId,
        accountId: lot.accountId,
        symbol: lot.symbol,
        acquiredDate: lot.acquiredDate,
        longTermDate,
        sourceType: lot.sourceType,
        originalQuantity: lot.originalQuantity,
        remainingQuantity: lot.remainingQuantity,
        costBasisPerShare: lot.costBasisPerShare,
        totalCostBasis: lot.remainingQuantity * lot.costBasisPerShare,
        splitMultiplier: lot.splitMultiplier,
        term,
        daysHeld,
        daysUntilLongTerm,
        notes: lot.notes,
      });
    }
  }

  openLots.sort(
    (a, b) =>
      a.symbol.localeCompare(b.symbol) ||
      a.accountId.localeCompare(b.accountId) ||
      a.acquiredDate.localeCompare(b.acquiredDate),
  );

  // Aggregate by Ticker -> Account
  const tickerBuckets = new Map<string, OpenTaxLot[]>();
  for (const lot of openLots) {
    const arr = tickerBuckets.get(lot.symbol) ?? [];
    arr.push(lot);
    tickerBuckets.set(lot.symbol, arr);
  }

  const tickers: TickerSummary[] = [];

  let totalMarketValue = 0;
  let totalCostBasis = 0;
  let totalUnrealized = 0;
  let longTermValue = 0;
  let shortTermValue = 0;
  let longTermUnrealized = 0;
  let shortTermUnrealized = 0;
  let longTermSharesAll = 0;
  let shortTermSharesAll = 0;

  for (const [symbol, symLots] of tickerBuckets.entries()) {
    const rawPrice = ledger.priceOverrides[symbol];
    const currentPrice =
      typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0
        ? rawPrice
        : null;

    const byAccMap = new Map<string, OpenTaxLot[]>();
    for (const l of symLots) {
      const arr = byAccMap.get(l.accountId) ?? [];
      arr.push(l);
      byAccMap.set(l.accountId, arr);
    }

    const byAccount: PositionAccountSummary[] = [];
    for (const [accountId, accLots] of byAccMap.entries()) {
      const acct = accountsById.get(accountId);
      const ltLots = accLots.filter((l) => l.term === 'LONG');
      const stLots = accLots.filter((l) => l.term === 'SHORT');

      const ltShares = ltLots.reduce((s, l) => s + l.remainingQuantity, 0);
      const stShares = stLots.reduce((s, l) => s + l.remainingQuantity, 0);
      const totShares = ltShares + stShares;

      const ltCost = ltLots.reduce((s, l) => s + l.totalCostBasis, 0);
      const stCost = stLots.reduce((s, l) => s + l.totalCostBasis, 0);
      const totCost = ltCost + stCost;

      const marketValue = currentPrice !== null ? totShares * currentPrice : null;
      const ltUnrealized =
        currentPrice !== null ? ltShares * currentPrice - ltCost : null;
      const stUnrealized =
        currentPrice !== null ? stShares * currentPrice - stCost : null;
      const unrealized =
        marketValue !== null ? marketValue - totCost : null;

      const sortedSt = [...stLots].sort(
        (a, b) => a.daysUntilLongTerm - b.daysUntilLongTerm,
      );
      const nextSt = sortedSt[0] ?? null;
      const nextLtShares = nextSt
        ? stLots
            .filter((l) => l.longTermDate === nextSt.longTermDate)
            .reduce((s, l) => s + l.remainingQuantity, 0)
        : 0;

      byAccount.push({
        accountId,
        accountName: acct?.name ?? accountId,
        accountType: acct?.accountType ?? 'taxable',
        lotMethod: acct?.lotMethod ?? 'FIFO',
        symbol,
        totalShares: totShares,
        longTermShares: ltShares,
        shortTermShares: stShares,
        totalCostBasis: totCost,
        longTermCostBasis: ltCost,
        shortTermCostBasis: stCost,
        avgCostBasis: totShares > EPSILON ? totCost / totShares : 0,
        currentPrice,
        marketValue,
        unrealizedGainLoss: unrealized,
        longTermUnrealized: ltUnrealized,
        shortTermUnrealized: stUnrealized,
        nextLongTermDate: nextSt?.longTermDate ?? null,
        nextLongTermDays: nextSt?.daysUntilLongTerm ?? null,
        nextLongTermShares: nextLtShares,
        lots: accLots,
      });
    }

    byAccount.sort((a, b) => b.longTermShares - a.longTermShares || a.accountName.localeCompare(b.accountName));

    const totShares = byAccount.reduce((s, a) => s + a.totalShares, 0);
    const ltShares = byAccount.reduce((s, a) => s + a.longTermShares, 0);
    const stShares = byAccount.reduce((s, a) => s + a.shortTermShares, 0);
    const totCost = byAccount.reduce((s, a) => s + a.totalCostBasis, 0);
    const ltCost = byAccount.reduce((s, a) => s + a.longTermCostBasis, 0);
    const stCost = byAccount.reduce((s, a) => s + a.shortTermCostBasis, 0);

    const marketValue = currentPrice !== null ? totShares * currentPrice : null;
    const ltUnreal = currentPrice !== null ? ltShares * currentPrice - ltCost : null;
    const stUnreal = currentPrice !== null ? stShares * currentPrice - stCost : null;
    const unreal = marketValue !== null ? marketValue - totCost : null;

    const allStLots = symLots
      .filter((l) => l.term === 'SHORT')
      .sort((a, b) => a.daysUntilLongTerm - b.daysUntilLongTerm);
    const nextSt = allStLots[0] ?? null;
    const nextLtShares = nextSt
      ? allStLots
          .filter((l) => l.longTermDate === nextSt.longTermDate)
          .reduce((s, l) => s + l.remainingQuantity, 0)
      : 0;

    tickers.push({
      symbol,
      totalShares: totShares,
      longTermShares: ltShares,
      shortTermShares: stShares,
      totalCostBasis: totCost,
      avgCostBasis: totShares > EPSILON ? totCost / totShares : 0,
      currentPrice,
      marketValue,
      unrealizedGainLoss: unreal,
      longTermUnrealized: ltUnreal,
      shortTermUnrealized: stUnreal,
      nextLongTermDate: nextSt?.longTermDate ?? null,
      nextLongTermDays: nextSt?.daysUntilLongTerm ?? null,
      nextLongTermShares: nextLtShares,
      byAccount,
    });

    totalCostBasis += totCost;
    longTermSharesAll += ltShares;
    shortTermSharesAll += stShares;
    if (currentPrice !== null) {
      totalMarketValue += totShares * currentPrice;
      longTermValue += ltShares * currentPrice;
      shortTermValue += stShares * currentPrice;
      totalUnrealized += unreal ?? 0;
      longTermUnrealized += ltUnreal ?? 0;
      shortTermUnrealized += stUnreal ?? 0;
    } else {
      // Fallback to cost basis for portfolio value totals when price not set
      totalMarketValue += totCost;
      longTermValue += ltCost;
      shortTermValue += stCost;
    }
  }

  tickers.sort(
    (a, b) => (b.marketValue ?? b.totalCostBasis) - (a.marketValue ?? a.totalCostBasis),
  );

  const upcomingLongTermLots = openLots
    .filter((l) => l.term === 'SHORT' && l.daysUntilLongTerm > 0 && l.daysUntilLongTerm <= 60)
    .sort((a, b) => a.daysUntilLongTerm - b.daysUntilLongTerm);

  return {
    asOfDate,
    openLots,
    realized: realized.sort((a, b) => b.soldDate.localeCompare(a.soldDate)),
    anomalies,
    tickers,
    upcomingLongTermLots,
    totals: {
      totalMarketValue,
      totalCostBasis,
      totalUnrealized,
      longTermValue,
      shortTermValue,
      longTermUnrealized,
      shortTermUnrealized,
      longTermShares: longTermSharesAll,
      shortTermShares: shortTermSharesAll,
    },
  };
}

// ---------- Pre-Sell Multi-Account Tax Simulator ----------

function simulateAccountSaleInternal(
  account: Account,
  accountLots: OpenTaxLot[],
  allTransactions: Transaction[],
  accountsById: Map<string, Account>,
  symbol: string,
  requestedShares: number,
  sellPrice: number,
  sellDate: string,
  taxRates: TaxRates,
): AccountSellSimulation {
  const availableShares = accountLots.reduce((s, l) => s + l.remainingQuantity, 0);
  const ordered = orderLotsForSale(
    accountLots,
    account.lotMethod,
    sellDate,
    sellPrice,
    taxRates,
  );

  const isTaxable = account.accountType === 'taxable';
  let remaining = requestedShares;
  const lotsUsed: SimulatedLotConsumption[] = [];

  for (const lot of ordered) {
    if (remaining <= EPSILON) break;
    const take = Math.min(lot.remainingQuantity, remaining);
    remaining -= take;

    const costBasis = take * lot.costBasisPerShare;
    const proceeds = take * sellPrice;
    const gainLoss = proceeds - costBasis;
    const termAtSellDate = getTermAt(lot.acquiredDate, sellDate);
    const daysUntilLongTermAtSellDate = daysUntilLongTermAt(lot.acquiredDate, sellDate);
    const rate = termAtSellDate === 'LONG' ? taxRates.longTermRate : taxRates.shortTermRate;
    // Tax owed on positive gain (tax benefit shown as negative for losses in taxable accounts)
    const estimatedTax = isTaxable ? gainLoss * rate : 0;

    lotsUsed.push({
      lot,
      sharesSold: take,
      costBasis,
      proceeds,
      gainLoss,
      termAtSellDate,
      daysUntilLongTermAtSellDate,
      estimatedTax,
    });
  }

  const sharesSold = lotsUsed.reduce((s, u) => s + u.sharesSold, 0);
  const shortTermShares = lotsUsed
    .filter((u) => u.termAtSellDate === 'SHORT')
    .reduce((s, u) => s + u.sharesSold, 0);
  const longTermShares = lotsUsed
    .filter((u) => u.termAtSellDate === 'LONG')
    .reduce((s, u) => s + u.sharesSold, 0);

  const totalProceeds = lotsUsed.reduce((s, u) => s + u.proceeds, 0);
  const totalCostBasis = lotsUsed.reduce((s, u) => s + u.costBasis, 0);
  const totalGainLoss = totalProceeds - totalCostBasis;
  const shortTermGainLoss = lotsUsed
    .filter((u) => u.termAtSellDate === 'SHORT')
    .reduce((s, u) => s + u.gainLoss, 0);
  const longTermGainLoss = lotsUsed
    .filter((u) => u.termAtSellDate === 'LONG')
    .reduce((s, u) => s + u.gainLoss, 0);
  const estimatedTax = lotsUsed.reduce((s, u) => s + u.estimatedTax, 0);
  const effectiveTaxRateOnGain =
    totalGainLoss > EPSILON ? estimatedTax / totalGainLoss : 0;

  // Check cross-account wash-sale if any consumed lot is sold at a loss in a taxable account
  const hasLossLot = isTaxable && lotsUsed.some((u) => u.gainLoss < -EPSILON);
  const washSaleWarnings = hasLossLot
    ? findCrossAccountWashSales(symbol, sellDate, allTransactions, accountsById)
    : [];

  // Calculate "Wait & Save" insight if any short-term profitable lot converts to LT within 90 days
  let waitAndSave: AccountSellSimulation['waitAndSave'];
  if (isTaxable) {
    const soonStProfitLots = lotsUsed.filter(
      (u) =>
        u.termAtSellDate === 'SHORT' &&
        u.gainLoss > EPSILON &&
        u.daysUntilLongTermAtSellDate > 0 &&
        u.daysUntilLongTermAtSellDate <= 90,
    );
    if (soonStProfitLots.length > 0) {
      // Pick the date when the latest of these near-term ST lots becomes LT
      const maxDays = Math.max(
        ...soonStProfitLots.map((u) => u.daysUntilLongTermAtSellDate),
      );
      const targetDate = addDaysISO(sellDate, maxDays);
      const sharesConvertingToLT = soonStProfitLots.reduce(
        (s, u) => s + u.sharesSold,
        0,
      );
      const taxDiff = soonStProfitLots.reduce(
        (s, u) => s + u.gainLoss * (taxRates.shortTermRate - taxRates.longTermRate),
        0,
      );
      if (taxDiff > 1) {
        waitAndSave = {
          targetDate,
          daysToWait: maxDays,
          sharesConvertingToLT,
          estimatedTaxSaved: taxDiff,
        };
      }
    }
  }

  return {
    accountId: account.id,
    accountName: account.name,
    accountType: account.accountType,
    lotMethod: account.lotMethod,
    availableShares,
    requestedShares,
    canFillFull: availableShares + EPSILON >= requestedShares,
    sharesSold,
    shortTermShares,
    longTermShares,
    totalProceeds,
    totalCostBasis,
    totalGainLoss,
    shortTermGainLoss,
    longTermGainLoss,
    estimatedTax,
    effectiveTaxRateOnGain,
    lotsUsed,
    washSaleWarnings,
    waitAndSave,
  };
}

/**
 * Given a desired sale of `requestedShares` of `symbol` at `sellPrice` on `sellDate`,
 * compares selling from each Webull account individually AND computes the mathematically
 * optimal split across multiple accounts (respecting each account's own FIFO/LIFO/HIFO queue!).
 */
export function simulateMultiAccountSale(
  ledger: LedgerData,
  openLots: OpenTaxLot[],
  params: {
    symbol: string;
    requestedShares: number;
    sellPrice: number;
    sellDate: string;
  },
): MultiAccountSellPlan {
  const symbol = params.symbol.toUpperCase();
  const { requestedShares, sellPrice, sellDate } = params;
  const accountsById = new Map(ledger.accounts.map((a) => [a.id, a]));

  // Group open lots of this symbol by account
  const lotsByAccount = new Map<string, OpenTaxLot[]>();
  for (const lot of openLots) {
    if (lot.symbol !== symbol) continue;
    const arr = lotsByAccount.get(lot.accountId) ?? [];
    arr.push(lot);
    lotsByAccount.set(lot.accountId, arr);
  }

  const perAccount: AccountSellSimulation[] = [];
  for (const [accountId, accLots] of lotsByAccount.entries()) {
    const account = accountsById.get(accountId);
    if (!account) continue;
    perAccount.push(
      simulateAccountSaleInternal(
        account,
        accLots,
        ledger.transactions,
        accountsById,
        symbol,
        requestedShares,
        sellPrice,
        sellDate,
        ledger.taxRates,
      ),
    );
  }

  // Sort accounts: canFillFull first, then lowest estimated tax, then most long-term shares
  perAccount.sort((a, b) => {
    if (a.canFillFull !== b.canFillFull) return a.canFillFull ? -1 : 1;
    if (Math.abs(a.estimatedTax - b.estimatedTax) > 0.01) {
      return a.estimatedTax - b.estimatedTax;
    }
    return b.longTermShares - a.longTermShares;
  });

  const fullCandidates = perAccount.filter((a) => a.canFillFull);
  const bestSingleAccountId =
    fullCandidates.length > 0
      ? fullCandidates[0].accountId
      : perAccount[0]?.accountId ?? null;

  // Compute Optimal Multi-Account Split respecting each account's strict lot-consumption order.
  // Because each account consumes lots in its fixed FIFO/etc order, we maintain a pointer
  // into each account's ordered lot queue and greedily pick the next lot with the lowest
  // marginal tax per share (preferring taxable losses / LT over ST gains, and IRA = $0 tax).
  // Note: Users usually want to optimize taxable accounts first or compare all accounts.
  interface QueueCursor {
    account: Account;
    orderedLots: OpenTaxLot[];
    lotIdx: number;
    lotRemaining: number;
    allocatedShares: number;
    stShares: number;
    ltShares: number;
    stGain: number;
    ltGain: number;
    estTax: number;
    hasLoss: boolean;
  }

  const cursors: QueueCursor[] = [];
  for (const [accountId, accLots] of lotsByAccount.entries()) {
    const account = accountsById.get(accountId);
    if (!account) continue;
    const ordered = orderLotsForSale(
      accLots,
      account.lotMethod,
      sellDate,
      sellPrice,
      ledger.taxRates,
    );
    if (ordered.length > 0) {
      cursors.push({
        account,
        orderedLots: ordered,
        lotIdx: 0,
        lotRemaining: ordered[0].remainingQuantity,
        allocatedShares: 0,
        stShares: 0,
        ltShares: 0,
        stGain: 0,
        ltGain: 0,
        estTax: 0,
        hasLoss: false,
      });
    }
  }

  let rem = requestedShares;
  while (rem > EPSILON) {
    let bestCursor: QueueCursor | null = null;
    let bestMarginalTax = Infinity;

    for (const c of cursors) {
      if (c.lotIdx >= c.orderedLots.length) continue;
      const lot = c.orderedLots[c.lotIdx];
      const gainPerShare = sellPrice - lot.costBasisPerShare;
      const isTaxable = c.account.accountType === 'taxable';
      const term = getTermAt(lot.acquiredDate, sellDate);
      const rate =
        term === 'LONG' ? ledger.taxRates.longTermRate : ledger.taxRates.shortTermRate;
      const marginalTax = isTaxable ? gainPerShare * rate : 0;

      if (marginalTax < bestMarginalTax - EPSILON) {
        bestMarginalTax = marginalTax;
        bestCursor = c;
      }
    }

    if (!bestCursor) break;

    const lot = bestCursor.orderedLots[bestCursor.lotIdx];
    const take = Math.min(bestCursor.lotRemaining, rem);
    const gain = take * (sellPrice - lot.costBasisPerShare);
    const term = getTermAt(lot.acquiredDate, sellDate);
    const isTaxable = bestCursor.account.accountType === 'taxable';
    const rate =
      term === 'LONG' ? ledger.taxRates.longTermRate : ledger.taxRates.shortTermRate;

    bestCursor.allocatedShares += take;
    if (term === 'LONG') {
      bestCursor.ltShares += take;
      bestCursor.ltGain += gain;
    } else {
      bestCursor.stShares += take;
      bestCursor.stGain += gain;
    }
    bestCursor.estTax += isTaxable ? gain * rate : 0;
    if (isTaxable && gain < -EPSILON) bestCursor.hasLoss = true;

    bestCursor.lotRemaining -= take;
    rem -= take;

    if (bestCursor.lotRemaining <= EPSILON) {
      bestCursor.lotIdx += 1;
      if (bestCursor.lotIdx < bestCursor.orderedLots.length) {
        bestCursor.lotRemaining =
          bestCursor.orderedLots[bestCursor.lotIdx].remainingQuantity;
      }
    }
  }

  const allocations: OptimalSplitAllocation[] = cursors
    .filter((c) => c.allocatedShares > EPSILON)
    .map((c) => ({
      accountId: c.account.id,
      accountName: c.account.name,
      accountType: c.account.accountType,
      sharesToSell: c.allocatedShares,
      shortTermShares: c.stShares,
      longTermShares: c.ltShares,
      shortTermGainLoss: c.stGain,
      longTermGainLoss: c.ltGain,
      estimatedTax: c.estTax,
      washSaleWarnings: c.hasLoss
        ? findCrossAccountWashSales(symbol, sellDate, ledger.transactions, accountsById)
        : [],
    }));

  const totalEstimatedTax = allocations.reduce((s, a) => s + a.estimatedTax, 0);
  const totalShortTermShares = allocations.reduce((s, a) => s + a.shortTermShares, 0);
  const totalLongTermShares = allocations.reduce((s, a) => s + a.longTermShares, 0);
  const totalShortTermGainLoss = allocations.reduce(
    (s, a) => s + a.shortTermGainLoss,
    0,
  );
  const totalLongTermGainLoss = allocations.reduce((s, a) => s + a.longTermGainLoss, 0);

  const worstFullTax =
    fullCandidates.length > 0
      ? Math.max(...fullCandidates.map((c) => c.estimatedTax))
      : totalEstimatedTax;

  const totalAvailableAcrossAccounts = perAccount.reduce(
    (s, a) => s + a.availableShares,
    0,
  );

  return {
    symbol,
    requestedShares,
    sellPrice,
    sellDate,
    totalAvailableAcrossAccounts,
    perAccount,
    bestSingleAccountId,
    optimalSplit: {
      canFillFull: rem <= 1e-4,
      allocations,
      totalEstimatedTax,
      totalShortTermShares,
      totalLongTermShares,
      totalShortTermGainLoss,
      totalLongTermGainLoss,
      taxSavedVsWorstSingleAccount: Math.max(0, worstFullTax - totalEstimatedTax),
    },
  };
}
