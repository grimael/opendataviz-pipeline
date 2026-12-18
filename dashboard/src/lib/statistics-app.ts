// ─────────────────────────────────────────────────────────────────────────────
// Studio d'analyse éditable — multi-panneaux, 13 types de graphiques.
//
// Modèle : une barre d'outils sticky porte les filtres globaux (année, région,
// revenu, imputées) ; un canvas en grille de cartes porte 1..N panneaux
// indépendants. Chaque panneau a son type, sa variable X unique, jusqu'à 6
// variables Y, une variable de taille (bulles), un groupe de couleur et une
// largeur. Toutes les actions (ajouter, configurer, dupliquer, réordonner,
// redimensionner, supprimer) passent par un simple tableau de panneaux re-rendu.
//
// Types Chart.js : scatter, bubble, line, area, bar (classement), groupedBar,
// stackedBar, histogram, donut, radar, polarArea.
// Types custom SVG : heatmap de corrélation, boîtes à moustaches par groupe.
//
// Export : PNG (bitmap) ou SVG (custom) du panneau actif, CSV de ses données,
// PNG de tous les panneaux bitmap. Aucune dépendance en plus de Chart.js.
// ─────────────────────────────────────────────────────────────────────────────

import Chart from "chart.js/auto";
import { loadDashboardData, reloadDashboardData, watchDashboardData } from "./data";
import { downloadCSV, formatValue } from "./format";
import {
  COLORS,
  COUNTRY_BASE_COLOR,
  COUNTRY_COMPARE_COLORS,
  POLE_COLORS,
  compactNumber,
  gridColor,
  radarOpts,
  textColor,
  chartAria,
} from "./chartTheme";
import { linearRegression, pearson, sturgesBinCount, summarize } from "./stats";
import { POLES, poleMeta, sortPoles } from "./types";
import type { CountryProfile, DashboardData, IndicatorMeta, Pole, TrendPoint } from "./types";

type ChartKind =
  | "scatter"
  | "bubble"
  | "line"
  | "area"
  | "combo"
  | "bar"
  | "groupedBar"
  | "stackedBar"
  | "histogram"
  | "donut"
  | "pie"
  | "radar"
  | "radarCountries"
  | "polarArea"
  | "treemap"
  | "heatmap"
  | "box";
type GroupKind = "region" | "income" | "pole";
type PanelWidth = 1 | 2;

/** Périmètre de données propre à un panneau. */
interface PanelScope {
  year: number;
  region: string;
  income: string;
  includeImputed: boolean;
  /** Vide = tous les pays ; sinon liste d'ISO3 ciblés (vue mono-pays possible). */
  countries: string[];
}

interface PanelModel {
  id: string;
  /** null = titre auto-généré à partir du type et des variables. */
  title: string | null;
  chart: ChartKind;
  x: string;
  /** Variables Y (1 à 6). La première sert d'axe principal pour certains types. */
  y: string[];
  size: string;
  year: number;
  region: string;
  income: string;
  includeImputed: boolean;
  countries: string[];
  group: GroupKind;
  width: PanelWidth;
}

interface Cell {
  iso3: string;
  name: string;
  region: string;
  income: string;
  value: number;
  isImputed: boolean;
}

interface ScatterRow {
  iso3: string;
  name: string;
  region: string;
  income: string;
  x: number;
  y: number;
  xImputed: boolean;
  yImputed: boolean;
  size: number | null;
  sizeImputed: boolean;
}

interface GroupDef {
  value: string;
  label: string;
  color: string;
}

interface SeriesPoint {
  x: number;
  y: number;
  n: number;
}

interface Series {
  label: string;
  short: string;
  color: string;
  dashed?: boolean;
  points: SeriesPoint[];
}

interface BuildResult {
  config?: any;
  svg?: string;
  message?: string;
}

interface PanelInsight {
  n: number;
  r: number | null;
  extra: string;
}

interface HistogramData {
  labels: string[];
  edges: number[];
  datasets: { label: string; color: string; counts: number[] }[];
  total: number;
}

interface DonutData {
  labels: string[];
  values: number[];
  colors: string[];
  mode: "sum" | "count";
  total: number;
}

interface HeatmapData {
  vars: string[];
  matrix: number[][];
  samples: number[][];
}

interface BoxDatum {
  label: string;
  color: string;
  values: number[];
}

interface TreemapTile {
  label: string;
  color: string;
  value: number;
}

interface TreemapData {
  tiles: TreemapTile[];
  mode: "sum" | "count";
  by: "country" | "group" | "variable";
}

interface TreemapRect {
  tile: TreemapTile;
  x: number;
  y: number;
  w: number;
  h: number;
  share: number;
}

const DEFAULT_X = "gdp_per_capita_ppp";
const DEFAULT_Y = "life_expectancy";
const DEFAULT_SIZE = "population";
const MAX_Y = 6;
const FIRST_YEAR = 2000;
const BAR_LIMIT = 15;
const MULTI_BAR_LIMIT = 10;
const COMBO_BAR_LIMIT = 12;
const RADAR_MAX_AXES = 6;
const RADAR_COUNTRY_LIMIT = 6;
const RADAR_COMPANIONS = [
  "gdp_per_capita_ppp",
  "life_expectancy",
  "literacy_rate",
  "internet_users",
  "electricity_access",
  "infant_mortality",
];

const CHART_LABELS: Record<ChartKind, string> = {
  scatter: "Nuage",
  bubble: "Bulles",
  line: "Ligne",
  area: "Aire",
  combo: "Combo",
  bar: "Classement",
  groupedBar: "Groupées",
  stackedBar: "Empilées",
  histogram: "Histo",
  donut: "Donut",
  pie: "Camembert",
  radar: "Radar",
  radarCountries: "Radar pays",
  polarArea: "Polaire",
  treemap: "Treemap",
  heatmap: "Heatmap",
  box: "Boîtes",
};

const CHART_DOTS: Record<ChartKind, string> = {
  scatter: "bg-cyan",
  bubble: "bg-cyan",
  line: "bg-blue-600",
  area: "bg-blue-400",
  combo: "bg-blue-500",
  bar: "bg-gold",
  groupedBar: "bg-orange-600",
  stackedBar: "bg-error",
  histogram: "bg-slate-500",
  donut: "bg-orange-500",
  pie: "bg-amber-500",
  radar: "bg-slate-700",
  radarCountries: "bg-blue-800",
  polarArea: "bg-amber-500",
  treemap: "bg-teal-600",
  heatmap: "bg-warning",
  box: "bg-blue-900",
};

const CHART_NOTES: Record<ChartKind, string> = {
  scatter:
    "Nuage de points : un point par pays (X horizontal, 1re variable Y vertical) à l'année sélectionnée, avec droite OLS et r de Pearson dès 3 pays communs.",
  bubble:
    "Bulles : identique au nuage, avec un rayon proportionnel à la racine carrée de la variable de taille. La taille n'est utilisée que pour ce type.",
  line:
    "Ligne : une courbe par variable Y (moyenne Afrique), ou une courbe par groupe quand une seule Y est sélectionnée. Période 2000 → année choisie.",
  area:
    "Aire : mêmes séries que la ligne, avec remplissage translucide pour lire volumes et tendances. Une couleur par variable Y.",
  combo:
    "Combo : barres classées (top 12 pays) sur la 1re variable Y et courbe sur la 2e variable Y, avec axe secondaire à droite. Ajoutez une 2e variable Y pour activer la courbe.",
  bar:
    "Barres de classement : les 15 pays les mieux classés sur la 1re variable Y, colorés selon le groupe choisi.",
  groupedBar:
    "Barres groupées : top 10 pays (triés sur la 1re Y), une série de barres côte à côte par variable Y — idéal pour comparer plusieurs indicateurs.",
  stackedBar:
    "Barres empilées : top 10 pays, une pile par pays avec une strate par variable Y. À réserver à des indicateurs exprimés dans la même unité.",
  histogram:
    "Histogramme : distribution de la 1re variable Y sur les pays filtrés (bins de Sturges). En mode région / revenu, les barres sont empilées par groupe.",
  donut:
    "Donut : répartition par groupe de la somme de la 1re Y (ou du nombre de pays si des valeurs sont négatives). En mode pôle, les parts sont calculées par variable Y. Les parts ≥ 6 % sont affichées sur les secteurs.",
  pie:
    "Camembert : mêmes parts que le donut, sans anneau central, avec pourcentages directement sur les secteurs. Idéal pour une composition régionale ou par pôle.",
  radar:
    "Radar : profils normalisés 0–100 sur les variables Y sélectionnées (+ indicateurs de référence si moins de 3). Un polygone par groupe région / revenu ; en mode pôle, une enveloppe Afrique colorée par pôle.",
  radarCountries:
    "Radar pays : un polygone par pays sélectionné dans les filtres (ou top 6 pays sur la 1re Y). Chaque axe est normalisé 0–100 sur l'ensemble des pays du périmètre ; un pays seul est comparé à la moyenne du périmètre.",
  polarArea:
    "Aire polaire : valeurs normalisées 0–100 par variable Y, en rayons. Un anneau par groupe région / revenu ; en mode pôle, une seule aire colorée par pôle.",
  treemap:
    "Treemap (SVG) : poids relatifs en rectangles proportionnels (algorithme squarifié). Par pays si 2 pays ou plus sont filtrés, sinon par groupe (région / revenu) ou par variable Y en mode pôle. Export SVG disponible.",
  heatmap:
    "Heatmap de corrélation (SVG) : matrice de Pearson entre X et les variables Y, suppression par paire, n minimal affiché au survol. Export SVG disponible.",
  box:
    "Boîtes à moustaches (SVG) : min / q1 / médiane / q3 / max + points aberrants. Par groupe région / revenu sur la 1re Y ; en mode pôle, une boîte par variable Y. Export SVG disponible.",
};

const REGION_LABELS: Record<string, string> = {
  "Central Africa": "Afrique centrale",
  "East Africa": "Afrique de l'Est",
  "North Africa": "Afrique du Nord",
  "Southern Africa": "Afrique australe",
  "West Africa": "Afrique de l'Ouest",
};

const INCOME_ORDER = ["Low income", "Lower middle income", "Upper middle income", "High income"];
const INCOME_LABELS: Record<string, string> = {
  "Low income": "Revenu faible",
  "Lower middle income": "Revenu intermédiaire inférieur",
  "Upper middle income": "Revenu intermédiaire supérieur",
  "High income": "Revenu élevé",
};
const INCOME_COLORS: Record<string, string> = {
  "Low income": "#7d9fe8",
  "Lower middle income": "#1d4ed8",
  "Upper middle income": "#e3b04b",
  "High income": "#9a3412",
};

const SHORT_LABELS: Record<string, string> = {
  gdp: "PIB",
  gdp_per_capita_ppp: "PIB/hab",
  gdp_growth: "Croissance",
  government_debt: "Dette publ.",
  external_debt: "Dette ext.",
  inflation: "Inflation",
  population: "Population",
  unemployment: "Chômage",
  gini_index: "Gini",
  fdi_inflows: "IDE",
  exports_gdp: "Exportations",
  imports_gdp: "Importations",
  gross_savings: "Épargne",
  capital_formation: "Investissement",
  life_expectancy: "Espérance de vie",
  infant_mortality: "Mortalité infantile",
  under5_mortality: "Mortalité <5 ans",
  maternal_mortality: "Mortalité mat.",
  health_expenditure_gdp: "Santé % PIB",
  health_expenditure_capita: "Santé/hab",
  physicians_density: "Médecins",
  hospital_beds: "Lits hôpital",
  immunization_dpt: "Vaccin DPT",
  immunization_measles: "Vaccin rougeole",
  literacy_rate: "Alphabétisation",
  youth_literacy_rate: "Alphab. jeunes",
  primary_enrollment: "Primaire",
  secondary_enrollment: "Secondaire",
  tertiary_enrollment: "Supérieur",
  pupil_teacher_ratio: "Élèves/enseignant",
  education_expenditure_gdp: "Éduc. % PIB",
  internet_users: "Internet",
  electricity_access: "Électricité",
  electricity_access_rural: "Électricité rurale",
  basic_water_access: "Eau potable",
  basic_sanitation_access: "Assainissement",
  mobile_subscriptions: "Mobile",
  broadband_subscriptions: "Haut débit",
  paved_roads: "Routes bitumées",
  air_passengers: "Trafic aérien",
  renewable_energy: "Énergies renouv.",
};

const DEFAULT_SCOPE: PanelScope = {
  year: 2024,
  region: "all",
  income: "all",
  includeImputed: true,
  countries: [],
};

/** Défauts appliqués UNIQUEMENT aux nouveaux panneaux. */
const defaultScope: PanelScope = { ...DEFAULT_SCOPE, countries: [] };

let profiles: [string, CountryProfile][] = [];
const profileByIso = new Map<string, CountryProfile>();
const orderedIndicators: IndicatorMeta[] = [];
const indicatorByShort = new Map<string, IndicatorMeta>();
const poleByIndicator = new Map<string, Pole>();
/** Une page du studio (pagination façon Power BI) : ses panneaux et son panneau actif. */
interface StudioPage {
  id: string;
  name: string;
  panels: PanelModel[];
  activePanelId: string | null;
}

let panelSeq = 0;
let activePoles: string[] = [...POLES];
/** Toujours le tableau `panels` de la page active. */
let panels: PanelModel[] = [];
let activePanelId: string | null = null;
let pages: StudioPage[] = [];
let activePageId: string | null = null;
let pageSeq = 0;
let renamingPageId: string | null = null;
let editingId: string | null = null;
let draftType: ChartKind = "scatter";
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let dataReady = false;
let listsRendered = false;
let countryListRendered = false;
let filterTarget: "all" | "active" = "all";

const charts = new Map<string, Chart>();
const customSvgs = new Map<string, SVGSVGElement>();

// ── DOM & formatting helpers ─────────────────────────────────────────────────

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`[studio] élément #${id} introuvable`);
  return element as T;
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const value = Number.parseInt(full, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function indicator(short: string): IndicatorMeta {
  return indicatorByShort.get(short) ?? { code: short, short_name: short, name: short, unit: "" };
}

function poleOf(short: string): Pole {
  return poleByIndicator.get(short) ?? "Economy";
}

function indicatorLabel(short: string): string {
  const meta = indicator(short);
  return meta.label_fr || meta.name;
}

function shortLabel(short: string): string {
  const override = SHORT_LABELS[short];
  if (override) return override;
  const name = indicatorLabel(short).replace(/\([^)]*\)/g, "").split(",")[0].trim();
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
}

function axisTitle(short: string): string {
  const meta = indicator(short);
  const name = indicatorLabel(short);
  return meta.unit ? `${name} (${meta.unit})` : name;
}

function groupDimensionName(group: GroupKind): string {
  return group === "region" ? "région" : group === "income" ? "niveau de revenu" : "pôle";
}

function describeCorrelation(r: number | null): string {
  if (r == null || !Number.isFinite(r)) return "données insuffisantes";
  const abs = Math.abs(r);
  const strength = abs >= 0.7 ? "forte" : abs >= 0.4 ? "modérée" : abs >= 0.2 ? "faible" : "quasi nulle";
  const direction = abs < 0.05 ? "" : r > 0 ? "positive" : "négative";
  return direction ? `${strength} ${direction}` : strength;
}

function slug(value: string): string {
  const clean = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean || "panneau";
}

function endYear(scope: PanelScope): number {
  return Math.max(scope.year, FIRST_YEAR + 1);
}

