// ─────────────────────────────────────────────────────────────────────────────
// Analysis Studio — interactive cross-indicator analysis for the OpenDataViz
// dashboard. Chart.js only (no extra dependency): scatter, bubble, line, bar
// and radar views over the same 54-country / 60-indicator JSON dataset, plus
// Pearson insights, a correlation matrix and PNG / CSV exports.
// ─────────────────────────────────────────────────────────────────────────────

import Chart from "chart.js/auto";
import { loadDashboardData } from "./data";
import { downloadCSV, formatValue } from "./format";
import { COLORS, POLE_COLORS, compactNumber, gridColor, radarOpts, textColor } from "./chartTheme";
import { correlationMatrix, linearRegression, pearson } from "./stats";
import { POLE_META, POLES } from "./types";
import type { CountryProfile, DashboardData, IndicatorMeta, Pole, TrendPoint } from "./types";

type ChartKind = "scatter" | "bubble" | "line" | "bar" | "radar";
type GroupKind = "region" | "income" | "pole";

const DEFAULT_X = "gdp_per_capita_ppp";
const DEFAULT_Y = "life_expectancy";
const DEFAULT_MATRIX = [
  "gdp_per_capita_ppp",
  "gdp_growth",
  "inflation",
  "life_expectancy",
  "infant_mortality",
  "literacy_rate",
  "internet_users",
  "electricity_access",
];
const FIRST_YEAR = 2000;
const MATRIX_MAX = 8;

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

// Compact French labels for the correlation matrix and radar axes. Only the
// indicators likely to be picked are mapped; the rest fall back to a cleaned
// version of the source name.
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

interface Cell {
  iso3: string;
  name: string;
  region: string;
  income: string;
  value: number;
  isImputed: boolean;
}

interface GroupDef {
  value: string;
  label: string;
  color: string;
}

const state: {
  chart: ChartKind;
  x: string;
  y: string;
  size: string;
  group: GroupKind;
  year: number;
  region: string;
  income: string;
  includeImputed: boolean;
  matrix: string[];
} = {
  chart: "scatter",
  x: DEFAULT_X,
  y: DEFAULT_Y,
  size: "population",
  group: "region",
  year: 2024,
  region: "all",
  income: "all",
  includeImputed: true,
  matrix: [...DEFAULT_MATRIX],
};

let DATA: DashboardData;
let chart: Chart | null = null;
let profiles: [string, CountryProfile][] = [];
const indicatorByShort = new Map<string, IndicatorMeta>();
const poleByIndicator = new Map<string, Pole>();

// ── Tiny helpers ─────────────────────────────────────────────────────────────

function $(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}

