export type AccountType = 'taxable' | 'ira' | 'roth_ira';

export type LotMethod = 'FIFO' | 'LIFO' | 'HIFO' | 'MINTAX';

export interface Account {
  id: string;
  name: string;
  broker: string;
  accountType: AccountType;
  lotMethod: LotMethod;
  notes?: string;
}

export type TransactionType =
  | 'BUY'
  | 'SELL'
  | 'PUT_ASSIGNED'   // Short put assigned -> BUY shares; basis = strike - optionPremium
  | 'CALL_ASSIGNED'  // Short call assigned (covered call) -> SELL shares; proceeds = strike + optionPremium
  | 'CALL_EXERCISED' // Long call exercised -> BUY shares; basis = strike + optionPremium
  | 'PUT_EXERCISED'  // Long put exercised -> SELL shares; proceeds = strike - optionPremium
  | 'TRANSFER_IN'    // Opening balance or ACAT transfer with original acquisition date & cost basis
  | 'OPTION_TRADE';  // Non-equity option fill (STO/BTC/BTO/STC) tracked for reference & one-click assignment conversion

export interface ParsedOptionDetails {
  occSymbol: string;
  underlying: string;
  expiry: string; // YYYY-MM-DD
  right: 'CALL' | 'PUT';
  strike: number;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD (acquisition / execution / assignment date)
  timestamp?: string; // ISO or raw Webull timestamp for intraday ordering
  symbol: string; // Uppercase underlying stock/ETF ticker
  type: TransactionType;
  quantity: number; // Shares for equity & assignments; contracts for OPTION_TRADE
  price: number; // Fill price per share (or strike price for assignments/exercises; premium per share for OPTION_TRADE)
  optionPremium?: number; // Option premium PER SHARE (e.g. $3.50/sh = $350/contract) applied to basis/proceeds
  optionSide?: 'BUY' | 'SELL'; // For OPTION_TRADE
  optionDetails?: ParsedOptionDetails;
  optionSymbol?: string;
  fees: number; // Total commission + regulatory fees in USD
  orderId?: string;
  dedupeKey?: string;
  source?: 'webull_csv' | 'webull_api' | 'manual' | 'sample' | 'option_converted';
  linkedOptionTxId?: string;
  notes?: string;
}

export interface StockSplit {
  id: string;
  symbol: string; // Uppercase ticker
  date: string; // YYYY-MM-DD effective date
  numerator: number; // New shares (e.g. 10 for 10:1 split)
  denominator: number; // Old shares (e.g. 1 for 10:1 split, or 10 for 1:10 reverse split)
  notes?: string;
}

export interface TaxRates {
  shortTermRate: number; // e.g., 0.32 (32% ordinary income marginal + NIIT/state)
  longTermRate: number; // e.g., 0.15 (15% LTCG + state)
}

export interface LedgerData {
  version: 1;
  accounts: Account[];
  transactions: Transaction[];
  splits: StockSplit[];
  priceOverrides: Record<string, number>;
  taxRates: TaxRates;
  isSampleData?: boolean;
}

export type HoldingTerm = 'LONG' | 'SHORT';

export interface OpenTaxLot {
  lotId: string;
  transactionId: string;
  accountId: string;
  symbol: string;
  acquiredDate: string; // YYYY-MM-DD (preserved through stock splits)
  longTermDate: string; // YYYY-MM-DD (exact IRS > 1 year date)
  sourceType: 'BUY' | 'PUT_ASSIGNED' | 'CALL_EXERCISED' | 'TRANSFER_IN';
  originalQuantity: number; // Post-split equivalent original quantity
  remainingQuantity: number;
  costBasisPerShare: number; // Adjusted for option premium, fees, and splits
  totalCostBasis: number;
  splitMultiplier: number; // Cumulative split factor applied since acquisition
  term: HoldingTerm;
  daysHeld: number;
  daysUntilLongTerm: number; // 0 if already LONG
  notes?: string;
}

export interface WashSaleMatch {
  purchaseTxId: string;
  purchaseAccountId: string;
  purchaseAccountName: string;
  purchaseAccountType: AccountType;
  purchaseDate: string;
  daysApart: number; // Negative = bought before sale, Positive = bought after sale
  quantity: number;
  isIraTrap: boolean; // True if replacement buy occurred in an IRA/Roth IRA (permanent loss disallowance!)
}

