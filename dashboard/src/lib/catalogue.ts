import type { IndicatorMeta } from "./types";

const sourceNames: Record<string, string> = {
  worldbank: "World Bank WDI",
  imf: "IMF WEO",
  unicef: "UNICEF",
  ilostat: "ILOSTAT",
  faostat: "FAOSTAT",
  who: "OMS",
  itu: "UIT",
  unesco: "UNESCO",
  comtrade: "UN Comtrade",
  afdb: "Banque africaine de développement",
};

export const configuredSources = Object.entries(sourceNames).map(([key, name]) => ({ key, name }));

export function indicatorSource(indicator: IndicatorMeta): string {
  return indicator.source ?? "worldbank";
}

export function catalogueSources(indicators: IndicatorMeta[]) {
  return [...new Set(indicators.map(indicatorSource))].map((key) => ({
    key,
    name: sourceNames[key] ?? key,
  }));
}