function selectEl(id: string): HTMLSelectElement {
  return document.getElementById(id) as HTMLSelectElement;
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function indicator(short: string): IndicatorMeta {
  return indicatorByShort.get(short) ?? { code: short, short_name: short, name: short, unit: "" };
}

function poleOf(short: string): Pole {
  return poleByIndicator.get(short) ?? "Economy";
}

function poleLabel(short: string): string {
  return POLE_META[poleOf(short)]?.label ?? poleOf(short);
}

function axisTitle(short: string): string {
  const meta = indicator(short);
  return meta.unit ? `${meta.name} (${meta.unit})` : meta.name;
}

function shortLabel(short: string): string {
  const override = SHORT_LABELS[short];
  if (override) return override;
  const name = indicator(short).name.replace(/\([^)]*\)/g, "").split(",")[0].trim();
  return name.length > 24 ? `${name.slice(0, 23)}…` : name;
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

function ratio(part: number, total: number): string {
  return total > 0 ? `${Math.round((part / total) * 100)}%` : "—";
}

function describeCorrelation(r: number | null): string {
  if (r == null || !Number.isFinite(r)) return "données insuffisantes";
  const abs = Math.abs(r);
  const strength = abs >= 0.7 ? "forte" : abs >= 0.4 ? "modérée" : abs >= 0.2 ? "faible" : "quasi nulle";
  const direction = abs < 0.05 ? "" : r > 0 ? "positive" : "négative";
  return direction ? `${strength} ${direction}` : strength;
}

// ── Data access ──────────────────────────────────────────────────────────────

function inScope(profile: CountryProfile): boolean {
  return (
    (state.region === "all" || profile.region === state.region) &&
    (state.income === "all" || profile.income_level === state.income)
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
    (state.includeImputed || !point.is_imputed)
  );
}

function crossSection(short: string): Cell[] {
  const cells: Cell[] = [];
  for (const [iso3, profile] of profiles) {
    if (!inScope(profile)) continue;
    const point = trendPoint(profile, short, state.year);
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

function groupDefs(): GroupDef[] {
  if (state.group === "region") {
    const regions = [...new Set(profiles.map(([, profile]) => profile.region).filter(Boolean))].sort();
    return regions.map((region, index) => ({
      value: region,
      label: REGION_LABELS[region] ?? region,
      color: COLORS[index % COLORS.length],
    }));
  }
  if (state.group === "income") {
    const present = new Set(profiles.map(([, profile]) => profile.income_level));
    return INCOME_ORDER.filter((income) => present.has(income)).map((income, index) => ({
      value: income,
      label: INCOME_LABELS[income] ?? income,
      color: INCOME_COLORS[income] ?? COLORS[index % COLORS.length],
    }));
  }
  return POLES.map((pole) => ({ value: pole, label: POLE_META[pole].label, color: POLE_COLORS[pole] ?? COLORS[0] }));
}

function groupOfCell(cell: Cell): string {
  if (state.group === "region") return cell.region;
  if (state.group === "income") return cell.income;
  return poleOf(state.y);
}

function groupDimensionName(): string {
  return state.group === "region" ? "région" : state.group === "income" ? "niveau de revenu" : "pôle";
}

function meanSeries(
  short: string,
  match: (profile: CountryProfile) => boolean,
  from: number,
  to: number,
  normalize = false
): { x: number; y: number; n: number }[] {
  const points: { x: number; y: number; n: number }[] = [];
  for (let year = from; year <= to; year++) {
    let sum = 0;
    let n = 0;
    for (const [, profile] of profiles) {
      if (!inScope(profile) || !match(profile)) continue;
      const point = trendPoint(profile, short, year);
      if (!usablePoint(point)) continue;
      sum += point.value;
      n += 1;
    }
    if (n > 0) points.push({ x: year, y: sum / n, n });
  }
  if (normalize && points.length) {
    const base = points[0].y;
    if (Number.isFinite(base) && base !== 0) points.forEach((point) => (point.y = (point.y / base) * 100));
  }
  return points;
}

function attributeForGroup(profile: CountryProfile): string {
  return state.group === "region" ? profile.region : profile.income_level;
}

function axisScale(short: string): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const [, profile] of profiles) {
    const point = trendPoint(profile, short, state.year);
    if (!usablePoint(point)) continue;
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (max === min) return { min: min - 1, max: max + 1 };
  return { min, max };
}

function normalizedMean(short: string, groupValue: string | null): number | null {
  const scale = axisScale(short);
  let sum = 0;
  let n = 0;
  for (const [, profile] of profiles) {
    if (!inScope(profile)) continue;
    if (groupValue != null && attributeForGroup(profile) !== groupValue) continue;
    const point = trendPoint(profile, short, state.year);
    if (!usablePoint(point)) continue;
    sum += ((point.value - scale.min) / (scale.max - scale.min)) * 100;
    n += 1;
  }
  return n > 0 ? sum / n : null;
}

function radarAxisKeys(): string[] {
  const keys: string[] = [];
  const add = (short: string) => {
    if (indicatorByShort.has(short) && !keys.includes(short)) keys.push(short);
  };
  add(state.x);
  add(state.y);
  state.matrix.forEach(add);
  const limited = keys.slice(0, 6);
  if (state.group === "pole") {
    limited.sort((a, b) => POLES.indexOf(poleOf(a)) - POLES.indexOf(poleOf(b)));
  }
  return limited;
}

// ── Global chart helpers ─────────────────────────────────────────────────────

function legendOptions(display = true) {
  return {
    display,
    position: "bottom" as const,
    labels: {
      color: textColor(),
      boxWidth: 8,
      boxHeight: 8,
      usePointStyle: true,
      font: { size: 10 },
      padding: 12,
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
    padding: 10,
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
      font: { size: 10.5, weight: 600 as const },
      padding: { top: 4 },
    },
    ticks: {
      color: textColor(),
      font: { size: 10 },
      maxTicksLimit: 7,
      callback: (value: unknown) => compactNumber(Number(value)),
    },
    grid: { color: gridColor() },
    border: { display: false },
  };
}

function valueTooltip(short: string, value: unknown): string {
  return formatValue(Number(value), short);
}

function createChart(config: unknown) {
  destroyChart();
  const canvas = document.getElementById("studio-chart") as HTMLCanvasElement;
  chart = new Chart(canvas, config as any);
}

function destroyChart() {
  if (chart) {
    chart.destroy();
    chart = null;
  }
}

function showMessage(message: string) {
  const element = $("studio-chart-message");
  $("studio-chart-message-text").textContent = message;
  element.classList.remove("hidden");
  element.classList.add("flex");
}

function hideMessage() {
  const element = $("studio-chart-message");
  element.classList.add("hidden");
  element.classList.remove("flex");
}

function setHeader(title: string, subtitle: string) {
  $("studio-chart-title").textContent = title;
  $("studio-chart-subtitle").textContent = subtitle;
  const canvas = document.getElementById("studio-chart");
  if (canvas) canvas.setAttribute("aria-label", `Graphique d'analyse : ${title}. ${subtitle}`);
}

function setNote(html: string) {
  $("studio-chart-note").innerHTML = html;
}

function showEmpty(message: string, note: string) {
  destroyChart();
  showMessage(message);
  setNote(note);
}

// ── Scatter / bubble ─────────────────────────────────────────────────────────

function renderScatter() {
  const isBubble = state.chart === "bubble";
  const xCells = crossSection(state.x);
  const yMap = new Map(crossSection(state.y).map((cell) => [cell.iso3, cell]));
  const sizeMap =
    isBubble && state.size !== "none"
      ? new Map(crossSection(state.size).map((cell) => [cell.iso3, cell]))
      : null;

  const rows = xCells
    .filter((cell) => yMap.has(cell.iso3))
    .map((cell) => {
      const yCell = yMap.get(cell.iso3)!;
      const sizeCell = sizeMap?.get(cell.iso3);
      return {
        ...cell,
        y: yCell.value,
        yImputed: yCell.isImputed,
        size: sizeCell?.value ?? null,
      };
    });

  const xMeta = indicator(state.x);
  const yMeta = indicator(state.y);
  setHeader(
    `${xMeta.name} × ${yMeta.name}`,
    `${groupDimensionName()} · ${state.year} · ${rows.length} pays${isBubble ? " · bulles" : ""}`
  );

  if (rows.length < 3) {
    showEmpty(
      "Pas assez de pays communs aux deux variables (minimum 3). Élargissez les filtres ou activez les valeurs imputées.",
      "La sélection courante ne fournit pas deux mesures pour au moins trois pays à cette année."
    );
    return;
  }

  const maxSize = Math.max(...rows.map((row) => row.size ?? 0), 0);
  const datasets: any[] = [];

  groupDefs().forEach((group) => {
    const points = rows.filter((row) => groupOfCell(row) === group.value);
    if (!points.length) return;
    const color = group.color;
    const data = points.map((row) => ({
      x: row.value,
      y: row.y,
      ...(isBubble ? { r: bubbleRadius(row.size, maxSize) } : {}),
      name: row.name,
      iso3: row.iso3,
      size: row.size,
      observed: !row.isImputed && !row.yImputed,
    }));
    datasets.push({
      label: group.label,
      data,
      backgroundColor: withAlpha(color, 0.68),
      borderColor: color,
      borderWidth: 1,
      ...(isBubble
        ? { hoverBorderWidth: 2 }
        : { pointRadius: 5, pointHoverRadius: 7, pointBorderColor: color, pointBackgroundColor: withAlpha(color, 0.68) }),
    });
  });

  const regression = linearRegression(
    rows.map((row) => row.value),
    rows.map((row) => row.y)
  );
  const minX = Math.min(...rows.map((row) => row.value));
  const maxX = Math.max(...rows.map((row) => row.value));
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

  const observed = rows.filter((row) => !row.isImputed && !row.yImputed).length;
  const imputed = rows.length - observed;
  const sizeNote =
    isBubble && state.size !== "none"
      ? ` Rayon des bulles proportionnel à √${esc(indicator(state.size).name)}.`
      : "";

  createChart({
    type: isBubble ? "bubble" : "scatter",
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 6, right: 10, bottom: 0, left: 0 } },
      interaction: { mode: "nearest", intersect: true },
      scales: {
        x: linearAxis(axisTitle(state.x)),
        y: linearAxis(axisTitle(state.y)),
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
                `${xMeta.name} : ${valueTooltip(state.x, raw.x)}`,
                `${yMeta.name} : ${valueTooltip(state.y, raw.y)}`,
              ];
              if (isBubble && state.size !== "none" && raw.size != null) {
                lines.push(`${indicator(state.size).name} : ${valueTooltip(state.size, raw.size)}`);
              }
              return lines;
            },
          },
        },
      },
    },
  });

  const imputedNote = imputed > 0 ? `${observed} observés, ${imputed} imputés (ML)` : `${observed} observés`;
  setNote(
    `Chaque point = un pays (n = ${rows.length} ; ${imputedNote}). Corrélation de Pearson ` +
      `<span class="font-semibold text-cyan">r = ${regression.r.toFixed(2)}</span> (${describeCorrelation(regression.r)}), ` +
      `R² = ${(regression.r * regression.r).toFixed(2)}.${sizeNote} ` +
      `Groupe : ${groupDimensionName()}. Droite pointillée = régression linéaire OLS.` +
      (state.includeImputed ? "" : " Valeurs imputées exclues.")
  );
}

