import { describe, expect, it } from 'vitest';
import {
  computePortfolio,
  daysUntilLongTermAt,
  getLongTermDate,
  isLongTermAt,
  simulateMultiAccountSale,
} from '../taxEngine';
import type { LedgerData } from '../../types/ledger';

function baseLedger(overrides: Partial<LedgerData> = {}): LedgerData {
  return {
    version: 1,
    accounts: [
      {
        id: 'acc1',
        name: 'Webull Cash #1',
        broker: 'Webull',
        accountType: 'taxable',
        lotMethod: 'FIFO',
      },
      {
        id: 'acc2',
        name: 'Webull Margin #2',
        broker: 'Webull',
        accountType: 'taxable',
        lotMethod: 'FIFO',
      },
      {
        id: 'acc_ira',
        name: 'Webull IRA',
        broker: 'Webull',
        accountType: 'ira',
        lotMethod: 'FIFO',
      },
    ],
    transactions: [],
    splits: [],
    priceOverrides: {},
    taxRates: {
      shortTermRate: 0.35,
      longTermRate: 0.15,
    },
    ...overrides,
  };
}

describe('IRS Holding Period Rules (> 1 year)', () => {
  it('requires strictly more than 1 calendar year (acquired + 1 yr + 1 day)', () => {
    expect(getLongTermDate('2025-01-15')).toBe('2026-01-16');
    expect(isLongTermAt('2025-01-15', '2026-01-15')).toBe(false); // Exact 1-year anniversary is STILL short-term
    expect(isLongTermAt('2025-01-15', '2026-01-16')).toBe(true);
    expect(daysUntilLongTermAt('2025-01-15', '2026-01-10')).toBe(6);
    expect(daysUntilLongTermAt('2025-01-15', '2026-01-16')).toBe(0);
  });

  it('handles leap day acquisition (Feb 29 -> Mar 1 next year)', () => {
    expect(getLongTermDate('2024-02-29')).toBe('2025-03-01');
    expect(isLongTermAt('2024-02-29', '2025-02-28')).toBe(false);
    expect(isLongTermAt('2024-02-29', '2025-03-01')).toBe(true);
  });
});

describe('FIFO + Chronological Stock Splits', () => {
  it('processes pre-split sells at pre-split qty/price, then scales surviving open lots while preserving acquisition date', () => {
    const ledger = baseLedger({
      splits: [
        {
          id: 'sp1',
          symbol: 'NVDA',
          date: '2024-06-10',
          numerator: 10,
          denominator: 1,
        },
      ],
      transactions: [
        {
          id: 't1',
          accountId: 'acc1',
          date: '2023-03-14',
          symbol: 'NVDA',
          type: 'BUY',
          quantity: 20,
          price: 250,
          fees: 0,
        },
        {
          id: 't2',
          accountId: 'acc1',
          date: '2024-02-20',
          symbol: 'NVDA',
          type: 'SELL',
          quantity: 5,
          price: 700,
          fees: 0,
        },
        {
          id: 't3',
          accountId: 'acc1',
          date: '2024-08-01',
          symbol: 'NVDA',
          type: 'BUY',
          quantity: 40,
          price: 110,
          fees: 0,
        },
      ],
      priceOverrides: { NVDA: 140 },
    });

    const snap = computePortfolio(ledger, '2025-01-15');

    // Pre-split sale should be 5 shares @ $700 vs $250 basis = $2,250 SHORT-TERM gain (held 343 days)
    expect(snap.realized).toHaveLength(1);
    expect(snap.realized[0].quantity).toBe(5);
    expect(snap.realized[0].gainLoss).toBeCloseTo(2250, 2);
    expect(snap.realized[0].term).toBe('SHORT');

    // Surviving 15 pre-split shares became 150 shares @ $25/sh, STILL acquired 2023-03-14 (LONG-TERM!)
    expect(snap.openLots).toHaveLength(2);
    const oldLot = snap.openLots.find((l) => l.transactionId === 't1')!;
    expect(oldLot.remainingQuantity).toBeCloseTo(150, 6);
    expect(oldLot.costBasisPerShare).toBeCloseTo(25, 6);
    expect(oldLot.acquiredDate).toBe('2023-03-14');
    expect(oldLot.term).toBe('LONG');
    expect(oldLot.splitMultiplier).toBe(10);

    // Post-split buy is untouched by earlier split
    const newLot = snap.openLots.find((l) => l.transactionId === 't3')!;
    expect(newLot.remainingQuantity).toBe(40);
    expect(newLot.costBasisPerShare).toBe(110);
    expect(newLot.term).toBe('SHORT');
  });

  it('handles reverse splits accurately', () => {
    const ledger = baseLedger({
      splits: [
        {
          id: 'rev1',
          symbol: 'XYZ',
          date: '2025-05-01',
          numerator: 1,
          denominator: 10,
        },
      ],
      transactions: [
        {
          id: 'b1',
          accountId: 'acc1',
          date: '2024-01-10',
          symbol: 'XYZ',
          type: 'BUY',
          quantity: 1000,
          price: 2,
          fees: 0,
        },
      ],
    });
    const snap = computePortfolio(ledger, '2025-06-01');
    expect(snap.openLots[0].remainingQuantity).toBeCloseTo(100, 6);
    expect(snap.openLots[0].costBasisPerShare).toBeCloseTo(20, 6);
    expect(snap.openLots[0].totalCostBasis).toBeCloseTo(2000, 2);
  });
});

