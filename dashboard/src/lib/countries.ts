import countries from "../../public/data/countries.json";

export interface CountryIndexEntry {
  iso3: string;
  iso2: string;
  name: string;
  region: string;
  income_level: string;
  lat: number | null;
  lng: number | null;
}

export const COUNTRY_INDEX = countries as CountryIndexEntry[];

/** Accent/case/diacritic insensitive normalisation shared by search UIs. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchCountries(query: string, limit = 6): CountryIndexEntry[] {
  const q = normalizeSearch(query);
  if (!q) return [];

  const scored = COUNTRY_INDEX.map((country) => {
    const name = normalizeSearch(country.name);
    const iso = country.iso3.toLowerCase();
    const iso2 = country.iso2.toLowerCase();
    let score = 0;
    if (iso === q || iso2 === q) score = 100;
    else if (name === q) score = 90;
    else if (name.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 60;
    else if (normTokens(name).some((token) => token.startsWith(q))) score = 50;
    else if (country.region && normalizeSearch(country.region).includes(q)) score = 20;
    return { country, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.country.name.localeCompare(b.country.name, "fr"));

  return scored.slice(0, limit).map((entry) => entry.country);
}

function normTokens(value: string): string[] {
  return value.split(" ").filter(Boolean);
}