function bubbleRadius(size: number | null, maxSize: number): number {
  if (size == null || !Number.isFinite(size) || size <= 0 || maxSize <= 0 || size === 0) return 4;
  return 4 + Math.sqrt(size / maxSize) * 15;
}

// ── Line ─────────────────────────────────────────────────────────────────────

function renderLine() {
  const from = FIRST_YEAR;
  const to = Math.max(state.year, FIRST_YEAR + 1);
  const yMeta = indicator(state.y);
  const datasets: any[] = [];
  const poleMode = state.group === "pole";

  if (poleMode) {
    const xMeta = indicator(state.x);
    const xColor = POLE_COLORS[poleOf(state.x)] ?? COLORS[0];
    const yColor = POLE_COLORS[poleOf(state.y)] ?? COLORS[1];
    const xSeries = meanSeries(state.x, () => true, from, state.year, true);
    const ySeries = state.x === state.y ? [] : meanSeries(state.y, () => true, from, state.year, true);
    if (xSeries.length < 2 && ySeries.length < 2) {
      setHeader(`Indices — ${xMeta.name} × ${yMeta.name}`, `${from}–${state.year} · base 100`);
      showEmpty("Pas assez de données pour tracer une évolution sur cette période.", "Élargissez la période ou activez les valeurs imputées.");
      return;
    }
    datasets.push({
      label: `${xMeta.name} (indice)`,
      data: xSeries.map((point) => ({ x: point.x, y: point.y })),
      borderColor: xColor,
      backgroundColor: withAlpha(xColor, 0.12),
      borderWidth: 2,
      pointRadius: 0,
      pointHoverRadius: 4,
      fill: false,
      tension: 0.28,
      spanGaps: true,
    });
    if (ySeries.length) {
      datasets.push({
        label: `${yMeta.name} (indice)`,
        data: ySeries.map((point) => ({ x: point.x, y: point.y })),
        borderColor: yColor,
        backgroundColor: withAlpha(yColor, 0.12),
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        fill: false,
        tension: 0.28,
        spanGaps: true,
      });
    }
    createChart({
      type: "line",
      data: { datasets },
      options: lineOptions("Indice base 100 (première année)", to),
    });
    setHeader(
      `Indices base 100 — ${xMeta.name} × ${yMeta.name}`,
      `Moyennes Afrique · ${from}–${state.year} · groupes = pôles`
    );
    setNote(
      `Chaque série est la moyenne africaine de l'indicateur, indexée à 100 sur la première année disponible : ` +
        `les deux variables sont ainsi comparables malgré des unités différentes. ` +
        `Filtres région / revenu appliqués.${state.includeImputed ? "" : " Valeurs imputées exclues."}`
    );
    return;
  }

  const defs = groupDefs();
  const matchFor = (value: string) => (profile: CountryProfile) =>
    state.group === "region" ? profile.region === value : profile.income_level === value;

  defs.forEach((group) => {
    const series = meanSeries(state.y, matchFor(group.value), from, state.year);
    if (series.length < 2) return;
    datasets.push({
      label: group.label,
      data: series.map((point) => ({ x: point.x, y: point.y })),
      borderColor: group.color,
      backgroundColor: withAlpha(group.color, 0.1),
      borderWidth: 2,
      pointRadius: 0,
      pointHoverRadius: 4,
      fill: false,
      tension: 0.28,
      spanGaps: true,
    });
  });

  const africa = meanSeries(state.y, () => true, from, state.year);
  if (africa.length > 1) {
    datasets.push({
      label: "Moyenne Afrique",
      data: africa.map((point) => ({ x: point.x, y: point.y })),
      borderColor: "#94a3b8",
      backgroundColor: "transparent",
      borderWidth: 1.5,
      borderDash: [5, 4],
      pointRadius: 0,
      pointHoverRadius: 4,
      fill: false,
      tension: 0.28,
      spanGaps: true,
    });
  }

  if (datasets.length === 0) {
    setHeader(`Évolution — ${yMeta.name}`, `${from}–${state.year}`);
    showEmpty("Pas assez de données pour tracer une évolution sur cette période.", "Élargissez la période ou activez les valeurs imputées.");
    return;
  }

  createChart({
    type: "line",
    data: { datasets },
    options: lineOptions(axisTitle(state.y), to),
  });

  setHeader(
    `Évolution — ${yMeta.name}`,
    `Moyennes par ${groupDimensionName()} · ${from}–${state.year}`
  );
  setNote(
    `Chaque ligne est la moyenne annuelle des pays de la sélection (filtres région / revenu appliqués). ` +
      `La ligne pointillée grise représente la moyenne Afrique toutes régions confondues. ` +
      `Variable X non utilisée pour ce graphique.${state.includeImputed ? "" : " Valeurs imputées exclues."}`
  );
}

