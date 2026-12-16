import type { CountryProfile, IndicatorMeta } from "./types";
import { poleMeta } from "./types";
import { indicatorSource, sourceLabel } from "./catalogue";
import { formatValue } from "./format";

/**
 * Short French labels used on KPI tiles, table rows and compact legends.
 * Full official names stay available in the indicator dropdown and series
 * headers; indicators absent from this table simply fall back to their name.
 */
export const INDICATOR_SHORT_LABELS: Record<string, string> = {
  // Economy
  gdp: "PIB",
  gdp_per_capita_ppp: "PIB/hab. PPA",
  gdp_growth: "Croissance PIB",
  population: "Population",
  inflation: "Inflation",
  unemployment: "Chômage",
  comtrade_total_export: "Exportations",
  comtrade_total_import: "Importations",
  comtrade_trade_balance: "Balance commerciale",
  exports_gdp: "Exportations / PIB",
  imports_gdp: "Importations / PIB",
  fdi_inflows: "IDE",
  external_debt: "Dette extérieure",
  government_debt: "Dette publique",
  gini_index: "Indice de Gini",
  capital_formation: "Formation de capital",
  gross_savings: "Épargne brute",
  exchange_rate: "Taux de change",
  imf_ngdpd: "PIB (FMI)",
  imf_ngdpdpc: "PIB/hab. (FMI)",
  imf_bca_ngdpd: "Solde courant",
  imf_ggxwdg_ngdp: "Dette publique (FMI)",
  imf_pcpipch: "Inflation (FMI)",
  imf_ngdp_rpch: "Croissance réelle (FMI)",
  imf_lur: "Chômage (FMI)",
  // Health
  life_expectancy: "Espérance de vie",
  under5_mortality: "Mortalité < 5 ans",
  infant_mortality: "Mortalité infantile",
  maternal_mortality: "Mortalité maternelle",
  health_expenditure_gdp: "Dépenses de santé",
  health_expenditure_capita: "Santé / habitant",
  physicians_density: "Médecins",
  hospital_beds: "Lits d'hôpital",
  immunization_dpt: "Vaccination DTP",
  immunization_measles: "Vaccination rougeole",
  fertility_rate: "Indice de fécondité",
  hiv_prevalence: "Prévalence VIH",
  tuberculosis_incidence: "Incidence tuberculose",
  child_stunting: "Retard de croissance",
  undernourishment: "Sous-alimentation",
  // Education
  literacy_rate: "Alphabétisation",
  youth_literacy_rate: "Alphabétisation jeunes",
  primary_enrollment: "Scolarisation primaire",
  primary_enrollment_net: "Primaire net",
  primary_completion: "Fin du primaire",
  lower_secondary_completion: "Fin du collège",
  secondary_enrollment: "Scolarisation secondaire",
  secondary_progression: "Passage au secondaire",
  tertiary_enrollment: "Enseignement supérieur",
  pupil_teacher_ratio: "Élèves/enseignant",
  education_expenditure_gdp: "Dépenses éducation",
  education_expenditure_per_student: "Dépense/élève",
  preprimary_enrollment: "Préscolaire",
  compulsory_education_years: "Scolarité obligatoire",
  gender_parity_index: "Parité des genres",
  // Infrastructure
  electricity_access: "Accès électricité",
  electricity_access_rural: "Électricité rurale",
  electricity_access_urban: "Électricité urbaine",
  electricity_consumption: "Conso. électrique",
  renewable_energy: "Renouvelables",
  internet_users: "Internautes",
  mobile_subscriptions: "Mobile",
  broadband_subscriptions: "Haut débit fixe",
  fixed_telephone: "Téléphonie fixe",
  paved_roads: "Routes bitumées",
  motor_vehicles: "Véhicules",
  air_passengers: "Passagers aériens",
  basic_water_access: "Eau potable",
  basic_sanitation_access: "Assainissement",
  safe_water_access: "Eau potable gérée",
  // Agriculture
  agri_land: "Terre agricole",
  food_production_index: "Production alimentaire",
  cereal_yield: "Rendement céréalier",
  fertilizer_consumption: "Engrais",
  irrigated_land: "Terres irriguées",
  agriculture_value_added: "Valeur ajoutée agricole",
  // Labour
  labor_force_participation: "Participation emploi",
  youth_unemployment: "Chômage des jeunes",
  employment_ratio: "Taux d'emploi",
  employment_agriculture: "Emploi agricole",
  employment_industry: "Emploi industrie",
  employment_services: "Emploi services",
  // Environment
  co2_emissions_pc: "CO₂ par habitant",
  co2_emissions_total: "CO₂ total",
  forest_area: "Couverture forestière",
  freshwater_withdrawals: "Prélèvements d'eau",
  pm25_exposure: "Pollution PM2.5",
  renewable_electricity: "Électricité renouvelable",
  // Governance
  cpia_public_sector: "CPIA institutions",
  cpia_property_rights: "CPIA droits de propriété",
  cpia_transparency: "CPIA transparence",
  cpia_budget: "CPIA gestion budgétaire",
  tax_revenue: "Recettes fiscales",
  new_business_density: "Création d'entreprises",
  // Demography
  population_growth: "Croissance démographique",
  urban_population: "Population urbaine",
  population_0_14: "Population 0-14 ans",
  population_65_plus: "Population 65+",
  age_dependency_ratio: "Ratio de dépendance",
  birth_rate: "Taux de natalité",
  // Trade
  trade_gdp: "Commerce / PIB",
  manufacturing_value_added: "Industrie manufacturière",
  industry_value_added: "Industrie / PIB",
  goods_exports: "Exportations de biens",
  goods_imports: "Importations de biens",
  services_value_added: "Services / PIB",
};