export interface RealizedDisposal {
  id: string;
  sellTxId: string;
  lotId: string;
  accountId: string;
  symbol: string;
  sellType: 'SELL' | 'CALL_ASSIGNED' | 'PUT_EXERCISED';
  acquiredDate: string;
  soldDate: string;
  quantity: number;
  costBasisPerShare: number;
  proceedsPerShare: number; // Adjusted for option premium & fees
  totalCostBasis: number;
  totalProceeds: number;
  gainLoss: number;
  term: HoldingTerm;
  daysHeld: number;
  taxYear: number;
  washSaleMatches: WashSaleMatch[];
}

export interface LedgerAnomaly {
  id: string;
  accountId: string;
  symbol: string;
  date: string;
  message: string;
  shortfallQty: number;
  soldQty?: number;
}

export interface PositionAccountSummary {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  lotMethod: LotMethod;
  symbol: string;
  totalShares: number;
  longTermShares: number;
  shortTermShares: number;
  totalCostBasis: number;
  longTermCostBasis: number;
  shortTermCostBasis: number;
  avgCostBasis: number;
  currentPrice: number | null;
  marketValue: number | null;
  unrealizedGainLoss: number | null;
  longTermUnrealized: number | null;
  shortTermUnrealized: number | null;
  nextLongTermDate: string | null;
  nextLongTermDays: number | null;
  nextLongTermShares: number;
  lots: OpenTaxLot[];
}

export interface TickerSummary {
  symbol: string;
  totalShares: number;
  longTermShares: number;
  shortTermShares: number;
  totalCostBasis: number;
  avgCostBasis: number;
  currentPrice: number | null;
  marketValue: number | null;
  unrealizedGainLoss: number | null;
  longTermUnrealized: number | null;
  shortTermUnrealized: number | null;
  nextLongTermDate: string | null;
  nextLongTermDays: number | null;
  nextLongTermShares: number;
  byAccount: PositionAccountSummary[];
}

export interface PortfolioSnapshot {
  asOfDate: string;
  openLots: OpenTaxLot[];
  realized: RealizedDisposal[];
  anomalies: LedgerAnomaly[];
  tickers: TickerSummary[];
  upcomingLongTermLots: OpenTaxLot[]; // Short-term lots turning LT within 60 days
  totals: {
    totalMarketValue: number;
    totalCostBasis: number;
    totalUnrealized: number;
    longTermValue: number;
    shortTermValue: number;
    longTermUnrealized: number;
    shortTermUnrealized: number;
    longTermShares: number;
    shortTermShares: number;
  };
}

export interface SimulatedLotConsumption {
  lot: OpenTaxLot;
  sharesSold: number;
  costBasis: number;
  proceeds: number;
  gainLoss: number;
  termAtSellDate: HoldingTerm;
  daysUntilLongTermAtSellDate: number;
  estimatedTax: number;
}

export interface AccountSellSimulation {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  lotMethod: LotMethod;
  availableShares: number;
  requestedShares: number;
  canFillFull: boolean;
  sharesSold: number;
  shortTermShares: number;
  longTermShares: number;
  totalProceeds: number;
  totalCostBasis: number;
  totalGainLoss: number;
  shortTermGainLoss: number;
  longTermGainLoss: number;
  estimatedTax: number; // 0 for IRA / Roth IRA
  effectiveTaxRateOnGain: number;
  lotsUsed: SimulatedLotConsumption[];
  washSaleWarnings: WashSaleMatch[];
  waitAndSave?: {
    targetDate: string;
    daysToWait: number;
    sharesConvertingToLT: number;
    estimatedTaxSaved: number;
  };
}

export interface OptimalSplitAllocation {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  sharesToSell: number;
  shortTermShares: number;
  longTermShares: number;
  shortTermGainLoss: number;
  longTermGainLoss: number;
  estimatedTax: number;
  washSaleWarnings: WashSaleMatch[];
}

export interface MultiAccountSellPlan {
  symbol: string;
  requestedShares: number;
  sellPrice: number;
  sellDate: string;
  totalAvailableAcrossAccounts: number;
  perAccount: AccountSellSimulation[];
  bestSingleAccountId: string | null;
  optimalSplit: {
    canFillFull: boolean;
    allocations: OptimalSplitAllocation[];
    totalEstimatedTax: number;
    totalShortTermShares: number;
    totalLongTermShares: number;
    totalShortTermGainLoss: number;
    totalLongTermGainLoss: number;
    taxSavedVsWorstSingleAccount: number;
  };
}