function lineOptions(yTitle: string, maxYear: number) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 8, right: 10, bottom: 0, left: 0 } },
    interaction: { mode: "nearest", intersect: false },
    scales: {
      x: {
        type: "linear" as const,
        min: FIRST_YEAR,
        max: maxYear,
        title: {
          display: true,
          text: "Année",
          color: textColor(),
          font: { size: 10.5, weight: 600 as const },
        },
        ticks: {
          color: textColor(),
          font: { size: 10 },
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
            if (state.group === "pole") return `${label} : ${value.toFixed(1)}`;
            return `${label} : ${valueTooltip(state.y, value)}`;
          },
        },
      },
    },
  };
}

// ── Bar ──────────────────────────────────────────────────────────────────────

function renderBar() {
  const cells = [...crossSection(state.y)].sort((a, b) => b.value - a.value);
  const top = cells.slice(0, 15);
  const yMeta = indicator(state.y);

  setHeader(`Classement — ${yMeta.name}`, `Top ${top.length} · ${state.year} · ${cells.length} pays`);
  if (top.length === 0) {
    showEmpty("Aucun pays ne dispose de cette variable pour cette année.", "Changez d'année, de variable ou activez les valeurs imputées.");
    return;
  }

  const labels = top.map((cell) => cell.name);
  const datasets: any[] = [];
  groupDefs().forEach((group) => {
    const data = top.map((cell) => (groupOfCell(cell) === group.value ? cell.value : null));
    if (!data.some((value) => value != null)) return;
    datasets.push({
      label: group.label,
      data,
      backgroundColor: withAlpha(group.color, 0.78),
      borderColor: group.color,
      borderWidth: 1,
      borderRadius: 4,
      borderSkipped: false,
      maxBarThickness: 16,
    });
  });

  createChart({
    type: "bar",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: "y" as const,
      layout: { padding: { top: 4, right: 10, bottom: 0, left: 0 } },
      interaction: { mode: "nearest", intersect: true },
      scales: {
        x: linearAxis(axisTitle(state.y)),
        y: {
          ticks: { color: textColor(), font: { size: 10.5 }, autoSkip: false },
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
              `${context.dataset?.label ?? ""} : ${valueTooltip(state.y, context.parsed?.x)}`,
          },
        },
      },
    },
  });

  setNote(
    `Barres = les ${top.length} pays les mieux classés sur ${esc(yMeta.name)} en ${state.year}, ` +
      `colorés par ${groupDimensionName()}. Variable X non utilisée pour ce graphique. ` +
      `${cells.length} pays disposent d'une valeur ; ${cells.filter((cell) => !cell.isImputed).length} observées.` +
      (state.includeImputed ? "" : " Valeurs imputées exclues.")
  );
}

// ── Radar ────────────────────────────────────────────────────────────────────