function formatBin(value: number): string {
  if (Math.abs(value) >= 1000) return compactNumber(value);
  const rounded = round1(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

function isCustomType(chart: ChartKind): boolean {
  return chart === "heatmap" || chart === "box" || chart === "treemap";
}

// ── Data access (périmètre du panneau) ──────────────────────────────────────

/** Même périmètre mais sans le filtre pays : sert de référence de normalisation. */
function peerScope(scope: PanelScope): PanelScope {
  return { ...scope, countries: [] };
}

function inScope(profile: CountryProfile, scope: PanelScope): boolean {
  return (
    (scope.region === "all" || profile.region === scope.region) &&
    (scope.income === "all" || profile.income_level === scope.income) &&
    (scope.countries.length === 0 || scope.countries.includes(profile.iso3))
  );
}

function trendPoint(profile: CountryProfile, short: string, year: number): TrendPoint | undefined {
  return (profile.trends?.[short] || []).find((point) => point.year === year);
}

function usablePoint(point: TrendPoint | undefined, scope: PanelScope): point is TrendPoint & { value: number } {
  return (
    !!point &&
    point.value != null &&
    Number.isFinite(point.value) &&
    (scope.includeImputed || !point.is_imputed)
  );
}

function crossSection(short: string, scope: PanelScope): Cell[] {
  const cells: Cell[] = [];
  for (const [iso3, profile] of profiles) {
    if (!inScope(profile, scope)) continue;
    const point = trendPoint(profile, short, scope.year);
    if (!usablePoint(point, scope)) continue;
    cells.push({
      iso3,
      name: profile.name,
      region: profile.region,
      income: profile.income_level,
      value: point.value,
      isImputed: point.is_imputed,
    });
  }
  return cells;
}

function meanSeries(
  short: string,
  match: (profile: CountryProfile) => boolean,
  from: number,
  to: number,
  scope: PanelScope,
  normalize = false
): SeriesPoint[] {
  const points: SeriesPoint[] = [];
  for (let year = from; year <= to; year++) {
    let total = 0;
    let count = 0;
    for (const [, profile] of profiles) {
      if (!inScope(profile, scope) || !match(profile)) continue;
      const point = trendPoint(profile, short, year);
      if (!usablePoint(point, scope)) continue;
      total += point.value;
      count += 1;
    }
    if (count > 0) points.push({ x: year, y: total / count, n: count });
  }
  if (normalize && points.length) {
    const base = points[0].y;
    if (Number.isFinite(base) && base !== 0) points.forEach((point) => (point.y = (point.y / base) * 100));
  }
  return points;
}

function axisScale(short: string, scope: PanelScope): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const [, profile] of profiles) {
    if (!inScope(profile, scope)) continue;
    const point = trendPoint(profile, short, scope.year);
    if (!usablePoint(point, scope)) continue;
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (max === min) return { min: min - 1, max: max + 1 };
  return { min, max };
}

function normalizedMean(
  short: string,
  group: GroupKind,
  groupValue: string | null,
  scope: PanelScope
): number | null {
  // Normalisation sur tout le périmètre (hors filtre pays) pour qu'un pays
  // seul garde un profil lisible au lieu d'être écrasé sur 0 ou 50.
  const scale = axisScale(short, peerScope(scope));
  const span = scale.max - scale.min || 1;
  let total = 0;
  let count = 0;
  for (const [, profile] of profiles) {
    if (!inScope(profile, scope)) continue;
    if (group !== "pole" && groupValue != null) {
      const attribute = group === "region" ? profile.region : profile.income_level;
      if (attribute !== groupValue) continue;
    }
    const point = trendPoint(profile, short, scope.year);
    if (!usablePoint(point, scope)) continue;
    total += ((point.value - scale.min) / span) * 100;
    count += 1;
  }
  return count > 0 ? total / count : null;
}

/** Valeur d'un pays sur un axe, normalisée 0–100 sur le périmètre de référence. */
function countryNormalized(profile: CountryProfile, short: string, scope: PanelScope): number | null {
  const scale = axisScale(short, peerScope(scope));
  const point = trendPoint(profile, short, scope.year);
  if (!usablePoint(point, scope)) return null;
  const span = scale.max - scale.min || 1;
  return Math.max(0, Math.min(100, ((point.value - scale.min) / span) * 100));
}

/** Moyenne des pays du périmètre (hors filtre pays) sur un axe normalisé. */
function peerNormalizedMean(short: string, scope: PanelScope): number | null {
  const peer = peerScope(scope);
  let total = 0;
  let count = 0;
  for (const [, profile] of profiles) {
    if (!inScope(profile, peer)) continue;
    const value = countryNormalized(profile, short, peer);
    if (value == null) continue;
    total += value;
    count += 1;
  }
  return count > 0 ? total / count : null;
}

function groupDefs(group: GroupKind): GroupDef[] {
  if (group === "region") {
    const regions = [...new Set(profiles.map(([, profile]) => profile.region).filter(Boolean))].sort();
    return regions.map((region, index) => ({
      value: region,
      label: REGION_LABELS[region] ?? region,
      color: COLORS[index % COLORS.length],
    }));
  }
  if (group === "income") {
    const present = new Set(profiles.map(([, profile]) => profile.income_level));
    return INCOME_ORDER.filter((income) => present.has(income)).map((income, index) => ({
      value: income,
      label: INCOME_LABELS[income] ?? income,
      color: INCOME_COLORS[income] ?? COLORS[index % COLORS.length],
    }));
  }
  return activePoles.map((pole, index) => ({
    value: pole,
    label: poleMeta(pole).label,
    color: POLE_COLORS[pole] ?? COLORS[index % COLORS.length],
  }));
}

function groupKeyOfCell(panel: PanelModel, cell: { region: string; income: string }): string {
  if (panel.group === "region") return cell.region;
  if (panel.group === "income") return cell.income;
  return poleOf(primaryY(panel));
}

function axisMatch(group: GroupKind, value: string): (profile: CountryProfile) => boolean {
  return (profile) => (group === "region" ? profile.region === value : profile.income_level === value);
}

// ── Panneaux : modèle, Y multiples et libellés ──────────────────────────────

function nextPanelId(): string {
  panelSeq += 1;
  return `panel-${panelSeq}`;
}

function makePanel(seed: Partial<PanelModel>): PanelModel {
  const y = seed.y && seed.y.length ? seed.y.slice(0, MAX_Y) : [DEFAULT_Y];
  return {
    id: seed.id ?? nextPanelId(),
    title: seed.title ?? null,
    chart: seed.chart ?? "scatter",
    x: seed.x ?? DEFAULT_X,
    y,
    size: seed.size ?? DEFAULT_SIZE,
    year: seed.year ?? defaultScope.year,
    region: seed.region ?? defaultScope.region,
    income: seed.income ?? defaultScope.income,
    includeImputed: seed.includeImputed ?? defaultScope.includeImputed,
    countries: [...(seed.countries ?? defaultScope.countries)],
    group: seed.group ?? "region",
    width: seed.width ?? 1,
  };
}

function defaultPanels(): PanelModel[] {
  // Périmètres volontairement différents pour démontrer l'indépendance.
  return [
    makePanel({
      chart: "bubble",
      x: DEFAULT_X,
      y: [DEFAULT_Y],
      size: "population",
      group: "region",
      year: 2024,
      region: "all",
      income: "all",
      includeImputed: true,
    }),
    makePanel({
      chart: "scatter",
      x: "gdp_growth",
      y: ["inflation"],
      group: "region",
      year: 2020,
      region: "West Africa",
      income: "all",
      includeImputed: true,
    }),
  ];
}

function panelById(id: string | null): PanelModel | undefined {
  return id ? panels.find((panel) => panel.id === id) : undefined;
}

function activePanel(): PanelModel | undefined {
  return panelById(activePanelId) ?? panels[0];
}

function panelY(panel: PanelModel): string[] {
  const valid = panel.y.filter((short) => indicatorByShort.has(short));
  return (valid.length ? valid : panel.y.length ? panel.y : [DEFAULT_Y]).slice(0, MAX_Y);
}

function primaryY(panel: PanelModel): string {
  return panelY(panel)[0] ?? DEFAULT_Y;
}

function autoTitle(chart: ChartKind, x: string, ys: string[]): string {
  const first = shortLabel(ys[0] ?? DEFAULT_Y);
  const more = ys.length > 1 ? ` +${ys.length - 1}` : "";
  switch (chart) {
    case "line":
      return `Évolution — ${first}${more}`;
    case "area":
      return `Aire — ${first}${more}`;
    case "combo":
      return `Combo — ${first}${more}`;
    case "bar":
      return `Classement — ${first}`;
    case "groupedBar":
      return `Barres groupées — ${first}${more}`;
    case "stackedBar":
      return `Barres empilées — ${first}${more}`;
    case "histogram":
      return `Distribution — ${first}`;
    case "donut":
      return `Répartition — ${first}`;
    case "pie":
      return `Camembert — ${first}`;
    case "radar":
      return `Radar — ${first}${more}`;
    case "radarCountries":
      return `Radar pays — ${first}${more}`;
    case "polarArea":
      return `Polaire — ${first}${more}`;
    case "treemap":
      return `Treemap — ${first}${more}`;
    case "heatmap":
      return `Corrélations — ${first}${more}`;
    case "box":
      return `Boîtes — ${first}${more}`;
    default:
      return `${shortLabel(x)} × ${first}`;
  }
}

function displayTitle(panel: PanelModel): string {
  return panel.title?.trim() || autoTitle(panel.chart, panel.x, panelY(panel));
}

function countryScopeLabel(panel: PanelModel): string {
  if (!panel.countries.length) return "";
  if (panel.countries.length === 1) {
    const iso = panel.countries[0];
    return profileByIso.get(iso)?.name ?? iso;
  }
  return `${panel.countries.length} pays`;
}

function panelSubtitle(panel: PanelModel): string {
  const group = groupDimensionName(panel.group);
  const yCount = panelY(panel).length > 1 ? ` · ${panelY(panel).length} var. Y` : "";
  const country = countryScopeLabel(panel);
  const scopeSuffix = country ? ` · ${country}` : "";
  if (panel.chart === "line" || panel.chart === "area") {
    return `${CHART_LABELS[panel.chart]} · moyennes par ${group} · ${FIRST_YEAR}–${endYear(panel)}${yCount}${scopeSuffix}`;
  }
  if (panel.chart === "heatmap") return `${CHART_LABELS.heatmap} · ${heatmapVariables(panel).length} variables · ${panel.year}${scopeSuffix}`;
  if (panel.chart === "box") return `${CHART_LABELS.box} · ${group} · ${panel.year}${scopeSuffix}`;
  if (panel.chart === "donut" || panel.chart === "pie") {
    const mode =
      panel.group === "pole"
        ? "parts par variable"
        : group === "région"
          ? "parts par région"
          : `parts par ${group}`;
    return `${CHART_LABELS[panel.chart]} · ${mode} · ${panel.year}${scopeSuffix}`;
  }
  if (panel.chart === "treemap") {
    const mode =
      panel.countries.length >= 2
        ? "poids par pays"
        : panel.group === "pole"
          ? "poids par variable"
          : `poids par ${group}`;
    return `${CHART_LABELS.treemap} · ${mode} · ${panel.year}${scopeSuffix}`;
  }
  if (panel.chart === "radarCountries") {
    return `${CHART_LABELS.radarCountries} · ${panel.year} · normalisé 0–100${scopeSuffix}`;
  }
  if (panel.chart === "combo") {
    return `${CHART_LABELS.combo} · ${group} · ${panel.year}${yCount}${scopeSuffix}`;
  }
  return `${CHART_LABELS[panel.chart]} · ${group} · ${panel.year}${yCount}${scopeSuffix}`;
}

// ── Données dérivées par panneau ────────────────────────────────────────────

function scatterRows(panel: PanelModel): ScatterRow[] {
  const yShort = primaryY(panel);
  const xMap = new Map(crossSection(panel.x, panel).map((cell) => [cell.iso3, cell] as const));
  const yMap = new Map(crossSection(yShort, panel).map((cell) => [cell.iso3, cell] as const));
  const useSize = panel.chart === "bubble" && panel.size !== "none";
  const sizeMap = useSize ? new Map(crossSection(panel.size, panel).map((cell) => [cell.iso3, cell] as const)) : null;
  const rows: ScatterRow[] = [];
  for (const [iso3, xCell] of xMap) {
    const yCell = yMap.get(iso3);
    if (!yCell) continue;
    const sizeCell = sizeMap?.get(iso3) ?? null;
    rows.push({
      iso3,
      name: xCell.name,
      region: xCell.region,
      income: xCell.income,
      x: xCell.value,
      y: yCell.value,
      xImputed: xCell.isImputed,
      yImputed: yCell.isImputed,
      size: sizeCell?.value ?? null,
      sizeImputed: sizeCell?.isImputed ?? false,
    });
  }
  // Robust view: drop the most extreme 2% on each axis so a single
  // hyperinflation or collapse outlier does not flatten the scatter.
  if (rows.length >= 12) {
    const xs = rows.map((row) => row.x).sort((a, b) => a - b);
    const ys = rows.map((row) => row.y).sort((a, b) => a - b);
    const low = Math.floor(rows.length * 0.02);
    const high = Math.ceil(rows.length * 0.98) - 1;
    const xMin = xs[low];
    const xMax = xs[high];
    const yMin = ys[low];
    const yMax = ys[high];
    return rows.filter(
      (row) => row.x >= xMin && row.x <= xMax && row.y >= yMin && row.y <= yMax
    );
  }
  return rows;
}

function barCells(panel: PanelModel): Cell[] {
  return [...crossSection(primaryY(panel), panel)].sort((a, b) => b.value - a.value);
}

function lineSeries(panel: PanelModel): Series[] {
  const from = FIRST_YEAR;
  const to = panel.year;
  const ys = panelY(panel);
  const series: Series[] = [];

  if (ys.length > 1) {
    ys.forEach((short, index) => {
      const points = meanSeries(short, () => true, from, to, panel);
      if (points.length > 1) {
        series.push({
          label: shortLabel(short),
          short,
          color: COLORS[index % COLORS.length],
          points,
        });
      }
    });
    return series;
  }

  const short = ys[0];
  if (panel.group === "pole") {
    const points = meanSeries(short, () => true, from, to, panel);
    if (points.length > 1) {
      series.push({ label: shortLabel(short), short, color: POLE_COLORS[poleOf(short)] ?? COLORS[0], points });
    }
    return series;
  }

  for (const group of groupDefs(panel.group)) {
    const points = meanSeries(short, axisMatch(panel.group, group.value), from, to, panel);
    if (points.length > 1) {
      series.push({ label: group.label, short, color: group.color, points });
    }
  }
  const africa = meanSeries(short, () => true, from, to, panel);
  // Un pays seul rend la moyenne « Afrique » identique à sa courbe : on
  // n'ajoute la référence que si elle apporte une information distincte.
  if (africa.length > 1 && panel.countries.length !== 1) {
    series.push({ label: "Moyenne Afrique", short, color: "#94a3b8", dashed: true, points: africa });
  }
  return series;
}

function histogramData(panel: PanelModel): HistogramData | null {
  const short = primaryY(panel);
  const cells = crossSection(short, panel);
  if (cells.length < 2) return null;
  const values = cells.map((cell) => cell.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const binCount = sturgesBinCount(values.length);
  const width = max - min || 1;
  const edges = Array.from({ length: binCount + 1 }, (_, index) => min + index * width);
  const groups: GroupDef[] =
    panel.group === "pole"
      ? [{ value: "__all", label: "Pays", color: POLE_COLORS[poleOf(short)] ?? COLORS[0] }]
      : groupDefs(panel.group);
  const datasets = groups
    .map((group) => {
      const counts = new Array<number>(binCount).fill(0);
      for (const cell of cells) {
        if (group.value !== "__all" && groupKeyOfCell(panel, cell) !== group.value) continue;
        let index = Math.floor((cell.value - min) / width);
        index = Math.max(0, Math.min(binCount - 1, index));
        counts[index] += 1;
      }
      return { label: group.label, color: group.color, counts };
    })
    .filter((dataset) => dataset.counts.some((count) => count > 0));
  if (!datasets.length) return null;
  const labels = edges.slice(0, -1).map((edge, index) => `${formatBin(edge)}–${formatBin(edges[index + 1])}`);
  return { labels, edges, datasets, total: cells.length };
}

function donutData(panel: PanelModel): DonutData | null {
  const ys = panelY(panel);
  interface Slice {
    label: string;
    color: string;
    values: number[];
  }
  const slices: Slice[] = [];
  if (panel.group === "pole") {
    const byPole = new Map<string, Slice>();
    for (const short of ys) {
      const pole = poleOf(short);
      const existing = byPole.get(pole);
      const slice =
        existing ?? { label: poleMeta(pole).label, color: POLE_COLORS[pole] ?? COLORS[0], values: [] };
      crossSection(short, panel).forEach((cell) => slice.values.push(cell.value));
      byPole.set(pole, slice);
    }
    slices.push(...[...byPole.values()].filter((slice) => slice.values.length > 0));
  } else {
    const cells = crossSection(primaryY(panel), panel);
    for (const group of groupDefs(panel.group)) {
      const matching = cells.filter((cell) => groupKeyOfCell(panel, cell) === group.value);
      if (!matching.length) continue;
      slices.push({ label: group.label, color: group.color, values: matching.map((cell) => cell.value) });
    }
  }
  if (!slices.length) return null;
  const allValues = slices.flatMap((slice) => slice.values);
  const useSum = allValues.every((value) => value >= 0);
  return {
    labels: slices.map((slice) => slice.label),
    values: slices.map((slice) => (useSum ? sum(slice.values) : slice.values.length)),
    colors: slices.map((slice) => slice.color),
    mode: useSum ? "sum" : "count",
    total: slices.reduce((total, slice) => total + (useSum ? sum(slice.values) : slice.values.length), 0),
  };
}

function radarAxes(panel: PanelModel): string[] {
  const keys: string[] = [];
  const add = (short: string) => {
    if (indicatorByShort.has(short) && !keys.includes(short)) keys.push(short);
  };
  panelY(panel).forEach(add);
  RADAR_COMPANIONS.forEach(add);
  return keys.slice(0, RADAR_MAX_AXES);
}

function heatmapVariables(panel: PanelModel): string[] {
  const vars: string[] = [];
  const add = (short: string) => {
    if (indicatorByShort.has(short) && !vars.includes(short)) vars.push(short);
  };
  add(panel.x);
  panelY(panel).forEach(add);
  return vars.slice(0, 7);
}

function heatmapData(panel: PanelModel): HeatmapData | null {
  const vars = heatmapVariables(panel);
  if (vars.length < 2) return null;
  const maps = vars.map((short) => new Map(crossSection(short, panel).map((cell) => [cell.iso3, cell.value] as const)));
  const matrix: number[][] = Array.from({ length: vars.length }, () => new Array<number>(vars.length).fill(NaN));
  const samples: number[][] = Array.from({ length: vars.length }, () => new Array<number>(vars.length).fill(0));
  for (let i = 0; i < vars.length; i++) {
    for (let j = 0; j < vars.length; j++) {
      if (i === j) {
        matrix[i][j] = 1;
        samples[i][j] = maps[i].size;
        continue;
      }
      const common = [...maps[i].keys()].filter((iso3) => maps[j].has(iso3));
      samples[i][j] = common.length;
      matrix[i][j] =
        common.length < 3 ? NaN : pearson(common.map((iso3) => maps[i].get(iso3) as number), common.map((iso3) => maps[j].get(iso3) as number));
    }
  }
  return { vars, matrix, samples };
}

function boxData(panel: PanelModel): BoxDatum[] | null {
  if (panel.group === "pole") {
    const boxes = panelY(panel)
      .map((short, index) => ({
        label: shortLabel(short),
        color: POLE_COLORS[poleOf(short)] ?? COLORS[index % COLORS.length],
        values: crossSection(short, panel).map((cell) => cell.value),
      }))
      .filter((box) => box.values.length >= 2);
    return boxes.length ? boxes : null;
  }
  const short = primaryY(panel);
  const cells = crossSection(short, panel);
  const boxes = groupDefs(panel.group)
    .map((group) => ({
      label: group.label,
      color: group.color,
      values: cells.filter((cell) => groupKeyOfCell(panel, cell) === group.value).map((cell) => cell.value),
    }))
    .filter((box) => box.values.length >= 2);
  return boxes.length ? boxes : null;
}

// ── Treemap & radar pays ────────────────────────────────────────────────────

function treemapData(panel: PanelModel): TreemapData | null {
  interface RawTile {
    label: string;
    color: string;
    values: number[];
  }
  let raw: RawTile[] = [];
  let by: TreemapData["by"] = "group";

  if (panel.countries.length >= 2) {
    by = "country";
    const palette = [COUNTRY_BASE_COLOR, ...COUNTRY_COMPARE_COLORS, "#4f74d8", "#7d9fe8", "#c2673d", "#9a3412", "#5b6b80", "#e3b04b"];
    const cells = crossSection(primaryY(panel), panel);
    raw = cells.map((cell, index) => ({
      label: cell.name,
      color: palette[index % palette.length],
      values: [cell.value],
    }));
  } else if (panel.group === "pole") {
    by = "variable";
    raw = panelY(panel)
      .map((short) => ({
        label: shortLabel(short),
        color: POLE_COLORS[poleOf(short)] ?? COLORS[0],
        values: crossSection(short, panel).map((cell) => cell.value),
      }))
      .filter((item) => item.values.length > 0);
  } else {
    const cells = crossSection(primaryY(panel), panel);
    raw = groupDefs(panel.group)
      .map((group) => ({
        label: group.label,
        color: group.color,
        values: cells.filter((cell) => groupKeyOfCell(panel, cell) === group.value).map((cell) => cell.value),
      }))
      .filter((item) => item.values.length > 0);
  }

  if (!raw.length) return null;
  const allValues = raw.flatMap((item) => item.values);
  const useSum = allValues.every((value) => value >= 0) && allValues.some((value) => value > 0);
  const tiles = raw
    .map((item) => ({
      label: item.label,
      color: item.color,
      value: useSum ? sum(item.values) : item.values.length,
    }))
    .filter((tile) => tile.value > 0)
    .sort((a, b) => b.value - a.value);
  return tiles.length ? { tiles, mode: useSum ? "sum" : "count", by } : null;
}

function squarify(tiles: TreemapTile[], x: number, y: number, width: number, height: number): TreemapRect[] {
  const total = sum(tiles.map((tile) => tile.value));
  if (!(total > 0) || !(width > 0) || !(height > 0)) return [];
  const items = tiles.map((tile) => ({ tile, area: (tile.value / total) * width * height })).filter((item) => item.area > 0);
  const rects: TreemapRect[] = [];
  let index = 0;
  let cx = x;
  let cy = y;
  let cw = width;
  let ch = height;

  const worst = (row: typeof items, side: number): number => {
    const areaSum = sum(row.map((item) => item.area));
    const largest = Math.max(...row.map((item) => item.area));
    const smallest = Math.min(...row.map((item) => item.area));
    if (areaSum <= 0 || largest <= 0 || smallest <= 0 || side <= 0) return Number.POSITIVE_INFINITY;
    return Math.max((side * side * largest) / (areaSum * areaSum), (areaSum * areaSum) / (side * side * smallest));
  };

  while (index < items.length && cw > 0.01 && ch > 0.01) {
    const side = Math.min(cw, ch);
    const row = [items[index]];
    index += 1;
    while (index < items.length && worst([...row, items[index]], side) <= worst(row, side)) {
      row.push(items[index]);
      index += 1;
    }
    const rowArea = sum(row.map((item) => item.area));
    if (cw >= ch) {
      const colWidth = Math.min(cw, rowArea / ch);
      let yy = cy;
      for (const item of row) {
        const rectHeight = Math.min(ch - (yy - cy), item.area / Math.max(colWidth, 0.001));
        rects.push({ tile: item.tile, x: cx, y: yy, w: colWidth, h: Math.max(0, rectHeight), share: item.tile.value / total });
        yy += Math.max(0, rectHeight);
      }
      cx += colWidth;
      cw -= colWidth;
    } else {
      const rowHeight = Math.min(ch, rowArea / cw);
      let xx = cx;
      for (const item of row) {
        const rectWidth = Math.min(cw - (xx - cx), item.area / Math.max(rowHeight, 0.001));
        rects.push({ tile: item.tile, x: xx, y: cy, w: Math.max(0, rectWidth), h: rowHeight, share: item.tile.value / total });
        xx += Math.max(0, rectWidth);
      }
      cy += rowHeight;
      ch -= rowHeight;
    }
  }
  return rects;
}

function radarCountrySeries(panel: PanelModel): { iso3: string; name: string; color: string; values: (number | null)[] }[] | null {
  const axes = radarAxes(panel);
  if (axes.length < 3) return null;
  let chosen: CountryProfile[] = [];
  if (panel.countries.length) {
    chosen = panel.countries
      .map((iso) => profileByIso.get(iso))
      .filter((profile): profile is CountryProfile => !!profile && inScope(profile, panel));
  } else {
    chosen = [...crossSection(primaryY(panel), panel)]
      .sort((a, b) => b.value - a.value)
      .slice(0, RADAR_COUNTRY_LIMIT)
      .map((cell) => profileByIso.get(cell.iso3))
      .filter((profile): profile is CountryProfile => !!profile);
  }
  if (!chosen.length) return null;
  const palette = [COUNTRY_BASE_COLOR, ...COUNTRY_COMPARE_COLORS, "#4f74d8", "#7d9fe8", "#c2673d"];
  const series = chosen.slice(0, RADAR_COUNTRY_LIMIT).map((profile, index) => ({
    iso3: profile.iso3,
    name: profile.name,
    color: palette[index % palette.length],
    values: axes.map((short) => {
      const value = countryNormalized(profile, short, panel);
      return value == null ? null : round1(value);
    }),
  }));
  return series.some((item) => item.values.some((value) => value != null)) ? series : null;
}

// ── Insights par panneau ────────────────────────────────────────────────────

function panelInsight(panel: PanelModel): PanelInsight {
  if (panel.chart === "scatter" || panel.chart === "bubble") {
    const rows = scatterRows(panel);
    const r =
      rows.length >= 3 ? linearRegression(rows.map((row) => row.x), rows.map((row) => row.y)).r : null;
    return { n: rows.length, r, extra: String(panel.year) };
  }
  if (panel.chart === "line" || panel.chart === "area") {
    return { n: crossSection(primaryY(panel), panel).length, r: null, extra: `${FIRST_YEAR}–${endYear(panel)}` };
  }
  if (panel.chart === "bar") {
    return { n: barCells(panel).length, r: null, extra: `${panel.year} · top ${BAR_LIMIT}` };
  }
  if (panel.chart === "groupedBar" || panel.chart === "stackedBar") {
    return { n: barCells(panel).length, r: null, extra: `${panel.year} · top ${MULTI_BAR_LIMIT}` };
  }
  if (panel.chart === "histogram") {
    const data = histogramData(panel);
    const bins = data ? data.edges.length - 1 : 0;
    return { n: crossSection(primaryY(panel), panel).length, r: null, extra: `${bins} bins · ${panel.year}` };
  }
  if (panel.chart === "donut" || panel.chart === "pie") {
    const data = donutData(panel);
    const mode = data?.mode === "count" ? "effectifs" : "somme";
    return { n: data?.labels.length ?? 0, r: null, extra: `${mode} · ${panel.year}` };
  }
  if (panel.chart === "treemap") {
    const data = treemapData(panel);
    const mode = data?.mode === "count" ? "effectifs" : "somme";
    return { n: data?.tiles.length ?? 0, r: null, extra: `${mode} · ${panel.year}` };
  }
  if (panel.chart === "radarCountries") {
    const series = radarCountrySeries(panel);
    return { n: series?.length ?? 0, r: null, extra: `${panel.year} · 0–100` };
  }
  if (panel.chart === "combo") {
    const ys = panelY(panel);
    return { n: barCells(panel).slice(0, COMBO_BAR_LIMIT).length, r: null, extra: `${panel.year} · ${ys.length > 1 ? "2 axes" : "1 var. Y"}` };
  }
  if (panel.chart === "heatmap") {
    return { n: heatmapVariables(panel).length, r: null, extra: `${panel.year} · Pearson` };
  }
  if (panel.chart === "box") {
    return { n: boxData(panel)?.length ?? 0, r: null, extra: `${panel.year} · min/q1/méd/q3/max` };
  }
  const axes = radarAxes(panel);
  return { n: axes.length, r: null, extra: `${panel.year} · 0–100` };
}

// ── Options Chart.js communes ───────────────────────────────────────────────

function legendOptions(display = true) {
  return {
    display,
    position: "bottom" as const,
    labels: {
      color: textColor(),
      boxWidth: 8,
      boxHeight: 8,
      usePointStyle: true,
      font: { size: 9.5 },
      padding: 10,
    },
  };
}

function tooltipOptions() {
  return {
    backgroundColor: "#ffffff",
    borderColor: "#e2e8f0",
    borderWidth: 1,
    titleColor: "#0b1220",
    bodyColor: "#c7d6e6",
    padding: 9,
    cornerRadius: 8,
    displayColors: true,
  };
}

function linearAxis(titleText: string) {
  return {
    type: "linear" as const,
    title: {
      display: true,
      text: titleText,
      color: textColor(),
      font: { size: 10, weight: 600 as const },
      padding: { top: 4 },
    },
    ticks: {
      color: textColor(),
      font: { size: 9.5 },
      maxTicksLimit: 6,
      callback: (value: unknown) => compactNumber(Number(value)),
    },
    grid: { color: gridColor() },
    border: { display: false },
  };
}

function bubbleRadius(size: number | null, maxSize: number): number {
  if (size == null || !Number.isFinite(size) || size <= 0 || maxSize <= 0) return 4;
  return 4 + Math.sqrt(size / maxSize) * 14;
}

// ── Constructeurs de graphiques Chart.js ────────────────────────────────────

function buildScatter(panel: PanelModel): BuildResult {
  const isBubble = panel.chart === "bubble";
  const yShort = primaryY(panel);
  const rows = scatterRows(panel);
  if (!rows.length) {
    return {
      message:
        "Aucun pays ne réunit les deux variables pour cette année. Élargissez les filtres ou activez les valeurs imputées.",
    };
  }

  const maxSize = Math.max(...rows.map((row) => row.size ?? 0), 0);
  const datasets: any[] = [];
  for (const group of groupDefs(panel.group)) {
    const points = rows.filter((row) => groupKeyOfCell(panel, row) === group.value);
    if (!points.length) continue;
    const color = group.color;
    const data = points.map((row) => ({
      x: row.x,
      y: row.y,
      ...(isBubble ? { r: bubbleRadius(row.size, maxSize) } : {}),
      name: row.name,
      iso3: row.iso3,
      size: row.size,
      observed: !row.xImputed && !row.yImputed,
    }));
    datasets.push({
      label: group.label,
      data,
      backgroundColor: withAlpha(color, 0.68),
      borderColor: color,
      borderWidth: 1,
      ...(isBubble
        ? { hoverBorderWidth: 2 }
        : {
            pointRadius: 4.5,
            pointHoverRadius: 6.5,
            pointBorderColor: color,
            pointBackgroundColor: withAlpha(color, 0.68),
          }),
    });
  }

  const minX = Math.min(...rows.map((row) => row.x));
  const maxX = Math.max(...rows.map((row) => row.x));
  if (rows.length >= 3 && maxX > minX) {
    const regression = linearRegression(
      rows.map((row) => row.x),
      rows.map((row) => row.y)
    );
    datasets.push({
      type: "line",
      label: `Tendance OLS (r = ${regression.r.toFixed(2)})`,
      data: [
        { x: minX, y: regression.slope * minX + regression.intercept },
        { x: maxX, y: regression.slope * maxX + regression.intercept },
      ],
      borderColor: "#94a3b8",
      borderDash: [5, 4],
      borderWidth: 1.25,
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false,
      tension: 0,
    });
  }

  const xMeta = indicator(panel.x);
  const yMeta = indicator(yShort);
  const sizeName = isBubble && panel.size !== "none" ? indicatorLabel(panel.size) : null;

  return {
    config: {
      type: isBubble ? "bubble" : "scatter",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 4, right: 8, bottom: 0, left: 0 } },
        interaction: { mode: "nearest", intersect: true },
        scales: {
          x: linearAxis(axisTitle(panel.x)),
          y: linearAxis(axisTitle(yShort)),
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              title: (items: any[]) => items[0]?.raw?.name ?? "",
              label: (context: any) => {
                const raw = context.raw ?? {};
                const lines = [
                  `${xMeta.name} : ${formatValue(Number(raw.x), panel.x)}`,
                  `${yMeta.name} : ${formatValue(Number(raw.y), yShort)}`,
                ];
                if (sizeName && raw.size != null) {
                  lines.push(`${sizeName} : ${formatValue(Number(raw.size), panel.size)}`);
                }
                return lines;
              },
            },
          },
        },
      },
    },
  };
}