/**
 * The six indicators highlighted on each country's KPI strip, in order.
 * The first available ones are shown; if a country lacks some, the list is
 * completed with the pole's remaining indicators so the strip stays full.
 */
export const POLE_KEY_INDICATORS: Record<string, string[]> = {
  Economy: ["gdp", "gdp_growth", "gdp_per_capita_ppp", "inflation", "government_debt", "unemployment"],
  Health: ["life_expectancy", "under5_mortality", "maternal_mortality", "health_expenditure_gdp", "physicians_density", "immunization_dpt"],
  Education: ["literacy_rate", "primary_completion", "secondary_enrollment", "tertiary_enrollment", "pupil_teacher_ratio", "education_expenditure_gdp"],
  Infrastructure: ["electricity_access", "internet_users", "basic_water_access", "basic_sanitation_access", "mobile_subscriptions", "paved_roads"],
  Agriculture: ["agri_land", "agriculture_value_added", "cereal_yield", "food_production_index", "fertilizer_consumption", "irrigated_land"],
  Labour: ["employment_ratio", "labor_force_participation", "youth_unemployment", "employment_agriculture", "employment_industry", "employment_services"],
  Environment: ["forest_area", "co2_emissions_pc", "renewable_energy", "pm25_exposure", "freshwater_withdrawals", "renewable_electricity"],
  Governance: ["cpia_public_sector", "cpia_property_rights", "cpia_budget", "cpia_transparency", "tax_revenue", "new_business_density"],
  Demography: ["population", "population_growth", "urban_population", "birth_rate", "population_0_14", "population_65_plus"],
  Trade: ["trade_gdp", "goods_exports", "goods_imports", "manufacturing_value_added", "industry_value_added", "services_value_added"],
};

