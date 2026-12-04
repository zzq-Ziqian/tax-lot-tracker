import { describe, expect, it } from 'vitest';
import {
  parseOccOptionSymbol,
  parseWebullCsvFiles,
  parseWebullDate,
} from '../webullCsvParser';

describe('Webull CSV Parser', () => {
  it('parses OCC option symbols accurately', () => {
    expect(parseOccOptionSymbol('AAPL250321P00180000')).toEqual({
      occSymbol: 'AAPL250321P00180000',
      underlying: 'AAPL',
      expiry: '2025-03-21',
      right: 'PUT',
      strike: 180,
    });

    expect(parseOccOptionSymbol('NVDA  240621C00125500')).toEqual({
      occSymbol: 'NVDA240621C00125500',
      underlying: 'NVDA',
      expiry: '2024-06-21',
      right: 'CALL',
      strike: 125.5,
    });

    expect(parseOccOptionSymbol('NVDA')).toBeNull();
  });

  it('parses standard Webull timestamps with EST/EDT suffixes', () => {
    expect(parseWebullDate('06/10/2024 09:35:12 EDT')).toEqual({
      date: '2024-06-10',
      timestamp: '2024-06-10T09:35:12',
    });
    expect(parseWebullDate('2025-01-15 15:59:00')).toEqual({
      date: '2025-01-15',
      timestamp: '2025-01-15T15:59:00',
    });
  });

  it('filters Filled rows, separates stock vs option fills, and deduplicates overlapping multi-file exports', () => {
    const csvQ1 = `Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time,Order ID
NVIDIA Corp,NVDA,Buy,Filled,10,10,@850.00,849.50,DAY,03/10/2024 09:31:00 EDT,03/10/2024 09:31:05 EDT,ORD1001
NVIDIA Corp,NVDA,Buy,Cancelled,0,10,@800.00,,DAY,03/11/2024 10:00:00 EDT,,ORD1002
Apple Put,AAPL240419P00170000,Sell,Filled,1,1,@2.40,2.45,DAY,03/15/2024 11:00:00 EDT,03/15/2024 11:00:02 EDT,ORD1003`;

    // Overlapping export containing ORD1001 again + a new sell order
    const csvQ2 = `Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time,Order ID
NVIDIA Corp,NVDA,Buy,Filled,10,10,@850.00,849.50,DAY,03/10/2024 09:31:00 EDT,03/10/2024 09:31:05 EDT,ORD1001
NVIDIA Corp,NVDA,Sell,Filled,4,4,@920.00,921.25,DAY,05/02/2024 14:15:00 EDT,05/02/2024 14:15:01 EDT,ORD1004`;

    const result = parseWebullCsvFiles(
      [
        { name: 'webull-q1.csv', text: csvQ1 },
        { name: 'webull-q2.csv', text: csvQ2 },
      ],
      'acc1',
      [],
    );

    expect(result.skippedNonFilled).toBe(1);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.stockTransactions).toHaveLength(2);
    expect(result.optionTransactions).toHaveLength(1);

    expect(result.stockTransactions[0].symbol).toBe('NVDA');
    expect(result.stockTransactions[0].type).toBe('BUY');
    expect(result.stockTransactions[0].price).toBe(849.5);
    expect(result.stockTransactions[1].type).toBe('SELL');
    expect(result.stockTransactions[1].quantity).toBe(4);

    expect(result.optionTransactions[0].symbol).toBe('AAPL');
    expect(result.optionTransactions[0].optionSide).toBe('SELL');
    expect(result.optionTransactions[0].optionDetails?.strike).toBe(170);
  });
});