function renderRadar() {
  const axes = radarAxisKeys();
  setHeader("Profils normalisés (0–100)", `${axes.length} variables · ${groupDimensionName()} · ${state.year}`);

  if (axes.length < 3) {
    showEmpty(
      "Le radar nécessite au moins 3 variables. Ajoutez des indicateurs à la matrice de corrélation.",
      "Les variables X et Y sont incluses automatiquement ; complétez avec la sélection de la matrice."
    );
    return;
  }

  const labels = axes.map((short) => shortLabel(short));
  const defs: GroupDef[] =
    state.group === "pole"
      ? POLES.map((pole) => ({ value: pole, label: POLE_META[pole].label, color: POLE_COLORS[pole] ?? COLORS[0] }))
      : groupDefs();

  const datasets: any[] = [];
  defs.forEach((group) => {
    const data = axes.map((short) => {
      if (state.group === "pole" && poleOf(short) !== group.value) return null;
      const mean = normalizedMean(short, state.group === "pole" ? null : group.value);
      return mean == null ? null : Math.round(mean * 10) / 10;
    });
    if (data.every((value) => value == null)) return;
    datasets.push({
      label: group.label,
      data,
      borderColor: group.color,
      backgroundColor: withAlpha(group.color, 0.16),
      borderWidth: 2,
      pointRadius: 2.5,
      pointHoverRadius: 4,
      pointBackgroundColor: group.color,
      pointBorderColor: group.color,
      fill: true,
      spanGaps: false,
    });
  });

  if (datasets.length === 0) {
    showEmpty("Aucune donnée normalisable pour cette sélection.", "Vérifiez l'année, les filtres et les valeurs imputées.");
    return;
  }

  const options: any = radarOpts();
  options.scales.r.min = 0;
  options.scales.r.max = 100;
  options.scales.r.pointLabels = {
    ...(options.scales.r.pointLabels || {}),
    font: { size: 9.5, weight: 600 },
  };
  options.layout = { padding: { top: 6, bottom: 6, left: 22, right: 22 } };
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

  createChart({ type: "radar", data: { labels, datasets }, options });

  const poleNote =
    state.group === "pole"
      ? "En mode pôle, chaque polygone ne couvre que les variables de son propre pôle (les autres axes sont laissés vides)."
      : `Chaque polygone est la moyenne normalisée des pays du groupe (${groupDimensionName()}).`;
  setNote(
    `Normalisation min-max 0–100 par variable sur les 54 pays (année ${state.year}), pour comparer des indicateurs d'unités différentes. ` +
      `${poleNote} Axes : ${axes.map((short) => esc(shortLabel(short))).join(" · ")}.` +
      (state.includeImputed ? "" : " Valeurs imputées exclues.")
  );
}

// ── Insights, palmarès and matrix ────────────────────────────────────────────

function updateInsights() {
  const xCells = crossSection(state.x);
  const yCells = crossSection(state.y);
  const yMap = new Map(yCells.map((cell) => [cell.iso3, cell]));
  const paired = xCells.filter((cell) => yMap.has(cell.iso3));
  const pairedY = paired.map((cell) => yMap.get(cell.iso3)!.value);
  const r = paired.length >= 3 ? pearson(paired.map((cell) => cell.value), pairedY) : null;

  let n = paired.length;
  let nDetail = "couples X × Y";
  if (state.chart === "line") {
    n = yCells.length;
    nDetail = "pays à l'année de fin";
  } else if (state.chart === "bar") {
    n = yCells.length;
    nDetail = "pays classés (top 15 affichés)";
  } else if (state.chart === "radar") {
    n = new Set([...xCells.map((cell) => cell.iso3), ...yCells.map((cell) => cell.iso3)]).size;
    nDetail = "pays avec au moins une variable";
  }
  $("kpi-n").textContent = String(n);
  $("kpi-n-detail").textContent = nDetail;

  const rElement = $("kpi-r");
  const r2Element = $("kpi-r2");
  const rDetail = $("kpi-r-detail");
  rElement.classList.remove("text-cyan", "text-error", "text-muted");
  if (r == null || !Number.isFinite(r)) {
    rElement.textContent = "—";
    rElement.classList.add("text-muted");
    r2Element.textContent = "—";
    rDetail.textContent = "données insuffisantes";
  } else {
    rElement.textContent = `${r >= 0 ? "+" : ""}${r.toFixed(2)}`;
    rElement.classList.add(r >= 0 ? "text-cyan" : "text-error");
    r2Element.textContent = (r * r).toFixed(2);
    rDetail.textContent = `${paired.length} couples · ${describeCorrelation(r)}`;
  }

  const observedX = xCells.filter((cell) => !cell.isImputed).length;
  const observedY = yCells.filter((cell) => !cell.isImputed).length;
  const totalValues = xCells.length + yCells.length;
  $("kpi-coverage").textContent = ratio(observedX + observedY, totalValues);
  $("kpi-coverage-detail").textContent = `X ${ratio(observedX, xCells.length)} · Y ${ratio(observedY, yCells.length)}`;
}

function renderPalmares() {
  fillPalmares(state.x, "x");
  fillPalmares(state.y, "y");
}

function fillPalmares(short: string, slot: "x" | "y") {
  const cells = [...crossSection(short)].sort((a, b) => b.value - a.value);
  $("palmares-" + slot + "-name").textContent = indicator(short).name;
  renderList($("top-" + slot + "-list"), cells.slice(0, 3), short);
  renderList($("flop-" + slot + "-list"), cells.slice(-3).reverse(), short);
}

function renderList(container: HTMLElement, cells: Cell[], short: string) {
  if (!cells.length) {
    container.innerHTML = `<p class="px-1 text-[10px] text-muted">Aucune donnée.</p>`;
    return;
  }
  container.innerHTML = cells
    .map(
      (cell, index) => `<div class="flex min-w-0 items-center gap-1.5 rounded-lg border border-border/60 bg-surface-2/40 px-2 py-1.5">
        <span class="w-3 shrink-0 font-mono text-[9px] font-bold text-muted num">${index + 1}</span>
        <span class="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-ink" title="${esc(cell.name)}">${esc(cell.name)}</span>
        ${cell.isImputed ? `<span class="shrink-0 text-[7.5px] font-bold uppercase tracking-wide text-warning/80">ML</span>` : ""}
        <span class="shrink-0 font-mono text-[9.5px] font-bold text-cyan num">${formatValue(cell.value, short)}</span>
      </div>`
    )
    .join("");
}

