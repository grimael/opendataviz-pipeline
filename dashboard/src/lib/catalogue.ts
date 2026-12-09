import type { IndicatorMeta } from "./types";

const sourceNames: Record<string, string> = {
  worldbank: "Banque mondiale · WDI",
  imf: "FMI · WEO",
  unicef: "UNICEF",
  ilostat: "BIT · ILOSTAT",
  faostat: "FAOSTAT",
  who: "OMS",
  itu: "UIT",
  unesco: "UNESCO",
  comtrade: "UN Comtrade",
  afdb: "BAD",
};

export const configuredSources = Object.entries(sourceNames).map(([key, name]) => ({ key, name }));

export function indicatorSource(indicator: IndicatorMeta): string {
  return indicator.source ?? "worldbank";
}

export function sourceLabel(key: string): string {
  return sourceNames[key] ?? key;
}

export function catalogueSources(indicators: IndicatorMeta[]) {
  return [...new Set(indicators.map(indicatorSource))].map((key) => ({
    key,
    name: sourceNames[key] ?? key,
  }));
}
