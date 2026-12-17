import crypto from 'node:crypto';

function dateStamp(d = new Date()): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function shortHex(bytes = 3): string {
  return crypto.randomBytes(bytes).toString('hex').toUpperCase();
}

export function generatePaymentRef(shortCode = 'CLB'): string {
  return `PAY-${shortCode.toUpperCase()}-${dateStamp()}-${shortHex(3)}`;
}

export function generateReceiptRef(shortCode = 'CLB'): string {
  return `RCP-${shortCode.toUpperCase()}-${dateStamp()}-${shortHex(3)}`;
}

export function generateOrderRef(shortCode = 'CLB'): string {
  return `ORD-${shortCode.toUpperCase()}-${dateStamp()}-${shortHex(3)}`;
}

export function generateDocketRef(shortCode = 'CLB'): string {
  return `DCK-${shortCode.toUpperCase()}-${dateStamp()}-${shortHex(3)}`;
}

export function generateBillRef(shortCode = 'CLB'): string {
  return `BIL-${shortCode.toUpperCase()}-${dateStamp()}-${shortHex(3)}`;
}

export function generateSaasInvoiceRef(): string {
  return `CPINV-${dateStamp()}-${shortHex(3)}`;
}

export function generateSaasPaymentRef(): string {
  return `CPAY-${dateStamp()}-${shortHex(3)}`;
}
