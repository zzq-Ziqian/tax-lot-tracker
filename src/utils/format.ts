export function formatCurrency(value: number, showSign = false): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < -0.005) return `-${formatted}`;
  if (showSign && value > 0.005) return `+${formatted}`;
  return formatted;
}

export function formatShares(qty: number): string {
  if (Math.abs(qty - Math.round(qty)) < 1e-4) {
    return Math.round(qty).toLocaleString('en-US');
  }
  return qty.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function txTypeLabel(type: string): string {
  switch (type) {
    case 'BUY':
      return 'Buy';
    case 'SELL':
      return 'Sell';
    case 'PUT_ASSIGNED':
      return 'Put Assigned';
    case 'CALL_ASSIGNED':
      return 'Call Assigned';
    case 'CALL_EXERCISED':
      return 'Call Exercised';
    case 'PUT_EXERCISED':
      return 'Put Exercised';
    case 'TRANSFER_IN':
      return 'Transfer In';
    case 'OPTION_TRADE':
      return 'Option Trade';
    default:
      return type;
  }
}

export function accountTypeLabel(type: string): string {
  switch (type) {
    case 'taxable':
      return 'Taxable';
    case 'ira':
      return 'Traditional IRA';
    case 'roth_ira':
      return 'Roth IRA';
    default:
      return type;
  }
}
