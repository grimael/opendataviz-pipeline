import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd());
const profiles = JSON.parse(readFileSync(resolve(root, "public/data/country_profiles.json"), "utf8"));
const indicatorsByPole = JSON.parse(readFileSync(resolve(root, "public/data/indicators.json"), "utf8"));

/** French labels for ISO3 codes. */
const NAMES_FR = {
  DZA: "Algérie", AGO: "Angola", BEN: "Bénin", BWA: "Botswana", BFA: "Burkina Faso",
  BDI: "Burundi", CPV: "Cap-Vert", CMR: "Cameroun", CAF: "République centrafricaine",
  TCD: "Tchad", COM: "Comores", COG: "Congo", COD: "République démocratique du Congo",
  CIV: "Côte d’Ivoire", DJI: "Djibouti", EGY: "Égypte", GNQ: "Guinée équatoriale",
  ERI: "Érythrée", SWZ: "Eswatini", ETH: "Éthiopie", GAB: "Gabon", GMB: "Gambie",
  GHA: "Ghana", GIN: "Guinée", GNB: "Guinée-Bissau", KEN: "Kenya", LSO: "Lesotho",
  LBR: "Liberia", LBY: "Libye", MDG: "Madagascar", MWI: "Malawi", MLI: "Mali",
  MRT: "Mauritanie", MUS: "Maurice", MAR: "Maroc", MOZ: "Mozambique", NAM: "Namibie",
  NER: "Niger", NGA: "Nigeria", RWA: "Rwanda", STP: "Sao Tomé-et-Principe",
  SEN: "Sénégal", SYC: "Seychelles", SLE: "Sierra Leone", SOM: "Somalie",
  ZAF: "Afrique du Sud", SSD: "Soudan du Sud", SDN: "Soudan", TZA: "Tanzanie",
  TGO: "Togo", TUN: "Tunisie", UGA: "Ouganda", ZMB: "Zambie", ZWE: "Zimbabwe",
};

const REGIONS_FR = {
  "North Africa": "Afrique du Nord",
  "West Africa": "Afrique de l’Ouest",
  "Central Africa": "Afrique centrale",
  "East Africa": "Afrique de l’Est",
  "Southern Africa": "Afrique australe",
};

const POLE_LABELS_FR = {
  Economy: "Économie",
  Health: "Santé",
  Education: "Éducation",
  Infrastructure: "Infrastructures",
  Agriculture: "Agriculture",
  Labour: "Travail & emploi",
  Environment: "Environnement",
  Governance: "Gouvernance",
  Demography: "Démographie",
  Trade: "Commerce & industrie",
};

/**
 * Short labels for the indicators that are most useful on a continental map.
 * Any new indicator from a future source still appears in the catalogue below;
 * it simply falls back to its full name until a short label is added here.
 */
const SHORT_LABELS = {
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
  life_expectancy: "Espérance de vie",
  under5_mortality: "Mortalité < 5 ans",
  maternal_mortality: "Mortalité maternelle",
  health_expenditure_gdp: "Dépenses de santé",
  electricity_access: "Accès électricité",
  electricity_consumption: "Conso. électrique",
  renewable_energy: "Renouvelables",
  internet_users: "Internautes",
  mobile_subscriptions: "Mobile",
  paved_roads: "Routes bitumées",
  literacy_rate: "Alphabétisation",
  primary_enrollment: "Scolarisation primaire",
  secondary_enrollment: "Scolarisation secondaire",
  education_expenditure_gdp: "Dépenses éducation",
  agri_land: "Terre agricole",
  food_production_index: "Production alimentaire",
  cereal_yield: "Rendement céréalier",
  fertilizer_consumption: "Engrais",
  irrigated_land: "Terres irriguées",
  agriculture_value_added: "Valeur ajoutée agricole",
  labor_force_participation: "Participation emploi",
  youth_unemployment: "Chômage des jeunes",
  employment_ratio: "Taux d'emploi",
  employment_agriculture: "Emploi agricole",
  employment_industry: "Emploi industrie",
  employment_services: "Emploi services",
  co2_emissions_pc: "CO₂ par habitant",
  co2_emissions_total: "CO₂ total",
  forest_area: "Couverture forestière",
  freshwater_withdrawals: "Prélèvements d'eau",
  pm25_exposure: "Pollution PM2.5",
  renewable_electricity: "Électricité renouvelable",
  cpia_public_sector: "CPIA institutions",
  cpia_property_rights: "CPIA droits de propriété",
  cpia_transparency: "CPIA transparence",
  cpia_budget: "CPIA gestion budgétaire",
  tax_revenue: "Recettes fiscales",
  new_business_density: "Création d'entreprises",
  population_growth: "Croissance démographique",
  urban_population: "Population urbaine",
  population_0_14: "Population 0-14 ans",
  population_65_plus: "Population 65+",
  age_dependency_ratio: "Ratio de dépendance",
  birth_rate: "Taux de natalité",
  trade_gdp: "Commerce / PIB",
  manufacturing_value_added: "Industrie manufacturière",
  industry_value_added: "Industrie / PIB",
  goods_exports: "Exportations de biens",
  goods_imports: "Importations de biens",
  services_value_added: "Services / PIB",
};