function buildLine(panel: PanelModel, filled: boolean): BuildResult {
  const series = lineSeries(panel);
  if (!series.length) {
    return { message: "Pas assez de données pour tracer une évolution sur cette période." };
  }
  const to = endYear(panel);
  const ys = panelY(panel);
  const yTitle = ys.length > 1 ? "Valeurs (unités multiples)" : axisTitle(ys[0]);
  const shorts = series.map((item) => item.short);

  return {
    config: {
      type: "line",
      data: {
        datasets: series.map((item) => ({
          label: item.label,
          data: item.points.map((point) => ({ x: point.x, y: point.y })),
          borderColor: item.color,
          backgroundColor: withAlpha(item.color, filled ? 0.18 : 0.08),
          borderWidth: item.dashed ? 1.5 : 2,
          borderDash: item.dashed ? [5, 4] : undefined,
          pointRadius: 0,
          pointHoverRadius: 4,
          fill: filled && !item.dashed,
          tension: 0.28,
          spanGaps: true,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 6, right: 8, bottom: 0, left: 0 } },
        interaction: { mode: "nearest", intersect: false },
        scales: {
          x: {
            type: "linear",
            min: FIRST_YEAR,
            max: to,
            title: {
              display: true,
              text: "Année",
              color: textColor(),
              font: { size: 10, weight: 600 },
            },
            ticks: {
              color: textColor(),
              font: { size: 9.5 },
              stepSize: 5,
              callback: (value: unknown) => String(Math.round(Number(value))),
            },
            grid: { color: gridColor() },
            border: { display: false },
          },
          y: linearAxis(yTitle),
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              label: (context: any) => {
                const label = context.dataset?.label ?? "";
                const value = Number(context.parsed?.y);
                const short = shorts[context.datasetIndex] ?? ys[0];
                return `${label} : ${formatValue(value, short)}`;
              },
            },
          },
        },
      },
    },
  };
}

function buildBar(panel: PanelModel): BuildResult {
  const short = primaryY(panel);
  const cells = barCells(panel);
  if (!cells.length) {
    return { message: "Aucun pays ne dispose de cette variable pour cette année. Changez d'année ou de variable." };
  }
  const top = cells.slice(0, BAR_LIMIT);
  const datasets: any[] = [];
  for (const group of groupDefs(panel.group)) {
    const data = top.map((cell) => (groupKeyOfCell(panel, cell) === group.value ? cell.value : null));
    if (!data.some((value) => value != null)) continue;
    datasets.push({
      label: group.label,
      data,
      backgroundColor: withAlpha(group.color, 0.78),
      borderColor: group.color,
      borderWidth: 1,
      borderRadius: 4,
      borderSkipped: false,
      maxBarThickness: 15,
      // One non-null value per country: keep every bar aligned on the same
      // slot instead of staggering it across empty group slots.
      grouped: false,
    });
  }

  return {
    config: {
      type: "bar",
      data: { labels: top.map((cell) => cell.name), datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: "y",
        layout: { padding: { top: 2, right: 8, bottom: 0, left: 0 } },
        interaction: { mode: "nearest", intersect: true },
        scales: {
          x: linearAxis(axisTitle(short)),
          y: {
            ticks: { color: textColor(), font: { size: 9.5 }, autoSkip: false },
            grid: { display: false },
            border: { display: false },
          },
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              title: (items: any[]) => items[0]?.label ?? "",
              label: (context: any) =>
                `${context.dataset?.label ?? ""} : ${formatValue(Number(context.parsed?.x), short)}`,
            },
          },
        },
      },
    },
  };
}

function buildMultiBar(panel: PanelModel, stacked: boolean): BuildResult {
  const ys = panelY(panel);
  const cells = barCells(panel);
  if (!cells.length) {
    return { message: "Aucun pays ne dispose de la première variable Y pour cette année." };
  }
  const top = cells.slice(0, MULTI_BAR_LIMIT);
  const valueMaps = ys.map(
    (short) => new Map(crossSection(short, panel).map((cell) => [cell.iso3, cell.value] as const))
  );
  const datasets = ys.map((short, index) => ({
    label: shortLabel(short),
    data: top.map((cell) => valueMaps[index].get(cell.iso3) ?? null),
    backgroundColor: withAlpha(COLORS[index % COLORS.length], 0.75),
    borderColor: COLORS[index % COLORS.length],
    borderWidth: 1,
    borderRadius: stacked ? 0 : 4,
    borderSkipped: false,
    maxBarThickness: 14,
    ...(stacked ? { stack: "stack-0" } : {}),
  }));

  return {
    config: {
      type: "bar",
      data: { labels: top.map((cell) => cell.name), datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: "y",
        layout: { padding: { top: 2, right: 8, bottom: 0, left: 0 } },
        interaction: { mode: "nearest", intersect: true },
        scales: {
          x: { ...linearAxis("Valeurs"), stacked },
          y: {
            stacked,
            ticks: { color: textColor(), font: { size: 9.5 }, autoSkip: false },
            grid: { display: false },
            border: { display: false },
          },
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              title: (items: any[]) => items[0]?.label ?? "",
              label: (context: any) => {
                const short = ys[context.datasetIndex] ?? primaryY(panel);
                return `${context.dataset?.label ?? ""} : ${formatValue(Number(context.parsed?.x), short)}`;
              },
            },
          },
        },
      },
    },
  };
}

function buildHistogram(panel: PanelModel): BuildResult {
  const data = histogramData(panel);
  if (!data) {
    return { message: "Pas assez de valeurs pour construire un histogramme (minimum 2 pays)." };
  }
  return {
    config: {
      type: "bar",
      data: {
        labels: data.labels,
        datasets: data.datasets.map((dataset) => ({
          label: dataset.label,
          data: dataset.counts,
          backgroundColor: withAlpha(dataset.color, 0.72),
          borderColor: dataset.color,
          borderWidth: 1,
          borderRadius: 3,
          borderSkipped: false,
          stack: "hist",
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 2, right: 8, bottom: 0, left: 0 } },
        interaction: { mode: "nearest", intersect: true },
        scales: {
          x: {
            stacked: true,
            ticks: {
              color: textColor(),
              font: { size: 8.5 },
              maxRotation: 40,
              minRotation: 0,
              autoSkip: true,
              maxTicksLimit: 10,
            },
            grid: { display: false },
            border: { display: false },
          },
          y: {
            stacked: true,
            title: {
              display: true,
              text: "Nombre de pays",
              color: textColor(),
              font: { size: 9.5, weight: 600 },
            },
            ticks: { color: textColor(), font: { size: 9 }, precision: 0 },
            grid: { color: gridColor() },
            border: { display: false },
          },
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              title: (items: any[]) => `Bin ${items[0]?.label ?? ""}`,
              label: (context: any) => `${context.dataset?.label ?? ""} : ${context.parsed?.y ?? 0} pays`,
            },
          },
        },
      },
    },
  };
}

