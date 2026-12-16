import indicators from "../../public/data/indicators.json";
import countries from "../../public/data/countries.json";
import { catalogueSources } from "./catalogue";
import { poleMeta } from "./types";

export const publishedIndicators = Object.values(indicators).flat();
export const publishedSources = catalogueSources(publishedIndicators);
export const countryCount = countries.length;
export const indicatorCount = publishedIndicators.length;
export const poleNames = Object.keys(indicators).filter((pole) => (indicators as Record<string, unknown[]>)[pole]?.length);
export const poleLabels = poleNames.map((pole) => poleMeta(pole).label);
export const poleCount = poleNames.length;

export function sourceCatalogueUrl(key: string): string {
  return `/marketplace/?tab=data&source=${encodeURIComponent(key)}#catalogue`;
}