describe('Options Assignments & Exercises (IRS Pub 550)', () => {
  it('Short Put Assigned creates stock lot with basis = Strike - Premium and acquisition date = assignment date', () => {
    const ledger = baseLedger({
      transactions: [
        {
          id: 'p1',
          accountId: 'acc1',
          date: '2025-03-21',
          symbol: 'AAPL',
          type: 'PUT_ASSIGNED',
          quantity: 100,
          price: 200, // Strike
          optionPremium: 4.5, // $4.50/sh received
          fees: 0,
        },
      ],
    });

    const snap = computePortfolio(ledger, '2026-03-21');
    expect(snap.openLots).toHaveLength(1);
    expect(snap.openLots[0].costBasisPerShare).toBeCloseTo(195.5, 4);
    expect(snap.openLots[0].acquiredDate).toBe('2025-03-21');
    expect(snap.openLots[0].term).toBe('SHORT'); // 1-year anniversary is still SHORT

    const nextDaySnap = computePortfolio(ledger, '2026-03-22');
    expect(nextDaySnap.openLots[0].term).toBe('LONG');
  });

  it('Covered Call Assigned (CALL_ASSIGNED) uses FIFO lots with proceeds = Strike + Premium and inherits lot holding term', () => {
    const ledger = baseLedger({
      transactions: [
        {
          id: 'b1',
          accountId: 'acc1',
          date: '2024-01-10',
          symbol: 'AAPL',
          type: 'BUY',
          quantity: 100,
          price: 185,
          fees: 0,
        },
        {
          id: 'c1',
          accountId: 'acc1',
          date: '2025-02-21',
          symbol: 'AAPL',
          type: 'CALL_ASSIGNED',
          quantity: 100,
          price: 210, // Strike
          optionPremium: 3.5, // Received $3.50/sh
          fees: 0,
        },
      ],
    });

    const snap = computePortfolio(ledger, '2025-03-01');
    expect(snap.openLots).toHaveLength(0);
    expect(snap.realized).toHaveLength(1);
    expect(snap.realized[0].proceedsPerShare).toBeCloseTo(213.5, 4);
    expect(snap.realized[0].gainLoss).toBeCloseTo(2850, 2); // (213.5 - 185) * 100
    expect(snap.realized[0].term).toBe('LONG');
  });

  it('Long Call Exercised adds premium to basis; Long Put Exercised subtracts premium from proceeds', () => {
    const ledger = baseLedger({
      transactions: [
        {
          id: 'lc1',
          accountId: 'acc1',
          date: '2024-01-10',
          symbol: 'MSFT',
          type: 'CALL_EXERCISED',
          quantity: 100,
          price: 380,
          optionPremium: 12,
          fees: 0,
        },
        {
          id: 'lp1',
          accountId: 'acc1',
          date: '2025-02-01',
          symbol: 'MSFT',
          type: 'PUT_EXERCISED',
          quantity: 100,
          price: 430,
          optionPremium: 5,
          fees: 0,
        },
      ],
    });

    const snap = computePortfolio(ledger, '2025-03-01');
    expect(snap.realized[0].costBasisPerShare).toBeCloseTo(392, 4);
    expect(snap.realized[0].proceedsPerShare).toBeCloseTo(425, 4);
    expect(snap.realized[0].gainLoss).toBeCloseTo(3300, 2);
    expect(snap.realized[0].term).toBe('LONG');
  });
});