/** Étiquettes de pourcentage dessinées directement sur les secteurs. */
const sliceLabelsPlugin = {
  id: "studioSliceLabels",
  afterDatasetsDraw(chart: any) {
    const meta = chart.getDatasetMeta(0);
    const values: number[] = (chart.data?.datasets?.[0]?.data ?? []).map((value: unknown) => Number(value));
    const total = values.reduce((acc, value) => acc + (Number.isFinite(value) && value > 0 ? value : 0), 0);
    if (!meta?.data?.length || !(total > 0)) return;
    const ctx = chart.ctx as CanvasRenderingContext2D;
    ctx.save();
    ctx.font = "700 9.5px Plus Jakarta Sans, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    meta.data.forEach((arc: any, index: number) => {
      const value = values[index];
      if (!Number.isFinite(value) || value <= 0) return;
      const share = value / total;
      if (share < 0.055) return;
      const angle = (arc.startAngle + arc.endAngle) / 2;
      const radius = (arc.innerRadius + arc.outerRadius) / 2;
      const x = arc.x + Math.cos(angle) * radius;
      const y = arc.y + Math.sin(angle) * radius;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const label = `${Math.round(share * 100)} %`;
      const width = ctx.measureText(label).width + 8;
      ctx.fillStyle = "rgba(11, 18, 32, 0.58)";
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y - 7, width, 14, 7);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, x, y + 0.5);
    });
    ctx.restore();
  },
};

function buildPieLike(panel: PanelModel, chart: "donut" | "pie"): BuildResult {
  const data = donutData(panel);
  if (!data) {
    return { message: "Pas assez de données pour calculer une répartition." };
  }
  return {
    config: {
      type: chart === "pie" ? "pie" : "doughnut",
      data: {
        labels: data.labels,
        datasets: [
          {
            data: data.values,
            backgroundColor: data.colors.map((color) => withAlpha(color, 0.86)),
            borderColor: "#ffffff",
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        ...(chart === "donut" ? { cutout: "58%" } : {}),
        layout: { padding: { top: 4, right: 6, bottom: 0, left: 6 } },
        plugins: {
          legend: {
            ...legendOptions(),
            position: "bottom" as const,
            labels: { ...legendOptions().labels, font: { size: 8.5 }, padding: 6 },
          },
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              label: (context: any) => {
                const value = Number(context.raw);
                const total = data.values.reduce((acc, item) => acc + item, 0);
                const share = total > 0 ? ` (${((value / total) * 100).toFixed(1).replace(".", ",")} %)` : "";
                const formatted = data.mode === "sum" ? compactNumber(value) : `${value} pays`;
                return `${context.label ?? ""} : ${formatted}${share}`;
              },
            },
          },
        },
      },
      plugins: [sliceLabelsPlugin],
    },
  };
}

function buildDonut(panel: PanelModel): BuildResult {
  return buildPieLike(panel, "donut");
}

function buildPie(panel: PanelModel): BuildResult {
  return buildPieLike(panel, "pie");
}

function buildCombo(panel: PanelModel): BuildResult {
  const ys = panelY(panel);
  if (ys.length < 2) {
    return {
      message:
        "Le combo superpose une courbe : ajoutez une 2e variable Y dans le panneau « Visualisation » (1re Y = barres, 2e Y = courbe).",
    };
  }
  const [yBar, yLine] = ys;
  const cells = barCells(panel);
  if (!cells.length) {
    return { message: "Aucun pays ne dispose de la première variable Y pour cette année." };
  }
  const top = cells.slice(0, COMBO_BAR_LIMIT);
  const lineMap = new Map(crossSection(yLine, panel).map((cell) => [cell.iso3, cell.value] as const));
  const labels = top.map((cell) => cell.name);
  const barMeta = indicator(yBar);
  const lineMeta = indicator(yLine);

  return {
    config: {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: `${shortLabel(yBar)} (barres)`,
            data: top.map((cell) => cell.value),
            yAxisID: "y",
            backgroundColor: withAlpha("#1d4ed8", 0.76),
            borderColor: "#1d4ed8",
            borderWidth: 1,
            borderRadius: 5,
            borderSkipped: false,
            maxBarThickness: 24,
            order: 2,
          },
          {
            type: "line",
            label: `${shortLabel(yLine)} (courbe)`,
            data: top.map((cell) => lineMap.get(cell.iso3) ?? null),
            yAxisID: "y1",
            borderColor: "#b45309",
            backgroundColor: "#b45309",
            borderWidth: 2.2,
            pointRadius: 3,
            pointHoverRadius: 5,
            pointBackgroundColor: "#ffffff",
            pointBorderColor: "#b45309",
            pointBorderWidth: 1.6,
            tension: 0.25,
            spanGaps: true,
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 4, right: 4, bottom: 0, left: 0 } },
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            ticks: {
              color: textColor(),
              font: { size: 8.5 },
              autoSkip: false,
              maxRotation: 38,
              minRotation: 28,
            },
            grid: { display: false },
            border: { display: false },
          },
          y: {
            ...linearAxis(axisTitle(yBar)),
            position: "left",
          },
          y1: {
            ...linearAxis(axisTitle(yLine)),
            position: "right",
            grid: { display: false },
          },
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              title: (items: any[]) => items[0]?.label ?? "",
              label: (context: any) => {
                const value = Number(context.raw);
                if (context.dataset?.yAxisID === "y1") {
                  return `${lineMeta.name} : ${formatValue(value, yLine)}`;
                }
                return `${barMeta.name} : ${formatValue(value, yBar)}`;
              },
            },
          },
        },
      },
    },
  };
}

function buildRadarCountries(panel: PanelModel): BuildResult {
  const axes = radarAxes(panel);
  if (axes.length < 3) {
    return { message: "Le radar pays nécessite au moins 3 variables disponibles dans le jeu de données." };
  }
  const series = radarCountrySeries(panel);
  if (!series) {
    return { message: "Aucune donnée normalisable pour cette sélection de pays." };
  }
  const datasets: any[] = series.map((item) => ({
    label: item.name,
    data: item.values,
    borderColor: item.color,
    backgroundColor: withAlpha(item.color, 0.14),
    borderWidth: 2,
    pointRadius: 2.5,
    pointHoverRadius: 4.5,
    pointBackgroundColor: item.color,
    pointBorderColor: item.color,
    fill: series.length === 1,
    spanGaps: false,
  }));
  if (series.length === 1) {
    const reference = axes.map((short) => {
      const value = peerNormalizedMean(short, panel);
      return value == null ? null : round1(value);
    });
    if (reference.some((value) => value != null)) {
      datasets.push({
        label: panel.region === "all" && panel.income === "all" ? "Moyenne Afrique" : "Moyenne du périmètre",
        data: reference,
        borderColor: "#94a3b8",
        backgroundColor: "rgba(148, 163, 184, 0.08)",
        borderWidth: 1.6,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 3,
        fill: false,
        spanGaps: false,
      });
    }
  }

  const options: any = radarOpts();
  options.scales.r.min = 0;
  options.scales.r.max = 100;
  options.scales.r.ticks = { display: false, backdropColor: "transparent" };
  options.scales.r.pointLabels = {
    ...(options.scales.r.pointLabels || {}),
    font: { size: 8.5, weight: 600 },
  };
  options.layout = { padding: { top: 4, bottom: 4, left: 26, right: 26 } };
  options.plugins = {
    ...(options.plugins || {}),
    legend: legendOptions(),
    tooltip: {
      ...tooltipOptions(),
      callbacks: {
        label: (context: any) => {
          const value = Number(context.raw);
          return Number.isFinite(value) ? `${context.dataset?.label ?? ""} : ${value.toFixed(1)} / 100` : "";
        },
      },
    },
  };

  return {
    config: {
      type: "radar",
      data: { labels: axes.map((short) => shortLabel(short)), datasets },
      options,
    },
  };
}

function buildRadar(panel: PanelModel): BuildResult {
  const axes = radarAxes(panel);
  if (axes.length < 3) {
    return { message: "Le radar nécessite au moins 3 variables Y disponibles dans le jeu de données." };
  }
  const datasets: any[] = [];
  if (panel.group === "pole") {
    const data = axes.map((short) => {
      const mean = normalizedMean(short, "pole", null, panel);
      return mean == null ? null : round1(mean);
    });
    if (data.every((value) => value == null)) {
      return { message: "Aucune donnée normalisable pour cette sélection." };
    }
    datasets.push({
      label: "Moyenne Afrique",
      data,
      borderColor: "#1d4ed8",
      backgroundColor: "rgba(227, 176, 75, 0.16)",
      borderWidth: 2,
      pointRadius: 3,
      pointHoverRadius: 4.5,
      pointBackgroundColor: axes.map((short) => POLE_COLORS[poleOf(short)] ?? COLORS[0]),
      pointBorderColor: axes.map((short) => POLE_COLORS[poleOf(short)] ?? COLORS[0]),
      fill: true,
      spanGaps: false,
    });
  } else {
    for (const group of groupDefs(panel.group)) {
      const data = axes.map((short) => {
        const mean = normalizedMean(short, panel.group, group.value, panel);
        return mean == null ? null : round1(mean);
      });
      if (data.every((value) => value == null)) continue;
      datasets.push({
        label: group.label,
        data,
        borderColor: group.color,
        backgroundColor: withAlpha(group.color, 0.14),
        borderWidth: 2,
        pointRadius: 2.5,
        pointHoverRadius: 4,
        pointBackgroundColor: group.color,
        pointBorderColor: group.color,
        fill: true,
        spanGaps: false,
      });
    }
  }
  if (!datasets.length) {
    return { message: "Aucune donnée normalisable pour cette sélection." };
  }

  const options: any = radarOpts();
  options.scales.r.min = 0;
  options.scales.r.max = 100;
  options.scales.r.ticks = { display: false, backdropColor: "transparent" };
  options.scales.r.pointLabels = {
    ...(options.scales.r.pointLabels || {}),
    font: { size: 9, weight: 600 },
  };
  options.layout = { padding: { top: 4, bottom: 4, left: 24, right: 24 } };
  options.plugins = {
    ...(options.plugins || {}),
    legend: legendOptions(),
    tooltip: {
      ...tooltipOptions(),
      callbacks: {
        label: (context: any) => {
          const value = Number(context.raw);
          return Number.isFinite(value) ? `${context.dataset?.label ?? ""} : ${value.toFixed(1)} / 100` : "";
        },
      },
    },
  };

  return {
    config: {
      type: "radar",
      data: { labels: axes.map((short) => shortLabel(short)), datasets },
      options,
    },
  };
}

function buildPolar(panel: PanelModel): BuildResult {
  const axes = radarAxes(panel);
  if (axes.length < 2) {
    return { message: "L'aire polaire nécessite au moins 2 variables disponibles." };
  }
  let datasets: any[] = [];
  if (panel.group === "pole") {
    const data = axes.map((short) => {
      const mean = normalizedMean(short, "pole", null, panel);
      return mean == null ? 0 : round1(mean);
    });
    datasets.push({
      label: "Moyenne Afrique",
      data,
      backgroundColor: axes.map((short) => withAlpha(POLE_COLORS[poleOf(short)] ?? COLORS[0], 0.65)),
      borderColor: axes.map((short) => POLE_COLORS[poleOf(short)] ?? COLORS[0]),
      borderWidth: 1,
    });
  } else {
    for (const group of groupDefs(panel.group)) {
      const data = axes.map((short) => {
        const mean = normalizedMean(short, panel.group, group.value, panel);
        return mean == null ? 0 : round1(mean);
      });
      if (data.every((value) => value === 0)) continue;
      datasets.push({
        label: group.label,
        data,
        backgroundColor: withAlpha(group.color, 0.3),
        borderColor: group.color,
        borderWidth: 1.5,
      });
    }
  }
  if (!datasets.length) {
    return { message: "Aucune donnée normalisable pour cette sélection." };
  }

  return {
    config: {
      type: "polarArea",
      data: { labels: axes.map((short) => shortLabel(short)), datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 4, right: 8, bottom: 0, left: 8 } },
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { display: false, backdropColor: "transparent" },
            grid: { color: gridColor() },
            angleLines: { color: gridColor() },
            pointLabels: { color: textColor(), font: { size: 9, weight: 600 } },
          },
        },
        plugins: {
          legend: legendOptions(),
          tooltip: {
            ...tooltipOptions(),
            callbacks: {
              label: (context: any) =>
                `${context.label ?? ""} — ${context.dataset?.label ?? ""} : ${Number(context.raw).toFixed(1)} / 100`,
            },
          },
        },
      },
    },
  };
}

function buildPanelConfig(panel: PanelModel): BuildResult {
  if (!indicatorByShort.has(panel.x) || !panelY(panel).every((short) => indicatorByShort.has(short))) {
    return { message: "Sélectionnez des variables valides dans le panneau de configuration." };
  }
  try {
    switch (panel.chart) {
      case "scatter":
      case "bubble":
        return buildScatter(panel);
      case "line":
        return buildLine(panel, false);
      case "area":
        return buildLine(panel, true);
      case "combo":
        return buildCombo(panel);
      case "bar":
        return buildBar(panel);
      case "groupedBar":
        return buildMultiBar(panel, false);
      case "stackedBar":
        return buildMultiBar(panel, true);
      case "histogram":
        return buildHistogram(panel);
      case "donut":
        return buildDonut(panel);
      case "pie":
        return buildPie(panel);
      case "radar":
        return buildRadar(panel);
      case "radarCountries":
        return buildRadarCountries(panel);
      case "polarArea":
        return buildPolar(panel);
      default:
        return { message: "Type de graphique non pris en charge." };
    }
  } catch (error) {
    console.error("[studio] construction du graphique", error);
    return { message: "Impossible de tracer ce graphique avec la sélection courante." };
  }
}

// ── Rendu custom SVG : heatmap & boîtes à moustaches ────────────────────────

function corrColor(value: number): string {
  if (!Number.isFinite(value)) return "#efe8da";
  const clamped = Math.max(-1, Math.min(1, value));
  const base = [246, 241, 231];
  const target = clamped >= 0 ? [217, 85, 43] : [14, 116, 144];
  const weight = Math.pow(Math.abs(clamped), 0.9);
  const rgb = base.map((channel, index) => Math.round(channel + (target[index] - channel) * weight));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function corrTextColor(value: number): string {
  if (!Number.isFinite(value)) return "#748399";
  return "#0b1220";
}

function buildHeatmapSvg(data: HeatmapData): string {
  const n = data.vars.length;
  const labelWidth = 104;
  const cell = 52;
  const rowHeight = 32;
  const top = 36;
  const width = labelWidth + n * cell + 12;
  const height = top + n * rowHeight + 12;
  const parts: string[] = [];
  parts.push(
    `<svg viewBox="0 0 ${width} ${height}" class="block h-full w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Matrice de corrélation de Pearson" xmlns="http://www.w3.org/2000/svg">`
  );
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#ffffff"/>`);

  data.vars.forEach((short, index) => {
    const center = labelWidth + index * cell + cell / 2;
    parts.push(
      `<text x="${center}" y="${top - 12}" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="7.5" font-weight="700" fill="#5b6b80">${esc(truncate(shortLabel(short), 11))}</text>`
    );
  });

  for (let row = 0; row < n; row++) {
    const y = top + row * rowHeight;
    parts.push(
      `<text x="${labelWidth - 8}" y="${y + rowHeight / 2 + 3}" text-anchor="end" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="8.5" font-weight="600" fill="#0b1220">${esc(truncate(shortLabel(data.vars[row]), 14))}</text>`
    );
    for (let col = 0; col < n; col++) {
      const x = labelWidth + col * cell;
      const value = data.matrix[row][col];
      const sample = data.samples[row][col];
      const isDiagonal = row === col;
      const fill = isDiagonal ? "#e7e0d2" : corrColor(value);
      const text = isDiagonal ? "1.00" : Number.isFinite(value) ? value.toFixed(2) : "–";
      const foreground = isDiagonal ? "#748399" : corrTextColor(value);
      const title = `${shortLabel(data.vars[row])} × ${shortLabel(data.vars[col])} — r = ${Number.isFinite(value) ? value.toFixed(2) : "n/a"} (n = ${sample})`;
      parts.push(
        `<g><title>${esc(title)}</title><rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${rowHeight - 4}" rx="4" fill="${fill}"/><text x="${x + cell / 2}" y="${y + rowHeight / 2 + 3.5}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700" fill="${foreground}">${text}</text></g>`
      );
    }
  }
  parts.push(
    `<text x="${labelWidth}" y="${height - 3}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="7.5" fill="#5b6b80">Pearson · bleu = négatif · or = positif</text>`
  );
  parts.push("</svg>");
  return parts.join("");
}

function buildBoxSvg(boxes: BoxDatum[]): string {
  const width = 560;
  const height = 300;
  const left = 54;
  const right = 14;
  const top = 16;
  const bottom = 46;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const summaries = boxes.map((box) => ({ ...box, summary: summarize(box.values) }));
  let min = Math.min(...summaries.map((item) => item.summary.min));
  let max = Math.max(...summaries.map((item) => item.summary.max));
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "";
  if (max === min) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.08;
  min -= pad;
  max += pad;
  const yScale = (value: number) => top + ((max - value) / (max - min)) * plotHeight;
  const slot = plotWidth / summaries.length;
  const boxWidth = Math.max(14, Math.min(46, slot * 0.46));

  const parts: string[] = [];
  parts.push(
    `<svg viewBox="0 0 ${width} ${height}" class="block h-full w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Boîtes à moustaches par groupe" xmlns="http://www.w3.org/2000/svg">`
  );
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#ffffff"/>`);

  for (let tick = 0; tick <= 4; tick++) {
    const value = min + ((max - min) * tick) / 4;
    const y = yScale(value);
    parts.push(
      `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${left - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="8" fill="#5b6b80">${compactNumber(value)}</text>`
    );
  }

  summaries.forEach((item, index) => {
    const center = left + slot * (index + 0.5);
    const { summary, color } = item;
    const yMin = yScale(summary.min);
    const yMax = yScale(summary.max);
    const yQ1 = yScale(summary.q1);
    const yQ3 = yScale(summary.q3);
    const yMedian = yScale(summary.median);
    const title = `${item.label} — n=${summary.n} · médiane ${compactNumber(summary.median)} · min ${compactNumber(summary.min)} · max ${compactNumber(summary.max)}`;
    parts.push(`<g><title>${esc(title)}</title>`);
    parts.push(
      `<line x1="${center}" y1="${yMin.toFixed(1)}" x2="${center}" y2="${yMax.toFixed(1)}" stroke="${color}" stroke-width="1.4"/>`
    );
    parts.push(
      `<line x1="${(center - 9).toFixed(1)}" y1="${yMin.toFixed(1)}" x2="${(center + 9).toFixed(1)}" y2="${yMin.toFixed(1)}" stroke="${color}" stroke-width="1.4"/>`
    );
    parts.push(
      `<line x1="${(center - 9).toFixed(1)}" y1="${yMax.toFixed(1)}" x2="${(center + 9).toFixed(1)}" y2="${yMax.toFixed(1)}" stroke="${color}" stroke-width="1.4"/>`
    );
    const rectY = Math.min(yQ1, yQ3);
    const rectH = Math.max(2, Math.abs(yQ1 - yQ3));
    parts.push(
      `<rect x="${(center - boxWidth / 2).toFixed(1)}" y="${rectY.toFixed(1)}" width="${boxWidth.toFixed(1)}" height="${rectH.toFixed(1)}" rx="2" fill="${withAlpha(color, 0.3)}" stroke="${color}" stroke-width="1.4"/>`
    );
    parts.push(
      `<line x1="${(center - boxWidth / 2).toFixed(1)}" y1="${yMedian.toFixed(1)}" x2="${(center + boxWidth / 2).toFixed(1)}" y2="${yMedian.toFixed(1)}" stroke="${color}" stroke-width="2.2"/>`
    );
    summary.outliers.forEach((outlier) => {
      const oy = yScale(outlier);
      parts.push(`<circle cx="${center}" cy="${oy.toFixed(1)}" r="2.3" fill="${withAlpha(color, 0.9)}"/>`);
    });
    parts.push("</g>");
    parts.push(
      `<text x="${center}" y="${height - bottom + 18}" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="8.5" font-weight="600" fill="#0b1220">${esc(truncate(item.label, 13))}</text>`
    );
    parts.push(
      `<text x="${center}" y="${height - bottom + 31}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.5" fill="#5b6b80">n=${summary.n}</text>`
    );
  });

  parts.push(
    `<line x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}" stroke="#e2e8f0" stroke-width="1"/>`
  );
  parts.push("</svg>");
  return parts.join("");
}

function hexIsLight(hex: string): boolean {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((char) => char + char).join("") : clean;
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return false;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 168;
}

function buildTreemapSvg(data: TreemapData): string {
  const width = 560;
  const height = 300;
  const gap = 2;
  const rects = squarify(data.tiles, 0, 0, width, height);
  const parts: string[] = [];
  parts.push(
    `<svg viewBox="0 0 ${width} ${height}" class="block h-full w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Treemap des poids relatifs" xmlns="http://www.w3.org/2000/svg">`
  );
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#ffffff"/>`);

  rects.forEach((rect) => {
    const x = rect.x + gap / 2;
    const y = rect.y + gap / 2;
    const w = Math.max(1, rect.w - gap);
    const h = Math.max(1, rect.h - gap);
    if (w < 2 || h < 2) return;
    const share = Math.round(rect.share * 100);
    const fill = withAlpha(rect.tile.color, 0.9);
    const foreground = hexIsLight(rect.tile.color) ? "#0b1220" : "#ffffff";
    const valueText = data.mode === "sum" ? compactNumber(rect.tile.value) : `${rect.tile.value} val.`;
    const title = `${rect.tile.label} — ${valueText} (${share} %)`;
    parts.push(`<g><title>${esc(title)}</title>`);
    parts.push(
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}"/>`
    );
    const labelRoom = Math.max(0, Math.floor((w - 14) / 5.4));
    if (labelRoom >= 3 && h >= 22) {
      const name = truncate(rect.tile.label, Math.min(labelRoom, 26));
      parts.push(
        `<text x="${(x + 8).toFixed(1)}" y="${(y + 16).toFixed(1)}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="10" font-weight="700" fill="${foreground}">${esc(name)}</text>`
      );
    }
    if (h >= 40 && w >= 92) {
      const detail = `${valueText} · ${share} %`;
      parts.push(
        `<text x="${(x + 8).toFixed(1)}" y="${(y + 31).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="600" fill="${foreground}" opacity="0.86">${esc(detail)}</text>`
      );
    } else if (h >= 24 && w >= 50 && share >= 4) {
      parts.push(
        `<text x="${(x + w - 8).toFixed(1)}" y="${(y + 16).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="700" fill="${foreground}" opacity="0.86">${share} %</text>`
      );
    }
    parts.push("</g>");
  });

  parts.push("</svg>");
  return parts.join("");
}

