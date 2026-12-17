import * as XLSX from 'xlsx';

export const MEMBER_IMPORT_HEADERS = [
  'member_id',
  'first_name',
  'last_name',
  'category_code',
  'email',
  'phone',
  'standing',
  'date_joined',
  'plan_code',
  'subscription_start',
  'subscription_expiry',
  'credential_uid',
] as const;

export function buildMemberTemplateCsv(): string {
  const sample1 = [
    'IGC-00201',
    'Babatunde',
    'Fashola',
    'FULL',
    'babatunde.fashola@example.ng',
    '+2348031234567',
    'ACTIVE',
    '2026-01-15',
    'ANNUAL-FULL',
    '2026-01-15',
    '2027-01-14',
    'RFID-20101',
  ];
  const sample2 = [
    'IGC-00202',
    'Folake',
    'Adeyemi',
    'LADIES',
    'folake.adeyemi@example.ng',
    '+2348098765432',
    'ACTIVE',
    '2026-03-01',
    'ANNUAL-LADIES',
    '2026-03-01',
    '2027-02-28',
    'RFID-20102',
  ];
  return [MEMBER_IMPORT_HEADERS.join(','), sample1.join(','), sample2.join(',')].join('\n');
}

export function buildMemberTemplateXlsx(): Buffer {
  const rows = [
    [...MEMBER_IMPORT_HEADERS],
    [
      'IGC-00201',
      'Babatunde',
      'Fashola',
      'FULL',
      'babatunde.fashola@example.ng',
      '+2348031234567',
      'ACTIVE',
      '2026-01-15',
      'ANNUAL-FULL',
      '2026-01-15',
      '2027-01-14',
      'RFID-20101',
    ],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Members');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function parseSpreadsheetBuffer(
  buffer: Buffer,
  filename: string
): { format: 'CSV' | 'XLSX'; rows: Array<Record<string, string>> } {
  const ext = filename.toLowerCase().endsWith('.csv') ? 'CSV' : 'XLSX';
  const wb = XLSX.read(buffer, { type: 'buffer', raw: false });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return { format: ext, rows: [] };
  }
  const sheet = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
  const normalized = rawRows.map((row) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      const cleanKey = k.trim().toLowerCase().replace(/\s+/g, '_');
      out[cleanKey] = String(v ?? '').trim();
    }
    return out;
  });
  return { format: ext, rows: normalized };
}

export function exportRowsToCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const ws = XLSX.utils.json_to_sheet(rows);
  return XLSX.utils.sheet_to_csv(ws);
}

export function exportRowsToXlsx(rows: Array<Record<string, unknown>>, sheetName = 'Report'): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ message: 'No records' }]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
