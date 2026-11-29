import indicators from "../../public/data/indicators.json";
import profiles from "../../public/data/country_profiles.json";
import { catalogueSources } from "./catalogue";

export const publishedIndicators = Object.values(indicators).flat();
export const publishedSources = catalogueSources(publishedIndicators);
export const countryCount = Object.keys(profiles).length;
export const indicatorCount = publishedIndicators.length;

export function sourceCatalogueUrl(key: string): string {
  return `/data/?source=${encodeURIComponent(key)}#catalogue`;
}