function renderCustomPanel(panel: PanelModel): BuildResult {
  try {
    if (panel.chart === "heatmap") {
      const data = heatmapData(panel);
      if (!data) return { message: "La heatmap nécessite au moins 2 variables valides (X + Y)." };
      return { svg: buildHeatmapSvg(data) };
    }
    if (panel.chart === "treemap") {
      const data = treemapData(panel);
      if (!data) return { message: "Pas assez de données pour dessiner un treemap (valeurs positives requises ou effectifs)." };
      return { svg: buildTreemapSvg(data) };
    }
    const boxes = boxData(panel);
    if (!boxes) return { message: "Pas assez de valeurs (minimum 2) pour dessiner des boîtes à moustaches." };
    return { svg: buildBoxSvg(boxes) };
  } catch (error) {
    console.error("[studio] rendu SVG", error);
    return { message: "Impossible de dessiner ce graphique SVG." };
  }
}

// ── Rendu de la grille de panneaux ──────────────────────────────────────────

const ICONS = {
  config:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h4M12 7h8M4 17h8M16 17h4"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/></svg>',
  duplicate:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  up: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14l6-6 6 6"/></svg>',
  down: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10l6 6 6-6"/></svg>',
  width:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="1.6"/><path d="M12 5v14"/></svg>',
  trash:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/></svg>',
  csv: '<svg width="12" height="12"><use href="#ic-filetype-csv"/></svg>',
  svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 10.5L12 15l4.5-4.5"/><path d="M5 21h14"/></svg>',
};

function iconButton(
  action: string,
  label: string,
  icon: string,
  options: { disabled?: boolean } = {}
): string {
  return `<button type="button" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}"${
    options.disabled ? " disabled" : ""
  } class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-cyan disabled:cursor-not-allowed disabled:opacity-25">${icon}</button>`;
}

function insightHtml(panel: PanelModel): string {
  const insight = panelInsight(panel);
  const unit =
    panel.chart === "heatmap"
      ? "var."
      : panel.chart === "donut" || panel.chart === "pie"
        ? "gr."
        : panel.chart === "box"
          ? "boîtes"
          : panel.chart === "treemap"
            ? "tuiles"
            : panel.chart === "radar" || panel.chart === "polarArea"
              ? "axes"
              : "pays";
  const parts = [
    `<span class="inline-flex items-baseline gap-1"><b class="num text-2xs font-bold text-ink">${insight.n}</b>${unit}</span>`,
  ];
  if (insight.r != null) {
    const tone = insight.r >= 0 ? "text-cyan" : "text-error";
    parts.push(
      `<span class="inline-flex items-baseline gap-1" title="${esc(describeCorrelation(insight.r))}">r = <b class="num ${tone}">${insight.r >= 0 ? "+" : ""}${insight.r.toFixed(2)}</b></span>`
    );
  }
  parts.push(`<span class="num text-muted/80">${esc(insight.extra)}</span>`);
  return parts.join('<span class="text-muted/30">·</span>');
}

function scopeChipHtml(label: string, title: string): string {
  return `<button type="button" data-action="config" title="${esc(title)}" class="max-w-[148px] truncate rounded border border-cyan/25 bg-cyan/[0.06] px-1.5 py-[1px] font-mono text-2xs font-semibold text-cyan/90 transition-colors hover:border-cyan/50 hover:text-cyan">${esc(label)}</button>`;
}

function chipsHtml(panel: PanelModel): string {
  const ys = panelY(panel);
  const shown = ys.slice(0, 3);
  const chips = shown
    .map(
      (short) =>
        `<button type="button" data-action="config" title="${esc(indicator(short).name)} — configurer les variables" class="max-w-[124px] truncate rounded border border-border/80 bg-surface-2/50 px-1.5 py-[1px] font-mono text-2xs font-semibold text-muted transition-colors hover:border-cyan/50 hover:text-cyan">${esc(shortLabel(short))}</button>`
    )
    .join("");
  const more = ys.length > shown.length ? `<span class="font-mono text-2xs text-muted/70">+${ys.length - shown.length}</span>` : "";
  const region = panel.region === "all" ? "Toutes régions" : REGION_LABELS[panel.region] ?? panel.region;
  const income = panel.income === "all" ? "Tous revenus" : INCOME_LABELS[panel.income] ?? panel.income;
  const countriesLabel =
    panel.countries.length === 0
      ? "Tous pays"
      : panel.countries.length === 1
        ? profileByIso.get(panel.countries[0])?.name ?? panel.countries[0]
        : `${panel.countries.length} pays`;
  const scopeChips = [
    scopeChipHtml(String(panel.year), `Année ${panel.year}`),
    scopeChipHtml(region, `Région : ${region}`),
    scopeChipHtml(income, `Revenu : ${income}`),
    scopeChipHtml(countriesLabel, `Pays : ${countriesLabel}`),
    scopeChipHtml(
      panel.includeImputed ? "ML inclus" : "Observé seul",
      panel.includeImputed ? "Valeurs imputées incluses" : "Valeurs imputées exclues"
    ),
  ].join("");
  return `<span class="inline-flex min-w-0 flex-wrap items-center gap-1">${chips}${more}<span class="mx-0.5 h-2.5 w-px shrink-0 bg-border"></span>${scopeChips}</span>`;
}

function panelCardHtml(panel: PanelModel, index: number, total: number): string {
  const isActive = panel.id === activePanelId;
  const custom = isCustomType(panel.chart);
  const activeClass = isActive ? "border-cyan/60 ring-1 ring-cyan/20" : "border-border hover:border-border/90";
  const heightClass = "h-[260px] sm:h-[300px] xl:h-[340px]";
  const title = displayTitle(panel);
  const subtitle = panelSubtitle(panel);

  return `<article data-panel-id="${panel.id}" data-panel-chart="${panel.chart}" class="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-surface/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-colors ${activeClass}">
    <header class="flex items-start gap-2 border-b border-border/70 px-3 py-2.5">
      <div class="min-w-0 flex-1">
        <button type="button" data-action="activate" class="flex w-full min-w-0 items-start gap-2 text-left" title="Activer ce panneau pour l'export">
          <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${CHART_DOTS[panel.chart]} shadow-[0_0_8px_rgba(34,211,238,0.65)]"></span>
          <span class="min-w-0">
            <span class="flex min-w-0 items-center gap-1.5">
              <span class="truncate font-display text-xs font-bold tracking-tight text-ink">${esc(title)}</span>
              <span class="shrink-0 rounded border border-border bg-surface-2/60 px-1 py-[1px] font-mono text-2xs font-bold uppercase tracking-wide text-muted">${CHART_LABELS[panel.chart]}</span>
            </span>
            <span class="mt-0.5 block truncate text-2xs font-medium text-muted">${esc(subtitle)}</span>
          </span>
        </button>
        <div class="mt-1 min-w-0 pl-3.5">${chipsHtml(panel)}</div>
      </div>
      <div class="flex shrink-0 items-center gap-0.5">
        ${iconButton("config", "Configurer le panneau", ICONS.config)}
        ${iconButton("duplicate", "Dupliquer", ICONS.duplicate)}
        ${iconButton("up", "Monter", ICONS.up, { disabled: index === 0 })}
        ${iconButton("down", "Descendre", ICONS.down, { disabled: index === total - 1 })}
        ${iconButton("remove", "Supprimer le panneau", ICONS.trash)}
      </div>
    </header>
    <div class="relative min-w-0 ${heightClass} px-1.5 pb-1 pt-2">
      <canvas role="img" aria-label="${esc(title)} — ${esc(subtitle)}"></canvas>
      <div data-panel-custom class="absolute inset-1.5 hidden overflow-hidden rounded-lg"></div>
      <div data-panel-message class="absolute inset-2 hidden flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/70 bg-surface/85 px-4 text-center text-2xs leading-snug text-muted"></div>
    </div>
    <footer class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-1.5">
      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs font-medium text-muted">${insightHtml(panel)}</div>
      <div class="flex shrink-0 items-center gap-1">
        ${
          custom
            ? `<button type="button" data-action="svg" title="Exporter ce graphique SVG" class="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-2/50 px-1.5 py-1 text-2xs font-bold text-muted transition-colors hover:border-cyan/50 hover:text-cyan">${ICONS.svg}SVG</button>`
            : ""
        }
        <button type="button" data-action="csv" title="Exporter les données de ce panneau en CSV" class="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-2/50 px-1.5 py-1 text-2xs font-bold text-muted transition-colors hover:border-cyan/50 hover:text-cyan">${ICONS.csv}CSV</button>
      </div>
    </footer>
  </article>`;
}

function showPanelMessage(card: HTMLElement, message: string): void {
  const element = card.querySelector<HTMLElement>("[data-panel-message]");
  if (!element) return;
  element.textContent = message;
  element.classList.remove("hidden");
  element.classList.add("flex");
}

function hidePanelMessage(card: HTMLElement): void {
  const element = card.querySelector<HTMLElement>("[data-panel-message]");
  if (!element) return;
  element.classList.add("hidden");
  element.classList.remove("flex");
}

