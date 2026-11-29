// ─────────────────────────────────────────────────────────────────────────────
// Studio d'analyse éditable — multi-panneaux Chart.js.
//
// Modèle : une barre d'outils sticky porte les filtres globaux (année, région,
// revenu, imputées) ; un canvas en grille de cartes porte 1..N panneaux
// indépendants. Chaque panneau a son propre type (scatter / bubble / line /
// bar / radar), ses variables, son groupe de couleur et sa largeur. Toutes les
// actions (ajouter, configurer, dupliquer, réordonner, redimensionner,
// supprimer) passent par un simple tableau de panneaux re-rendu.
//
// Export : PNG du panneau actif, CSV de ses données, PNG de tout le studio.
// Aucune dépendance en plus de Chart.js.
// ─────────────────────────────────────────────────────────────────────────────

import Chart from "chart.js/auto";
import { loadDashboardData } from "./data";
import { downloadCSV, formatValue } from "./format";
import { COLORS, POLE_COLORS, compactNumber, gridColor, radarOpts, textColor } from "./chartTheme";
import { linearRegression } from "./stats";
import { POLE_META, POLES } from "./types";
import type { CountryProfile, DashboardData, IndicatorMeta, Pole, TrendPoint } from "./types";

type ChartKind = "scatter" | "bubble" | "line" | "bar" | "radar";
type GroupKind = "region" | "income" | "pole";
type PanelWidth = 1 | 2;

interface PanelModel {
  id: string;
  /** null = titre auto-généré à partir du type et des variables. */
  title: string | null;
  chart: ChartKind;
  x: string;
  y: string;
  size: string;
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
  message?: string;
}

const DEFAULT_X = "gdp_per_capita_ppp";
const DEFAULT_Y = "life_expectancy";
const DEFAULT_SIZE = "population";
const FIRST_YEAR = 2000;
const BAR_LIMIT = 15;
const RADAR_MAX_AXES = 6;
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
  bar: "Barres",
  radar: "Radar",
};

const CHART_DOTS: Record<ChartKind, string> = {
  scatter: "bg-cyan",
  bubble: "bg-cyan",
  line: "bg-indigo-400",
  bar: "bg-gold",
  radar: "bg-emerald-400",
};

const CHART_NOTES: Record<ChartKind, string> = {
  scatter:
    "Nuage de points : chaque point est un pays (X horizontal, Y vertical) à l'année sélectionnée. Une droite OLS est ajoutée quand au moins trois pays ont les deux mesures.",
  bubble:
    "Bulles : identique au nuage, avec un rayon proportionnel à la racine carrée de la variable de taille. La taille n'est utilisée que pour ce type.",
  line:
    "Ligne : moyennes annuelles de Y par groupe (région / revenu) de 2000 à l'année sélectionnée. En mode pôle, X et Y sont tracés en indices base 100 pour rendre leurs unités comparables.",
  bar:
    "Barres : les 15 pays les mieux classés sur Y à l'année sélectionnée, colorés par le groupe choisi. La variable X n'est pas utilisée.",
  radar:
    "Radar : profils normalisés 0–100 (min-max sur la sélection) sur X, Y et jusqu'à quatre indicateurs de référence. En mode pôle, chaque polygone ne couvre que les axes de son pôle.",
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
  "Low income": "#fb7185",
  "Lower middle income": "#ff8a4c",
  "Upper middle income": "#f5b84b",
  "High income": "#34d399",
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

const filters = {
  year: 2024,
  region: "all",
  income: "all",
  includeImputed: true,
};

let profiles: [string, CountryProfile][] = [];
const indicatorByShort = new Map<string, IndicatorMeta>();
const poleByIndicator = new Map<string, Pole>();
let panelSeq = 0;
let panels: PanelModel[] = [];
let activePanelId: string | null = null;
let editingId: string | null = null;
let draftType: ChartKind = "scatter";
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const charts = new Map<string, Chart>();

// ── DOM & formatting helpers ─────────────────────────────────────────────────

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`[studio] élément #${id} introuvable`);
  return element as T;
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

function shortLabel(short: string): string {
  const override = SHORT_LABELS[short];
  if (override) return override;
  const name = indicator(short).name.replace(/\([^)]*\)/g, "").split(",")[0].trim();
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
}