const INDICATOR_ICONS: Record<string, string> = {
  gdp: "ic-coin",
  gdp_growth: "ic-trend",
  gdp_per_capita_ppp: "ic-coin",
  inflation: "ic-trend",
  government_debt: "ic-grid",
  unemployment: "ic-users",
  life_expectancy: "ic-pulse",
  under5_mortality: "ic-pulse",
  infant_mortality: "ic-pulse",
  maternal_mortality: "ic-pulse",
  health_expenditure_gdp: "ic-grid",
  physicians_density: "ic-users",
  immunization_dpt: "ic-check",
  literacy_rate: "ic-cap",
  primary_completion: "ic-cap",
  secondary_enrollment: "ic-cap",
  tertiary_enrollment: "ic-cap",
  pupil_teacher_ratio: "ic-users",
  education_expenditure_gdp: "ic-coin",
  electricity_access: "ic-node",
  internet_users: "ic-node",
  basic_water_access: "ic-node",
  basic_sanitation_access: "ic-node",
  mobile_subscriptions: "ic-node",
  paved_roads: "ic-tower",
  agri_land: "ic-spark",
  agriculture_value_added: "ic-coin",
  cereal_yield: "ic-bars",
  food_production_index: "ic-trend",
  fertilizer_consumption: "ic-bars",
  irrigated_land: "ic-node",
  employment_ratio: "ic-users",
  labor_force_participation: "ic-users",
  youth_unemployment: "ic-users",
  employment_agriculture: "ic-spark",
  employment_industry: "ic-tower",
  employment_services: "ic-grid",
  forest_area: "ic-compass",
  co2_emissions_pc: "ic-pulse",
  renewable_energy: "ic-compass",
  pm25_exposure: "ic-pulse",
  freshwater_withdrawals: "ic-node",
  renewable_electricity: "ic-node",
  cpia_public_sector: "ic-grid",
  cpia_property_rights: "ic-grid",
  cpia_budget: "ic-grid",
  cpia_transparency: "ic-check",
  tax_revenue: "ic-coin",
  new_business_density: "ic-spark",
  population: "ic-users",
  population_growth: "ic-trend",
  urban_population: "ic-tower",
  birth_rate: "ic-users",
  population_0_14: "ic-users",
  population_65_plus: "ic-users",
  trade_gdp: "ic-trend",
  goods_exports: "ic-send",
  goods_imports: "ic-download",
  manufacturing_value_added: "ic-tower",
  industry_value_added: "ic-tower",
  services_value_added: "ic-grid",
};

export type Direction = 1 | -1;

/**
 * Indicators where a lower value is the favourable outcome. Used for
 * direction-aware ranks and percentiles so "1st / 54" always means best.
 */
const LOWER_IS_BETTER = new Set([
  "inflation",
  "imf_pcpipch",
  "unemployment",
  "imf_lur",
  "youth_unemployment",
  "infant_mortality",
  "under5_mortality",
  "maternal_mortality",
  "tuberculosis_incidence",
  "hiv_prevalence",
  "undernourishment",
  "child_stunting",
  "government_debt",
  "imf_ggxwdg_ngdp",
  "external_debt",
  "gini_index",
  "pupil_teacher_ratio",
  "co2_emissions_pc",
  "co2_emissions_total",
  "pm25_exposure",
  "freshwater_withdrawals",
]);

export function directionOf(shortName: string): Direction {
  return LOWER_IS_BETTER.has(shortName) ? -1 : 1;
}

const UNIT_FR: Record<string, string> = {
  years: "ans",
  "1-6": "/ 6",
  "per 1,000": "/ 1 000",
  "per 1,000 people": "/ 1 000 hab.",
  "per 100": "/ 100",
  "per 100 inhab": "/ 100 hab.",
  "per 100,000": "/ 100 000",
  "per 1,000 live births": "/ 1 000",
  "deaths per 1,000 live births": "décès / 1 000",
  "births/woman": "naissances/femme",
  "t CO2e": "t CO₂e",
  "Mt CO2e": "Mt CO₂e",
  deaths: "décès",
  people: "personnes",
  activities: "activités",
  "USD billions": "Md $US",
  USD: "$US",
  "US$": "$US",
  "Int'l $": "$US PPA",
  "µg/m³": "µg/m³",
  "kg/ha": "kg/ha",
  kWh: "kWh",
  "% GDP": "% du PIB",
  index: "",
  count: "",
  ratio: "",
  "LCU/US$": "",
};

/** French display unit; empty when the unit adds nothing to the label. */
export function displayUnit(unit?: string): string {
  const clean = (unit ?? "").trim();
  if (!clean) return "";
  return UNIT_FR[clean] ?? clean;
}

