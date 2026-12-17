const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: '₦',
  USD: '$',
  GBP: '£',
  EUR: '€',
};

export function assertSafeMinorAmount(minor: number, label = 'amount'): number {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new Error(`Invalid non-negative integer minor ${label}: ${minor}`);
  }
  return minor;
}

export function majorToMinor(major: number | string): number {
  const num = typeof major === 'string' ? Number(major.replace(/,/g, '').trim()) : major;
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid monetary amount: ${major}`);
  }
  return Math.round(num * 100);
}

export function minorToMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

export function formatMoney(minor: number, currency = 'NGN'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const sign = minor < 0 ? '-' : '';
  const absMajor = Math.abs(minor) / 100;
  const formatted = absMajor.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${symbol}${formatted}`;
}
