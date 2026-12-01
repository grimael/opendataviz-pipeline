/**
 * Generates a small countries index used by the global search and by
 * build-time components. The full country_profiles.json (5.5 MB) must never
 * be fetched just to search a country name.
 *
 * Run automatically via `predev` / `prebuild`.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const profilesPath = join(root, "public", "data", "country_profiles.json");
const outPath = join(root, "public", "data", "countries.json");

const profiles = JSON.parse(readFileSync(profilesPath, "utf-8"));

const countries = Object.entries(profiles)
  .map(([iso3, profile]) => ({
    iso3,
    iso2: profile.iso2 ?? "",
    name: profile.name,
    region: profile.region ?? "",
    income_level: profile.income_level ?? "",
    lat: profile.lat ?? null,
    lng: profile.lng ?? null,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "fr"));

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(countries), "utf-8");

console.log(`[countries-index] ${countries.length} pays → ${outPath}`);