const UNIT_SKIP = new Set(["index", "count", "LCU/US$", "ratio"]);

/** Value already carries a currency symbol (e.g. "120,4 Md $US"). */
export function hasCurrencySymbol(formatted: string): boolean {
  return formatted.includes("$US") || formatted.includes("$");
}

/**
 * Value string for KPI tiles: formatted value plus the unit when it is short
 * enough to stay on one line. Long descriptive units remain in the source
 * line and full table rows.
 */
export function formatTileValue(
  value: number | null | undefined,
  shortName: string,
  unit?: string,
): string {
  const formatted = formatValue(value, shortName);
  const cleanUnit = (unit ?? "").trim();
  if (!cleanUnit || UNIT_SKIP.has(cleanUnit) || hasCurrencySymbol(formatted)) return formatted;
  const translated = displayUnit(cleanUnit);
  const compact =
    Boolean(translated) &&
    translated.length <= 14 &&
    !/\b(naissances|personnes|habitants|par|femme)\b/i.test(translated);
  return compact ? `${formatted} ${translated}` : formatted;
}

export function shortIndicatorLabel(shortName: string, fallback?: string): string {
  return INDICATOR_SHORT_LABELS[shortName] ?? fallback ?? shortName;
}

export function indicatorIcon(shortName: string, pole: string): string {
  return INDICATOR_ICONS[shortName] ?? poleMeta(pole).sidebarIcon ?? "ic-grid";
}

export interface PoleIndicator extends IndicatorMeta {
  labelShort: string;
  labelFull: string;
  sourceKey: string;
  sourceLabelText: string;
  direction: Direction;
  icon: string;
  latestValue: number | null;
  latestYear: number | null;
  isImputed: boolean;
  firstYear: number | null;
  points: number;
}

/** Preferred key indicators first, then the remaining ones in catalogue order. */
export function orderPoleItems<T extends { short_name: string }>(pole: string, items: T[]): T[] {
  const priority = POLE_KEY_INDICATORS[pole] ?? [];
  const byCode = new Map(items.map((item) => [item.short_name, item]));
  const ordered: T[] = [];
  for (const code of priority) {
    const item = byCode.get(code);
    if (item) {
      ordered.push(item);
      byCode.delete(code);
    }
  }
  for (const item of items) {
    if (byCode.has(item.short_name)) ordered.push(item);
  }
  return ordered;
}

/**
 * Builds, for one country, the indicators that actually carry data, grouped
 * by pole. Poles without any value for the country are omitted.
 */
export function buildPoleIndicators(
  profile: CountryProfile,
  indicatorsByPole: Record<string, IndicatorMeta[]>,
): Record<string, PoleIndicator[]> {
  const result: Record<string, PoleIndicator[]> = {};
  for (const [pole, metas] of Object.entries(indicatorsByPole)) {
    const items: PoleIndicator[] = [];
    for (const meta of metas) {
      const withValues = profile.trends[meta.short_name]?.filter(
        (point): point is { year: number; value: number; is_imputed: boolean } => point.value != null,
      ) ?? [];
      if (!withValues.length) continue;
      // Headline values use the latest *observed* point; estimated/imputed
      // cells are only used when the country has no real observation at all,
      // and are then flagged. This keeps KPI tiles and cross-sections anchored
      // on reported data while the trend chart still shows estimates.
      const observed = withValues.filter((point) => !point.is_imputed);
      const last = observed[observed.length - 1] ?? withValues[withValues.length - 1];
      const first = observed[0] ?? withValues[0];
      const sourceKey = indicatorSource(meta);
      items.push({
        ...meta,
        labelShort: shortIndicatorLabel(meta.short_name, meta.label_fr ?? meta.name),
        labelFull: meta.label_fr ?? meta.name,
        sourceKey,
        sourceLabelText: sourceLabel(sourceKey),
        direction: directionOf(meta.short_name),
        icon: indicatorIcon(meta.short_name, pole),
        latestValue: last.value,
        latestYear: last.year,
        isImputed: Boolean(last.is_imputed),
        firstYear: first.year,
        points: withValues.length,
      });
    }
    if (items.length) result[pole] = orderPoleItems(pole, items);
  }
  return result;
}