/** The default select order. Unknown/new indicators are appended by pole. */
const PRIORITY = [
  "gdp", "gdp_growth", "population", "gdp_per_capita_ppp", "inflation",
  "comtrade_total_export", "fdi_inflows", "life_expectancy",
  "electricity_access", "electricity_consumption", "internet_users", "literacy_rate",
];

const SOURCE_META = {
  worldbank: { name: "Banque mondiale — WDI", short: "World Bank", kind: "institution" },
  imf: { name: "FMI — World Economic Outlook", short: "IMF", kind: "institution" },
  unicef: { name: "UNICEF — Data", short: "UNICEF", kind: "agency" },
  ilostat: { name: "OIT — ILOSTAT", short: "ILOSTAT", kind: "agency" },
  faostat: { name: "FAO — FAOSTAT", short: "FAOSTAT", kind: "agency" },
  who: { name: "Organisation mondiale de la santé", short: "OMS", kind: "agency" },
  itu: { name: "Union internationale des télécommunications", short: "UIT", kind: "agency" },
  unesco: { name: "UNESCO — Institut de statistique", short: "UNESCO", kind: "agency" },
  comtrade: { name: "ONU — Comtrade", short: "Comtrade", kind: "institution" },
  afdb: { name: "Banque africaine de développement", short: "BAD", kind: "institution" },
};

/** Regional integration hubs used by the flow layer. Not bilateral volumes. */
const HUBS = {
  "North Africa": { name: "UMA", label: "Union du Maghreb arabe", lat: 31.4, lng: 5.2 },
  "West Africa": { name: "CEDEAO", label: "Communauté économique des États de l’Afrique de l’Ouest", lat: 9.1, lng: 5.1 },
  "Central Africa": { name: "CEEAC", label: "Communauté économique des États de l’Afrique centrale", lat: 0.4, lng: 15.4 },
  "East Africa": { name: "EAC", label: "Communauté d’Afrique de l’Est", lat: -1.2, lng: 35.9 },
  "Southern Africa": { name: "SADC", label: "Communauté de développement de l’Afrique australe", lat: -24.6, lng: 26.2 },
};

const FLOW_FAMILIES = {
  trade: {
    label: "Flux commerciaux",
    hint: "Exportations de marchandises, dernière année observée.",
    metrics: ["comtrade_total_export", "exports_gdp"],
  },
  finance: {
    label: "Flux financiers",
    hint: "Investissements directs étrangers entrants, % du PIB.",
    metrics: ["fdi_inflows", "external_debt"],
  },
  energy: {
    label: "Flux énergétiques",
    hint: "Consommation électrique par habitant, dernière année observée.",
    metrics: ["electricity_consumption", "electricity_access"],
  },
};

function inferFormat(unit = "") {
  const u = String(unit).toLowerCase();
  if (u.includes("%")) return "percent";
  if (u.includes("us$") || u.includes("$") || u.includes("int")) return "currency";
  if (u.includes("count") || u.includes("people") || u.includes("habit")) return "compact";
  if (u.includes("year") || u.includes("ans")) return "decimal";
  return "number";
}