function renderPanelChart(panel: PanelModel): void {
  const card = document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`);
  if (!card) return;
  const canvas = card.querySelector<HTMLCanvasElement>("canvas");
  const custom = card.querySelector<HTMLElement>("[data-panel-custom]");
  if (!canvas || !custom) return;

  if (isCustomType(panel.chart)) {
    canvas.style.display = "none";
    custom.classList.remove("hidden");
    const result = renderCustomPanel(panel);
    if (!result.svg) {
      custom.innerHTML = "";
      showPanelMessage(card, result.message ?? "Graphique SVG indisponible.");
      return;
    }
    hidePanelMessage(card);
    custom.innerHTML = result.svg;
    const svg = custom.querySelector<SVGSVGElement>("svg");
    if (svg) customSvgs.set(panel.id, svg);
    return;
  }

  custom.classList.add("hidden");
  custom.innerHTML = "";
  customSvgs.delete(panel.id);
  canvas.style.display = "";
  const result = buildPanelConfig(panel);
  if (!result.config) {
    showPanelMessage(card, result.message ?? "Graphique indisponible.");
    return;
  }
  hidePanelMessage(card);
  chartAria(canvas, displayTitle(panel));
  try {
    Chart.getChart(canvas)?.destroy();
    const chart = new Chart(canvas, result.config);
    charts.set(panel.id, chart);
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) {
      requestAnimationFrame(() => {
        if (charts.get(panel.id) === chart) chart.resize();
      });
    }
  } catch (error) {
    console.error("[studio] Chart.js", error);
    showPanelMessage(card, "Impossible d'afficher ce graphique.");
  }
}

function updateStatus(): void {
  const status = byId("studio-status");
  const active = activePanel();
  const page = activePage();
  const prefix = page ? `${page.name} · ` : "";
  if (!panels.length) {
    status.textContent = `${prefix}aucun graphique — ajoutez-en un ou choisissez un modèle.`;
  } else if (active) {
    status.textContent = `${prefix}${panels.length} graphique${panels.length > 1 ? "s" : ""} · actif : ${displayTitle(active)}`;
  } else {
    status.textContent = `${prefix}${panels.length} graphique${panels.length > 1 ? "s" : ""}`;
  }
  syncPageButtons();
}

function syncExportButtons(): void {
  const active = activePanel();
  const custom = !!active && isCustomType(active.chart);
  const exportButton = byId<HTMLButtonElement>("btn-export-png");
  const label = byId("btn-export-png-label");
  label.textContent = custom ? "SVG actif" : "PNG actif";
  exportButton.title = custom ? "Exporter le panneau SVG actif" : "Exporter le panneau actif en PNG";
  exportButton.disabled = !active;
  byId<HTMLButtonElement>("btn-export-csv").disabled = !active;
  byId<HTMLButtonElement>("btn-export-all").disabled = charts.size === 0;
}

function renderGrid(): void {
  for (const chart of charts.values()) chart.destroy();
  charts.clear();
  customSvgs.clear();

  const grid = byId("studio-grid");
  const empty = byId("studio-empty");

  if (!panels.length) {
    grid.innerHTML = "";
    empty.style.display = "flex";
    updateStatus();
    syncExportButtons();
    syncVisualsPanel();
    if (!renamingPageId) renderPageTabs();
    return;
  }

  empty.style.display = "none";
  if (!panelById(activePanelId)) activePanelId = panels[0]?.id ?? null;

  grid.innerHTML = panels.map((panel, index) => panelCardHtml(panel, index, panels.length)).join("");
  panels.forEach(renderPanelChart);
  updateStatus();
  syncExportButtons();
  syncVisualsPanel();
  if (!renamingPageId) renderPageTabs();
}

// ── Pages du studio (pagination façon Power BI) ─────────────────────────────

function activePage(): StudioPage | undefined {
  return pages.find((page) => page.id === activePageId) ?? pages[0];
}

function saveCurrentPageState(): void {
  const current = activePage();
  if (current) current.activePanelId = activePanelId;
}

function syncPageButtons(): void {
  const rename = document.getElementById("btn-rename-page") as HTMLButtonElement | null;
  const duplicate = document.getElementById("btn-duplicate-page") as HTMLButtonElement | null;
  const remove = document.getElementById("btn-delete-page") as HTMLButtonElement | null;
  const hasPage = !!activePage();
  if (rename) rename.disabled = !hasPage;
  if (duplicate) duplicate.disabled = !hasPage;
  if (remove) {
    remove.disabled = !hasPage || pages.length <= 1;
    remove.title = pages.length <= 1 ? "Au moins une page est requise" : "Supprimer la page active";
  }
}

function renderPageTabs(): void {
  const container = document.getElementById("page-tabs");
  if (!container) return;
  container.innerHTML = pages
    .map((page) => {
      const active = page.id === activePageId;
      if (renamingPageId === page.id) {
        return `<input data-page-name-input="${esc(page.id)}" type="text" maxlength="32" value="${esc(page.name)}" aria-label="Nom de la page" class="h-7 w-[164px] shrink-0 rounded-lg border border-cyan/60 bg-white px-2 text-2xs font-bold text-ink outline-none" />`;
      }
      const count = page.panels.length;
      return `<div class="inline-flex shrink-0 items-center rounded-lg border transition-colors ${active ? "border-cyan/55 bg-cyan/[0.08]" : "border-transparent hover:border-border hover:bg-surface-2/70"}">
        <button type="button" role="tab" aria-selected="${active}" data-page-tab="${esc(page.id)}" title="${esc(page.name)} — double-clic pour renommer" class="inline-flex h-7 max-w-[200px] items-center gap-1.5 rounded-lg pl-2.5 pr-1.5 text-2xs font-bold ${active ? "text-cyan" : "text-muted hover:text-ink"}">
          <span class="truncate">${esc(page.name)}</span>
          <span class="rounded px-1 font-mono text-2xs font-bold ${active ? "bg-cyan/15 text-cyan" : "bg-surface-2 text-muted/70"}">${count}</span>
        </button>
        ${
          pages.length > 1
            ? `<button type="button" data-page-delete="${esc(page.id)}" title="Supprimer ${esc(page.name)}" aria-label="Supprimer la page ${esc(page.name)}" class="mr-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-muted/70 transition-colors hover:bg-error/10 hover:text-error"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`
            : ""
        }
      </div>`;
    })
    .join("");
  if (renamingPageId) {
    const input = container.querySelector<HTMLInputElement>("[data-page-name-input]");
    requestAnimationFrame(() => {
      input?.focus();
      input?.select();
    });
  }
  syncPageButtons();
}

function loadPage(page: StudioPage): void {
  closeSides();
  activePageId = page.id;
  panels = page.panels;
  activePanelId =
    page.activePanelId && page.panels.some((panel) => panel.id === page.activePanelId)
      ? page.activePanelId
      : page.panels[0]?.id ?? null;
  page.activePanelId = activePanelId;
  renamingPageId = null;
  editingId = null;
  renderPageTabs();
  renderGrid();
  syncFilterPanel();
}

function uniquePageName(base: string): string {
  const names = new Set(pages.map((page) => page.name.toLowerCase()));
  const clean = base.replace(/\s+/g, " ").trim().slice(0, 32) || "Page";
  if (!names.has(clean.toLowerCase())) return clean;
  let index = 2;
  while (names.has(`${clean} ${index}`.toLowerCase())) index += 1;
  return `${clean} ${index}`.slice(0, 32);
}

function createPage(name: string): StudioPage {
  pageSeq += 1;
  const page: StudioPage = { id: `page-${pageSeq}`, name, panels: [], activePanelId: null };
  pages.push(page);
  return page;
}

function nextDefaultPageName(): string {
  const names = new Set(pages.map((page) => page.name.toLowerCase()));
  let index = pages.length + 1;
  while (names.has(`page ${index}`)) index += 1;
  return `Page ${index}`;
}

function addPage(): void {
  saveCurrentPageState();
  const page = createPage(uniquePageName(nextDefaultPageName()));
  loadPage(page);
  showToast(`« ${page.name} » ajoutée.`);
}

function duplicateActivePage(): void {
  const source = activePage();
  if (!source) return;
  saveCurrentPageState();
  const index = pages.indexOf(source);
  const idMap = new Map<string, string>();
  const copies = source.panels.map((panel) => {
    const copy = makePanel({
      title: panel.title,
      chart: panel.chart,
      x: panel.x,
      y: [...panel.y],
      size: panel.size,
      year: panel.year,
      region: panel.region,
      income: panel.income,
      includeImputed: panel.includeImputed,
      countries: [...panel.countries],
      group: panel.group,
      width: panel.width,
    });
    idMap.set(panel.id, copy.id);
    return copy;
  });
  pageSeq += 1;
  const page: StudioPage = {
    id: `page-${pageSeq}`,
    name: uniquePageName(`${source.name} (copie)`),
    panels: copies,
    activePanelId: source.activePanelId
      ? idMap.get(source.activePanelId) ?? copies[0]?.id ?? null
      : copies[0]?.id ?? null,
  };
  pages.splice(index + 1, 0, page);
  loadPage(page);
  showToast(`Page dupliquée : « ${page.name} ».`);
}

function deletePage(id: string): void {
  if (pages.length <= 1) {
    showToast("Au moins une page est requise.");
    return;
  }
  const index = pages.findIndex((page) => page.id === id);
  if (index < 0) return;
  const [removed] = pages.splice(index, 1);
  if (activePageId === id) {
    loadPage(pages[Math.min(index, pages.length - 1)]);
  } else {
    renderPageTabs();
  }
  showToast(`Page « ${removed.name} » supprimée.`);
}

function deleteActivePage(): void {
  const page = activePage();
  if (page) deletePage(page.id);
}

function startPageRename(id?: string): void {
  const page = id ? pages.find((item) => item.id === id) : activePage();
  if (!page) return;
  if (page.id !== activePageId) {
    saveCurrentPageState();
    loadPage(page);
  }
  renamingPageId = page.id;
  renderPageTabs();
}

function commitPageRename(save: boolean): void {
  const targetId = renamingPageId;
  if (!targetId) return;
  const input = document.querySelector<HTMLInputElement>("[data-page-name-input]");
  const raw = input?.value ?? "";
  renamingPageId = null;
  const page = pages.find((item) => item.id === targetId);
  if (save && page) {
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, 32);
    if (clean && clean !== page.name) {
      page.name = clean;
      showToast("Page renommée.");
    }
  }
  renderPageTabs();
  updateStatus();
}

function bindPages(): void {
  const tabs = byId("page-tabs");
  tabs.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const deleteButton = target.closest<HTMLElement>("[data-page-delete]");
    if (deleteButton) {
      event.stopPropagation();
      deletePage(deleteButton.dataset.pageDelete ?? "");
      return;
    }
    const tab = target.closest<HTMLElement>("[data-page-tab]");
    if (!tab) return;
    const id = tab.dataset.pageTab ?? "";
    if (id === activePageId) return;
    const page = pages.find((item) => item.id === id);
    if (!page) return;
    saveCurrentPageState();
    loadPage(page);
  });

  tabs.addEventListener("dblclick", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-page-delete]")) return;
    const tab = target.closest<HTMLElement>("[data-page-tab]");
    if (tab) startPageRename(tab.dataset.pageTab ?? "");
  });

  tabs.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    if (target.matches("[data-page-name-input]")) {
      if (event.key === "Enter") {
        event.preventDefault();
        commitPageRename(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        commitPageRename(false);
      }
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const tab = target.closest<HTMLElement>("[data-page-tab]");
    if (!tab) return;
    const current = pages.findIndex((page) => page.id === tab.dataset.pageTab);
    if (current < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = pages[(current + step + pages.length) % pages.length];
    saveCurrentPageState();
    loadPage(next);
    document.querySelector<HTMLElement>(`[data-page-tab="${next.id}"]`)?.focus();
  });

  tabs.addEventListener("focusout", (event) => {
    const target = event.target as HTMLElement;
    if (target.matches("[data-page-name-input]")) commitPageRename(true);
  });

  byId("btn-add-page").addEventListener("click", addPage);
  byId("btn-rename-page").addEventListener("click", () => startPageRename());
  byId("btn-duplicate-page").addEventListener("click", duplicateActivePage);
  byId("btn-delete-page").addEventListener("click", deleteActivePage);
}

function setActivePanel(id: string | null): void {
  activePanelId = id;
  document.querySelectorAll<HTMLElement>("[data-panel-id]").forEach((card) => {
    const on = card.dataset.panelId === id;
    card.classList.toggle("border-cyan/60", on);
    card.classList.toggle("ring-1", on);
    card.classList.toggle("ring-cyan/20", on);
    card.classList.toggle("border-border", !on);
    card.classList.toggle("hover:border-border/90", !on);
  });
  updateStatus();
  syncExportButtons();
  syncVisualsPanel();
  syncFilterPanel();
}

// ── Actions structurelles ───────────────────────────────────────────────────

function addPanel(seed: Partial<PanelModel> = {}, options: { silent?: boolean; openConfig?: boolean } = {}): void {
  const panel = makePanel(seed);
  panels.push(panel);
  activePanelId = panel.id;
  renderGrid();
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`)?.scrollIntoView({ block: "nearest" });
  });
  if (options.openConfig) {
    openDrawer(panel);
  } else if (!options.silent) {
    showToast("Panneau ajouté.");
  }
}

function duplicatePanel(id: string): void {
  const index = panels.findIndex((panel) => panel.id === id);
  if (index < 0) return;
  const source = panels[index];
  const copy = makePanel({
    title: source.title,
    chart: source.chart,
    x: source.x,
    y: [...source.y],
    size: source.size,
    year: source.year,
    region: source.region,
    income: source.income,
    includeImputed: source.includeImputed,
    countries: [...source.countries],
    group: source.group,
    width: source.width,
  });
  panels.splice(index + 1, 0, copy);
  activePanelId = copy.id;
  renderGrid();
  showToast("Panneau dupliqué.");
}

function movePanel(id: string, direction: -1 | 1): void {
  const index = panels.findIndex((panel) => panel.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= panels.length) return;
  const [panel] = panels.splice(index, 1);
  panels.splice(target, 0, panel);
  renderGrid();
}

function removePanel(id: string): void {
  const index = panels.findIndex((panel) => panel.id === id);
  if (index < 0) return;
  const chart = charts.get(id);
  chart?.destroy();
  charts.delete(id);
  customSvgs.delete(id);
  panels.splice(index, 1);
  if (activePanelId === id) {
    activePanelId = panels[index]?.id ?? panels[index - 1]?.id ?? null;
  }
  renderGrid();
  showToast("Panneau supprimé.");
}

// ── Listes de variables (drawer + picker) ───────────────────────────────────

function variableRow(short: string, mode: "drawer" | "picker"): string {
  const meta = indicator(short);
  const pole = poleOf(short);
  const search = normalizeSearch(`${meta.name} ${short} ${poleMeta(pole).label} ${pole}`);
  if (mode === "drawer") {
    return `<label data-var-row data-search="${esc(search)}" class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-2/70">
      <input type="checkbox" data-y-key="${short}" class="h-3.5 w-3.5 shrink-0 rounded accent-cyan" />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-2xs font-semibold text-ink">${esc(meta.name)}</span>
        <span class="block font-mono text-2xs text-muted/80">${short}</span>
      </span>
    </label>`;
  }
  return `<div data-var-row data-search="${esc(search)}" class="flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-surface-2/70">
    <label class="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-border/70 bg-surface-2/50 px-1 py-0.5 font-mono text-2xs font-bold text-muted transition-colors hover:text-cyan" title="Définir comme variable X">
      <input type="radio" name="picker-x" data-picker-x value="${short}" class="h-3 w-3 accent-cyan" />X
    </label>
    <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
      <input type="checkbox" data-picker-y value="${short}" class="h-3.5 w-3.5 shrink-0 rounded accent-cyan" />
      <span class="min-w-0">
        <span class="block truncate text-2xs font-semibold text-ink">${esc(meta.name)}</span>
        <span class="block font-mono text-2xs text-muted/80">${short}</span>
      </span>
    </label>
  </div>`;
}

function renderVariableLists(): void {
  if (listsRendered) return;
  const drawerList = byId("cfg-y-list");
  const pickerList = byId("picker-list");
  const build = (mode: "drawer" | "picker"): string =>
    activePoles.map((pole) => {
      const rows = orderedIndicators
        .filter((meta) => poleByIndicator.get(meta.short_name) === pole)
        .map((meta) => variableRow(meta.short_name, mode))
        .join("");
      return `<div data-var-group>
          <p class="sticky top-0 z-[1] bg-surface/95 px-2 py-1 text-2xs font-bold uppercase tracking-[0.12em] text-muted/80 backdrop-blur-sm">${poleLabel(pole)}</p>
          <div class="pb-1">${rows}</div>
        </div>`;
    }).join("");
  drawerList.innerHTML = build("drawer");
  pickerList.innerHTML = build("picker");
  listsRendered = true;
}

function poleLabel(pole: string): string {
  return poleMeta(pole).label;
}

function updateYCounter(): void {
  const count = byId("cfg-y-list").querySelectorAll<HTMLInputElement>("input[data-y-key]:checked").length;
  byId("cfg-y-count").textContent = `${count}/${MAX_Y}`;
}

function updatePickerCounter(): void {
  const count = byId("picker-list").querySelectorAll<HTMLInputElement>("input[data-picker-y]:checked").length;
  byId("picker-count").textContent = `${count}/${MAX_Y} Y`;
}

function filterVariableList(listId: string, query: string): void {
  const list = byId(listId);
  const needle = normalizeSearch(query.trim());
  list.querySelectorAll<HTMLElement>("[data-var-row]").forEach((row) => {
    const match = !needle || (row.dataset.search ?? "").includes(needle);
    row.style.display = match ? "" : "none";
  });
  list.querySelectorAll<HTMLElement>("[data-var-group]").forEach((group) => {
    const hasRow = !!group.querySelector<HTMLElement>("[data-var-row]") &&
      [...group.querySelectorAll<HTMLElement>("[data-var-row]")].some((row) => row.style.display !== "none");
    group.style.display = hasRow ? "" : "none";
  });
}

function enforceMaxY(container: HTMLElement, input: HTMLInputElement, selector: string): boolean {
  if (!input.checked) return true;
  const checked = container.querySelectorAll<HTMLInputElement>(`${selector}:checked`);
  if (checked.length <= MAX_Y) return true;
  input.checked = false;
  showToast(`Maximum ${MAX_Y} variables Y par panneau.`);
  return false;
}

// ── Drawer de configuration ─────────────────────────────────────────────────

function cfgTitle(): HTMLInputElement {
  return byId<HTMLInputElement>("cfg-title");
}
function cfgX(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-x");
}
function cfgYList(): HTMLElement {
  return byId("cfg-y-list");
}
function cfgSize(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-size");
}
function cfgGroup(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-group");
}
function cfgYear(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-year");
}
function cfgRegion(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-region");
}
function cfgIncome(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-income");
}
function cfgImputed(): HTMLInputElement {
  return byId<HTMLInputElement>("cfg-imputed");
}

function paintDraftTypes(): void {
  document.querySelectorAll<HTMLElement>("[data-cfg-type]").forEach((button) => {
    button.dataset.active = String(button.dataset.cfgType === draftType);
  });
}

function yHintFor(type: ChartKind): string {
  switch (type) {
    case "scatter":
    case "bubble":
    case "bar":
    case "histogram":
      return "Seule la 1re variable Y est utilisée par ce type.";
    case "line":
    case "area":
      return "Une courbe par variable Y (moyenne du périmètre) si plusieurs Y.";
    case "groupedBar":
    case "stackedBar":
      return "Une série / une strate par variable Y (top 10 pays).";
    case "combo":
      return "1re Y = barres (top 12 pays), 2e Y = courbe sur axe secondaire.";
    case "donut":
    case "pie":
      return "En mode pôle, les parts sont calculées par variable Y ; sinon 1re Y.";
    case "radar":
      return "Axes = variables Y (complétées à 6 max si moins de 3).";
    case "radarCountries":
      return "Axes = variables Y ; polygones = pays filtrés (ou top 6 pays).";
    case "polarArea":
      return "Axes = variables Y (complétées si moins de 3).";
    case "heatmap":
      return "Matrice X + toutes les variables Y (7 max).";
    case "treemap":
      return "Poids par pays si 2+ pays filtrés, par groupe sinon (ou par variable en mode pôle).";
    default:
      return "En mode pôle : une boîte par variable Y ; sinon 1re variable Y par groupe.";
  }
}

function updateCfgCountriesNote(countries: string[]): void {
  const note = document.getElementById("cfg-countries-note");
  if (!note) return;
  if (!countries.length) {
    note.textContent = "Pays : tous — modifiable dans la barre « Filtres ».";
  } else if (countries.length === 1) {
    note.textContent = `Pays : ${profileByIso.get(countries[0])?.name ?? countries[0]} (vue mono-pays) — modifiable dans « Filtres ».`;
  } else {
    const names = countries
      .slice(0, 3)
      .map((iso) => profileByIso.get(iso)?.name ?? iso)
      .join(", ");
    note.textContent = `Pays (${countries.length}) : ${names}${countries.length > 3 ? "…" : ""} — modifiable dans « Filtres ».`;
  }
}

function syncDrawerHints(): void {
  const xUsed = draftType === "scatter" || draftType === "bubble" || draftType === "heatmap";
  const sizeUsed = draftType === "bubble";
  cfgX().disabled = !xUsed;
  byId("hint-x").textContent = xUsed ? "utilisée" : "non utilisée";
  cfgSize().disabled = !sizeUsed;
  byId("hint-size").textContent = sizeUsed ? "rayon des bulles" : "non utilisée";
  byId("cfg-type-hint").textContent = CHART_NOTES[draftType];
  byId("hint-y").textContent = yHintFor(draftType);
  byId("cfg-note").textContent =
    "Le périmètre (année, région, revenu, pays, imputées) est propre à ce panneau ; les autres ne bougent pas. " +
    (draftType === "bubble"
      ? "La taille est réservée aux bulles."
      : isCustomType(draftType)
        ? "Ce type est rendu en SVG : export SVG disponible."
        : "");
  updateAutoTitlePlaceholder();
}

function updateAutoTitlePlaceholder(): void {
  const checked = [...cfgYList().querySelectorAll<HTMLInputElement>("input[data-y-key]:checked")].map(
    (input) => input.dataset.yKey ?? DEFAULT_Y
  );
  cfgTitle().placeholder = autoTitle(draftType, cfgX().value, checked.length ? checked : [DEFAULT_Y]);
}

function syncDrawer(panel: PanelModel): void {
  editingId = panel.id;
  draftType = panel.chart;
  cfgTitle().value = panel.title ?? "";
  cfgX().value = panel.x;
  cfgX().disabled = !(panel.chart === "scatter" || panel.chart === "bubble" || panel.chart === "heatmap");
  cfgSize().value = panel.size;
  cfgGroup().value = panel.group;
  cfgYear().value = String(panel.year);
  cfgRegion().value = panel.region;
  cfgIncome().value = panel.income;
  cfgImputed().checked = panel.includeImputed;
  updateCfgCountriesNote(panel.countries);
  const activeName = document.getElementById("visuals-active-name");
  if (activeName) activeName.textContent = `${displayTitle(panel)} · ${CHART_LABELS[panel.chart]}`;
  const selected = new Set(panelY(panel));
  cfgYList().querySelectorAll<HTMLInputElement>("input[data-y-key]").forEach((input) => {
    input.checked = selected.has(input.dataset.yKey ?? "");
  });
  byId<HTMLInputElement>("cfg-search").value = "";
  filterVariableList("cfg-y-list", "");
  paintDraftTypes();
  syncDrawerHints();
  updateYCounter();
}