// ── Correlation matrix ───────────────────────────────────────────────────────

function corrColor(value: number): string {
  if (!Number.isFinite(value)) return "#101e2e";
  const clamped = Math.max(-1, Math.min(1, value));
  const base = [10, 20, 33];
  const target = clamped >= 0 ? [245, 184, 75] : [34, 211, 238];
  const weight = Math.pow(Math.abs(clamped), 0.9);
  const rgb = base.map((channel, index) => Math.round(channel + (target[index] - channel) * weight));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function corrTextColor(value: number): string {
  return Math.abs(value) >= 0.55 ? "#04121a" : "#cfe0f4";
}

function renderMatrixChips() {
  $("matrix-chips").innerHTML = state.matrix
    .map(
      (short) => `<span class="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 py-1 pl-2 pr-1 text-[10px] font-semibold text-ink" title="${esc(indicator(short).name)}">
        <span class="max-w-[130px] truncate">${esc(shortLabel(short))}</span>
        <button type="button" data-matrix-remove="${short}" aria-label="Retirer ${esc(indicator(short).name)}" class="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted transition-colors hover:bg-surface-2 hover:text-error">
          <svg width="9" height="9"><use href="#ic-close"/></svg>
        </button>
      </span>`
    )
    .join("");
}

function renderMatrix() {
  const keys = state.matrix.filter((short) => indicatorByShort.has(short));
  const container = $("matrix-table");
  const best = $("matrix-best");

  if (keys.length < 2) {
    container.innerHTML = `<p class="px-1 py-4 text-[11px] text-muted">Ajoutez au moins deux indicateurs pour calculer une matrice.</p>`;
    best.textContent = "—";
    return;
  }

  const valuesByKey: Record<string, Record<string, number>> = {};
  keys.forEach((short) => {
    valuesByKey[short] = {};
    crossSection(short).forEach((cell) => {
      valuesByKey[short][cell.iso3] = cell.value;
    });
  });
  const { matrix, sampleSizes } = correlationMatrix(valuesByKey);

  const header = keys
    .map(
      (short) => `<th scope="col" class="p-0 align-bottom">
        <div class="mx-auto w-[56px] break-words px-1 text-center text-[8.5px] font-semibold leading-tight text-muted" title="${esc(indicator(short).name)}">${esc(shortLabel(short))}</div>
      </th>`
    )
    .join("");

  const body = keys
    .map((rowShort, rowIndex) => {
      const cells = keys
        .map((colShort, colIndex) => {
          const value = matrix[rowIndex][colIndex];
          const n = sampleSizes[rowIndex][colIndex];
          if (rowIndex === colIndex) {
            return `<td style="background:#16273c;color:#7e95ad" class="rounded-[4px] text-center" title="${esc(shortLabel(rowShort))}"><span class="num block px-1 py-1.5 text-[10px] font-bold">1.00</span></td>`;
          }
          const label = Number.isFinite(value) ? value.toFixed(2) : "–";
          const background = corrColor(value);
          const foreground = Number.isFinite(value) ? corrTextColor(value) : "#7e95ad";
          return `<td style="background:${background};color:${foreground}" class="rounded-[4px] text-center" title="${esc(shortLabel(rowShort))} × ${esc(shortLabel(colShort))} — r = ${label} (n = ${n})"><span class="num block px-1 py-1.5 text-[10px] font-bold">${label}</span></td>`;
        })
        .join("");
      return `<tr>
        <th scope="row" class="whitespace-nowrap py-0 pr-2 text-right align-middle">
          <span class="inline-block max-w-[150px] truncate align-middle text-[9.5px] font-semibold text-muted" title="${esc(indicator(rowShort).name)}">${esc(shortLabel(rowShort))}</span>
        </th>
        ${cells}
      </tr>`;
    })
    .join("");

  container.innerHTML = `<table class="mx-auto border-separate" style="border-spacing:3px">
    <thead><tr><th class="p-0"></th>${header}</tr></thead>
    <tbody>${body}</tbody>
  </table>`;

  let strongest = { i: -1, j: -1, value: 0 };
  for (let i = 0; i < keys.length; i++) {
    for (let j = 0; j < keys.length; j++) {
      if (i === j) continue;
      const value = matrix[i][j];
      if (Number.isFinite(value) && Math.abs(value) > Math.abs(strongest.value)) strongest = { i, j, value };
    }
  }

  if (strongest.i >= 0) {
    const sample = sampleSizes[strongest.i][strongest.j];
    best.innerHTML =
      `Corrélation la plus forte : <span class="font-semibold text-cyan">${esc(shortLabel(keys[strongest.i]))} ↔ ${esc(shortLabel(keys[strongest.j]))}</span> ` +
      `(r = ${strongest.value.toFixed(2)}, n = ${sample}) · ${keys.length} indicateurs · ${state.year} · ` +
      (state.includeImputed ? "observées + imputées" : "observées uniquement");
  } else {
    best.textContent = "Pas assez de valeurs communes pour calculer les corrélations.";
  }
}

// ── Export ───────────────────────────────────────────────────────────────────

function exportPNG() {
  if (!chart) return;
  const source = chart.canvas;
  if (!source) return;
  const dpr = source.clientWidth > 0 ? source.width / source.clientWidth : 1;
  const headerHeight = Math.round(62 * dpr);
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

  const title = $("studio-chart-title").textContent || "Analysis Studio";
  const subtitle = $("studio-chart-subtitle").textContent || "";
  context.textBaseline = "middle";
  context.fillStyle = "#e9f2ff";
  context.font = `700 ${Math.round(17 * dpr)}px Sora, Manrope, system-ui, sans-serif`;
  context.fillText(title, Math.round(22 * dpr), Math.round(24 * dpr));
  context.fillStyle = "#89a0b9";
  context.font = `500 ${Math.round(10.5 * dpr)}px Manrope, system-ui, sans-serif`;
  context.fillText(subtitle, Math.round(22 * dpr), Math.round(45 * dpr));
  context.fillStyle = "#22d3ee";
  context.font = `700 ${Math.round(9 * dpr)}px "JetBrains Mono", monospace`;
  context.textAlign = "right";
  context.fillText("OPENDATAVIZ · ANALYSIS STUDIO", output.width - Math.round(22 * dpr), Math.round(24 * dpr));

  context.drawImage(source, 0, headerHeight);

  const url = output.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = `opendataviz-analysis-${state.chart}-${state.year}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function exportCSV() {
  const base = `opendataviz-analysis-${state.chart}-${state.year}`;

  if (state.chart === "scatter" || state.chart === "bubble") {
    const xMap = new Map(crossSection(state.x).map((cell) => [cell.iso3, cell]));
    const yMap = new Map(crossSection(state.y).map((cell) => [cell.iso3, cell]));
    const sizeMap =
      state.chart === "bubble" && state.size !== "none"
        ? new Map(crossSection(state.size).map((cell) => [cell.iso3, cell]))
        : null;
    const headers = [
      "iso3",
      "country",
      "region",
      "income",
      "year",
      `x_${state.x}`,
      "x_is_imputed",
      `y_${state.y}`,
      "y_is_imputed",
      "size_indicator",
      "size_value",
      "size_is_imputed",
    ];
    const rows = [...xMap.values()]
      .filter((cell) => yMap.has(cell.iso3))
      .map((cell) => {
        const yCell = yMap.get(cell.iso3)!;
        const sizeCell = sizeMap?.get(cell.iso3);
        return [
          cell.iso3,
          cell.name,
          cell.region,
          cell.income,
          state.year,
          cell.value,
          cell.isImputed ? "true" : "false",
          yCell.value,
          yCell.isImputed ? "true" : "false",
          sizeMap ? state.size : "",
          sizeCell?.value ?? null,
          sizeCell ? (sizeCell.isImputed ? "true" : "false") : "",
        ];
      });
    downloadCSV(`${base}.csv`, headers, rows);
    return;
  }

  if (state.chart === "line") {
    const headers = ["year", "group", "indicator", "mean_value", "n_countries"];
    const rows: (string | number | null)[][] = [];
    if (state.group === "pole") {
      meanSeries(state.x, () => true, FIRST_YEAR, state.year, true).forEach((point) =>
        rows.push([point.x, poleLabel(state.x), state.x, round2(point.y), point.n])
      );
      meanSeries(state.y, () => true, FIRST_YEAR, state.year, true).forEach((point) =>
        rows.push([point.x, poleLabel(state.y), state.y, round2(point.y), point.n])
      );
      rows.sort((a, b) => Number(a[0]) - Number(b[0]) || String(a[1]).localeCompare(String(b[1])));
    } else {
      groupDefs().forEach((group) => {
        const match = (profile: CountryProfile) =>
          state.group === "region" ? profile.region === group.value : profile.income_level === group.value;
        meanSeries(state.y, match, FIRST_YEAR, state.year).forEach((point) =>
          rows.push([point.x, group.label, state.y, round2(point.y), point.n])
        );
      });
    }
    downloadCSV(`${base}.csv`, headers, rows);
    return;
  }

  if (state.chart === "bar") {
    const cells = [...crossSection(state.y)].sort((a, b) => b.value - a.value);
    const headers = ["rank", "iso3", "country", "region", "income", "year", `y_${state.y}`, "y_is_imputed"];
    const rows = cells.map((cell, index) => [
      index + 1,
      cell.iso3,
      cell.name,
      cell.region,
      cell.income,
      state.year,
      cell.value,
      cell.isImputed ? "true" : "false",
    ]);
    downloadCSV(`${base}.csv`, headers, rows);
    return;
  }

  const axes = radarAxisKeys();
  const headers = ["iso3", "country", "region", "income", "year", ...axes];
  const axisMaps = axes.map((short) => new Map(crossSection(short).map((cell) => [cell.iso3, cell.value])));
  const rows = profiles
    .filter(([, profile]) => inScope(profile))
    .map(([iso3, profile]) => [
      iso3,
      profile.name,
      profile.region,
      profile.income_level,
      state.year,
      ...axisMaps.map((map) => map.get(iso3) ?? null),
    ]);
  downloadCSV(`${base}.csv`, headers, rows);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// ── UI wiring ────────────────────────────────────────────────────────────────

function paintChartTypes() {
  document.querySelectorAll<HTMLButtonElement>("#studio-chart-types [data-chart]").forEach((button) => {
    button.dataset.active = String(button.dataset.chart === state.chart);
  });
}

function paintPresets() {
  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
    const active =
      button.dataset.x === state.x &&
      button.dataset.y === state.y &&
      button.dataset.chart === state.chart &&
      (button.dataset.size ?? "population") === state.size;
    button.dataset.active = String(active);
  });
}

function syncControls() {
  selectEl("ctl-x").value = state.x;
  selectEl("ctl-y").value = state.y;
  selectEl("ctl-size").value = state.size;
  selectEl("ctl-group").value = state.group;
  selectEl("ctl-year").value = String(state.year);
  selectEl("ctl-region").value = state.region;
  selectEl("ctl-income").value = state.income;
  (document.getElementById("ctl-imputed") as HTMLInputElement).checked = state.includeImputed;
}

function syncHints() {
  const xUnused = state.chart === "bar" || (state.chart === "line" && state.group !== "pole");
  $("field-x").classList.toggle("opacity-50", xUnused);
  $("hint-x").textContent = xUnused
    ? "non utilisée ici"
    : state.chart === "radar"
      ? "axe du radar"
      : "axe horizontal";
  const sizeIdle = state.chart !== "bubble";
  $("field-size").classList.toggle("opacity-50", sizeIdle);
}

function applyPreset(button: HTMLButtonElement) {
  state.x = button.dataset.x || state.x;
  state.y = button.dataset.y || state.y;
  state.size = button.dataset.size || state.size;
  state.chart = (button.dataset.chart as ChartKind) || state.chart;
  syncControls();
  paintChartTypes();
  paintPresets();
  syncHints();
  renderAll();
}

function renderAll() {
  renderChart();
  updateInsights();
  renderPalmares();
  renderMatrix();
}

function renderChart() {
  hideMessage();
  destroyChart();
  if (!indicatorByShort.has(state.x) || !indicatorByShort.has(state.y)) {
    showMessage("Sélectionnez deux variables valides.");
    return;
  }
  try {
    if (state.chart === "scatter" || state.chart === "bubble") renderScatter();
    else if (state.chart === "line") renderLine();
    else if (state.chart === "bar") renderBar();
    else renderRadar();
  } catch (error) {
    console.error("[analysis-studio]", error);
    showEmpty(
      "Impossible de tracer ce graphique avec la sélection courante.",
      "Essayez une autre combinaison de variables ou de filtres."
    );
  }
}

function bind() {
  document.querySelectorAll<HTMLButtonElement>("#studio-chart-types [data-chart]").forEach((button) => {
    button.addEventListener("click", () => {
      state.chart = button.dataset.chart as ChartKind;
      paintChartTypes();
      paintPresets();
      syncHints();
      renderAll();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => applyPreset(button));
  });

  selectEl("ctl-x").addEventListener("change", (event) => {
    state.x = (event.target as HTMLSelectElement).value;
    paintPresets();
    renderAll();
  });
  selectEl("ctl-y").addEventListener("change", (event) => {
    state.y = (event.target as HTMLSelectElement).value;
    paintPresets();
    renderAll();
  });
  selectEl("ctl-size").addEventListener("change", (event) => {
    state.size = (event.target as HTMLSelectElement).value;
    paintPresets();
    renderAll();
  });
  selectEl("ctl-group").addEventListener("change", (event) => {
    state.group = (event.target as HTMLSelectElement).value as GroupKind;
    paintPresets();
    syncHints();
    renderAll();
  });
  selectEl("ctl-year").addEventListener("change", (event) => {
    state.year = Number((event.target as HTMLSelectElement).value) || 2024;
    renderAll();
  });
  selectEl("ctl-region").addEventListener("change", (event) => {
    state.region = (event.target as HTMLSelectElement).value;
    renderAll();
  });
  selectEl("ctl-income").addEventListener("change", (event) => {
    state.income = (event.target as HTMLSelectElement).value;
    renderAll();
  });
  (document.getElementById("ctl-imputed") as HTMLInputElement).addEventListener("change", (event) => {
    state.includeImputed = (event.target as HTMLInputElement).checked;
    renderAll();
  });

  document.getElementById("btn-export-png")?.addEventListener("click", exportPNG);
  document.getElementById("btn-export-csv")?.addEventListener("click", exportCSV);

  selectEl("matrix-add").addEventListener("change", (event) => {
    const select = event.target as HTMLSelectElement;
    const short = select.value;
    select.value = "";
    if (!short) return;
    if (state.matrix.includes(short)) return;
    if (state.matrix.length >= MATRIX_MAX) {
      $("matrix-best").innerHTML = `<span class="text-warning">Maximum ${MATRIX_MAX} indicateurs — retirez-en un avant d'en ajouter un autre.</span>`;
      return;
    }
    state.matrix.push(short);
    renderMatrixChips();
    renderMatrix();
    renderChart();
  });

  $("matrix-chips").addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-matrix-remove]");
    if (!target) return;
    const short = target.dataset.matrixRemove;
    if (!short || state.matrix.length <= 2) return;
    state.matrix = state.matrix.filter((key) => key !== short);
    renderMatrixChips();
    renderMatrix();
    renderChart();
  });

  document.getElementById("matrix-reset")?.addEventListener("click", () => {
    state.matrix = [...DEFAULT_MATRIX];
    renderMatrixChips();
    renderMatrix();
    renderChart();
  });
}

async function main() {
  DATA = await loadDashboardData();
  profiles = Object.entries(DATA.profiles);

  for (const [pole, list] of Object.entries(DATA.indicators)) {
    for (const meta of list) {
      indicatorByShort.set(meta.short_name, meta);
      poleByIndicator.set(meta.short_name, pole as Pole);
    }
  }

  bind();
  syncControls();
  paintChartTypes();
  paintPresets();
  syncHints();
  renderMatrixChips();
  renderAll();
}

main().catch((error) => {
  console.error("[analysis-studio]", error);
  showMessage("Impossible de charger les données (/data/*.json). Vérifiez que le pipeline a généré les fichiers publics.");
  setNote("Les fichiers de données n'ont pas pu être chargés : vérifiez le dossier public/data.");
});