function axisTitle(short: string): string {
  const meta = indicator(short);
  return meta.unit ? `${meta.name} (${meta.unit})` : meta.name;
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

function endYear(): number {
  return Math.max(filters.year, FIRST_YEAR + 1);
}

// ── Data access (filtres globaux) ────────────────────────────────────────────

function inScope(profile: CountryProfile): boolean {
  return (
    (filters.region === "all" || profile.region === filters.region) &&
    (filters.income === "all" || profile.income_level === filters.income)
  );
}

function trendPoint(profile: CountryProfile, short: string, year: number): TrendPoint | undefined {
  return (profile.trends?.[short] || []).find((point) => point.year === year);
}

function usablePoint(point: TrendPoint | undefined): point is TrendPoint & { value: number } {
  return (
    !!point &&
    point.value != null &&
    Number.isFinite(point.value) &&
    (filters.includeImputed || !point.is_imputed)
  );
}

function crossSection(short: string): Cell[] {
  const cells: Cell[] = [];
  for (const [iso3, profile] of profiles) {
    if (!inScope(profile)) continue;
    const point = trendPoint(profile, short, filters.year);
    if (!usablePoint(point)) continue;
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
  normalize = false
): SeriesPoint[] {
  const points: SeriesPoint[] = [];
  for (let year = from; year <= to; year++) {
    let sum = 0;
    let count = 0;
    for (const [, profile] of profiles) {
      if (!inScope(profile) || !match(profile)) continue;
      const point = trendPoint(profile, short, year);
      if (!usablePoint(point)) continue;
      sum += point.value;
      count += 1;
    }
    if (count > 0) points.push({ x: year, y: sum / count, n: count });
  }
  if (normalize && points.length) {
    const base = points[0].y;
    if (Number.isFinite(base) && base !== 0) points.forEach((point) => (point.y = (point.y / base) * 100));
  }
  return points;
}

function axisScale(short: string): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const [, profile] of profiles) {
    if (!inScope(profile)) continue;
    const point = trendPoint(profile, short, filters.year);
    if (!usablePoint(point)) continue;
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (max === min) return { min: min - 1, max: max + 1 };
  return { min, max };
}

function normalizedMean(short: string, group: GroupKind, groupValue: string | null): number | null {
  const scale = axisScale(short);
  let sum = 0;
  let count = 0;
  for (const [, profile] of profiles) {
    if (!inScope(profile)) continue;
    if (group !== "pole" && groupValue != null) {
      const attribute = group === "region" ? profile.region : profile.income_level;
      if (attribute !== groupValue) continue;
    }
    const point = trendPoint(profile, short, filters.year);
    if (!usablePoint(point)) continue;
    sum += ((point.value - scale.min) / (scale.max - scale.min)) * 100;
    count += 1;
  }
  return count > 0 ? sum / count : null;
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
  return POLES.map((pole) => ({ value: pole, label: POLE_META[pole].label, color: POLE_COLORS[pole] ?? COLORS[0] }));
}

function groupKeyOfCell(panel: PanelModel, cell: { region: string; income: string }): string {
  if (panel.group === "region") return cell.region;
  if (panel.group === "income") return cell.income;
  return poleOf(panel.y);
}

function axisMatch(group: GroupKind, value: string): (profile: CountryProfile) => boolean {
  return (profile) => (group === "region" ? profile.region === value : profile.income_level === value);
}

function radarAxes(panel: PanelModel): string[] {
  const keys: string[] = [];
  const add = (short: string) => {
    if (indicatorByShort.has(short) && !keys.includes(short)) keys.push(short);
  };
  add(panel.x);
  add(panel.y);
  RADAR_COMPANIONS.forEach(add);
  return keys.slice(0, RADAR_MAX_AXES);
}

// ── Panneaux : modèle et libellés ────────────────────────────────────────────

function nextPanelId(): string {
  panelSeq += 1;
  return `panel-${panelSeq}`;
}

function makePanel(seed: Partial<PanelModel>): PanelModel {
  return {
    id: seed.id ?? nextPanelId(),
    title: seed.title ?? null,
    chart: seed.chart ?? "scatter",
    x: seed.x ?? DEFAULT_X,
    y: seed.y ?? DEFAULT_Y,
    size: seed.size ?? DEFAULT_SIZE,
    group: seed.group ?? "region",
    width: seed.width ?? 1,
  };
}

function defaultPanels(): PanelModel[] {
  return [
    makePanel({ chart: "bubble", x: DEFAULT_X, y: DEFAULT_Y, size: "population", group: "region" }),
    makePanel({ chart: "scatter", x: "gdp_growth", y: "inflation", group: "region" }),
  ];
}

function panelById(id: string | null): PanelModel | undefined {
  return id ? panels.find((panel) => panel.id === id) : undefined;
}

function activePanel(): PanelModel | undefined {
  return panelById(activePanelId) ?? panels[0];
}

function autoTitle(chart: ChartKind, x: string, y: string): string {
  if (chart === "line") return `Évolution — ${shortLabel(y)}`;
  if (chart === "bar") return `Classement — ${shortLabel(y)}`;
  if (chart === "radar") return `Profils — ${shortLabel(x)} / ${shortLabel(y)}`;
  return `${shortLabel(x)} × ${shortLabel(y)}`;
}

function displayTitle(panel: PanelModel): string {
  return panel.title?.trim() || autoTitle(panel.chart, panel.x, panel.y);
}

function panelSubtitle(panel: PanelModel): string {
  const group = groupDimensionName(panel.group);
  if (panel.chart === "line") return `${CHART_LABELS.line} · moyennes par ${group} · ${FIRST_YEAR}–${endYear()}`;
  if (panel.chart === "bar") return `${CHART_LABELS.bar} · ${shortLabel(panel.y)} · ${filters.year}`;
  if (panel.chart === "radar") return `${CHART_LABELS.radar} · ${group} · ${filters.year}`;
  return `${CHART_LABELS[panel.chart]} · ${group} · ${filters.year}`;
}

// ── Données dérivées par panneau ────────────────────────────────────────────

function scatterRows(panel: PanelModel): ScatterRow[] {
  const xMap = new Map(crossSection(panel.x).map((cell) => [cell.iso3, cell]));
  const yMap = new Map(crossSection(panel.y).map((cell) => [cell.iso3, cell]));
  const useSize = panel.chart === "bubble" && panel.size !== "none";
  const sizeMap = useSize ? new Map(crossSection(panel.size).map((cell) => [cell.iso3, cell])) : null;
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
  // Robust view: drop the most extreme 2% on each axis so one hyperinflation
  // or collapse outlier does not flatten the whole scatter.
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
  return [...crossSection(panel.y)].sort((a, b) => b.value - a.value);
}

function lineSeries(panel: PanelModel): Series[] {
  const from = FIRST_YEAR;
  const to = filters.year;
  const series: Series[] = [];

  if (panel.group === "pole") {
    const xColor = POLE_COLORS[poleOf(panel.x)] ?? COLORS[0];
    const yColor = POLE_COLORS[poleOf(panel.y)] ?? COLORS[1];
    const xPoints = meanSeries(panel.x, () => true, from, to, true);
    if (xPoints.length > 1) {
      series.push({ label: `${shortLabel(panel.x)} (indice)`, short: panel.x, color: xColor, points: xPoints });
    }
    if (panel.y !== panel.x) {
      const yPoints = meanSeries(panel.y, () => true, from, to, true);
      if (yPoints.length > 1) {
        series.push({ label: `${shortLabel(panel.y)} (indice)`, short: panel.y, color: yColor, points: yPoints });
      }
    }
    return series;
  }

  for (const group of groupDefs(panel.group)) {
    const points = meanSeries(panel.y, axisMatch(panel.group, group.value), from, to);
    if (points.length > 1) {
      series.push({ label: group.label, short: panel.y, color: group.color, points });
    }
  }
  const africa = meanSeries(panel.y, () => true, from, to);
  if (africa.length > 1) {
    series.push({ label: "Moyenne Afrique", short: panel.y, color: "#94a3b8", dashed: true, points: africa });
  }
  return series;
}

function radarDatasets(panel: PanelModel, axes: string[]): any[] {
  const datasets: any[] = [];
  if (panel.group === "pole") {
    for (const pole of POLES) {
      const data = axes.map((short) => {
        if (poleOf(short) !== pole) return null;
        const mean = normalizedMean(short, "pole", null);
        return mean == null ? null : round1(mean);
      });
      if (data.every((value) => value == null)) continue;
      const color = POLE_COLORS[pole] ?? COLORS[0];
      datasets.push({
        label: POLE_META[pole].label,
        data,
        borderColor: color,
        backgroundColor: withAlpha(color, 0.14),
        borderWidth: 2,
        pointRadius: 2.5,
        pointHoverRadius: 4,
        pointBackgroundColor: color,
        pointBorderColor: color,
        fill: true,
        spanGaps: false,
      });
    }
    return datasets;
  }

  for (const group of groupDefs(panel.group)) {
    const data = axes.map((short) => {
      const mean = normalizedMean(short, panel.group, group.value);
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
  return datasets;
}

interface PanelInsight {
  n: number;
  r: number | null;
  extra: string;
}

function panelInsight(panel: PanelModel): PanelInsight {
  if (panel.chart === "scatter" || panel.chart === "bubble") {
    const rows = scatterRows(panel);
    const r =
      rows.length >= 3
        ? linearRegression(rows.map((row) => row.x), rows.map((row) => row.y)).r
        : null;
    return { n: rows.length, r, extra: String(filters.year) };
  }
  if (panel.chart === "line") {
    return { n: crossSection(panel.y).length, r: null, extra: `${FIRST_YEAR}–${endYear()}` };
  }
  if (panel.chart === "bar") {
    return { n: barCells(panel).length, r: null, extra: `${filters.year} · top ${BAR_LIMIT}` };
  }
  const axes = radarAxes(panel);
  const union = new Set<string>();
  axes.forEach((short) => crossSection(short).forEach((cell) => union.add(cell.iso3)));
  return { n: union.size, r: null, extra: `${axes.length} axes · ${filters.year}` };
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
    backgroundColor: "#0a1421",
    borderColor: "#1c2e44",
    borderWidth: 1,
    titleColor: "#e9f2ff",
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

// ── Constructeurs de graphiques ─────────────────────────────────────────────

function buildScatter(panel: PanelModel): BuildResult {
  const isBubble = panel.chart === "bubble";
  const rows = scatterRows(panel);
  if (rows.length < 3) {
    return {
      message:
        "Pas assez de pays communs aux deux variables (minimum 3). Élargissez les filtres ou activez les valeurs imputées.",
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

  const regression = linearRegression(
    rows.map((row) => row.x),
    rows.map((row) => row.y)
  );
  const minX = Math.min(...rows.map((row) => row.x));
  const maxX = Math.max(...rows.map((row) => row.x));
  if (maxX > minX) {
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
  const yMeta = indicator(panel.y);
  const sizeName = isBubble && panel.size !== "none" ? indicator(panel.size).name : null;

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
          y: linearAxis(axisTitle(panel.y)),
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
                  `${yMeta.name} : ${formatValue(Number(raw.y), panel.y)}`,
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

function buildLine(panel: PanelModel): BuildResult {
  const series = lineSeries(panel);
  if (!series.length) {
    return { message: "Pas assez de données pour tracer une évolution sur cette période." };
  }
  const to = endYear();
  const yTitle = panel.group === "pole" ? "Indice base 100 (première année)" : axisTitle(panel.y);

  return {
    config: {
      type: "line",
      data: {
        datasets: series.map((item) => ({
          label: item.label,
          data: item.points.map((point) => ({ x: point.x, y: point.y })),
          borderColor: item.color,
          backgroundColor: withAlpha(item.color, 0.08),
          borderWidth: item.dashed ? 1.5 : 2,
          borderDash: item.dashed ? [5, 4] : undefined,
          pointRadius: 0,
          pointHoverRadius: 4,
          fill: false,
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
                if (panel.group === "pole") return `${label} : ${value.toFixed(1)}`;
                return `${label} : ${formatValue(value, panel.y)}`;
              },
            },
          },
        },
      },
    },
  };
}

function buildBar(panel: PanelModel): BuildResult {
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
          x: linearAxis(axisTitle(panel.y)),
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
                `${context.dataset?.label ?? ""} : ${formatValue(Number(context.parsed?.x), panel.y)}`,
            },
          },
        },
      },
    },
  };
}

function buildRadar(panel: PanelModel): BuildResult {
  const axes = radarAxes(panel);
  if (axes.length < 3) {
    return { message: "Le radar nécessite au moins 3 variables disponibles dans le jeu de données." };
  }
  const datasets = radarDatasets(panel, axes);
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

function buildPanelConfig(panel: PanelModel): BuildResult {
  if (!indicatorByShort.has(panel.x) || !indicatorByShort.has(panel.y)) {
    return { message: "Sélectionnez deux variables valides dans le panneau de configuration." };
  }
  try {
    if (panel.chart === "scatter" || panel.chart === "bubble") return buildScatter(panel);
    if (panel.chart === "line") return buildLine(panel);
    if (panel.chart === "bar") return buildBar(panel);
    return buildRadar(panel);
  } catch (error) {
    console.error("[studio] construction du graphique", error);
    return { message: "Impossible de tracer ce graphique avec la sélection courante." };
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
};

function iconButton(
  action: string,
  label: string,
  icon: string,
  options: { disabled?: boolean; extra?: string } = {}
): string {
  return `<button type="button" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}"${
    options.disabled ? " disabled" : ""
  } class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-cyan disabled:cursor-not-allowed disabled:opacity-25">${icon}</button>`;
}

function insightHtml(panel: PanelModel): string {
  const insight = panelInsight(panel);
  const parts = [`<span class="inline-flex items-baseline gap-1"><b class="num text-[11px] font-bold text-ink">${insight.n}</b>pays</span>`];
  if (insight.r != null) {
    const tone = insight.r >= 0 ? "text-cyan" : "text-error";
    parts.push(
      `<span class="inline-flex items-baseline gap-1" title="${esc(describeCorrelation(insight.r))}">r = <b class="num ${tone}">${insight.r >= 0 ? "+" : ""}${insight.r.toFixed(2)}</b></span>`
    );
  }
  parts.push(`<span class="num text-muted/80">${esc(insight.extra)}</span>`);
  return parts.join('<span class="text-muted/30">·</span>');
}

function panelCardHtml(panel: PanelModel, index: number, total: number): string {
  const isActive = panel.id === activePanelId;
  const widthClass = panel.width === 2 ? "lg:col-span-2" : "";
  const activeClass = isActive ? "border-cyan/60 ring-1 ring-cyan/20" : "border-border hover:border-border/90";
  const heightClass = panel.width === 2 ? "h-[290px] sm:h-[330px]" : "h-[250px] sm:h-[285px]";
  const title = displayTitle(panel);
  const subtitle = panelSubtitle(panel);

  return `<article data-panel-id="${panel.id}" data-panel-chart="${panel.chart}" class="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-surface/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-colors ${widthClass} ${activeClass}">
    <header class="flex items-start gap-2 border-b border-border/70 px-3 py-2.5">
      <button type="button" data-action="activate" class="flex min-w-0 flex-1 items-start gap-2 text-left" title="Activer ce panneau pour l'export">
        <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${CHART_DOTS[panel.chart]} shadow-[0_0_8px_rgba(34,211,238,0.65)]"></span>
        <span class="min-w-0">
          <span class="flex min-w-0 items-center gap-1.5">
            <span class="truncate font-display text-[12.5px] font-bold tracking-tight text-ink">${esc(title)}</span>
            <span class="shrink-0 rounded border border-border bg-surface-2/60 px-1 py-[1px] font-mono text-[7.5px] font-bold uppercase tracking-wide text-muted">${CHART_LABELS[panel.chart]}</span>
          </span>
          <span class="mt-0.5 block truncate text-[9.5px] font-medium text-muted">${esc(subtitle)}</span>
        </span>
      </button>
      <div class="flex shrink-0 items-center gap-0.5">
        ${iconButton("config", "Configurer le panneau", ICONS.config)}
        ${iconButton("duplicate", "Dupliquer", ICONS.duplicate)}
        ${iconButton("up", "Monter", ICONS.up, { disabled: index === 0 })}
        ${iconButton("down", "Descendre", ICONS.down, { disabled: index === total - 1 })}
        <button type="button" data-action="width" title="${panel.width === 1 ? "Élargir sur 2 colonnes" : "Réduire à 1 colonne"}" aria-label="${panel.width === 1 ? "Élargir sur 2 colonnes" : "Réduire à 1 colonne"}" class="flex h-6 shrink-0 items-center justify-center gap-0.5 rounded-md px-1 text-muted transition-colors hover:bg-surface-2 hover:text-cyan">${ICONS.width}<span class="font-mono text-[8px] font-bold">${panel.width}c</span></button>
        ${iconButton("remove", "Supprimer le panneau", ICONS.trash)}
      </div>
    </header>
    <div class="relative min-w-0 ${heightClass} px-1.5 pb-1 pt-2">
      <canvas role="img" aria-label="${esc(title)} — ${esc(subtitle)}"></canvas>
      <div data-panel-message class="absolute inset-2 hidden flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/70 bg-surface/85 px-4 text-center text-[10.5px] leading-snug text-muted"></div>
    </div>
    <footer class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-1.5">
      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] font-medium text-muted">${insightHtml(panel)}</div>
      <button type="button" data-action="csv" title="Exporter les données de ce panneau en CSV" class="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/80 bg-surface-2/50 px-1.5 py-1 text-[9px] font-bold text-muted transition-colors hover:border-cyan/50 hover:text-cyan">${ICONS.csv}CSV</button>
    </footer>
  </article>`;
}

function renderPanelChart(panel: PanelModel): void {
  const card = document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`);
  if (!card) return;
  const canvas = card.querySelector<HTMLCanvasElement>("canvas");
  const message = card.querySelector<HTMLElement>("[data-panel-message]");
  if (!canvas) return;

  const result = buildPanelConfig(panel);
  if (!result.config) {
    if (message) {
      message.textContent = result.message ?? "Graphique indisponible.";
      message.classList.remove("hidden");
      message.classList.add("flex");
    }
    return;
  }
  message?.classList.add("hidden");
  message?.classList.remove("flex");
  try {
    const chart = new Chart(canvas, result.config);
    charts.set(panel.id, chart);
  } catch (error) {
    console.error("[studio] Chart.js", error);
    if (message) {
      message.textContent = "Impossible d'afficher ce graphique.";
      message.classList.remove("hidden");
      message.classList.add("flex");
    }
  }
}

function updateStatus(): void {
  const status = byId("studio-status");
  const active = activePanel();
  if (!panels.length) {
    status.textContent = "Aucun graphique — ajoutez-en un ou choisissez un preset.";
  } else if (active) {
    status.textContent = `${panels.length} graphique${panels.length > 1 ? "s" : ""} · actif : ${displayTitle(active)}`;
  } else {
    status.textContent = `${panels.length} graphique${panels.length > 1 ? "s" : ""}`;
  }
}

function syncExportButtons(): void {
  const hasActive = !!activePanel();
  const hasCharts = charts.size > 0;
  byId<HTMLButtonElement>("btn-export-png").disabled = !hasActive;
  byId<HTMLButtonElement>("btn-export-csv").disabled = !hasActive;
  byId<HTMLButtonElement>("btn-export-all").disabled = !hasCharts;
}

function renderGrid(): void {
  for (const chart of charts.values()) chart.destroy();
  charts.clear();

  const grid = byId("studio-grid");
  const empty = byId("studio-empty");

  if (!panels.length) {
    grid.innerHTML = "";
    empty.style.display = "flex";
    updateStatus();
    syncExportButtons();
    return;
  }

  empty.style.display = "none";
  if (!panelById(activePanelId)) activePanelId = panels[0]?.id ?? null;

  grid.innerHTML = panels.map((panel, index) => panelCardHtml(panel, index, panels.length)).join("");
  panels.forEach(renderPanelChart);
  updateStatus();
  syncExportButtons();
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
}

// ── Actions structurelles ───────────────────────────────────────────────────

function addPanel(seed: Partial<PanelModel> = {}, options: { silent?: boolean } = {}): void {
  const panel = makePanel(seed);
  panels.push(panel);
  activePanelId = panel.id;
  renderGrid();
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  if (!options.silent) showToast("Panneau ajouté.");
}

function duplicatePanel(id: string): void {
  const index = panels.findIndex((panel) => panel.id === id);
  if (index < 0) return;
  const source = panels[index];
  const copy = makePanel({
    title: source.title,
    chart: source.chart,
    x: source.x,
    y: source.y,
    size: source.size,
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

function togglePanelWidth(id: string): void {
  const panel = panelById(id);
  if (!panel) return;
  panel.width = panel.width === 1 ? 2 : 1;
  renderGrid();
}

function removePanel(id: string): void {
  const index = panels.findIndex((panel) => panel.id === id);
  if (index < 0) return;
  const chart = charts.get(id);
  chart?.destroy();
  charts.delete(id);
  panels.splice(index, 1);
  if (activePanelId === id) {
    activePanelId = panels[index]?.id ?? panels[index - 1]?.id ?? null;
  }
  renderGrid();
  showToast("Panneau supprimé.");
}

// ── Drawer de configuration ─────────────────────────────────────────────────

let drawerBound = false;

function cfgTitle(): HTMLInputElement {
  return byId<HTMLInputElement>("cfg-title");
}
function cfgX(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-x");
}
function cfgY(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-y");
}
function cfgSize(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-size");
}
function cfgGroup(): HTMLSelectElement {
  return byId<HTMLSelectElement>("cfg-group");
}

function paintDraftTypes(): void {
  document.querySelectorAll<HTMLElement>("[data-cfg-type]").forEach((button) => {
    button.dataset.active = String(button.dataset.cfgType === draftType);
  });
}

function syncDrawerHints(): void {
  const selectX = cfgX();
  const selectSize = cfgSize();
  const hintX = byId("hint-x");
  const hintSize = byId("hint-size");
  const note = byId("cfg-note");

  selectX.disabled = draftType === "bar";
  hintX.textContent =
    draftType === "bar"
      ? "non utilisée"
      : draftType === "line"
        ? "mode pôle"
        : draftType === "radar"
          ? "axe radar"
          : "axe horizontal";

  selectSize.disabled = draftType !== "bubble";
  hintSize.textContent = draftType === "bubble" ? "rayon des bulles" : "non utilisée";

  note.textContent = CHART_NOTES[draftType];
}

function updateAutoTitlePlaceholder(): void {
  cfgTitle().placeholder = autoTitle(draftType, cfgX().value, cfgY().value);
}

function openDrawer(panel: PanelModel): void {
  editingId = panel.id;
  draftType = panel.chart;
  cfgTitle().value = panel.title ?? "";
  cfgX().value = panel.x;
  cfgY().value = panel.y;
  cfgSize().value = panel.size;
  cfgGroup().value = panel.group;
  paintDraftTypes();
  syncDrawerHints();
  updateAutoTitlePlaceholder();
  byId("panel-drawer").classList.remove("hidden");
  requestAnimationFrame(() => cfgTitle().focus());
}

function closeDrawer(): void {
  byId("panel-drawer").classList.add("hidden");
  editingId = null;
}

function applyDrawer(): void {
  const panel = panelById(editingId);
  if (!panel) {
    closeDrawer();
    return;
  }
  panel.chart = draftType;
  panel.title = cfgTitle().value.trim() || null;
  panel.x = cfgX().value;
  panel.y = cfgY().value;
  panel.size = cfgSize().value;
  panel.group = cfgGroup().value as GroupKind;
  closeDrawer();
  renderGrid();
  showToast("Panneau mis à jour.");
}

// ── Export PNG / CSV ────────────────────────────────────────────────────────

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

function exportPanelPNG(id: string): void {
  const panel = panelById(id);
  const chart = charts.get(id);
  if (!panel || !chart) {
    showToast("Aucun graphique à exporter.");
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

  context.fillStyle = "#050a12";
  context.fillRect(0, 0, output.width, output.height);
  context.fillStyle = "#0a1421";
  context.fillRect(0, 0, output.width, headerHeight);
  context.fillStyle = "#22d3ee";
  context.fillRect(0, headerHeight - Math.max(1, Math.round(2 * dpr)), output.width, Math.max(1, Math.round(2 * dpr)));

  context.textBaseline = "middle";
  context.fillStyle = "#e9f2ff";
  context.font = `700 ${Math.round(16 * dpr)}px Sora, Manrope, system-ui, sans-serif`;
  context.fillText(displayTitle(panel), Math.round(18 * dpr), Math.round(22 * dpr));
  context.fillStyle = "#89a0b9";
  context.font = `500 ${Math.round(10 * dpr)}px Manrope, system-ui, sans-serif`;
  context.fillText(panelSubtitle(panel), Math.round(18 * dpr), Math.round(41 * dpr));
  context.fillStyle = "#22d3ee";
  context.font = `700 ${Math.round(8.5 * dpr)}px "JetBrains Mono", monospace`;
  context.textAlign = "right";
  context.fillText("OPENDATAVIZ · STUDIO", output.width - Math.round(18 * dpr), Math.round(22 * dpr));

  context.drawImage(source, 0, headerHeight);
  downloadCanvas(output, `opendataviz-studio-${slug(displayTitle(panel))}-${filters.year}.png`);
  showToast("PNG du panneau actif exporté.");
}

function exportAllPNG(): void {
  const entries = panels
    .map((panel) => ({ panel, chart: charts.get(panel.id) }))
    .filter((entry): entry is { panel: PanelModel; chart: Chart } => !!entry.chart);
  if (!entries.length) {
    showToast("Aucun graphique à exporter.");
    return;
  }

  const firstCanvas = entries[0].chart.canvas;
  const dpr = firstCanvas.clientWidth > 0 ? firstCanvas.width / firstCanvas.clientWidth : 1;
  const pad = Math.round(18 * dpr);
  const gap = Math.round(14 * dpr);
  const headerHeight = Math.round(42 * dpr);
  const footerHeight = Math.round(26 * dpr);
  const width = Math.max(...entries.map((entry) => entry.chart.canvas.width)) + pad * 2;
  const height =
    pad * 2 +
    entries.reduce((sum, entry) => sum + headerHeight + entry.chart.canvas.height + gap, 0) +
    footerHeight;

  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const context = output.getContext("2d");
  if (!context) return;

  context.fillStyle = "#050a12";
  context.fillRect(0, 0, width, height);

  let y = pad;
  entries.forEach((entry, index) => {
    context.fillStyle = "#0a1421";
    context.fillRect(pad, y, width - pad * 2, headerHeight);
    context.fillStyle = "#22d3ee";
    context.fillRect(pad, y, Math.round(3 * dpr), headerHeight);
    context.textBaseline = "middle";
    context.textAlign = "left";
    context.fillStyle = "#e9f2ff";
    context.font = `700 ${Math.round(13 * dpr)}px Sora, Manrope, system-ui, sans-serif`;
    context.fillText(displayTitle(entry.panel), pad + Math.round(14 * dpr), y + headerHeight / 2, width - pad * 2 - Math.round(90 * dpr));
    context.fillStyle = "#89a0b9";
    context.font = `600 ${Math.round(8.5 * dpr)}px "JetBrains Mono", monospace`;
    context.textAlign = "right";
    context.fillText(String(index + 1).padStart(2, "0"), width - pad - Math.round(12 * dpr), y + headerHeight / 2);
    context.drawImage(entry.chart.canvas, pad, y + headerHeight);
    y += headerHeight + entry.chart.canvas.height + gap;
  });

  context.textAlign = "left";
  context.fillStyle = "#89a0b9";
  context.font = `500 ${Math.round(9 * dpr)}px "JetBrains Mono", monospace`;
  context.fillText(
    `OPENDATAVIZ · STUDIO D'ANALYSE — ${filters.year} — ${entries.length} panneaux`,
    pad,
    height - pad
  );

  downloadCanvas(output, `opendataviz-studio-complet-${filters.year}.png`);
  showToast("Export PNG du studio généré.");
}

function exportPanelCSV(id: string): void {
  const panel = panelById(id);
  if (!panel) return;
  const base = `opendataviz-studio-${slug(displayTitle(panel))}-${filters.year}`;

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
      `y_${panel.y}`,
      "y_is_imputed",
      ...(useSize ? ["size_indicator", "size_value", "size_is_imputed"] : []),
    ];
    const data = rows.map((row) => [
      row.iso3,
      row.name,
      row.region,
      row.income,
      filters.year,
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

  if (panel.chart === "line") {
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
    const headers = ["rank", "iso3", "country", "region", "income", "year", `y_${panel.y}`, "y_is_imputed"];
    const rows = cells.map((cell, index) => [
      index + 1,
      cell.iso3,
      cell.name,
      cell.region,
      cell.income,
      filters.year,
      cell.value,
      cell.isImputed ? "true" : "false",
    ]);
    downloadCSV(`${base}.csv`, headers, rows);
    showToast("CSV du panneau actif exporté.");
    return;
  }

  const axes = radarAxes(panel);
  const axisMaps = axes.map((short) => new Map(crossSection(short).map((cell) => [cell.iso3, cell.value])));
  const headers = ["iso3", "country", "region", "income", "year", ...axes];
  const rows = profiles
    .filter(([, profile]) => inScope(profile))
    .map(([iso3, profile]) => [
      iso3,
      profile.name,
      profile.region,
      profile.income_level,
      filters.year,
      ...axisMaps.map((map) => map.get(iso3) ?? null),
    ]);
  downloadCSV(`${base}.csv`, headers, rows);
  showToast("CSV du panneau actif exporté.");
}

// ── Filtres globaux ─────────────────────────────────────────────────────────

function syncFilterControls(): void {
  byId<HTMLSelectElement>("flt-year").value = String(filters.year);
  byId<HTMLSelectElement>("flt-region").value = filters.region;
  byId<HTMLSelectElement>("flt-income").value = filters.income;
  byId<HTMLInputElement>("flt-imputed").checked = filters.includeImputed;
}

function resetStudio(): void {
  panels = defaultPanels();
  activePanelId = panels[0]?.id ?? null;
  filters.year = 2024;
  filters.region = "all";
  filters.income = "all";
  filters.includeImputed = true;
  syncFilterControls();
  renderGrid();
  showToast("Studio réinitialisé.");
}

// ── Toast ───────────────────────────────────────────────────────────────────

function showToast(message: string): void {
  const toast = byId("studio-toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 2200);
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
      case "width":
        togglePanelWidth(id);
        break;
      case "remove":
        removePanel(id);
        break;
      case "csv":
        exportPanelCSV(id);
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
  byId<HTMLSelectElement>("flt-year").addEventListener("change", (event) => {
    filters.year = Number((event.target as HTMLSelectElement).value) || 2024;
    renderGrid();
  });
  byId<HTMLSelectElement>("flt-region").addEventListener("change", (event) => {
    filters.region = (event.target as HTMLSelectElement).value;
    renderGrid();
  });
  byId<HTMLSelectElement>("flt-income").addEventListener("change", (event) => {
    filters.income = (event.target as HTMLSelectElement).value;
    renderGrid();
  });
  byId<HTMLInputElement>("flt-imputed").addEventListener("change", (event) => {
    filters.includeImputed = (event.target as HTMLInputElement).checked;
    renderGrid();
  });

  byId("btn-add-panel").addEventListener("click", () => addPanel());
  byId("btn-export-png").addEventListener("click", () => {
    if (activePanelId) exportPanelPNG(activePanelId);
  });
  byId("btn-export-csv").addEventListener("click", () => {
    if (activePanelId) exportPanelCSV(activePanelId);
  });
  byId("btn-export-all").addEventListener("click", exportAllPNG);
  byId("btn-reset").addEventListener("click", resetStudio);

  byId("studio").addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const preset = target.closest<HTMLElement>("[data-preset]");
    if (preset) {
      byId<HTMLDetailsElement>("preset-menu").open = false;
      addPanel({
        chart: (preset.dataset.chart as ChartKind) || "scatter",
        x: preset.dataset.x || DEFAULT_X,
        y: preset.dataset.y || DEFAULT_Y,
        size: preset.dataset.size || DEFAULT_SIZE,
      });
      return;
    }
    if (target.closest("[data-empty-add]")) addPanel();
  });
}

function bindDrawer(): void {
  if (drawerBound) return;
  drawerBound = true;

  document.querySelectorAll<HTMLElement>("[data-cfg-type]").forEach((button) => {
    button.addEventListener("click", () => {
      draftType = (button.dataset.cfgType as ChartKind) || "scatter";
      paintDraftTypes();
      syncDrawerHints();
      updateAutoTitlePlaceholder();
    });
  });

  [cfgX(), cfgY()].forEach((select) =>
    select.addEventListener("change", () => updateAutoTitlePlaceholder())
  );

  document.querySelectorAll<HTMLElement>("[data-close-drawer]").forEach((button) =>
    button.addEventListener("click", closeDrawer)
  );
  byId("drawer-backdrop").addEventListener("click", closeDrawer);

  byId("panel-form").addEventListener("submit", (event) => {
    event.preventDefault();
    applyDrawer();
  });

  byId("cfg-delete").addEventListener("click", () => {
    const id = editingId;
    closeDrawer();
    if (id) removePanel(id);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !byId("panel-drawer").classList.contains("hidden")) closeDrawer();
  });
}

// ── Bootstrap ───────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  panels = defaultPanels();
  activePanelId = panels[0]?.id ?? null;

  bindGrid();
  bindToolbar();
  bindDrawer();
  syncFilterControls();
  renderGrid();

  const data: DashboardData = await loadDashboardData();
  profiles = Object.entries(data.profiles);

  for (const [pole, list] of Object.entries(data.indicators)) {
    for (const meta of list) {
      indicatorByShort.set(meta.short_name, meta);
      poleByIndicator.set(meta.short_name, pole as Pole);
    }
  }

  renderGrid();
  showToast("Studio prêt — cliquez un panneau pour l'activer.");
}

main().catch((error) => {
  console.error("[studio]", error);
  const status = document.getElementById("studio-status");
  if (status) status.textContent = "Impossible de charger /data/*.json — vérifiez les fichiers publics.";
  const grid = document.getElementById("studio-grid");
  if (grid) {
    grid.innerHTML = `<div class="rounded-2xl border border-dashed border-error/40 bg-error/[0.04] px-5 py-10 text-center text-[11px] leading-relaxed text-muted">
      Les données n'ont pas pu être chargées. Vérifiez que le pipeline a généré <span class="font-mono text-ink">public/data/</span> (pays, indicateurs, séries).
    </div>`;
  }
});
