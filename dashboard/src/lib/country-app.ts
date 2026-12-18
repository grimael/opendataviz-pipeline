import Chart from "chart.js/auto";
import type { ChartDataset } from "chart.js";

import { loadDashboardData, watchDashboardData } from "./data";
import { formatValue } from "./format";
import {
  COUNTRY_BASE_COLOR,
  COUNTRY_COMPARE_COLORS,
  textColor,
  gridColor,
  compactNumber,
  chartAria,
} from "./chartTheme";
import type { DashboardData } from "./types";
import { poleMeta, sortPoles } from "./types";
import {
  buildPoleIndicators,
  displayUnit,
  formatTileValue,
  hasCurrencySymbol,
  indicatorIcon,
  keyIndicators,
  latestCountryValues,
  distributionStats,
  rankSummary,
  type LatestCountryValue,
  type PoleIndicator,
} from "./poles";
import { canRender3D, whenIdle } from "./render-mode";

declare global {
  interface Window {
    __COUNTRY_ISO3__: string;
  }
}

const ISO3 = window.__COUNTRY_ISO3__;
let DATA: DashboardData;
let ITEMS: Record<string, PoleIndicator[]> = {};
let POLES: string[] = [];
let currentPole = "";
let currentShort = "";

const distCache = new Map<string, LatestCountryValue[]>();

const MAX_COMPARISONS = 3;

interface ComparisonEntry {
  iso3: string;
  color: string;
}

let comparisons: ComparisonEntry[] = [];

let poleSelect: HTMLSelectElement;
let indicatorSelect: HTMLSelectElement;
let fromSelect: HTMLSelectElement;
let toSelect: HTMLSelectElement;
let compareSelect: HTMLSelectElement;
let estimatesInput: HTMLInputElement;
let forecastsInput: HTMLInputElement;

let trendChart: Chart<"line", { x: number; y: number }[]> | undefined;
let trendToken = 0;

/** True when the canvas has at least one painted pixel (or cannot be read). */
function chartHasInk(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.width || !canvas.height) return false;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] !== 0) return true;
    }
    return false;
  } catch {
    return true;
  }
}

const REGION_FR: Record<string, string> = {
  "North Africa": "Afrique du Nord",
  "West Africa": "Afrique de l'Ouest",
  "East Africa": "Afrique de l'Est",
  "Central Africa": "Afrique centrale",
  "Southern Africa": "Afrique australe",
};

/** Formatted value with its unit when the unit is meaningful and not implied. */
function displayValue(value: number | null | undefined, item: PoleIndicator): string {
  const formatted = formatValue(value, item.short_name);
  if (hasCurrencySymbol(formatted)) return formatted;
  const unit = displayUnit(item.unit);
  if (!unit) return formatted;
  return `${formatted} ${unit}`;
}

function profileOf(iso3: string) {
  return DATA.profiles[iso3];
}

function profile() {
  return profileOf(ISO3);
}

function formatNumberFr(value: number, maximumFractionDigits = 1): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits }).format(value);
}

function ordinalFr(n: number): string {
  return n === 1 ? "1er" : `${n}e`;
}

function reduceMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function setText(id: string, text: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Latest value used for the selected country: observed first, else flagged estimate. */
function ownEntryFor(item: PoleIndicator): LatestCountryValue | null {
  if (item.latestValue == null || item.latestYear == null) return null;
  return {
    iso3: ISO3,
    name: profile().name,
    region: profile().region,
    value: item.latestValue,
    year: item.latestYear,
    isImputed: item.isImputed,
  };
}

/** Observed cross-section, plus the country's own estimate if it has no observation. */
function comparisonSet(item: PoleIndicator): {
  observed: LatestCountryValue[];
  own: LatestCountryValue | null;
} {
  return { observed: valuesFor(item.short_name), own: ownEntryFor(item) };
}

function valuesFor(shortName: string): LatestCountryValue[] {
  let cached = distCache.get(shortName);
  if (!cached) {
    cached = latestCountryValues(DATA.profiles, shortName);
    distCache.set(shortName, cached);
  }
  return cached;
}

function currentItem(): PoleIndicator | null {
  return ITEMS[currentPole]?.find((item) => item.short_name === indicatorSelect.value) ?? null;
}

function syncUrl() {
  const params = new URLSearchParams(location.search);
  if (poleSelect.value) params.set("pole", poleSelect.value);
  else params.delete("pole");
  if (indicatorSelect.value) params.set("indicator", indicatorSelect.value);
  else params.delete("indicator");
  if (comparisons.length) params.set("compare", comparisons.map((entry) => entry.iso3).join(","));
  else params.delete("compare");
  // `from` is already used by the map back-link (?from=map), so the year
  // window uses its own keys.
  if (fromSelect?.value) params.set("yfrom", fromSelect.value);
  else params.delete("yfrom");
  if (toSelect?.value) params.set("yto", toSelect.value);
  else params.delete("yto");
  if (estimatesInput && !estimatesInput.checked) params.set("estimates", "0");
  else params.delete("estimates");
  if (forecastsInput && !forecastsInput.checked) params.set("forecasts", "0");
  else params.delete("forecasts");
  const search = params.toString();
  history.replaceState(null, "", `${location.pathname}${search ? `?${search}` : ""}${location.hash}`);
}

function renderCoverage() {
  const unique = new Map<string, PoleIndicator>();
  for (const items of Object.values(ITEMS)) {
    for (const item of items) unique.set(item.short_name, item);
  }
  const total = unique.size;
  const estimated = [...unique.values()].filter((item) => item.isImputed).length;
  const observed = total - estimated;
  const observedPct = total ? Math.round((observed / total) * 100) : 0;
  setText(
    "country-coverage",
    `${observed} / ${total} indicateurs avec une valeur observée (${observedPct} %) · ` +
      `${estimated} sans observation récente utilise${estimated > 1 ? "nt" : ""} une estimation signalée · Source : entrepôt OpenDataViz.`,
  );
}

// ---------------------------------------------------------------------------
// KPI strip: six key indicators of the selected pole
// ---------------------------------------------------------------------------
function renderKpis(pole: string) {
  const items = keyIndicators(ITEMS[pole] ?? [], 6);
  for (let index = 0; index < 6; index += 1) {
    const tile = document.querySelector<HTMLElement>(`[data-kpi="country-kpi-${index}"]`);
    if (!tile) continue;
    const item = items[index];
    tile.classList.toggle("kpi-hidden", !item);
    if (!item) continue;

    const label = tile.querySelector<HTMLElement>("[data-kpi-label]");
    if (label) label.textContent = item.labelShort;
    const use = tile.querySelector<SVGUseElement>("svg use");
    if (use) use.setAttribute("href", `#${indicatorIcon(item.short_name, pole)}`);
    const valueEl = document.getElementById(`country-kpi-${index}`);
    if (valueEl) valueEl.textContent = formatTileValue(item.latestValue, item.short_name, item.unit);
    setText(
      `country-kpi-${index}-source`,
      `${item.sourceLabelText} · ${item.latestYear ?? "—"} · ${item.isImputed ? "estimé" : "observé"}`,
    );
    tile.title = `${item.labelFull} — ${item.sourceLabelText}`;
  }
  setText("country-kpi-pole", poleMeta(pole).label);
}

function fillIndicatorSelect(pole: string, preferred?: string) {
  const items = ITEMS[pole] ?? [];
  indicatorSelect.replaceChildren(
    ...items.map((item) => new Option(item.labelFull, item.short_name)),
  );
  indicatorSelect.disabled = !items.length;
  const wanted = preferred ?? items[0]?.short_name ?? "";
  indicatorSelect.value = items.some((item) => item.short_name === wanted)
    ? wanted
    : items[0]?.short_name ?? "";
}

// ---------------------------------------------------------------------------
// Trend chart and controls
// ---------------------------------------------------------------------------
function updateIndicatorMeta(item: PoleIndicator) {
  const p = profile();
  const withValues = (p.trends[item.short_name] ?? []).filter(
    (point): point is { year: number; value: number; is_imputed: boolean } => point.value != null,
  );
  const observed = withValues.filter((point) => !point.is_imputed);
  const first = observed[0] ?? withValues[0];
  const last = observed[observed.length - 1] ?? withValues[withValues.length - 1];
  const unitLabel = displayUnit(item.unit) || "sans unité";

  setText("country-evolution-title", item.labelFull);
  setText(
    "country-evolution-meta",
    `${item.sourceLabelText} · ${unitLabel} · ${withValues.length} valeur${withValues.length > 1 ? "s" : ""}` +
      `${first ? ` depuis ${first.year}` : ""}`,
  );
  setText("country-evolution-value", displayValue(item.latestValue, item));

  if (!first || !last || observed.length < 2) {
    setText(
      "country-evolution-change",
      item.isImputed && !observed.length
        ? "dernière valeur estimée (aucune observation)"
        : first
          ? `une seule valeur observée (${first.year})`
          : "",
    );
    return;
  }
  const diff = last.value - first.value;
  let change: string;
  if ((item.unit ?? "").includes("%")) {
    change = `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${formatNumberFr(Math.abs(diff))} pts depuis ${first.year}`;
  } else {
    const relative = first.value !== 0 ? (diff / Math.abs(first.value)) * 100 : null;
    change = relative != null
      ? `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${formatNumberFr(Math.abs(relative))} % depuis ${first.year}`
      : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${formatNumberFr(Math.abs(diff))} depuis ${first.year}`;
  }
  setText("country-evolution-change", `${change} · valeurs observées`);
}

function seriesFor(iso3: string, item: PoleIndicator) {
  const includeEstimates = estimatesInput.checked;
  const includeForecasts = forecastsInput.checked;
  const history = (DATA.profiles[iso3].trends[item.short_name] ?? []).flatMap((point) => {
    if (point.value == null) return [];
    const status = point.is_imputed ? (item.sourceKey === "imf" ? "Projection FMI" : "Estimée") : "Observée";
    if (status === "Estimée" && !includeEstimates) return [];
    if (status === "Projection FMI" && !includeForecasts) return [];
    return [{ year: point.year, value: point.value, status }];
  });
  const knownYears = new Set(history.map((point) => point.year));
  const model = includeForecasts
    ? (DATA.projections[iso3]?.[item.short_name] ?? [])
        .filter((point) => point.is_reliable && !knownYears.has(point.year))
        .map((point) => ({ year: point.year, value: point.value, status: "Projection ODIP" }))
    : [];
  return [...history, ...model].sort((a, b) => a.year - b.year);
}

function hasComparableSeries(iso3: string, item: PoleIndicator): boolean {
  return Boolean(profileOf(iso3)) && (DATA.profiles[iso3].trends[item.short_name] ?? []).some((point) => point.value != null);
}

function nextComparisonColor(): string {
  const used = new Set<string>([COUNTRY_BASE_COLOR, ...comparisons.map((entry) => entry.color)]);
  return COUNTRY_COMPARE_COLORS.find((color) => !used.has(color)) ?? COUNTRY_COMPARE_COLORS[0];
}

function appendComparison(iso3: string) {
  if (!iso3 || iso3 === ISO3 || !profileOf(iso3)) return;
  if (comparisons.some((entry) => entry.iso3 === iso3)) return;
  // A fourth selection simply drops the oldest comparison; the remaining
  // countries keep their colour and the new one takes the freed hue.
  if (comparisons.length >= MAX_COMPARISONS) comparisons.shift();
  comparisons.push({ iso3, color: nextComparisonColor() });
}

function renderComparisonList() {
  const list = document.getElementById("country-compare-list");
  if (!list) return;
  list.replaceChildren(
    ...comparisons.map((entry) => {
      const name = profileOf(entry.iso3)?.name ?? entry.iso3;
      const item = document.createElement("li");
      item.className = "inline-flex items-center gap-2 border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink";
      const dot = document.createElement("span");
      dot.className = "inline-block h-2.5 w-2.5 shrink-0";
      dot.style.backgroundColor = entry.color;
      dot.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.textContent = name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ml-0.5 px-0.5 text-base leading-none text-muted hover:text-error focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
      remove.setAttribute("aria-label", `Retirer ${name} de la comparaison`);
      remove.textContent = "×";
      remove.addEventListener("click", () => removeComparison(entry.iso3));
      item.append(dot, label, remove);
      return item;
    }),
  );
  list.classList.toggle("hidden", !comparisons.length);
  list.classList.toggle("flex", Boolean(comparisons.length));
}

function renderComparisonControl() {
  const item = currentItem();
  const peers = item
    ? Object.values(DATA.profiles)
        .filter((peer) => peer.iso3 !== ISO3 && hasComparableSeries(peer.iso3, item))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    : [];
  const selected = new Set(comparisons.map((entry) => entry.iso3));
  const available = peers.filter((peer) => !selected.has(peer.iso3));
  const placeholder = !available.length
    ? "Aucun autre pays disponible"
    : comparisons.length >= MAX_COMPARISONS
      ? "Ajouter un pays (remplace le plus ancien)…"
      : comparisons.length
        ? "Ajouter un autre pays…"
        : "Choisir un pays à comparer…";
  compareSelect.replaceChildren(
    new Option(placeholder, ""),
    ...available.map((peer) => new Option(peer.name, peer.iso3)),
  );
  compareSelect.value = "";
  compareSelect.disabled = !available.length;
  renderComparisonList();
}

function addComparison(iso3: string) {
  if (!iso3 || comparisons.some((entry) => entry.iso3 === iso3)) return;
  appendComparison(iso3);
  renderComparisonControl();
  updateYears({ expandFor: iso3 });
  syncUrl();
}

function removeComparison(iso3: string) {
  comparisons = comparisons.filter((entry) => entry.iso3 !== iso3);
  renderComparisonControl();
  updateYears();
  syncUrl();
}

function updateComparisons(item: PoleIndicator) {
  comparisons = comparisons.filter(
    (entry) => entry.iso3 !== ISO3 && hasComparableSeries(entry.iso3, item),
  );
  renderComparisonControl();
}

function activeSeriesEntries(): ComparisonEntry[] {
  return [{ iso3: ISO3, color: COUNTRY_BASE_COLOR }, ...comparisons];
}

function updateYears(options: { expandFor?: string } = {}) {
  const item = currentItem();
  if (!item) return;
  const entries = activeSeriesEntries();
  const perCountry = new Map(
    entries.map((entry) => [
      entry.iso3,
      seriesFor(entry.iso3, item).map((point) => point.year),
    ]),
  );
  const years = [...new Set([...perCountry.values()].flat())].sort((a, b) => a - b);
  const previousYears = Array.from(fromSelect.options).map((option) => Number(option.value));
  const previousFrom = fromSelect.value;
  const previousTo = toSelect.value;
  [fromSelect, toSelect].forEach((control) => {
    control.replaceChildren(...years.map((year) => new Option(String(year), String(year))));
    control.disabled = !years.length;
  });
  if (!years.length) {
    renderTrend();
    return;
  }
  const hasPrevious = previousFrom !== "" && previousTo !== "";
  let fromYear = years[0];
  let toYear = years[years.length - 1];
  if (hasPrevious) {
    const prevFrom = Number(previousFrom);
    const prevTo = Number(previousTo);
    // Keep the reader's window, but follow the edge when it was already at the
    // boundary: ticking "Projections disponibles" must immediately reveal the
    // new horizon, and unticking must never leave orphaned years behind.
    const wasAtStart = !previousYears.length || prevFrom <= Math.min(...previousYears);
    const wasAtEnd = !previousYears.length || prevTo >= Math.max(...previousYears);
    let keepFrom = years.includes(prevFrom) ? prevFrom : years[0];
    let keepTo = years.includes(prevTo) ? prevTo : years[years.length - 1];
    if (wasAtStart) keepFrom = Math.min(keepFrom, ...years);
    if (wasAtEnd) keepTo = Math.max(keepTo, ...years);
    fromYear = keepFrom;
    toYear = keepTo;
    if (options.expandFor) {
      // A newly added comparison must always be visible: widen the current
      // window just enough to include its whole series, without resetting
      // the range the reader already chose.
      const addedYears = perCountry.get(options.expandFor) ?? [];
      if (addedYears.length) {
        fromYear = Math.min(keepFrom, ...addedYears);
        toYear = Math.max(keepTo, ...addedYears);
      }
    }
  }
  fromSelect.value = String(fromYear);
  toSelect.value = String(toYear);
  if (Number(fromSelect.value) > Number(toSelect.value)) fromSelect.value = String(fromYear);
  renderTrend();
}

function renderTrend() {
  const item = currentItem();
  const canvas = document.getElementById("chart-country") as HTMLCanvasElement | null;
  if (!item || !canvas) return;

  const fromYear = Number(fromSelect.value);
  const toYear = Number(toSelect.value);
  const groups = activeSeriesEntries()
    .filter((entry) => Boolean(profileOf(entry.iso3)))
    .map((entry, index) => ({
      iso3: entry.iso3,
      name: profileOf(entry.iso3).name,
      color: entry.color,
      order: index,
      points: seriesFor(entry.iso3, item).filter(
        (point) => point.year >= fromYear && point.year <= toYear,
      ),
    }));

  const rows = groups
    .flatMap((group) => group.points.map((point) => ({ ...point, name: group.name })))
    .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));

  chartAria(
    canvas,
    `${item.labelFull} — ${groups.map((group) => group.name).join(", ")}, de ${fromSelect.value} à ${toSelect.value}`,
  );
  setText(
    "country-chart-note",
    rows.length
      ? `${item.sourceLabelText} · ${displayUnit(item.unit) || "sans unité"} · ${rows.length} valeur${rows.length > 1 ? "s" : ""} affichée${rows.length > 1 ? "s" : ""}` +
          `${rows.some((row) => row.status === "Estimée") ? " · points creux = estimations" : ""}` +
          `${rows.some((row) => row.status.startsWith("Projection")) ? " · pointillés = projections" : ""}`
      : "Aucune valeur pour ces filtres.",
  );

  const formatter = new Intl.NumberFormat("fr", { maximumFractionDigits: 2 });
  const labels = ["Année", "Pays", "Valeur", "Statut"];
  document.getElementById("country-series")?.replaceChildren(
    ...rows.map((point) => {
      const row = document.createElement("tr");
      [point.year, point.name, formatter.format(point.value), point.status].forEach((value, index) => {
        const cell = document.createElement("td");
        cell.className = "border-t border-border py-2 pr-3";
        cell.dataset.label = labels[index];
        cell.textContent = String(value);
        row.append(cell);
      });
      return row;
    }),
  );

  type CountryLineDataset = ChartDataset<"line", { x: number; y: number }[]> & { anchorIndex?: number };
  const datasets = groups.flatMap((group) => {
    const history = group.points.filter((point) => !point.status.startsWith("Projection"));
    const projected = group.points.filter((point) => point.status.startsWith("Projection"));
    const built: CountryLineDataset[] = [];
    if (history.length) {
      built.push({
        label: group.name,
        data: history.map((point) => ({ x: point.year, y: point.value })),
        borderColor: group.color,
        backgroundColor: group.color,
        borderWidth: group.order === 0 ? 2.5 : 2,
        order: group.order,
        pointBackgroundColor: history.map((point) => (point.status === "Estimée" ? "#ffffff" : group.color)),
        pointBorderColor: group.color,
        pointBorderWidth: 1.5,
        pointRadius: 3.5,
        pointHoverRadius: 5,
        pointStyle: "circle",
        tension: 0.25,
        spanGaps: true,
      });
    }
    if (projected.length) {
      // Anchor the dashed forecast on the last known point when the horizon
      // starts within two years (normally base_year + 1): the projection line
      // stays visually connected to the historical curve instead of floating
      // after a hole. The anchor marker is invisible and excluded from tooltips.
      const anchor = history[history.length - 1];
      const hasAnchor = anchor != null && projected[0].year - anchor.year > 0 && projected[0].year - anchor.year <= 2;
      const projectedData = hasAnchor
        ? [{ x: anchor.year, y: anchor.value }, ...projected.map((point) => ({ x: point.year, y: point.value }))]
        : projected.map((point) => ({ x: point.year, y: point.value }));
      built.push({
        label: `${group.name} · projections`,
        data: projectedData,
        borderColor: group.color,
        backgroundColor: group.color,
        borderWidth: group.order === 0 ? 2 : 1.75,
        order: group.order,
        borderDash: [6, 4],
        pointBackgroundColor: group.color,
        pointBorderColor: group.color,
        pointRadius: projectedData.map((_, index) => (hasAnchor && index === 0 ? 0 : 4)),
        pointHoverRadius: projectedData.map((_, index) => (hasAnchor && index === 0 ? 0 : 5)),
        pointStyle: "triangle",
        tension: 0.2,
        spanGaps: true,
        anchorIndex: hasAnchor ? 0 : undefined,
      });
    }
    return built;
  });

  // Rebuild the chart instead of mutating `data.datasets` in place. Always
  // draw on a brand-new canvas node: destroying and reusing the same canvas
  // is fragile across browsers, and a destroyed canvas can still be marked as
  // "in use" during the same frame, leaving the comparison visual blank.
  // No animation + a post-layout ink check guarantee the new indicator/country
  // is actually painted now (and retry once on a fresh node if it is not).
  trendToken += 1;
  const token = trendToken;

  const mount = (lineDatasets: CountryLineDataset[], activeItem: PoleIndicator, attempt = 0): void => {
    if (token !== trendToken) return;
    const current = document.getElementById("chart-country") as HTMLCanvasElement | null;
    if (!current) return;

    const drawn = Chart.getChart(current);
    drawn?.destroy();
    if (trendChart && trendChart !== drawn) trendChart.destroy();
    trendChart = undefined;

    const fresh = current.cloneNode(false) as HTMLCanvasElement;
    fresh.removeAttribute("width");
    fresh.removeAttribute("height");
    fresh.style.width = "";
    fresh.style.height = "";
    current.replaceWith(fresh);

    const chart = new Chart(fresh, {
      type: "line",
      data: { datasets: lineDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "nearest", intersect: false },
        // Immediate paint: an animation in progress must never leave the
        // chart empty between two indicator/country switches.
        animation: false,
        scales: {
          x: {
            type: "linear",
            ticks: {
              precision: 0,
              callback: (value) => String(value),
              color: textColor(),
              font: { size: 11 },
            },
            grid: { color: gridColor() },
          },
          y: {
            ticks: {
              callback: (value) => compactNumber(Number(value)),
              color: textColor(),
              font: { size: 11 },
            },
            grid: { color: gridColor() },
          },
        },
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            labels: {
              boxWidth: 8,
              boxHeight: 8,
              usePointStyle: true,
              color: textColor(),
              font: { size: 11, weight: 600 },
              // One legend entry per country: the dashed projection dataset
              // shares its country's colour and is explained in the chart note.
              filter: (legendItem) => !String(legendItem.text).endsWith(" · projections"),
            },
          },
          tooltip: {
            filter: (item) => {
              const dataset = item.dataset as unknown as { anchorIndex?: number };
              return !(dataset.anchorIndex === 0 && item.dataIndex === 0);
            },
            callbacks: {
              title: (entries) => (entries.length ? `Année ${entries[0].parsed.x}` : ""),
              label: (context) =>
                `${context.dataset.label} : ${displayValue(context.parsed.y, activeItem)}`,
            },
          },
        },
      },
    }) as unknown as Chart<"line", { x: number; y: number }[]>;

    trendChart = chart;

    let frames = 0;
    const verify = () => {
      if (token !== trendToken || trendChart !== chart) return;
      if (fresh.clientWidth === 0 || fresh.clientHeight === 0) {
        // Hidden/background tab: resize once the browser has a size.
        chart.resize();
        if (frames++ < 3) requestAnimationFrame(verify);
        return;
      }
      if (frames === 0) {
        // Force one redraw after layout, then check the canvas really has ink.
        frames += 1;
        chart.resize();
        requestAnimationFrame(verify);
        return;
      }
      if (chartHasInk(fresh)) return;
      if (attempt < 1) mount(lineDatasets, activeItem, attempt + 1);
      else {
        chart.resize();
        chart.update("none");
      }
    };
    requestAnimationFrame(verify);
  };

  mount(datasets, item);
}

// ---------------------------------------------------------------------------
// Distribution: position of the country among the latest observed African values
// ---------------------------------------------------------------------------
function renderDistribution() {
  const item = currentItem();
  if (!item) return;

  // Cross-section = observed values only (estimates would mix model output
  // with reported data). The country's own estimate, if it has no observation,
  // is still positioned relative to the observed distribution and flagged.
  const { observed: all, own } = comparisonSet(item);
  const stats = distributionStats(all.map((entry) => entry.value));
  const rank = rankSummary(all, ISO3, item.direction, profile().region, own);
  const summaryEl = document.getElementById("country-distribution-summary");
  const median = stats.median;
  const ownObserved = Boolean(own && all.some((entry) => entry.iso3 === ISO3));

  if (summaryEl) {
    if (!own || median == null) {
      summaryEl.textContent = "Données insuffisantes pour situer ce pays dans la distribution africaine.";
    } else {
      const relation = own.value > median ? "au-dessus de la médiane africaine"
        : own.value < median ? "en dessous de la médiane africaine"
        : "à la médiane africaine";
      const rankText = rank.continent != null
        ? ` · ${ordinalFr(rank.continent)}${rank.continentTied ? " ex æquo" : ""} sur ${rank.continentSize} pays observés en Afrique (${ordinalFr(Math.round(rank.percentile ?? 0))} percentile)`
        : "";
      summaryEl.innerHTML =
        `<strong>${escapeHtml(profile().name)}</strong> : <span class="font-bold tabular-nums">${escapeHtml(displayValue(own.value, item))}</span>` +
        `${own.isImputed ? " (estimé)" : ""}${rankText} · ${relation} (${escapeHtml(displayValue(median, item))}).`;
    }
  }

  const years = all.map((entry) => entry.year);
  const minYear = years.length ? Math.min(...years) : null;
  const maxYear = years.length ? Math.max(...years) : null;
  const yearText = minYear == null ? "" : minYear === maxYear ? `année ${maxYear}` : `années ${minYear}–${maxYear}`;
  setText(
    "country-distribution-note",
    all.length
      ? `Dernières valeurs observées par pays (${yearText}) · ${stats.n} pays observés, estimations exclues` +
          `${own && own.isImputed && !ownObserved ? " · valeur du pays estimée, positionnée à titre indicatif" : ""}.`
      : "Aucune valeur observée disponible pour cet indicateur.",
  );

  setText("dist-median", median != null ? displayValue(median, item) : "—");
  setText("dist-mean", stats.mean != null ? displayValue(stats.mean, item) : "—");
  setText(
    "dist-range",
    stats.min != null && stats.max != null
      ? `${formatValue(stats.min, item.short_name)} – ${displayValue(stats.max, item)}`
      : "—",
  );
  setText("dist-n", `${stats.n} pays`);
}

// ---------------------------------------------------------------------------
// Pole-scoped projections and regional comparison
// ---------------------------------------------------------------------------
function renderProjections() {
  const body = document.getElementById("country-projections");
  if (!body) return;
  const items = ITEMS[currentPole] ?? [];
  const rows: string[] = [];

  for (const item of items) {
    const points = (DATA.projections[ISO3]?.[item.short_name] ?? [])
      .filter((point) => point.is_reliable)
      .slice()
      .sort((a, b) => a.year - b.year);
    if (!points.length) continue;
    const last = points[points.length - 1];
    rows.push(`<tr class="border-b border-border last:border-0">
      <td data-label="Indicateur" class="py-2 pr-2" title="${escapeHtml(item.labelFull)}">${escapeHtml(item.labelShort)}</td>
      <td data-label="Année" class="py-2 pr-2 text-right tabular-nums">${last.year}</td>
      <td data-label="Valeur" class="py-2 pr-2 text-right tabular-nums">${escapeHtml(displayValue(last.value, item))}</td>
      <td data-label="MASE" class="py-2 text-right tabular-nums text-muted">${last.mase != null ? formatNumberFr(last.mase, 2) : "—"}</td>
    </tr>`);
  }

  body.innerHTML = rows.length
    ? rows.join("")
    : `<tr><td colspan="4" class="py-3 text-sm text-muted">Aucune projection validée par backtest pour les indicateurs de ce pôle.</td></tr>`;
  setText(
    "country-projections-note",
    rows.length
      ? `${rows.length} série${rows.length > 1 ? "s" : ""} projetée${rows.length > 1 ? "s" : ""} · MASE = erreur absolue moyenne du backtest (plus bas = plus fiable).`
      : "Les projections sont limitées aux séries dont l'erreur de backtest est jugée acceptable.",
  );
}

function renderRegional() {
  const body = document.getElementById("country-regional");
  if (!body) return;
  const current = profile();
  const items = ITEMS[currentPole] ?? [];

  body.innerHTML = items
    .map((item) => {
      const { observed, own } = comparisonSet(item);
      const rank = rankSummary(observed, ISO3, item.direction, current.region, own);
      const regionObserved = observed.filter((entry) => entry.region === current.region);
      const regionMedian = distributionStats(regionObserved.map((entry) => entry.value)).median;
      const regionTitle = `Médiane sur ${regionObserved.length} pays observés de la région`;
      const continentTitle = rank.continentTied ? "Rang ex æquo (valeurs identiques)" : "Rang directionnel";
      const regionRankTitle = rank.regionTied ? "Rang régional ex æquo (valeurs identiques)" : "Rang régional directionnel";
      return `<tr data-indicator="${escapeHtml(item.short_name)}" data-active="false" class="border-b border-border last:border-0">
        <td data-label="Indicateur" class="py-2 pr-3">
          <span class="font-semibold text-ink">${escapeHtml(item.labelShort)}</span>
          <span class="block text-2xs leading-snug text-muted">${escapeHtml(item.labelFull)}</span>
        </td>
        <td data-label="Valeur" class="py-2 pr-3 text-right tabular-nums">${own ? `${escapeHtml(displayValue(own.value, item))}${own.isImputed ? ' <span class="text-2xs text-muted">est.</span>' : ""}` : "—"}</td>
        <td data-label="Médiane région" title="${escapeHtml(regionTitle)}" class="py-2 pr-3 text-right tabular-nums">${regionMedian != null ? escapeHtml(displayValue(regionMedian, item)) : "—"}</td>
        <td data-label="Rang Afrique" title="${escapeHtml(continentTitle)}" class="py-2 pr-3 text-right tabular-nums">${rank.continent != null ? `${rank.continent} / ${rank.continentSize}` : "—"}</td>
        <td data-label="Rang région" title="${escapeHtml(regionRankTitle)}" class="py-2 text-right tabular-nums">${rank.region != null ? `${rank.region} / ${rank.regionSize}` : "—"}</td>
      </tr>`;
    })
    .join("");

  const regionLabel = REGION_FR[current.region] ?? current.region;
  setText(
    "country-regional-note",
    `Pôle ${poleMeta(currentPole).label} · ${items.length} indicateur${items.length > 1 ? "s" : ""} · ${regionLabel} · ` +
      `rang 1 = valeur la plus favorable (ou la plus élevée pour les indicateurs sans polarité négative) · ` +
      `médiane régionale et rangs calculés sur les dernières valeurs observées.`,
  );
  syncRegionalActive();
}

function syncRegionalActive() {
  document
    .querySelectorAll<HTMLTableRowElement>("#country-regional tr[data-indicator]")
    .forEach((row) => {
      row.dataset.active = row.dataset.indicator === currentShort ? "true" : "false";
    });
}

// ---------------------------------------------------------------------------
// Orchestration and events
// ---------------------------------------------------------------------------
function refreshIndicator(resetRange: boolean) {
  const item = currentItem();
  if (!item) return;
  currentShort = item.short_name;
  indicatorSelect.value = item.short_name;
  if (resetRange) {
    fromSelect.value = "";
    toSelect.value = "";
  }
  updateIndicatorMeta(item);
  updateComparisons(item);
  updateYears();
  renderDistribution();
  syncRegionalActive();
  syncUrl();
}

function applyPole(requestedPole: string, preferredShort?: string) {
  const pole = POLES.includes(requestedPole) ? requestedPole : POLES[0];
  if (!pole) return;
  currentPole = pole;
  poleSelect.value = pole;

  renderKpis(pole);
  fillIndicatorSelect(pole, preferredShort);
  currentShort = indicatorSelect.value;
  setText("country-indicator-pole", `· ${poleMeta(pole).label}`);
  renderProjections();
  renderRegional();
  refreshIndicator(true);
}

function initControls() {
  poleSelect = document.getElementById("country-pole") as HTMLSelectElement;
  indicatorSelect = document.getElementById("country-indicator") as HTMLSelectElement;
  fromSelect = document.getElementById("country-year-from") as HTMLSelectElement;
  toSelect = document.getElementById("country-year-to") as HTMLSelectElement;
  compareSelect = document.getElementById("country-compare") as HTMLSelectElement;
  estimatesInput = document.getElementById("country-estimates") as HTMLInputElement;
  forecastsInput = document.getElementById("country-forecasts") as HTMLInputElement;
  const back = document.getElementById("country-back") as HTMLAnchorElement | null;

  const query = new URLSearchParams(location.search);
  if (query.get("estimates") === "0") estimatesInput.checked = false;
  if (query.get("forecasts") === "0") forecastsInput.checked = false;
  const overviewIndicator = query.get("overviewIndicator");
  if (back && (overviewIndicator || query.get("from") === "map")) {
    const params = overviewIndicator ? `?${new URLSearchParams({ indicator: overviewIndicator })}` : "";
    back.href = `/${params}${query.get("from") === "map" ? "#map" : ""}`;
  }

  if (!POLES.length) {
    poleSelect.disabled = true;
    indicatorSelect.disabled = true;
    setText("country-coverage", "Aucun indicateur disponible pour ce pays dans le catalogue publié.");
    return;
  }

  poleSelect.replaceChildren(
    ...POLES.map(
      (pole) => new Option(`${poleMeta(pole).label} (${ITEMS[pole].length})`, pole),
    ),
  );
  poleSelect.disabled = false;

  // URL state: indicator may come with or without its pole. An indicator wins
  // its own pole when no explicit pole (or a mismatching one) is requested.
  const requestedIndicator = query.get("indicator");
  const requestedPole = query.get("pole");
  let foundPole = "";
  let foundShort: string | undefined;
  if (requestedIndicator) {
    for (const pole of POLES) {
      const match = ITEMS[pole].find(
        (item) => item.short_name === requestedIndicator || item.code === requestedIndicator,
      );
      if (match) {
        foundPole = pole;
        foundShort = match.short_name;
        break;
      }
    }
  }
  const initialPole = requestedPole && POLES.includes(requestedPole)
    ? requestedPole
    : foundPole || POLES[0];
  const initialShort = foundPole === initialPole ? foundShort : undefined;

  const requestedComparisons = query.get("compare");
  if (requestedComparisons) {
    for (const iso3 of requestedComparisons.split(",").map((value) => value.trim().toUpperCase())) {
      if (comparisons.length >= MAX_COMPARISONS) break;
      appendComparison(iso3);
    }
  }

  poleSelect.addEventListener("change", () => applyPole(poleSelect.value));
  indicatorSelect.addEventListener("change", () => refreshIndicator(true));
  compareSelect.addEventListener("change", () => {
    if (compareSelect.value) addComparison(compareSelect.value);
  });
  let lastToggleState = `${estimatesInput.checked}|${forecastsInput.checked}`;
  const syncToggles = () => {
    lastToggleState = `${estimatesInput.checked}|${forecastsInput.checked}`;
    updateYears();
    syncUrl();
  };
  const resyncToggles = () => {
    if (`${estimatesInput.checked}|${forecastsInput.checked}` === lastToggleState) return;
    syncToggles();
  };
  estimatesInput.addEventListener("change", syncToggles);
  forecastsInput.addEventListener("change", syncToggles);
  // Restoring a page from the bfcache (or returning to the tab) can leave the
  // checkboxes and selects at different states than the chart; resync them.
  const redrawTrend = () => {
    // A restored page (bfcache/tab switch) can lose the canvas bitmap while
    // the Chart.js instance still exists. Redrawing from state makes the chart
    // visible again without asking the reader to reload the page.
    if (indicatorSelect && fromSelect && toSelect) renderTrend();
  };
  window.addEventListener("pageshow", (event) => {
    resyncToggles();
    if (event.persisted) redrawTrend();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    resyncToggles();
    redrawTrend();
  });
  fromSelect.addEventListener("change", () => {
    if (Number(fromSelect.value) > Number(toSelect.value)) toSelect.value = fromSelect.value;
    renderTrend();
  });
  toSelect.addEventListener("change", () => {
    if (Number(toSelect.value) < Number(fromSelect.value)) fromSelect.value = toSelect.value;
    renderTrend();
  });

  applyPole(initialPole, initialShort);

  // Restore a custom range from the URL (also keeps it across the automatic
  // refresh triggered when a new daily data snapshot is published).
  const requestedFrom = query.get("yfrom");
  const requestedTo = query.get("yto");
  if (requestedFrom || requestedTo) {
    const valid = (value: string | null) =>
      value && [...fromSelect.options].some((option) => option.value === value) ? value : null;
    const fromValue = valid(requestedFrom);
    const toValue = valid(requestedTo);
    if (fromValue) fromSelect.value = fromValue;
    if (toValue) toSelect.value = toValue;
    if (Number(fromSelect.value) > Number(toSelect.value)) toSelect.value = fromSelect.value;
    renderTrend();
    syncUrl();
  }
}

// ---------------------------------------------------------------------------
// Country map (unchanged 3D hologram)
// ---------------------------------------------------------------------------
function mountCountryMapNow() {
  const container3d = document.getElementById("country-map-3d");
  if (!container3d || container3d.dataset.mounted === "1") return;
  container3d.dataset.mounted = "1";
  const p = profile();
  if (!p || !canRender3D()) return;
  whenIdle(async () => {
    try {
      const { mountCountry3DMap } = await import("./countryFlag3d");
      mountCountry3DMap(container3d, ISO3, p.iso2 || "", p);
    } catch (error) {
      console.warn("Carte 3D indisponible", error);
      container3d.innerHTML =
        '<p class="p-6 text-center text-xs text-muted">La carte 3D n\'est pas disponible sur cet appareil. Les indicateurs, tableaux et graphiques ci-dessous restent complets.</p>';
    }
  });
}

function renderCountryMap() {
  const container3d = document.getElementById("country-map-3d");
  const p = profile();
  if (!p) return;

  const coordsEl = document.getElementById("country-map-coords");
  if (coordsEl && p.lat != null && p.lng != null) {
    coordsEl.textContent = `${p.lat.toFixed(2)}°, ${p.lng.toFixed(2)}°`;
  }

  if (!container3d || !canRender3D()) return;

  // The poster renders immediately; the Three.js scene is heavy to build and
  // would block the main thread right after load. Mount it on first user
  // presence, or after a short calm window for passive readers.
  let started = false;
  const events = ["pointerdown", "pointermove", "keydown", "touchstart", "scroll"] as const;
  const start = () => {
    if (started) return;
    started = true;
    for (const name of events) window.removeEventListener(name, start);
    mountCountryMapNow();
  };
  for (const name of events) window.addEventListener(name, start, { passive: true });
  window.setTimeout(start, 5000);
}

async function main() {
  DATA = await loadDashboardData();
  const p = profileOf(ISO3);
  if (!p) return;
  ITEMS = buildPoleIndicators(p, DATA.indicators);
  POLES = sortPoles(Object.keys(ITEMS));
  renderCoverage();
  initControls();
  renderCountryMap();
  // New daily data published while this page is open: reload automatically
  // (the URL keeps indicator, comparisons, year window and toggles).
  watchDashboardData(() => window.location.reload());
}

main().catch((error) => {
  console.error("[country] chargement des données", error);
  setText(
    "country-chart-note",
    "Impossible de charger les données de ce pays. Vérifiez la connexion puis rechargez la page.",
  );
  setText(
    "country-coverage",
    "Données indisponibles : le fichier de données n'a pas pu être chargé.",
  );
});
