import indicators from "../../public/data/indicators.json";
import countries from "../../public/data/countries.json";
import { catalogueSources } from "./catalogue";

export const publishedIndicators = Object.values(indicators).flat();
export const publishedSources = catalogueSources(publishedIndicators);
export const countryCount = countries.length;
export const indicatorCount = publishedIndicators.length;

export function sourceCatalogueUrl(key: string): string {
  return `/marketplace/?tab=data&source=${encodeURIComponent(key)}#catalogue`;
}
