const FR = "fr-FR";
const EMPTY = "—";

const currencyFR = new Intl.NumberFormat(FR, {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

const largeFR = new Intl.NumberFormat(FR, {
  notation: "compact",
  maximumFractionDigits: 1,
});

const numberFR = new Intl.NumberFormat(FR, { maximumFractionDigits: 2 });

export function formatCurrency(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return EMPTY;
  return currencyFR.format(n);
}

export function formatLargeNum(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return EMPTY;
  if (Math.abs(n) < 1000) return numberFR.format(n);
  return largeFR.format(n);
}

const CURRENCY_INDICATORS = new Set([
  "gdp",
  "gdp_per_capita_ppp",
  "health_expenditure_capita",
  "goods_exports",
  "goods_imports",
  "comtrade_total_export",
  "comtrade_total_import",
  "comtrade_trade_balance",
]);
const LARGE_NUM_INDICATORS = new Set(["population", "air_passengers"]);

export function formatValue(v: number | null | undefined, shortName: string): string {
  if (v == null || Number.isNaN(v)) return "N/A";
  if (CURRENCY_INDICATORS.has(shortName)) return formatCurrency(v);
  if (LARGE_NUM_INDICATORS.has(shortName)) return formatLargeNum(v);
  if (Math.abs(v) >= 1000) return numberFR.format(v);
  // Keep one decimal for small values, but never lose a meaningful integer.
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
}

export function formatPercent(v: number | null | undefined, digits = 1): string {
  if (v == null || Number.isNaN(v)) return EMPTY;
  return `${v.toFixed(digits).replace(".", ",")} %`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return EMPTY;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  return new Intl.DateTimeFormat(FR, { dateStyle: "medium" }).format(date);
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | null)[][]): void {
  const escape = (v: string | number | null) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