export function keyIndicators<T>(items: T[], count = 6): T[] {
  return items.slice(0, count);
}

export interface LatestCountryValue {
  iso3: string;
  name: string;
  region: string;
  value: number;
  year: number;
  isImputed: boolean;
}

/**
 * Latest observed value per country for one indicator. Imputed cells are not
 * included: a cross-section must not mix model estimates with reported data.
 * Countries without any observation are simply absent (sample size reported).
 */
export function latestCountryValues(
  profiles: Record<string, CountryProfile>,
  shortName: string,
): LatestCountryValue[] {
  const values: LatestCountryValue[] = [];
  for (const [iso3, profile] of Object.entries(profiles)) {
    const trend = profile.trends[shortName];
    if (!trend) continue;
    for (let index = trend.length - 1; index >= 0; index -= 1) {
      const point = trend[index];
      if (point.value != null && !point.is_imputed) {
        values.push({
          iso3,
          name: profile.name,
          region: profile.region,
          value: point.value,
          year: point.year,
          isImputed: false,
        });
        break;
      }
    }
  }
  return values;
}

export function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  const next = sorted[base + 1];
  if (next == null) return sorted[base];
  return sorted[base] + rest * (next - sorted[base]);
}

export interface DistributionStats {
  n: number;
  mean: number | null;
  median: number | null;
  q1: number | null;
  q3: number | null;
  min: number | null;
  max: number | null;
}

export function distributionStats(values: number[]): DistributionStats {
  if (!values.length) {
    return { n: 0, mean: null, median: null, q1: null, q3: null, min: null, max: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    median: quantile(sorted, 0.5),
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

export interface RankSummary {
  continent: number | null;
  continentSize: number;
  continentTied: boolean;
  region: number | null;
  regionSize: number;
  regionTied: boolean;
  /** 0-100, higher is more favourable (direction-aware). */
  percentile: number | null;
}

/**
 * Direction-aware rank with tied values sharing the same rank (competition
 * ranking) so a country is never arbitrarily placed above an equal peer.
 */
export function rankSummary(
  values: LatestCountryValue[],
  iso3: string,
  direction: Direction,
  region: string,
  ownFallback?: { value: number } | null,
): RankSummary {
  const observedOwn = values.find((entry) => entry.iso3 === iso3);
  const ownValue = observedOwn?.value ?? ownFallback?.value;
  const regionValues = values.filter((entry) => entry.region === region);
  if (ownValue == null) {
    return {
      continent: null,
      continentSize: values.length,
      continentTied: false,
      region: null,
      regionSize: regionValues.length,
      regionTied: false,
      percentile: null,
    };
  }
  const isBetter = (value: number) => (direction === 1 ? value > ownValue : value < ownValue);
  const peers = values.filter((entry) => entry.iso3 !== iso3);
  const continent = 1 + peers.filter((entry) => isBetter(entry.value)).length;
  const regionPeers = regionValues.filter((entry) => entry.iso3 !== iso3);
  const regionRank = regionValues.length
    ? 1 + regionPeers.filter((entry) => isBetter(entry.value)).length
    : null;
  const below = peers.filter((entry) => entry.value < ownValue).length;
  const equal = peers.filter((entry) => entry.value === ownValue).length;
  // Rank size is always the number of *observed* countries; an estimated own
  // value (no observation) is positioned against them without inflating n.
  const raw = (100 * (below + 0.5 * equal)) / Math.max(1, values.length - (observedOwn ? 1 : 0));
  return {
    continent,
    continentSize: values.length,
    continentTied: equal > 0,
    region: regionRank,
    regionSize: regionValues.length,
    regionTied: regionPeers.some((entry) => entry.value === ownValue),
    percentile: direction === 1 ? raw : 100 - raw,
  };
}