function buildMetrics() {
  const all = [];
  for (const [pole, list] of Object.entries(indicatorsByPole)) {
    for (const indicator of list) {
      all.push({
        key: indicator.short_name,
        name: SHORT_LABELS[indicator.short_name] || indicator.label_fr || indicator.name,
        full_name: indicator.label_fr || indicator.name,
        unit: indicator.unit || "",
        source: indicator.source || "worldbank",
        pole,
        pole_label: POLE_LABELS_FR[pole] || pole,
        format: inferFormat(indicator.unit),
        log: ["currency", "compact"].includes(inferFormat(indicator.unit)),
        default: PRIORITY.includes(indicator.short_name),
        priority: PRIORITY.indexOf(indicator.short_name),
      });
    }
  }
  return all.sort((a, b) => {
    if (a.default !== b.default) return a.default ? -1 : 1;
    if (a.pole !== b.pole) return a.pole.localeCompare(b.pole);
    return a.name.localeCompare(b.name, "fr");
  });
}

function latestYear(profile, metric) {
  const series = profile?.trends?.[metric] || [];
  for (let i = series.length - 1; i >= 0; i -= 1) {
    if (series[i]?.value != null) return series[i].year;
  }
  return null;
}

const metrics = buildMetrics();
const metricKeys = metrics.map((metric) => metric.key);

/** Historical series are only embedded for the default indicators, from 2000 on. */
const SERIES_KEYS = new Set(metrics.filter((metric) => metric.default).map((metric) => metric.key));
const SERIES_FROM = 2000;
const SERIES_TO = new Date().getFullYear() + 1;

const countries = Object.entries(profiles)
  .map(([iso3, profile]) => {
    const values = {};
    const years = {};
    const imputed = {};
    const series = {};
    for (const key of metricKeys) {
      const value = profile.latest?.[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        values[key] = value;
        years[key] = latestYear(profile, key);
        imputed[key] = Boolean(profile.latest_is_imputed?.[key]);
      }
      if (!SERIES_KEYS.has(key)) continue;
      const points = (profile.trends?.[key] || [])
        .filter((point) => typeof point.value === "number" && Number.isFinite(point.value))
        .filter((point) => point.year >= SERIES_FROM && point.year <= SERIES_TO)
        .map((point) => [point.year, Number(point.value.toFixed(4))]);
      if (points.length) series[key] = points;
    }
    return {
      iso3,
      iso2: profile.iso2 || "",
      name: NAMES_FR[iso3] || profile.name,
      name_en: profile.name,
      region: profile.region,
      region_fr: REGIONS_FR[profile.region] || profile.region,
      income: profile.income_level,
      capital: profile.capital_city || null,
      lat: profile.lat,
      lng: profile.lng,
      values,
      years,
      imputed,
      series,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "fr"));

const usedSources = [...new Set(metrics.map((metric) => metric.source))];
const sources = Object.fromEntries(
  usedSources.map((key) => [key, SOURCE_META[key] || { name: key, short: key, kind: "source" }])
);

const payload = {
  generated_at: new Date().toISOString().slice(0, 10),
  source: "country_profiles.json — Banque mondiale, FMI, OMS, UNESCO, UNICEF, ITU, FAOSTAT, ILOSTAT, Comtrade, AfDB",
  countries,
  metrics,
  sources,
  poles: POLE_LABELS_FR,
  hubs: HUBS,
  regions: REGIONS_FR,
  flow_families: FLOW_FAMILIES,
  stats: {
    countries: countries.length,
    metrics: metrics.length,
    sources: usedSources.length,
  },
};

const out = resolve(root, "public/data/map-data.json");
writeFileSync(out, JSON.stringify(payload), "utf8");
const size = Buffer.byteLength(JSON.stringify(payload));
console.log(
  `[map-data] ${countries.length} pays · ${metrics.length} indicateurs · ${usedSources.length} sources → ${out} (${(size / 1024).toFixed(1)} Ko)`
);
