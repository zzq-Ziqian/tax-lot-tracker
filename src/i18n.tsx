import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Language = 'en' | 'zh';

const STORAGE_KEY = 'tax-lot-tracker:lang';

function readInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
  return 'en';
}

const en = {
  pageTitle: 'Webull Tax-Lot Tracker — Short-Term vs Long-Term Planner',
  brand: 'Webull Tax Lots',
  loadingLedger: 'Loading ledger...',
  switchLangLabel: '中文',
  switchLangTitle: 'Switch to Chinese',
  tabs: {
    dashboard: 'Positions',
    simulator: 'Sell Simulator',
    ledger: 'Ledger',
    realized: 'Realized',
  },
  sync: {
    button: 'Sync Webull',
    syncing: 'Syncing…',
    syncedNew: (n: number) => `Synced +${n} new`,
    upToDate: 'Up to date',
    readOnlySuffix: ' · Read-only',
    failed: 'Sync failed',
  },
  quotes: {
    updated: 'Prices updated',
    updatedPartial: (count: number, failed: string[]) =>
      `Updated ${count} prices (${failed.join(', ')} unavailable)`,
    unavailable: 'Price refresh unavailable',
  },
  footer:
    'For personal tax-lot estimation only — reconcile against your Webull Form 1099-B before filing.',
  common: {
    lt: 'LT',
    st: 'ST',
    sh: 'sh',
    daysShort: (d: number) => `${d}d`,
    allAccounts: 'All Accounts',
    allAccountsCount: (n: number) => `All Accounts (${n})`,
  },
  txTypes: {
    BUY: 'Buy',
    SELL: 'Sell',
    PUT_ASSIGNED: 'Put Assigned',
    CALL_ASSIGNED: 'Call Assigned',
    CALL_EXERCISED: 'Call Exercised',
    PUT_EXERCISED: 'Put Exercised',
    TRANSFER_IN: 'Transfer In',
    OPTION_TRADE: 'Option Trade',
  },
  accountTypes: {
    taxable: 'Taxable',
    ira: 'Traditional IRA',
    roth_ira: 'Roth IRA',
  },
  dashboard: {
    portfolioValue: 'Portfolio Value',
    basis: 'Basis',
    longTermTitle: 'Long-Term (>1 yr)',
    shortTermTitle: 'Short-Term (≤1 yr)',
    pl: 'P/L',
    turningLtTitle: 'Turning LT ≤60d',
    lotSingular: 'lot',
    lotPlural: 'lots',
    nextTurningLt: (symbol: string, days: number) => `Next: ${symbol} in ${days}d`,
    noneWithin60Days: 'None within 60 days',
    turningLtSoon: 'Turning Long-Term soon:',
    inDays: (days: number) => `in ${days}d`,
    filterTickerPlaceholder: 'Filter ticker…',
    refreshPrices: 'Refresh Prices',
    emptyPositionsPrefix: 'No open positions found. Click',
    emptyPositionsSuffix: 'in the top bar to fetch your accounts and lots.',
    colTicker: 'Ticker',
    colShares: 'Shares',
    colLtSt: 'Long-Term / Short-Term',
    colAvgBasis: 'Avg Basis',
    colPrice: 'Price',
    colUnrealizedPl: 'Unrealized P/L',
    colNextLt: 'Next LT',
    accountsCount: (n: number) => `${n} accounts`,
    clickToEditPrice: 'Click to edit price',
    setPrice: 'Set',
    allLt: '100% LT',
    simulate: 'Simulate',
    lotAcquired: 'Acquired',
    lotSource: 'Source',
    lotQty: 'Qty',
    lotBasisPerSh: 'Basis/sh',
    lotTerm: 'Term',
    lotLongTermDate: 'Long-Term Date',
    lotPl: 'P/L',
    anomaliesBanner: (count: number) =>
      `${count} historical closed-lot ${count === 1 ? 'notice' : 'notices'} (pre-history sells; open positions unaffected)`,
    anomalyMessage: (
      soldQty: number | undefined,
      symbol: string,
      date: string,
      shortfallQty: number,
      accountName: string,
      fallback: string,
    ) => {
      void soldQty;
      void symbol;
      void date;
      void shortfallQty;
      void accountName;
      return fallback;
    },
  },
  simulator: {
    emptyTitle: 'No open positions to simulate',
    emptyDesc:
      'Import Webull CSVs or add transactions first to compare tax impact across your accounts.',
    title: 'Pre-Sell Multi-Account Tax Simulator',
    subtitle:
      'Preview exact FIFO tax-lot consumption, compare every Webull account side-by-side, and check cross-account 30-day wash-sale risks before placing your sell order.',
    includeIra: 'Include IRA accounts in sell options',
    tickerLabel: 'Ticker',
    tickerOption: (symbol: string, total: string, lt: string) =>
      `${symbol} (${total} sh · LT: ${lt})`,
    sharesToSell: 'Shares to Sell',
    allLtBtn: (qty: string) => `All LT (${qty})`,
    expectedSellPrice: 'Expected Sell Price ($)',
    trackedPrice: (price: string) => `Tracked price: ${price}`,
    plannedSellDate: 'Planned Sell Date',
    today: 'Today',
    plus30d: '+30d',
    nextLtBtn: (date: string) => `Next LT (${date})`,
    assumedTaxRates: 'Assumed Tax Rates (ST / LT)',
    taxRateHint: 'Include federal + state + NIIT',
    stRateUnit: '% ST',
    ltRateUnit: '% LT',
    optimalTitle: (qty: string, symbol: string, price: string, date: string) =>
      `Optimal Tax-Minimizing Plan for ${qty} ${symbol} @ ${price} on ${date}`,
    optimalPartialWarn: (avail: string, req: string) =>
      `Only ${avail} shares available across selected accounts (requested ${req}).`,
    optimalDesc:
      "Minimizes estimated tax by prioritizing Long-Term lots & tax-loss lots across your accounts while respecting each account's FIFO queue.",
    optimalEstTax: 'Optimal Est. Tax',
    savedVsWorst: 'Saved vs Worst Account',
    sellSharesBadge: (qty: string) => `Sell ${qty} sh`,
    estTaxLabel: 'Est. Tax:',
    washSaleRiskBadge: (count: number) => `Wash-sale risk (${count} match)`,
    comparisonTitle: (count: number) => `Account-by-Account Comparison (${count})`,
    noTaxableHoldings: (symbol: string) =>
      `No taxable accounts hold ${symbol}. Check “Include IRA accounts” above to inspect IRA holdings.`,
    lowestTaxBadge: 'Lowest Tax Single Account',
    availableLabel: 'Available:',
    partialInfo: (sold: string, req: string) => `(Partial: only ${sold} of ${req})`,
    estTaxHeading: 'Est. Tax',
    effRate: (rate: string) => `Eff. rate: ${rate}`,
    ltSold: 'Long-Term Sold',
    stSold: 'Short-Term Sold',
    netGainLoss: 'Net Gain/Loss',
    plPrefix: 'P/L:',
    proceedsPrefix: 'Proceeds:',
    waitAndSaveTitle: (days: number, targetDate: string, saved: string) =>
      `Wait ${days} days (until ${targetDate}) & Save ~${saved}`,
    waitAndSaveDesc: (qty: string) =>
      `${qty} short-term shares in this sale will convert to Long-Term capital gains.`,
    testDate: 'Test Date',
    washSaleHeading: 'Cross-Account Wash-Sale Risk Detected!',
    washSaleDesc: (symbol: string) =>
      `This sale realizes a loss, and you purchased ${symbol} within ±30 days in another transaction:`,
    washSaleItemBought: (qty: string, date: string, days: number, before: boolean) =>
      `bought ${qty} sh on ${date} (${days}d ${before ? 'before' : 'after'} sell date)`,
    iraTrapBadge: 'IRA TRAP — LOSS PERMANENTLY DISALLOWED!',
    lotsConsumed: (method: string) => `Lots Consumed (${method} order)`,
    colAcquired: 'Acquired',
    colSource: 'Source',
    colQty: 'Qty',
    colBasisPerSh: 'Basis/sh',
    colTerm: 'Term',
    colGainLoss: 'Gain/Loss',
    stDaysLeft: (days: number) => `ST (${days}d left)`,
  },
  ledger: {
    subTabs: {
      transactions: 'Transactions & Assignments',
      options: 'Options Ledger (1-Click Assign)',
      splits: 'Stock Splits',
      accounts: 'Webull Accounts',
    },
    addTxTitle: 'Add Transaction, Opening Lot, or Option Assignment',
    addTxDesc:
      'Record regular buys/sells, Transfer-In opening lots, or Short Put / Covered Call assignments with automatic IRS option-premium basis adjustments.',
    accountLabel: 'Account',
    txTypeLabel: 'Transaction Type',
    txTypeOptions: {
      BUY: 'Buy Stock / ETF',
      SELL: 'Sell Stock / ETF',
      PUT_ASSIGNED: 'Short Put Assigned (Buy Shares)',
      CALL_ASSIGNED: 'Short Call Assigned (Sell Covered Call)',
      CALL_EXERCISED: 'Long Call Exercised (Buy Shares)',
      PUT_EXERCISED: 'Long Put Exercised (Sell Shares)',
      TRANSFER_IN: 'Transfer In / Opening Balance Lot',
    },
    assignmentDateLabel: 'Assignment / Exercise Date',
    tradeDateLabel: 'Trade / Acquired Date',
    tickerSymbolLabel: 'Ticker Symbol',
    tickerPlaceholder: 'e.g. NVDA',
    sharesLabel: 'Shares',
    sharesOptionHint: '(e.g. 100 per contract)',
    strikePriceLabel: 'Option Strike Price ($/sh)',
    pricePerShareLabel: 'Price per Share ($)',
    optionPremiumLabel: 'Option Premium ($/sh, e.g. 3.50)',
    totalFeesLabel: 'Total Fees ($)',
    notesLabel: 'Notes (optional)',
    notesPlaceholder: 'e.g. Wheel put assigned',
    irsPutAssignedTitle: 'IRS Short Put Assignment Rule:',
    irsPutAssignedBody: (qty: string, date: string) =>
      `Acquires ${qty} shares on ${date} (holding period starts on assignment date) with adjusted cost basis`,
    irsCallAssignedTitle: 'IRS Covered Call Assignment Rule:',
    irsCallAssignedBody: (qty: string, date: string) =>
      `Sells ${qty} shares via FIFO on ${date} with effective proceeds`,
    irsCallAssignedTail:
      "Long-Term vs Short-Term depends on the underlying stock lot's acquisition date!",
    irsCallExercisedTitle: 'IRS Long Call Exercise Rule:',
    irsCallExercisedBody: (qty: string) => `Acquires ${qty} shares with adjusted cost basis`,
    irsPutExercisedTitle: 'IRS Long Put Exercise Rule:',
    irsPutExercisedBody: (qty: string) => `Sells ${qty} shares with effective proceeds`,
    perShareUnit: '/sh',
    addToLedgerBtn: 'Add to Ledger',
    historyTitle: (count: number) => `Equity & Assignment History (${count})`,
    filterTickerPlaceholder: 'Filter ticker...',
    colDate: 'Date',
    colAccount: 'Account',
    colTicker: 'Ticker',
    colType: 'Type',
    colQty: 'Qty',
    colPriceStrike: 'Price / Strike',
    colOptPrem: 'Opt. Prem',
    colNotes: 'Notes',
    colDelete: 'Delete',
    deleteTxTitle: 'Delete transaction',
    emptyTx: 'No transactions yet. Import Webull CSVs or add a trade above.',
    optionsTitle: 'Imported Option Trades — 1-Click Assignment / Exercise Helper',
    optionsDescPrefix:
      "Webull's CSV records option fills separately from share delivery on assignment. When a short put or covered call gets assigned, click",
    optionsDescHighlight: 'Record Assignment',
    optionsDescSuffix:
      'below to automatically create the stock lot with the IRS premium-adjusted cost basis / proceeds.',
    colFillDate: 'Fill Date',
    colContract: 'Contract (OCC)',
    colSide: 'Side',
    colContracts: 'Contracts',
    colStrike: 'Strike',
    colPremiumPerSh: 'Premium/sh',
    colExpiry: 'Expiry',
    colAction: 'Action',
    sideShort: 'SHORT',
    sideLong: 'LONG',
    assignedDone: 'Assigned ✓',
    recordAssignment: 'Record Assignment',
    recordExercise: 'Record Exercise',
    emptyOptions:
      'No option trades imported yet. You can also record assignments directly in the Transactions tab.',
    popularSplitsTitle: 'One-Click Popular Stock Splits (2020–2026)',
    popularSplitsDesc:
      'Splits automatically scale shares & per-share cost basis for lots bought BEFORE the split date across all accounts while preserving original acquisition dates.',
    customSplitTitle: 'Add Custom Forward / Reverse Split',
    effectiveDateLabel: 'Effective Date',
    newSharesLabel: 'New Shares (Numerator)',
    oldSharesLabel: 'Old Shares (Denominator)',
    applySplitBtn: 'Apply Split',
    activeSplitsTitle: (count: number) => `Active Stock Splits (${count})`,
    emptySplits: 'No splits added yet. Click any preset above or add a custom split.',
    addAccountTitle: 'Add Webull Brokerage Account',
    accountNameLabel: 'Account Name',
    accountNamePlaceholder: 'e.g. Webull Individual #3',
    taxTypeLabel: 'Tax Type',
    taxTypeOptions: {
      taxable: 'Taxable Brokerage',
      ira: 'Traditional IRA',
      roth_ira: 'Roth IRA',
    },
    lotMethodLabel: 'Tax-Lot Method',
    lotMethodOptions: {
      FIFO: 'FIFO (Webull Default)',
      LIFO: 'LIFO',
      HIFO: 'HIFO (Highest Cost First)',
      MINTAX: 'MinTax',
    },
    addAccountBtn: 'Add Account',
    txCountSuffix: (n: number) => `${n} transactions`,
    deleteAccountTitle: 'Delete account',
  },
  realized: {
    title: 'Realized Gains',
    allYears: 'All Years',
    stNet: 'Short-Term Net',
    ltNet: 'Long-Term Net',
    estTax: 'Est. Tax',
    washFlags: 'Wash-Sale Flags',
    colSold: 'Sold',
    colAcquired: 'Acquired',
    colTicker: 'Ticker',
    colEvent: 'Event',
    colQty: 'Qty',
    colBasis: 'Basis',
    colProceeds: 'Proceeds',
    colGainLoss: 'Gain / Loss',
    colTerm: 'Term',
    colWash: 'Wash',
    iraTrap: 'IRA Trap',
    empty: 'No realized disposals for this filter.',
  },
};