describe('Multi-Account Sell Simulator & Cross-Account Wash Sales', () => {
  it('picks the lower-tax account (LT vs ST) and computes optimal multi-account split + Wait & Save', () => {
    const ledger = baseLedger({
      transactions: [
        // Account 1: 60 LT shares @ $100, plus 40 ST shares turning LT in 15 days @ $110
        {
          id: 'a1_lt',
          accountId: 'acc1',
          date: '2024-01-10',
          symbol: 'NVDA',
          type: 'BUY',
          quantity: 60,
          price: 100,
          fees: 0,
        },
        {
          id: 'a1_st',
          accountId: 'acc1',
          date: '2025-12-18', // LT date = 2026-12-19 (16 days from 2026-12-03)
          symbol: 'NVDA',
          type: 'BUY',
          quantity: 40,
          price: 110,
          fees: 0,
        },
        // Account 2: 100 ST shares @ $100
        {
          id: 'a2_st',
          accountId: 'acc2',
          date: '2026-08-01',
          symbol: 'NVDA',
          type: 'BUY',
          quantity: 100,
          price: 100,
          fees: 0,
        },
      ],
    });

    const snap = computePortfolio(ledger, '2026-12-03');
    const plan = simulateMultiAccountSale(ledger, snap.openLots, {
      symbol: 'NVDA',
      requestedShares: 80,
      sellPrice: 150,
      sellDate: '2026-12-03',
    });

    // Account 1 sells 60 LT ($3000 gain @ 15% = $450) + 20 ST ($800 gain @ 35% = $280) = $730 tax
    // Account 2 sells 80 ST ($4000 gain @ 35% = $1400 tax)
    expect(plan.bestSingleAccountId).toBe('acc1');
    const acc1Sim = plan.perAccount.find((a) => a.accountId === 'acc1')!;
    const acc2Sim = plan.perAccount.find((a) => a.accountId === 'acc2')!;
    expect(acc1Sim.estimatedTax).toBeCloseTo(730, 2);
    expect(acc2Sim.estimatedTax).toBeCloseTo(1400, 2);

    // Wait & Save on Account 1: waiting 16 days until 2026-12-19 converts those 20 ST shares to LT, saving $800 * (0.35 - 0.15) = $160
    expect(acc1Sim.waitAndSave).toBeDefined();
    expect(acc1Sim.waitAndSave!.targetDate).toBe('2026-12-19');
    expect(acc1Sim.waitAndSave!.daysToWait).toBe(16);
    expect(acc1Sim.waitAndSave!.estimatedTaxSaved).toBeCloseTo(160, 2);
  });

  it('detects cross-account 30-day wash sales including IRA traps', () => {
    const ledger = baseLedger({
      transactions: [
        {
          id: 'loss_lot',
          accountId: 'acc1',
          date: '2025-01-10',
          symbol: 'TSLA',
          type: 'BUY',
          quantity: 50,
          price: 360,
          fees: 0,
        },
        {
          id: 'ira_buy',
          accountId: 'acc_ira',
          date: '2026-11-20', // 13 days before 2026-12-03!
          symbol: 'TSLA',
          type: 'BUY',
          quantity: 10,
          price: 300,
          fees: 0,
        },
      ],
    });

    const snap = computePortfolio(ledger, '2026-12-03');
    const plan = simulateMultiAccountSale(ledger, snap.openLots, {
      symbol: 'TSLA',
      requestedShares: 50,
      sellPrice: 310, // Selling at a loss!
      sellDate: '2026-12-03',
    });

    const acc1Sim = plan.perAccount.find((a) => a.accountId === 'acc1')!;
    expect(acc1Sim.washSaleWarnings).toHaveLength(1);
    expect(acc1Sim.washSaleWarnings[0].purchaseAccountId).toBe('acc_ira');
    expect(acc1Sim.washSaleWarnings[0].isIraTrap).toBe(true);
    expect(acc1Sim.washSaleWarnings[0].daysApart).toBe(-13);
  });
});