/** Prépare le formulaire de configuration pour le panneau actif (tiroir fermé). */
function syncVisualsPanel(): void {
  const panel = activePanel();
  const form = byId("panel-form");
  const empty = byId("visuals-empty");
  const name = byId("visuals-active-name");
  if (panel && dataReady) {
    form.classList.remove("hidden");
    form.classList.add("flex");
    empty.classList.add("hidden");
    syncDrawer(panel);
  } else {
    form.classList.add("hidden");
    form.classList.remove("flex");
    empty.classList.remove("hidden");
    editingId = null;
    name.textContent = "Aucun panneau actif";
  }
}

function openDrawer(panel: PanelModel): void {
  if (!dataReady) {
    showToast("Les variables sont encore en cours de chargement…");
    return;
  }
  closeSides();
  syncDrawer(panel);
  const visuals = byId("studio-visuals");
  visuals.classList.add("is-open");
  byId("studio-side-backdrop").classList.remove("hidden");
  requestAnimationFrame(() => cfgTitle().focus());
}

function closeDrawer(): void {
  byId("studio-visuals").classList.remove("is-open");
  hideSideBackdropIfIdle();
  editingId = null;
}

function applyDrawer(): void {
  const panel = panelById(editingId);
  if (!panel) {
    closeDrawer();
    return;
  }
  const ys = [...cfgYList().querySelectorAll<HTMLInputElement>("input[data-y-key]:checked")].map(
    (input) => input.dataset.yKey ?? ""
  );
  if (!ys.length) {
    showToast("Sélectionnez au moins une variable Y.");
    return;
  }
  panel.chart = draftType;
  panel.title = cfgTitle().value.trim() || null;
  panel.x = cfgX().value;
  panel.y = ys.slice(0, MAX_Y);
  panel.size = cfgSize().value;
  panel.group = cfgGroup().value as GroupKind;
  panel.year = Number(cfgYear().value) || DEFAULT_SCOPE.year;
  panel.region = cfgRegion().value;
  panel.income = cfgIncome().value;
  panel.includeImputed = cfgImputed().checked;
  closeDrawer();
  renderGrid();
  showToast("Panneau mis à jour.");
}

// ── Sélecteur de variables (picker) ─────────────────────────────────────────

function pickerPanel(): PanelModel | undefined {
  return activePanel();
}

function syncPicker(): void {
  const panel = pickerPanel();
  const xValue = panel?.x ?? DEFAULT_X;
  const yValues = new Set(panel ? panelY(panel) : [DEFAULT_Y]);
  byId("picker-title").textContent = panel ? "Variables du panneau actif" : "Variables du nouveau panneau";
  byId("picker-subtitle").textContent = panel
    ? `${displayTitle(panel)} · ${CHART_LABELS[panel.chart]}`
    : "Aucun panneau actif — un nouveau panneau sera créé.";
  byId("picker-list")
    .querySelectorAll<HTMLInputElement>("input[data-picker-x]")
    .forEach((input) => {
      input.checked = input.value === xValue;
    });
  byId("picker-list")
    .querySelectorAll<HTMLInputElement>("input[data-picker-y]")
    .forEach((input) => {
      input.checked = yValues.has(input.value);
    });
  byId<HTMLInputElement>("picker-search").value = "";
  filterVariableList("picker-list", "");
  updatePickerCounter();
  byId<HTMLButtonElement>("btn-picker-apply").disabled = !dataReady;
}

function openPicker(): void {
  if (!dataReady) {
    showToast("Les variables sont encore en cours de chargement…");
    return;
  }
  closeSides();
  syncPicker();
  byId("variable-picker").classList.remove("hidden");
  requestAnimationFrame(() => byId<HTMLInputElement>("picker-search").focus());
}

function closePicker(): void {
  byId("variable-picker").classList.add("hidden");
}

function applyPicker(): void {
  const checked = [...byId("picker-list").querySelectorAll<HTMLInputElement>("input[data-picker-y]:checked")].map(
    (input) => input.value
  );
  if (!checked.length) {
    showToast("Cochez au moins une variable Y.");
    return;
  }
  const xInput = byId("picker-list").querySelector<HTMLInputElement>("input[data-picker-x]:checked");
  const xValue = xInput?.value ?? pickerPanel()?.x ?? DEFAULT_X;
  const panel = pickerPanel();
  if (panel) {
    panel.x = xValue;
    panel.y = checked.slice(0, MAX_Y);
    renderGrid();
    showToast("Variables appliquées au panneau actif.");
  } else {
    addPanel({ x: xValue, y: checked.slice(0, MAX_Y), chart: "scatter", size: DEFAULT_SIZE });
    showToast("Nouveau panneau créé avec ces variables.");
  }
  closePicker();
}

// ── Export PNG / SVG / CSV ──────────────────────────────────────────────────

function triggerDownload(url: string, filename: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
  triggerDownload(canvas.toDataURL("image/png"), filename);
}

function downloadSvg(svg: SVGSVGElement, filename: string): void {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const viewBox = svg.viewBox?.baseVal;
  if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
    clone.setAttribute("width", String(viewBox.width));
    clone.setAttribute("height", String(viewBox.height));
    clone.setAttribute("style", "background:#0a1421");
  }
  const source = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
  const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportPanelPNG(id: string): void {
  const panel = panelById(id);
  const chart = charts.get(id);
  if (!panel || !chart) {
    showToast("Aucun graphique bitmap à exporter pour ce panneau.");
    return;
  }
  const source = chart.canvas;
  const dpr = source.clientWidth > 0 ? source.width / source.clientWidth : 1;
  const headerHeight = Math.round(56 * dpr);
  const output = document.createElement("canvas");
  output.width = source.width;
  output.height = source.height + headerHeight;
  const context = output.getContext("2d");
  if (!context) return;

  context.fillStyle = "#f6f1e7";
  context.fillRect(0, 0, output.width, output.height);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, output.width, headerHeight);
  context.fillStyle = "#1d4ed8";
  context.fillRect(0, headerHeight - Math.max(1, Math.round(2 * dpr)), output.width, Math.max(1, Math.round(2 * dpr)));

  context.textBaseline = "middle";
  context.fillStyle = "#0b1220";
  context.font = `700 ${Math.round(16 * dpr)}px Instrument Serif, Georgia, serif`;
  context.fillText(displayTitle(panel), Math.round(18 * dpr), Math.round(22 * dpr), output.width - Math.round(200 * dpr));
  context.fillStyle = "#5b6b80";
  context.font = `500 ${Math.round(10 * dpr)}px Plus Jakarta Sans, system-ui, sans-serif`;
  context.fillText(panelSubtitle(panel), Math.round(18 * dpr), Math.round(41 * dpr), output.width - Math.round(160 * dpr));
  context.fillStyle = "#1d4ed8";
  context.font = `700 ${Math.round(8.5 * dpr)}px "JetBrains Mono", monospace`;
  context.textAlign = "right";
  context.fillText("OPENDATAVIZ · STUDIO", output.width - Math.round(18 * dpr), Math.round(22 * dpr));

  context.drawImage(source, 0, headerHeight);
  downloadCanvas(output, `opendataviz-studio-${slug(displayTitle(panel))}-${panel.year}.png`);
  showToast("PNG du panneau actif exporté.");
}

function exportPanelSVG(id: string): void {
  const panel = panelById(id);
  const svg =
    customSvgs.get(id) ?? document.querySelector<SVGSVGElement>(`[data-panel-id="${id}"] [data-panel-custom] svg`);
  if (!panel || !svg) {
    showToast("Aucun graphique SVG à exporter pour ce panneau.");
    return;
  }
  downloadSvg(svg, `opendataviz-studio-${slug(displayTitle(panel))}-${panel.year}.svg`);
  showToast("SVG du panneau actif exporté.");
}

function exportActivePanel(): void {
  const panel = activePanel();
  if (!panel) {
    showToast("Aucun panneau actif.");
    return;
  }
  if (isCustomType(panel.chart)) exportPanelSVG(panel.id);
  else exportPanelPNG(panel.id);
}

function exportAllPNG(): void {
  const entries = panels
    .map((panel) => ({ panel, chart: charts.get(panel.id) }))
    .filter((entry): entry is { panel: PanelModel; chart: Chart } => !!entry.chart);
  const skipped = panels.filter((panel) => isCustomType(panel.chart)).length;
  if (!entries.length) {
    showToast(
      skipped
        ? "Les panneaux restants sont en SVG — exportez-les individuellement via « SVG actif »."
        : "Aucun graphique à exporter."
    );
    return;
  }

  const years = [...new Set(entries.map((entry) => entry.panel.year))].sort((a, b) => a - b);
  const yearLabel = years.length === 1 ? String(years[0]) : "perimetres-multiples";
  const periodLabel = years.length === 1 ? String(years[0]) : `périmètres ${years.join(", ")}`;

  const firstCanvas = entries[0].chart.canvas;
  const dpr = firstCanvas.clientWidth > 0 ? firstCanvas.width / firstCanvas.clientWidth : 1;
  const pad = Math.round(18 * dpr);
  const gap = Math.round(14 * dpr);
  const headerHeight = Math.round(50 * dpr);
  const footerHeight = Math.round(26 * dpr);
  const width = Math.max(...entries.map((entry) => entry.chart.canvas.width)) + pad * 2;
  const height =
    pad * 2 +
    entries.reduce((total, entry) => total + headerHeight + entry.chart.canvas.height + gap, 0) +
    footerHeight;

  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const context = output.getContext("2d");
  if (!context) return;

  context.fillStyle = "#f6f1e7";
  context.fillRect(0, 0, width, height);

  let y = pad;
  entries.forEach((entry, index) => {
    context.fillStyle = "#ffffff";
    context.fillRect(pad, y, width - pad * 2, headerHeight);
    context.fillStyle = "#1d4ed8";
    context.fillRect(pad, y, Math.round(3 * dpr), headerHeight);
    context.textBaseline = "middle";
    context.textAlign = "left";
    context.fillStyle = "#0b1220";
    context.font = `700 ${Math.round(12.5 * dpr)}px Instrument Serif, Georgia, serif`;
    context.fillText(
      displayTitle(entry.panel),
      pad + Math.round(14 * dpr),
      y + Math.round(17 * dpr),
      width - pad * 2 - Math.round(90 * dpr)
    );
    context.fillStyle = "#5b6b80";
    context.font = `500 ${Math.round(8.5 * dpr)}px Plus Jakarta Sans, system-ui, sans-serif`;
    context.fillText(
      panelSubtitle(entry.panel),
      pad + Math.round(14 * dpr),
      y + Math.round(33 * dpr),
      width - pad * 2 - Math.round(90 * dpr)
    );
    context.fillStyle = "#5b6b80";
    context.font = `600 ${Math.round(8.5 * dpr)}px "JetBrains Mono", monospace`;
    context.textAlign = "right";
    context.fillText(String(index + 1).padStart(2, "0"), width - pad - Math.round(12 * dpr), y + Math.round(17 * dpr));
    context.drawImage(entry.chart.canvas, pad, y + headerHeight);
    y += headerHeight + entry.chart.canvas.height + gap;
  });

  context.textAlign = "left";
  context.fillStyle = "#5b6b80";
  context.font = `500 ${Math.round(9 * dpr)}px "JetBrains Mono", monospace`;
  context.fillText(
    `OPENDATAVIZ · STUDIO D'ANALYSE — ${periodLabel} — ${entries.length} panneaux bitmap${skipped ? ` (+${skipped} SVG ignorés)` : ""}`,
    pad,
    height - pad
  );

  downloadCanvas(output, `opendataviz-studio-complet-${yearLabel}.png`);
  showToast(skipped ? `PNG exporté (${skipped} panneau(x) SVG ignoré(s)).` : "Export PNG du studio généré.");
}