export type Translations = typeof en;

const zh: Translations = {
  pageTitle: 'Webull 税务批次追踪器 — 长期与短期税务规划',
  brand: 'Webull 税务批次',
  loadingLedger: '正在加载账本…',
  switchLangLabel: 'EN',
  switchLangTitle: '切换为英文',
  tabs: {
    dashboard: '持仓概览',
    simulator: '卖出模拟',
    ledger: '账本管理',
    realized: '已实现盈亏',
  },
  sync: {
    button: '同步 Webull',
    syncing: '同步中…',
    syncedNew: (n: number) => `已同步 +${n} 条新记录`,
    upToDate: '已是最新',
    readOnlySuffix: ' · 只读模式',
    failed: '同步失败',
  },
  quotes: {
    updated: '价格已更新',
    updatedPartial: (count: number, failed: string[]) =>
      `已更新 ${count} 个价格（${failed.join('、')} 暂不可用）`,
    unavailable: '价格刷新暂不可用',
  },
  footer: '仅供个人税务批次估算参考 — 报税前请务必与 Webull 官方 Form 1099-B 核对。',
  common: {
    lt: '长期',
    st: '短期',
    sh: '股',
    daysShort: (d: number) => `${d}天`,
    allAccounts: '全部账户',
    allAccountsCount: (n: number) => `全部账户 (${n})`,
  },
  txTypes: {
    BUY: '买入',
    SELL: '卖出',
    PUT_ASSIGNED: '卖看跌被指派',
    CALL_ASSIGNED: '卖看涨被指派',
    CALL_EXERCISED: '买看涨行权',
    PUT_EXERCISED: '买看跌行权',
    TRANSFER_IN: '转入',
    OPTION_TRADE: '期权交易',
  },
  accountTypes: {
    taxable: '应税账户',
    ira: '传统 IRA',
    roth_ira: 'Roth IRA',
  },
  dashboard: {
    portfolioValue: '持仓总市值',
    basis: '总成本',
    longTermTitle: '长期持仓 (>1年)',
    shortTermTitle: '短期持仓 (≤1年)',
    pl: '盈亏',
    turningLtTitle: '60天内转长期',
    lotSingular: '笔批次',
    lotPlural: '笔批次',
    nextTurningLt: (symbol: string, days: number) => `最近：${symbol}（${days}天后）`,
    noneWithin60Days: '60天内暂无到期批次',
    turningLtSoon: '即将转为长期持仓：',
    inDays: (days: number) => `${days}天后`,
    filterTickerPlaceholder: '筛选股票代码…',
    refreshPrices: '刷新价格',
    emptyPositionsPrefix: '暂无持仓记录。点击顶部栏的',
    emptyPositionsSuffix: '拉取您的账户与持仓批次。',
    colTicker: '代码',
    colShares: '股数',
    colLtSt: '长期 / 短期占比',
    colAvgBasis: '平均成本',
    colPrice: '现价',
    colUnrealizedPl: '未实现盈亏',
    colNextLt: '下次转长期',
    accountsCount: (n: number) => `${n} 个账户`,
    clickToEditPrice: '点击编辑价格',
    setPrice: '设置',
    allLt: '100% 长期',
    simulate: '模拟卖出',
    lotAcquired: '买入日期',
    lotSource: '来源',
    lotQty: '数量',
    lotBasisPerSh: '每股成本',
    lotTerm: '持有期',
    lotLongTermDate: '转长期日期',
    lotPl: '盈亏',
    anomaliesBanner: (count: number) =>
      `${count} 条历史已平仓提示（早于导入历史的卖出记录；不影响当前持仓）`,
    anomalyMessage: (
      soldQty: number | undefined,
      symbol: string,
      date: string,
      shortfallQty: number,
      accountName: string,
    ) =>
      soldQty !== undefined
        ? `${date} 在账户「${accountName}」卖出 ${soldQty} 股 ${symbol}，其中 ${shortfallQty} 股未匹配到更早的买入批次。可能缺少更早期的 Webull 历史记录或期初转入批次。`
        : `${date} 在账户「${accountName}」卖出 ${symbol} 时，有 ${shortfallQty} 股未匹配到更早的买入批次。可能缺少更早期的 Webull 历史记录或期初转入批次。`,
  },
  simulator: {
    emptyTitle: '暂无可模拟的持仓',
    emptyDesc: '请先导入 Webull CSV 或添加交易记录，以对比各账户的税务影响。',
    title: '卖出前多账户税负模拟器',
    subtitle:
      '下单前预览精确的 FIFO 批次消耗顺序，并排对比各 Webull 账户税负，并检测跨账户 30 天洗售（Wash-Sale）风险。',
    includeIra: '在卖出选项中包含 IRA 账户',
    tickerLabel: '股票代码',
    tickerOption: (symbol: string, total: string, lt: string) =>
      `${symbol}（共 ${total} 股 · 长期 ${lt} 股）`,
    sharesToSell: '计划卖出股数',
    allLtBtn: (qty: string) => `全部长期 (${qty})`,
    expectedSellPrice: '预期卖出价格 ($)',
    trackedPrice: (price: string) => `当前追踪价：${price}`,
    plannedSellDate: '计划卖出日期',
    today: '今天',
    plus30d: '+30天',
    nextLtBtn: (date: string) => `下次转长期 (${date})`,
    assumedTaxRates: '预估税率（短期 / 长期）',
    taxRateHint: '含联邦税 + 州税 + NIIT',
    stRateUnit: '% 短期',
    ltRateUnit: '% 长期',
    optimalTitle: (qty: string, symbol: string, price: string, date: string) =>
      `最优省税方案：于 ${date} 以 ${price} 卖出 ${qty} 股 ${symbol}`,
    optimalPartialWarn: (avail: string, req: string) =>
      `所选账户合计仅可卖出 ${avail} 股（计划卖出 ${req} 股）。`,
    optimalDesc:
      '在遵守各账户 FIFO 队列的前提下，优先分配长期持仓批次与亏损批次以最小化预估税额。',
    optimalEstTax: '最优预估税额',
    savedVsWorst: '较最差账户节省',
    sellSharesBadge: (qty: string) => `卖出 ${qty} 股`,
    estTaxLabel: '预估税额：',
    washSaleRiskBadge: (count: number) => `洗售风险（${count} 笔匹配）`,
    comparisonTitle: (count: number) => `各账户逐一对比 (${count})`,
    noTaxableHoldings: (symbol: string) =>
      `应税账户中暂无 ${symbol} 持仓。勾选上方“在卖出选项中包含 IRA 账户”可查看 IRA 持仓。`,
    lowestTaxBadge: '单账户最低税负',
    availableLabel: '可卖：',
    partialInfo: (sold: string, req: string) => `（部分成交：仅 ${sold} / ${req} 股）`,
    estTaxHeading: '预估税额',
    effRate: (rate: string) => `实际税率：${rate}`,
    ltSold: '长期卖出',
    stSold: '短期卖出',
    netGainLoss: '净盈亏',
    plPrefix: '盈亏：',
    proceedsPrefix: '卖出金额：',
    waitAndSaveTitle: (days: number, targetDate: string, saved: string) =>
      `等待 ${days} 天（至 ${targetDate}）预计可省税约 ${saved}`,
    waitAndSaveDesc: (qty: string) => `本次卖出中有 ${qty} 股短期持仓将转为长期资本利得。`,
    testDate: '试算此日期',
    washSaleHeading: '检测到跨账户洗售（Wash-Sale）风险！',
    washSaleDesc: (symbol: string) =>
      `本次卖出将产生亏损，且您在卖出前后 ±30 天内存在其他 ${symbol} 买入记录：`,
    washSaleItemBought: (qty: string, date: string, days: number, before: boolean) =>
      `于 ${date} 买入 ${qty} 股（卖出日期${before ? '前' : '后'} ${days} 天）`,
    iraTrapBadge: 'IRA 陷阱 — 亏损永久不可抵扣！',
    lotsConsumed: (method: string) => `消耗批次明细（按 ${method} 顺序）`,
    colAcquired: '买入日期',
    colSource: '来源',
    colQty: '数量',
    colBasisPerSh: '每股成本',
    colTerm: '持有期',
    colGainLoss: '盈亏',
    stDaysLeft: (days: number) => `短期（距长期 ${days}天）`,
  },
  ledger: {
    subTabs: {
      transactions: '交易与期权指派',
      options: '期权账本（一键转指派）',
      splits: '拆股记录',
      accounts: 'Webull 账户',
    },
    addTxTitle: '添加交易、期初批次或期权指派',
    addTxDesc:
      '记录普通买卖、转入期初批次，或卖看跌 / 备兑看涨指派，自动按 IRS 规则将期权权利金计入成本或卖出所得。',
    accountLabel: '账户',
    txTypeLabel: '交易类型',
    txTypeOptions: {
      BUY: '买入股票 / ETF',
      SELL: '卖出股票 / ETF',
      PUT_ASSIGNED: '卖看跌期权被指派（买入股票）',
      CALL_ASSIGNED: '卖看涨期权被指派（备兑卖出）',
      CALL_EXERCISED: '买看涨期权行权（买入股票）',
      PUT_EXERCISED: '买看跌期权行权（卖出股票）',
      TRANSFER_IN: '转入 / 期初持仓批次',
    },
    assignmentDateLabel: '指派 / 行权日期',
    tradeDateLabel: '交易 / 买入日期',
    tickerSymbolLabel: '股票代码',
    tickerPlaceholder: '例如 NVDA',
    sharesLabel: '股数',
    sharesOptionHint: '（每张合约通常 100 股）',
    strikePriceLabel: '期权行权价 ($/股)',
    pricePerShareLabel: '每股价格 ($)',
    optionPremiumLabel: '期权权利金 ($/股，例如 3.50)',
    totalFeesLabel: '总手续费 ($)',
    notesLabel: '备注（选填）',
    notesPlaceholder: '例如 Wheel 卖 Put 被指派',
    irsPutAssignedTitle: 'IRS 卖看跌指派规则：',
    irsPutAssignedBody: (qty: string, date: string) =>
      `于 ${date} 买入 ${qty} 股（持有期从指派日起算），调整后每股成本为`,
    irsCallAssignedTitle: 'IRS 备兑看涨指派规则：',
    irsCallAssignedBody: (qty: string, date: string) =>
      `于 ${date} 按 FIFO 卖出 ${qty} 股，调整后每股卖出所得为`,
    irsCallAssignedTail: '长期或短期税率取决于底层股票原批次的买入日期！',
    irsCallExercisedTitle: 'IRS 买看涨行权规则：',
    irsCallExercisedBody: (qty: string) => `买入 ${qty} 股，调整后每股成本为`,
    irsPutExercisedTitle: 'IRS 买看跌行权规则：',
    irsPutExercisedBody: (qty: string) => `卖出 ${qty} 股，调整后每股卖出所得为`,
    perShareUnit: '/股',
    addToLedgerBtn: '添加到账本',
    historyTitle: (count: number) => `股票与指派历史 (${count})`,
    filterTickerPlaceholder: '筛选代码…',
    colDate: '日期',
    colAccount: '账户',
    colTicker: '代码',
    colType: '类型',
    colQty: '数量',
    colPriceStrike: '成交价 / 行权价',
    colOptPrem: '权利金',
    colNotes: '备注',
    colDelete: '删除',
    deleteTxTitle: '删除交易',
    emptyTx: '暂无交易记录。请先同步 Webull 或在上方手动添加。',
    optionsTitle: '已导入期权交易 — 一键转指派 / 行权助手',
    optionsDescPrefix:
      'Webull 导出记录中，期权成交与被指派后的股票交割分开记录。当卖出的 Put 或备兑 Call 被指派时，点击下方的',
    optionsDescHighlight: '记录指派',
    optionsDescSuffix: '即可自动生成按 IRS 规则调整过权利金的股票批次。',
    colFillDate: '成交日期',
    colContract: '合约代码 (OCC)',
    colSide: '方向',
    colContracts: '张数',
    colStrike: '行权价',
    colPremiumPerSh: '权利金/股',
    colExpiry: '到期日',
    colAction: '操作',
    sideShort: '卖方',
    sideLong: '买方',
    assignedDone: '已转指派 ✓',
    recordAssignment: '记录指派',
    recordExercise: '记录行权',
    emptyOptions: '暂未导入期权交易。您也可以在“交易与期权指派”标签页直接记录指派。',
    popularSplitsTitle: '一键添加热门股票拆股记录 (2020–2026)',
    popularSplitsDesc:
      '拆股会自动按比例调整拆股日期之前所有账户的买入批次股数和每股成本，同时保留原始买入日期。',
    customSplitTitle: '添加自定义拆股 / 合股记录',
    effectiveDateLabel: '生效日期',
    newSharesLabel: '拆分后股数（分子）',
    oldSharesLabel: '拆分前股数（分母）',
    applySplitBtn: '应用拆股',
    activeSplitsTitle: (count: number) => `已生效的拆股记录 (${count})`,
    emptySplits: '暂无拆股记录。点击上方预设或添加自定义拆股。',
    addAccountTitle: '添加 Webull 证券账户',
    accountNameLabel: '账户名称',
    accountNamePlaceholder: '例如 Webull 个人账户 #3',
    taxTypeLabel: '税务类型',
    taxTypeOptions: {
      taxable: '应税证券账户',
      ira: '传统 IRA',
      roth_ira: 'Roth IRA',
    },
    lotMethodLabel: '税务批次算法',
    lotMethodOptions: {
      FIFO: 'FIFO（先进先出，Webull 默认）',
      LIFO: 'LIFO（后进先出）',
      HIFO: 'HIFO（高成本优先）',
      MINTAX: 'MinTax（最低税负）',
    },
    addAccountBtn: '添加账户',
    txCountSuffix: (n: number) => `${n} 笔交易`,
    deleteAccountTitle: '删除账户',
  },
  realized: {
    title: '已实现盈亏',
    allYears: '全部年份',
    stNet: '短期净盈亏',
    ltNet: '长期净盈亏',
    estTax: '预估税额',
    washFlags: '洗售标记数',
    colSold: '卖出日期',
    colAcquired: '买入日期',
    colTicker: '代码',
    colEvent: '事件',
    colQty: '数量',
    colBasis: '总成本',
    colProceeds: '卖出所得',
    colGainLoss: '盈亏',
    colTerm: '持有期',
    colWash: '洗售',
    iraTrap: 'IRA 陷阱',
    empty: '当前筛选条件下暂无已实现交易。',
  },
};

const TRANSLATIONS: Record<Language, Translations> = { en, zh };

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(readInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Language = prev === 'en' ? 'zh' : 'en';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = TRANSLATIONS[lang].pageTitle;
  }, [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      toggleLang,
      t: TRANSLATIONS[lang],
    }),
    [lang, setLang, toggleLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useI18n must be used within LanguageProvider');
  }
  return ctx;
}
