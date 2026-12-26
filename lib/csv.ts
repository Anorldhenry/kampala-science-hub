const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV injection) and applies
 * RFC 4180 quoting so exported accounting sheets remain safe in Excel/Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface TransactionCsvRow {
  created_at: string;
  tx_ref: string;
  flw_tx_id: string | null;
  student_name: string;
  student_email: string;
  phone_number: string;
  network: string;
  holiday_period_name: string;
  subjects_label: string;
  amount_ugx: number;
  status: string;
}

export function buildTransactionsCsv(rows: readonly TransactionCsvRow[]): string {
  const headers = [
    "Date (UTC)",
    "Reference",
    "Flutterwave ID",
    "Student Name",
    "Student Email",
    "Phone Number",
    "Network",
    "Holiday Term",
    "Subjects",
    "Amount (UGX)",
    "Status",
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.created_at,
        row.tx_ref,
        row.flw_tx_id ?? "",
        row.student_name,
        row.student_email,
        row.phone_number,
        row.network,
        row.holiday_period_name,
        row.subjects_label,
        row.amount_ugx,
        row.status,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}
