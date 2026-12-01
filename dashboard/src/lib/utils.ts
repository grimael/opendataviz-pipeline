import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCompact(value: number | null | undefined, locale = "fr-FR") {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatMetric(
  value: number | null | undefined,
  format: string,
  unit = "",
  locale = "fr-FR"
) {
  if (value == null || !Number.isFinite(value)) return "—";
  const options: Intl.NumberFormatOptions = {};
  if (format === "percent") {
    options.maximumFractionDigits = 1;
    return `${new Intl.NumberFormat(locale, options).format(value)} %`;
  }
  if (format === "currency") {
    options.notation = Math.abs(value) >= 1_000_000 ? "compact" : "standard";
    options.maximumFractionDigits = Math.abs(value) >= 1_000_000 ? 1 : 0;
    return `${new Intl.NumberFormat(locale, options).format(value)} ${unit}`.trim();
  }
  if (format === "compact") {
    options.notation = "compact";
    options.maximumFractionDigits = 1;
    return new Intl.NumberFormat(locale, options).format(value);
  }
  if (format === "decimal") {
    options.maximumFractionDigits = 1;
    return `${new Intl.NumberFormat(locale, options).format(value)}${unit ? ` ${unit}` : ""}`;
  }
  options.maximumFractionDigits = Math.abs(value) >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat(locale, options).format(value)}${unit ? ` ${unit}` : ""}`;
}