function exportPanelCSV(id: string): void {
  const panel = panelById(id);
  if (!panel) return;
  const short = primaryY(panel);
  const base = `opendataviz-studio-${slug(displayTitle(panel))}-${panel.year}`;

  if (panel.chart === "scatter" || panel.chart === "bubble") {
    const rows = scatterRows(panel);
    const useSize = panel.chart === "bubble" && panel.size !== "none";
    const headers = [
      "iso3",
      "country",
      "region",
      "income",
      "year",
      `x_${panel.x}`,
      "x_is_imputed",
      `y_${short}`,
      "y_is_imputed",
      ...(useSize ? ["size_indicator", "size_value", "size_is_imputed"] : []),
    ];
    const data = rows.map((row) => [
      row.iso3,
      row.name,
      row.region,
      row.income,
      panel.year,
      row.x,
      row.xImputed ? "true" : "false",
      row.y,
      row.yImputed ? "true" : "false",
      ...(useSize ? [panel.size, row.size, row.sizeImputed ? "true" : "false"] : []),
    ]);
    downloadCSV(`${base}.csv`, headers, data);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "line" || panel.chart === "area") {
    const headers = ["year", "group", "indicator", "indicator_label", "mean_value", "n_countries"];
    const rows: (string | number | null)[][] = [];
    for (const series of lineSeries(panel)) {
      for (const point of series.points) {
        rows.push([point.x, series.label, series.short, indicator(series.short).name, round2(point.y), point.n]);
      }
    }
    rows.sort((a, b) => Number(a[0]) - Number(b[0]) || String(a[1]).localeCompare(String(b[1])));
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "bar") {
    const cells = barCells(panel);
    const headers = ["rank", "iso3", "country", "region", "income", "year", `y_${short}`, "y_is_imputed"];
    const rows = cells.map((cell, index) => [
      index + 1,
      cell.iso3,
      cell.name,
      cell.region,
      cell.income,
      panel.year,
      cell.value,
      cell.isImputed ? "true" : "false",
    ]);
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "groupedBar" || panel.chart === "stackedBar") {
    const ys = panelY(panel);
    const top = barCells(panel).slice(0, MULTI_BAR_LIMIT);
    const maps = ys.map((varShort) => new Map(crossSection(varShort, panel).map((cell) => [cell.iso3, cell.value] as const)));
    const headers = ["iso3", "country", "region", "income", "year", ...ys];
    const rows = top.map((cell) => [
      cell.iso3,
      cell.name,
      cell.region,
      cell.income,
      panel.year,
      ...maps.map((map) => map.get(cell.iso3) ?? null),
    ]);
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "combo") {
    const ys = panelY(panel);
    const top = barCells(panel).slice(0, COMBO_BAR_LIMIT);
    const lineShort = ys[1] ?? ys[0];
    const lineMap = new Map(crossSection(lineShort, panel).map((cell) => [cell.iso3, cell.value] as const));
    const headers = ["rank", "iso3", "country", "region", "income", "year", `y_${ys[0]}`, `y_${lineShort}`];
    const rows = top.map((cell, index) => [
      index + 1,
      cell.iso3,
      cell.name,
      cell.region,
      cell.income,
      panel.year,
      cell.value,
      lineMap.get(cell.iso3) ?? null,
    ]);
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "histogram") {
    const data = histogramData(panel);
    const headers = ["bin_start", "bin_end", "group", "count"];
    const rows: (string | number | null)[][] = [];
    if (data) {
      data.labels.forEach((_label, index) => {
        data.datasets.forEach((dataset) => {
          rows.push([round2(data.edges[index]), round2(data.edges[index + 1]), dataset.label, dataset.counts[index]]);
        });
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "donut" || panel.chart === "pie") {
    const data = donutData(panel);
    const headers = ["group", "value", "share_pct", "mode", "year"];
    const rows: (string | number | null)[][] = [];
    if (data) {
      const total = data.values.reduce((acc, value) => acc + value, 0);
      data.labels.forEach((label, index) => {
        const value = data.values[index];
        rows.push([label, value, total > 0 ? round2((value / total) * 100) : 0, data.mode, panel.year]);
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "treemap") {
    const data = treemapData(panel);
    const headers = ["label", "value", "share_pct", "mode", "dimension", "year"];
    const rows: (string | number | null)[][] = [];
    if (data) {
      const total = data.tiles.reduce((acc, tile) => acc + tile.value, 0);
      data.tiles.forEach((tile) => {
        rows.push([tile.label, tile.value, total > 0 ? round2((tile.value / total) * 100) : 0, data.mode, data.by, panel.year]);
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "radarCountries") {
    const axes = radarAxes(panel);
    const series = radarCountrySeries(panel) ?? [];
    const headers = ["country", "iso3", "indicator", "indicator_label", "normalized_value_0_100", "year"];
    const rows: (string | number | null)[][] = [];
    series.forEach((item) => {
      axes.forEach((short, index) => {
        rows.push([item.name, item.iso3, short, indicator(short).name, item.values[index] ?? null, panel.year]);
      });
    });
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "radar" || panel.chart === "polarArea") {
    const axes = radarAxes(panel);
    const headers = ["group", "indicator", "indicator_label", "normalized_value_0_100", "year"];
    const rows: (string | number | null)[][] = [];
    if (panel.group === "pole") {
      axes.forEach((varShort) => {
        const mean = normalizedMean(varShort, "pole", null, panel);
        rows.push(["Moyenne Afrique", varShort, indicator(varShort).name, mean == null ? null : round2(mean), panel.year]);
      });
    } else {
      groupDefs(panel.group).forEach((group) => {
        axes.forEach((varShort) => {
          const mean = normalizedMean(varShort, panel.group, group.value, panel);
          rows.push([group.label, varShort, indicator(varShort).name, mean == null ? null : round2(mean), panel.year]);
        });
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  if (panel.chart === "heatmap") {
    const data = heatmapData(panel);
    const headers = ["variable_a", "variable_b", "label_a", "label_b", "pearson_r", "n_countries", "year"];
    const rows: (string | number | null)[][] = [];
    if (data) {
      data.vars.forEach((varA, i) => {
        data.vars.forEach((varB, j) => {
          rows.push([
            varA,
            varB,
            indicator(varA).name,
            indicator(varB).name,
            Number.isFinite(data.matrix[i][j]) ? round2(data.matrix[i][j]) : null,
            data.samples[i][j],
            panel.year,
          ]);
        });
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  const boxes = boxData(panel) ?? [];
  const headers = [
    "group",
    "indicator",
    "year",
    "n_countries",
    "min",
    "q1",
    "median",
    "q3",
    "max",
    "lower_fence",
    "upper_fence",
    "outliers_count",
  ];
  const labelToShort = new Map(panelY(panel).map((varShort) => [shortLabel(varShort), varShort] as const));
  const rows = boxes.map((box) => {
    const summary = summarize(box.values);
    const varShort = panel.group === "pole" ? labelToShort.get(box.label) ?? short : short;
    return [
      box.label,
      varShort,
      panel.year,
      summary.n,
      round2(summary.min),
      round2(summary.q1),
      round2(summary.median),
      round2(summary.q3),
      round2(summary.max),
      round2(summary.lowerFence),
      round2(summary.upperFence),
      summary.outliers.length,
    ];
  });
  downloadCSV(`${base}.csv`, headers, rows);
  showToast("CSV du panneau actif exporté.");
}

// ── Barre latérale : filtres & pays ─────────────────────────────────────────

function activeScope(): PanelScope {
  return activePanel() ?? defaultScope;
}

function countryNameForUi(iso: string): string {
  return profileByIso.get(iso)?.name ?? iso;
}

function syncFilterPanel(): void {
  const scope = activeScope();
  byId<HTMLSelectElement>("flt-year").value = String(scope.year);
  byId<HTMLSelectElement>("flt-region").value = scope.region;
  byId<HTMLSelectElement>("flt-income").value = scope.income;
  byId<HTMLInputElement>("flt-imputed").checked = scope.includeImputed;

  document.querySelectorAll<HTMLElement>("[data-flt-target]").forEach((button) => {
    button.dataset.active = String(button.dataset.fltTarget === filterTarget);
  });

  const countries = scope.countries ?? [];
  const count = countries.length;
  const total = profiles.length || 54;
  const countBadge = byId("flt-countries-count");
  countBadge.textContent = count === 0 ? "Tous" : `${count}/${total}`;
  countBadge.className =
    count === 0
      ? "rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-2xs font-bold text-blue-700"
      : "rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-2xs font-bold text-amber-800";

  byId("flt-country-hint").textContent =
    count === 0
      ? "Aucun pays coché = tous les pays. Cochez un seul pays pour une vue mono-pays, plusieurs pour comparer."
      : count === 1
        ? `Vue mono-pays : ${countryNameForUi(countries[0])}. Décochez pour revenir à tous les pays.`
        : `${count} pays ciblés : ${countries
            .slice(0, 4)
            .map(countryNameForUi)
            .join(", ")}${count > 4 ? "…" : ""}.`;
  byId("flt-country-total").textContent = `${total} pays`;

  byId("flt-country-chips").innerHTML = countries
    .map(
      (iso) =>
        `<button type="button" data-country-remove="${esc(iso)}" title="Retirer ${esc(countryNameForUi(iso))}" class="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-2xs font-bold text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100"><span class="truncate">${esc(countryNameForUi(iso))}</span><span aria-hidden="true" class="font-mono text-2xs leading-none text-blue-500">×</span></button>`
    )
    .join("");

  const selected = new Set(countries);
  byId("flt-country-list")
    .querySelectorAll<HTMLInputElement>("input[data-country-iso]")
    .forEach((input) => {
      input.checked = selected.has(input.dataset.countryIso ?? "");
    });
}

function renderCountryFilterList(): void {
  if (countryListRendered) return;
  const list = byId("flt-country-list");
  const sorted = [...profiles].sort((a, b) => a[1].name.localeCompare(b[1].name, "fr"));
  list.innerHTML = sorted
    .map(([iso3, profile]) => {
      const search = normalizeSearch(`${profile.name} ${iso3} ${profile.region} ${profile.income_level}`);
      return `<label data-country-row data-search="${esc(search)}" class="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-2/70">
        <input type="checkbox" data-country-iso="${esc(iso3)}" class="h-3.5 w-3.5 shrink-0 rounded accent-blue-700" />
        <span class="min-w-0 flex-1 truncate text-2xs font-semibold text-ink">${esc(profile.name)}</span>
        <span class="shrink-0 font-mono text-2xs font-semibold text-muted/70">${esc(iso3)}</span>
      </label>`;
    })
    .join("");
  countryListRendered = true;
  byId("flt-country-total").textContent = `${profiles.length} pays`;
}

function filterCountryList(query: string): void {
  const list = byId("flt-country-list");
  const needle = normalizeSearch(query.trim());
  let visible = 0;
  list.querySelectorAll<HTMLElement>("[data-country-row]").forEach((row) => {
    const match = !needle || (row.dataset.search ?? "").includes(needle);
    row.style.display = match ? "" : "none";
    if (match) visible += 1;
  });
  let empty = list.querySelector<HTMLElement>("[data-country-empty]");
  if (!visible) {
    if (!empty) {
      empty = document.createElement("p");
      empty.dataset.countryEmpty = "true";
      empty.className = "px-2 py-3 text-2xs text-muted";
      empty.textContent = "Aucun pays ne correspond à cette recherche.";
      list.appendChild(empty);
    }
  } else if (empty) {
    empty.remove();
  }
}

/** Applique un filtre à tous les panneaux ou au panneau actif selon la cible. */
function applyScopeFilter(patch: Partial<PanelScope>): void {
  const clean: Partial<PanelScope> = { ...patch };
  if (patch.countries) clean.countries = [...patch.countries];

  if (!panels.length) {
    if (clean.year != null) defaultScope.year = clean.year;
    if (clean.region != null) defaultScope.region = clean.region;
    if (clean.income != null) defaultScope.income = clean.income;
    if (clean.includeImputed != null) defaultScope.includeImputed = clean.includeImputed;
    if (clean.countries != null) defaultScope.countries = [...clean.countries];
    syncFilterPanel();
    return;
  }

  const targets =
    filterTarget === "all" ? panels : activePanel() ? [activePanel() as PanelModel] : panels;
  for (const panel of targets) {
    if (clean.year != null) panel.year = clean.year;
    if (clean.region != null) panel.region = clean.region;
    if (clean.income != null) panel.income = clean.income;
    if (clean.includeImputed != null) panel.includeImputed = clean.includeImputed;
    if (clean.countries != null) panel.countries = [...clean.countries];
  }
  if (filterTarget === "all") {
    if (clean.year != null) defaultScope.year = clean.year;
    if (clean.region != null) defaultScope.region = clean.region;
    if (clean.income != null) defaultScope.income = clean.income;
    if (clean.includeImputed != null) defaultScope.includeImputed = clean.includeImputed;
    if (clean.countries != null) defaultScope.countries = [...clean.countries];
  }
  renderGrid();
  syncFilterPanel();
}

function resetScopeFilters(): void {
  applyScopeFilter({
    year: DEFAULT_SCOPE.year,
    region: DEFAULT_SCOPE.region,
    income: DEFAULT_SCOPE.income,
    includeImputed: DEFAULT_SCOPE.includeImputed,
    countries: [],
  });
  showToast("Filtres réinitialisés.");
}

function hideSideBackdropIfIdle(): void {
  const backdrop = document.getElementById("studio-side-backdrop");
  if (!backdrop) return;
  const filters = document.getElementById("studio-filters");
  const visuals = document.getElementById("studio-visuals");
  const anyOpen = filters?.classList.contains("is-open") || visuals?.classList.contains("is-open");
  if (!anyOpen) backdrop.classList.add("hidden");
}

function closeSides(): void {
  document.getElementById("studio-filters")?.classList.remove("is-open");
  document.getElementById("studio-visuals")?.classList.remove("is-open");
  hideSideBackdropIfIdle();
}

function resetStudio(): void {
  for (const chart of charts.values()) chart.destroy();
  charts.clear();
  customSvgs.clear();
  pages = [];
  pageSeq = 0;
  activePageId = null;
  renamingPageId = null;
  editingId = null;
  Object.assign(defaultScope, DEFAULT_SCOPE, { countries: [] });
  const page = createPage("Page 1");
  loadPage(page);
  showToast("Studio réinitialisé.");
}

// ── Toast ───────────────────────────────────────────────────────────────────

function showToast(message: string): void {
  const toast = byId("studio-toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 2400);
}

// ── Événements ──────────────────────────────────────────────────────────────

function bindGrid(): void {
  byId("studio-grid").addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>("[data-panel-id]");
    if (card?.dataset.panelId) setActivePanel(card.dataset.panelId);

    const actionButton = target.closest<HTMLElement>("[data-action]");
    if (!actionButton || !card?.dataset.panelId) return;
    const id = card.dataset.panelId;
    event.stopPropagation();
    switch (actionButton.dataset.action) {
      case "config": {
        const panel = panelById(id);
        if (panel) openDrawer(panel);
        break;
      }
      case "duplicate":
        duplicatePanel(id);
        break;
      case "up":
        movePanel(id, -1);
        break;
      case "down":
        movePanel(id, 1);
        break;
      case "remove":
        removePanel(id);
        break;
      case "csv":
        exportPanelCSV(id);
        break;
      case "svg":
        exportPanelSVG(id);
        break;
      case "activate":
        setActivePanel(id);
        break;
      default:
        break;
    }
  });
}

function bindToolbar(): void {
  byId("btn-add-panel").addEventListener("click", () => addPanel({}, { openConfig: true }));
  byId("btn-export-png").addEventListener("click", exportActivePanel);
  byId("btn-export-csv").addEventListener("click", () => {
    const panel = activePanel();
    if (panel) exportPanelCSV(panel.id);
  });
  byId("btn-export-all").addEventListener("click", exportAllPNG);
  byId("btn-reset").addEventListener("click", resetStudio);

  byId("studio").addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const preset = target.closest<HTMLElement>("[data-preset]");
    if (preset) {
      const details = preset.closest<HTMLDetailsElement>("details");
      if (details) details.open = false;
      const ys = (preset.dataset.y || DEFAULT_Y)
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0);
      const imputedAttr = preset.dataset.imputed;
      addPanel({
        chart: (preset.dataset.chart as ChartKind) || "scatter",
        x: preset.dataset.x || DEFAULT_X,
        y: ys.length ? ys : [DEFAULT_Y],
        size: preset.dataset.size || DEFAULT_SIZE,
        year: Number(preset.dataset.year) || defaultScope.year,
        region: preset.dataset.region || defaultScope.region,
        income: preset.dataset.income || defaultScope.income,
        group: (preset.dataset.group as GroupKind) || undefined,
        includeImputed: imputedAttr == null ? defaultScope.includeImputed : imputedAttr === "true",
      });
      return;
    }
    if (target.closest("[data-empty-add]")) addPanel({}, { openConfig: true });
  });
}

function bindFilters(): void {
  byId<HTMLSelectElement>("flt-year").addEventListener("change", (event) => {
    applyScopeFilter({ year: Number((event.target as HTMLSelectElement).value) || DEFAULT_SCOPE.year });
  });
  byId<HTMLSelectElement>("flt-region").addEventListener("change", (event) => {
    applyScopeFilter({ region: (event.target as HTMLSelectElement).value });
  });
  byId<HTMLSelectElement>("flt-income").addEventListener("change", (event) => {
    applyScopeFilter({ income: (event.target as HTMLSelectElement).value });
  });
  byId<HTMLInputElement>("flt-imputed").addEventListener("change", (event) => {
    applyScopeFilter({ includeImputed: (event.target as HTMLInputElement).checked });
  });

  byId("studio-filters").addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const targetButton = target.closest<HTMLElement>("[data-flt-target]");
    if (targetButton) {
      filterTarget = targetButton.dataset.fltTarget === "active" ? "active" : "all";
      syncFilterPanel();
      return;
    }
    const removeButton = target.closest<HTMLElement>("[data-country-remove]");
    if (removeButton) {
      const iso = removeButton.dataset.countryRemove ?? "";
      applyScopeFilter({ countries: activeScope().countries.filter((item) => item !== iso) });
      return;
    }
    if (target.closest("[data-country-action='all']")) {
      applyScopeFilter({ countries: [] });
      return;
    }
    if (target.closest("[data-close-side]")) {
      byId("studio-filters").classList.remove("is-open");
      hideSideBackdropIfIdle();
    }
  });

  byId("flt-country-list").addEventListener("change", (event) => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>("input[data-country-iso]");
    if (!input) return;
    const checked = [
      ...byId("flt-country-list").querySelectorAll<HTMLInputElement>("input[data-country-iso]:checked"),
    ].map((element) => element.dataset.countryIso ?? "");
    const ordered = profiles.map(([iso]) => iso).filter((iso) => checked.includes(iso));
    applyScopeFilter({ countries: ordered });
  });

  byId<HTMLInputElement>("flt-country-search").addEventListener("input", (event) => {
    filterCountryList((event.target as HTMLInputElement).value);
  });

  byId("btn-reset-filters").addEventListener("click", resetScopeFilters);

  byId("btn-open-filters").addEventListener("click", () => {
    byId("studio-visuals").classList.remove("is-open");
    byId("studio-filters").classList.add("is-open");
    byId("studio-side-backdrop").classList.remove("hidden");
  });

  byId("btn-open-config").addEventListener("click", () => {
    const panel = activePanel();
    if (panel && dataReady) {
      openDrawer(panel);
    } else {
      byId("studio-filters").classList.remove("is-open");
      byId("studio-visuals").classList.add("is-open");
      byId("studio-side-backdrop").classList.remove("hidden");
    }
  });

  byId("studio-side-backdrop").addEventListener("click", () => {
    closeSides();
    editingId = null;
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const filters = byId("studio-filters");
    const visuals = byId("studio-visuals");
    if (!filters.classList.contains("is-open") && !visuals.classList.contains("is-open")) return;
    closeSides();
    editingId = null;
  });
}

function bindDrawer(): void {
  document.querySelectorAll<HTMLElement>("[data-cfg-type]").forEach((button) => {
    button.addEventListener("click", () => {
      draftType = (button.dataset.cfgType as ChartKind) || "scatter";
      paintDraftTypes();
      syncDrawerHints();
    });
  });

  cfgX().addEventListener("change", updateAutoTitlePlaceholder);
  cfgYList().addEventListener("change", (event) => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>("input[data-y-key]");
    if (!input) return;
    enforceMaxY(cfgYList(), input, "input[data-y-key]");
    updateYCounter();
    updateAutoTitlePlaceholder();
  });

  byId<HTMLInputElement>("cfg-search").addEventListener("input", (event) => {
    filterVariableList("cfg-y-list", (event.target as HTMLInputElement).value);
  });
  byId<HTMLInputElement>("cfg-search").addEventListener("keydown", (event) => {
    // Entrée dans la recherche ne doit pas soumettre le formulaire (et donc
    // appliquer/prévisualiser la configuration en cours de saisie).
    if (event.key === "Enter") event.preventDefault();
  });

  document.querySelectorAll<HTMLElement>("[data-close-drawer]").forEach((button) =>
    button.addEventListener("click", closeDrawer)
  );

  byId("panel-form").addEventListener("submit", (event) => {
    event.preventDefault();
    applyDrawer();
  });

  byId("cfg-delete").addEventListener("click", () => {
    const id = editingId;
    closeDrawer();
    if (id) removePanel(id);
  });
}

function bindPicker(): void {
  byId("btn-open-variables").addEventListener("click", openPicker);
  byId("btn-picker-apply").addEventListener("click", applyPicker);
  document.querySelectorAll<HTMLElement>("[data-close-picker]").forEach((button) =>
    button.addEventListener("click", closePicker)
  );
  byId("picker-backdrop").addEventListener("click", closePicker);

  byId<HTMLInputElement>("picker-search").addEventListener("input", (event) => {
    filterVariableList("picker-list", (event.target as HTMLInputElement).value);
  });

  byId("picker-list").addEventListener("change", (event) => {
    const target = event.target as HTMLElement;
    const input = target.closest<HTMLInputElement>("input[data-picker-y]");
    if (input) {
      enforceMaxY(byId("picker-list"), input, "input[data-picker-y]");
      updatePickerCounter();
    }
    const radio = target.closest<HTMLInputElement>("input[data-picker-x]");
    if (radio) {
      byId("picker-list")
        .querySelectorAll<HTMLInputElement>("input[data-picker-x]")
        .forEach((element) => {
          element.checked = element === radio;
        });
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!byId("variable-picker").classList.contains("hidden")) {
      closePicker();
      return;
    }
    if (byId("studio-visuals").classList.contains("is-open")) closeDrawer();
  });
}

function updateVariablesButton(): void {
  byId<HTMLButtonElement>("btn-open-variables").disabled = !dataReady;
  byId<HTMLButtonElement>("btn-picker-apply").disabled = !dataReady;
}

// ── Bootstrap ───────────────────────────────────────────────────────────────

function applyData(data: DashboardData): void {
  profiles = Object.entries(data.profiles);
  profileByIso.clear();
  for (const [iso3, profile] of profiles) profileByIso.set(iso3, profile);

  indicatorByShort.clear();
  poleByIndicator.clear();
  orderedIndicators.length = 0;
  activePoles = sortPoles(
    Object.entries(data.indicators)
      .filter(([, list]) => list.length > 0)
      .map(([pole]) => pole),
  );
  for (const pole of activePoles) {
    for (const meta of data.indicators[pole] ?? []) {
      indicatorByShort.set(meta.short_name, meta);
      poleByIndicator.set(meta.short_name, pole);
      orderedIndicators.push(meta);
    }
  }

  dataReady = true;
  listsRendered = false;
  countryListRendered = false;
  renderVariableLists();
  renderCountryFilterList();
  syncFilterPanel();
  updateVariablesButton();
  renderGrid();
}

async function main(): Promise<void> {
  pages = [];
  pageSeq = 0;
  activePageId = null;
  const initialPage = createPage("Page 1");
  activePageId = initialPage.id;
  panels = initialPage.panels;
  activePanelId = null;

  bindGrid();
  bindToolbar();
  bindFilters();
  bindDrawer();
  bindPicker();
  bindPages();
  renderPageTabs();
  syncFilterPanel();
  updateVariablesButton();
  renderGrid();

  applyData(await loadDashboardData({ projections: false }));
  showToast("Studio prêt — ajoutez une page ou un graphique pour démarrer.");
  // New daily data published while the studio is open: reload the snapshot
  // and re-render existing panels automatically (their configuration stays).
  watchDashboardData(async () => {
    try {
      const fresh = await reloadDashboardData({ projections: false });
      applyData(fresh);
      showToast("Nouvelles données chargées automatiquement.");
    } catch (error) {
      console.error("[studio] actualisation des données", error);
    }
  });
}

main().catch((error) => {
  console.error("[studio]", error);
  const status = document.getElementById("studio-status");
  if (status) status.textContent = "Impossible de charger /data/*.json — vérifiez les fichiers publics.";
  const grid = document.getElementById("studio-grid");
  if (grid) {
    grid.innerHTML = `<div class="rounded-2xl border border-dashed border-error/40 bg-error/[0.04] px-5 py-10 text-center text-2xs leading-relaxed text-muted">
      Les données n'ont pas pu être chargées. Vérifiez que le pipeline a généré <span class="font-mono text-ink">public/data/</span> (pays, indicateurs, séries).
    </div>`;
  }
});
