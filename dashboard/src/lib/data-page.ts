import Chart from "chart.js/auto";
import { loadDashboardData, watchDashboardData } from "./data";
import { formatValue } from "./format";
import { lineOpts, POLE_COLORS, chartAria } from "./chartTheme";
import { poleMeta } from "./types";
import type { DashboardData, Pole, TrendPoint } from "./types";

/* ------------------------------------------------------------------ *
 * Data library (/data/): multi-indicator selection, catalogue
 * filtering, grouped CSV/JSON exports generated in the browser and —
 * when exactly one indicator is selected — a single fiche plus its
 * Africa-average mini chart. No server call is involved.
 * ------------------------------------------------------------------ */

interface CatalogueEntry {
  code: string;
  short_name: string;
  name: string;
  unit: string;
  pole: Pole;
  poleLabel: string;
  countries: number;
  firstYear: number | null;
  lastYear: number | null;
  observed: number;
  imputed: number;
}

type ExportScope = "all" | "observed";

declare global {
  interface Window {
    __CATALOGUE__: CatalogueEntry[];
  }
}

const CATALOGUE = window.__CATALOGUE__ ?? [];

const POLE_BADGE: Record<string, string> = {
  economy: "bg-economy-soft text-economy",
  health: "bg-health-soft text-health",
  education: "bg-education-soft text-education",
  infrastructure: "bg-infrastructure-soft text-infrastructure",
};
const poleBadgeClass = (pole: string): string => POLE_BADGE[poleMeta(pole).accent] ?? POLE_BADGE.economy;
const BADGE_BASE =
  "inline-flex items-center rounded-none px-2 py-0.5 text-2xs font-bold uppercase tracking-[0.12em] ";
const META_CHIP =
  "inline-flex items-center gap-1.5 rounded-none border border-border bg-surface-2/60 px-2.5 py-1 text-2xs font-semibold text-muted";

const fmtInt = new Intl.NumberFormat("fr-FR");
const formatCount = (value: number) => fmtInt.format(value);

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return entities[char] ?? char;
  });

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

const selected = new Set<string>();
const cardByShortName = new Map<string, HTMLButtonElement>();

let scope: ExportScope = "all";
let chart: Chart | null = null;
let chartRequest = 0;
let dataPromise: Promise<DashboardData> | null = null;
let isCatalogueExpanded = false;
const INITIAL_LIMIT = 10;

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function main(): void {
  collectCards();
  bindSearchAndFilters();
  bindSelectionToolbar();
  bindCatalogueSelection();
  bindExpandCatalogue();
  bindScopeTabs();
  bindBundleExport();
  bindCatalogueExport();
  bindMultiList();

  restoreFromUrl();
  updateScopeUI();
  applyFilters();
  renderSelection();

  document.getElementById("indicator-detail")?.setAttribute("aria-busy", "false");
  // New daily snapshot: reload automatically; the URL keeps selected
  // indicators and the active pole filter.
  watchDashboardData(() => window.location.reload());
}

function bindExpandCatalogue(): void {
  const btn = document.getElementById("btn-expand-catalogue");
  if (!btn) return;
  btn.addEventListener("click", () => {
    isCatalogueExpanded = !isCatalogueExpanded;
    updateExpandButton();
    applyFilters();
  });
}

function updateExpandButton(): void {
  const label = document.getElementById("expand-label");
  const icon = document.getElementById("expand-icon");
  if (label) {
    label.textContent = isCatalogueExpanded
      ? "Réduire l'affichage (10 indicateurs)"
      : `Explorer tous les indicateurs (${CATALOGUE.length})`;
  }
  if (icon) {
    icon.style.transform = isCatalogueExpanded ? "rotate(180deg)" : "rotate(0deg)";
  }
}

function collectCards(): void {
  document.querySelectorAll<HTMLButtonElement>("#catalogue-grid [data-indicator]").forEach((card) => {
    const shortName = card.dataset.indicator;
    if (shortName) cardByShortName.set(shortName, card);
  });
}

/* ------------------------------------------------------------------ *
 * Filtering
 * ------------------------------------------------------------------ */

function bindSearchAndFilters(): void {
  const search = document.getElementById("catalogue-search") as HTMLInputElement | null;
  search?.addEventListener("input", applyFilters);

  document.querySelectorAll<HTMLButtonElement>(".pole-filter").forEach((button) => {
    button.addEventListener("click", () => setPoleFilter(button.dataset.poleFilter ?? "all"));
  });
}

function activePole(): string {
  return document.querySelector<HTMLButtonElement>('.pole-filter[data-active="true"]')?.dataset.poleFilter ?? "all";
}

function setPoleActive(pole: string): void {
  document.querySelectorAll<HTMLButtonElement>(".pole-filter").forEach((button) => {
    button.dataset.active = String((button.dataset.poleFilter ?? "all") === pole);
  });
}

function setPoleFilter(pole: string): void {
  setPoleActive(pole);
  applyFilters();
  syncUrl();
}

function applyFilters(): void {
  const search = document.getElementById("catalogue-search") as HTMLInputElement | null;
  const query = normalize(search?.value ?? "");
  const pole = activePole();
  const source = new URLSearchParams(window.location.search).get("source");
  document.getElementById("clear-source-filter")?.classList.toggle("hidden", !source);

  const hasActiveFilter = Boolean(query || pole !== "all" || source);
  const shouldShowAll = isCatalogueExpanded || hasActiveFilter;

  let matchingCount = 0;
  let shownCount = 0;

  cardByShortName.forEach((card) => {
    const matchesPole = pole === "all" || card.dataset.pole === pole;
    const matchesQuery = !query || (card.dataset.search ?? "").includes(query);
    const matchesSource = !source || card.dataset.source === source;
    const matches = matchesPole && matchesQuery && matchesSource;

    if (matches) {
      matchingCount += 1;
      const shouldDisplay = shouldShowAll || matchingCount <= INITIAL_LIMIT;
      card.style.display = shouldDisplay ? "" : "none";
      if (shouldDisplay) shownCount += 1;
    } else {
      card.style.display = "none";
    }
  });

  setText("catalogue-count", formatCount(matchingCount));
  setText("catalogue-visible", formatCount(shownCount));

  document.getElementById("catalogue-empty")?.classList.toggle("hidden", matchingCount !== 0);

  const expandContainer = document.getElementById("expand-catalogue-container");
  if (expandContainer) {
    expandContainer.classList.toggle("hidden", matchingCount <= INITIAL_LIMIT && !hasActiveFilter);
  }

  const selectAll = document.getElementById("select-all") as HTMLButtonElement | null;
  if (selectAll) selectAll.disabled = matchingCount === 0;
  const emptySelectAll = document.getElementById("empty-select-all") as HTMLButtonElement | null;
  if (emptySelectAll) emptySelectAll.disabled = matchingCount === 0;
}

/* ------------------------------------------------------------------ *
 * Selection
 * ------------------------------------------------------------------ */

function bindCatalogueSelection(): void {
  const grid = document.getElementById("catalogue-grid");
  grid?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const card = target?.closest<HTMLButtonElement>("[data-indicator]");
    if (!card) return;
    const shortName = card.dataset.indicator;
    if (!shortName) return;
    toggleSelection(shortName);
  });

  // The cards are divs with a button role: honour the usual keyboard
  // activation, but leave the nested "Aperçu" button alone.
  grid?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea")) return;
    const card = target?.closest<HTMLButtonElement>("[data-indicator]");
    const shortName = card?.dataset.indicator;
    if (!shortName) return;
    event.preventDefault();
    toggleSelection(shortName);
  });
}

function bindSelectionToolbar(): void {
  document.getElementById("select-all")?.addEventListener("click", selectVisible);
  document.getElementById("empty-select-all")?.addEventListener("click", selectVisible);
  document.getElementById("clear-selection")?.addEventListener("click", clearSelection);
}

function bindMultiList(): void {
  document.getElementById("multi-list")?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>("[data-remove]");
    if (!button) return;
    const shortName = button.dataset.remove;
    if (!shortName) return;
    selected.delete(shortName);
    syncCard(shortName);
    renderSelection();
    syncUrl();
  });
}

function toggleSelection(shortName: string): void {
  if (selected.has(shortName)) selected.delete(shortName);
  else selected.add(shortName);
  syncCard(shortName);
  renderSelection();
  syncUrl();
}

function selectVisible(): void {
  cardByShortName.forEach((card, shortName) => {
    if (card.style.display === "none") return;
    selected.add(shortName);
  });
  syncAllCards();
  renderSelection();
  syncUrl();
}

function clearSelection(): void {
  if (!selected.size) return;
  selected.clear();
  syncAllCards();
  renderSelection();
  syncUrl();
}

function orderedSelection(): CatalogueEntry[] {
  return CATALOGUE.filter((entry) => selected.has(entry.short_name));
}

function syncCard(shortName: string): void {
  const card = cardByShortName.get(shortName);
  if (!card) return;
  const active = selected.has(shortName);
  card.dataset.selected = String(active);
  card.setAttribute("aria-pressed", String(active));
}

function syncAllCards(): void {
  cardByShortName.forEach((_card, shortName) => syncCard(shortName));
}

/* ------------------------------------------------------------------ *
 * Global rendering
 * ------------------------------------------------------------------ */

function renderSelection(): void {
  const entries = orderedSelection();

  setText("selection-count", formatCount(entries.length));

  const clear = document.getElementById("clear-selection") as HTMLButtonElement | null;
  if (clear) clear.disabled = entries.length === 0;

  document.querySelectorAll<HTMLAnchorElement>("[data-bundle-format]").forEach((link) => {
    const disabled = entries.length === 0;
    link.setAttribute("aria-disabled", String(disabled));
    link.tabIndex = disabled ? -1 : 0;
  });

  renderDetail(entries);
}

function bindScopeTabs(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.scope;
      if (next !== "observed" && next !== "all") return;
      if (next === scope) return;
      scope = next;
      updateScopeUI();
      renderSelection();
    });
  });
}

function updateScopeUI(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach((button) => {
    const active = button.dataset.scope === scope;
    button.dataset.active = String(active);
    button.setAttribute("aria-pressed", String(active));
  });
}

/* ------------------------------------------------------------------ *
 * Detail: empty / single fiche + chart / multi summary
 * ------------------------------------------------------------------ */

function renderDetail(entries: CatalogueEntry[]): void {
  const empty = document.getElementById("detail-empty");
  const single = document.getElementById("detail-single");
  const multi = document.getElementById("detail-multi");
  if (!empty || !single || !multi) return;

  if (entries.length === 0) {
    destroyChart();
    empty.classList.remove("hidden");
    setFlexibleHidden(single, true);
    setFlexibleHidden(multi, true);
    return;
  }

  empty.classList.add("hidden");

  if (entries.length === 1) {
    setFlexibleHidden(single, false);
    setFlexibleHidden(multi, true);
    renderSingle(entries[0]);
    return;
  }

  destroyChart();
  setFlexibleHidden(single, true);
  setFlexibleHidden(multi, false);
  renderMulti(entries);
}

/** Toggle a `hidden` + `flex` pair without the two display utilities fighting. */
function setFlexibleHidden(element: HTMLElement, hidden: boolean): void {
  element.classList.toggle("hidden", hidden);
  element.classList.toggle("flex", !hidden);
}

function renderSingle(entry: CatalogueEntry): void {
  setText("detail-name", entry.name);
  setText("detail-code", `${entry.code} · ${entry.short_name}`);
  setText("detail-unit", `unité : ${entry.unit || "—"}`);

  const poleBadge = document.getElementById("detail-pole");
  if (poleBadge) {
    poleBadge.textContent = entry.poleLabel;
    poleBadge.className = BADGE_BASE + poleBadgeClass(entry.pole);
  }

  renderSingleMeta(entry);
  void renderChart(entry);
}

function renderSingleMeta(entry: CatalogueEntry): void {
  const container = document.getElementById("detail-meta");
  if (!container) return;

  const chips = [
    `${formatCount(entry.countries)} pays couverts`,
    `Période ${periodOf(entry)}`,
    `${formatCount(entry.observed)} observées`,
    `${formatCount(entry.imputed)} imputées`,
  ];

  container.innerHTML = chips.map((label) => `<span class="${META_CHIP}">${label}</span>`).join("");
}

function periodOf(entry: CatalogueEntry): string {
  if (entry.firstYear == null || entry.lastYear == null) return "—";
  return `${entry.firstYear}–${entry.lastYear}`;
}

function renderMulti(entries: CatalogueEntry[]): void {
  setText("multi-count", formatCount(entries.length));

  const starts = entries.map((entry) => entry.firstYear).filter((year): year is number => year != null);
  const ends = entries.map((entry) => entry.lastYear).filter((year): year is number => year != null);
  const period = starts.length && ends.length ? `${Math.min(...starts)}–${Math.max(...ends)}` : "—";
  const poles = new Set(entries.map((entry) => entry.poleLabel)).size;

  const meta = document.getElementById("multi-meta");
  if (meta) {
    const chips = [
      `${formatCount(entries.length)} indicateurs`,
      `Période ${period}`,
      `${formatCount(poles)} pôle${poles > 1 ? "s" : ""}`,
      "Export groupé prêt",
    ];
    meta.innerHTML = chips.map((label) => `<span class="${META_CHIP}">${label}</span>`).join("");
  }

  const list = document.getElementById("multi-list");
  if (!list) return;

  list.innerHTML = entries
    .map((entry) => {
      const badge = poleBadgeClass(entry.pole);
      return `<li class="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface-2/40 p-3 sm:flex-row sm:items-center sm:justify-between">
        <span class="flex min-w-0 items-start gap-2.5">
          <span class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand text-white">
            <svg width="12" height="12"><use href="#ic-check"/></svg>
          </span>
          <span class="min-w-0">
            <span class="block break-words font-display text-xs font-semibold leading-snug text-ink">${escapeHtml(entry.name)}</span>
            <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-2xs text-muted">
              <span class="break-all">${escapeHtml(entry.code)}</span>
              <span class="text-border">·</span>
              <span>${periodOf(entry)}</span>
              <span class="text-border">·</span>
              <span>${formatCount(entry.countries)} pays</span>
            </span>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-2 sm:pl-3">
          <span class="inline-flex items-center rounded-none px-2 py-0.5 text-2xs font-bold uppercase tracking-[0.12em] ${badge}">${escapeHtml(entry.poleLabel)}</span>
          <button
            type="button"
            data-remove="${escapeHtml(entry.short_name)}"
            aria-label="Retirer ${escapeHtml(entry.name)} de la sélection"
            title="Retirer de la sélection"
            class="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-error/50 hover:text-error"
          >
            <svg width="12" height="12"><use href="#ic-close"/></svg>
          </button>
        </span>
      </li>`;
    })
    .join("");
}

/* ------------------------------------------------------------------ *
 * Grouped export - generated in the browser, no API call
 * ------------------------------------------------------------------ */

const EXPORT_HEADERS = [
  "country_iso3",
  "country",
  "region",
  "indicator_code",
  "indicator",
  "unit",
  "year",
  "value",
  "status",
] as const;

type ExportCell = string | number;

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: ExportCell): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function buildBundleRows(entries: CatalogueEntry[], exportScope: ExportScope): Promise<ExportCell[][]> {
  const data = await ensureData();
  const rows: ExportCell[][] = [];

  for (const entry of entries) {
    for (const [iso3, profile] of Object.entries(data.profiles)) {
      const points: TrendPoint[] = profile.trends?.[entry.short_name] ?? [];
      for (const point of points) {
        if (point.value == null) continue;
        if (exportScope === "observed" && point.is_imputed) continue;
        rows.push([
          iso3,
          profile.name,
          profile.region,
          entry.code,
          entry.name,
          entry.unit || "",
          point.year,
          point.value,
          point.is_imputed ? "imputed" : "observed",
        ]);
      }
    }
  }

  return rows;
}

let exportInFlight = false;

async function exportBundle(format: string): Promise<void> {
  const entries = orderedSelection();
  if (!entries.length || exportInFlight) return;

  exportInFlight = true;
  const stamp = new Date().toISOString().slice(0, 10);
  try {
    const rows = await buildBundleRows(entries, scope);

    if (format === "json") {
      const payload = {
        generated_at: new Date().toISOString(),
        scope,
        indicators: entries.map((entry) => ({
          code: entry.code,
          short_name: entry.short_name,
          name: entry.name,
          unit: entry.unit,
        })),
        rows: rows.map((row) => Object.fromEntries(EXPORT_HEADERS.map((header, index) => [header, row[index]]))),
      };
      triggerDownload(
        new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }),
        `opendataviz-export-${stamp}.json`,
      );
    } else {
      const content = [EXPORT_HEADERS.join(","), ...rows.map((row) => row.map(escapeCsvCell).join(","))].join("\r\n");
      triggerDownload(
        new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" }),
        `opendataviz-export-${stamp}.csv`,
      );
    }

    setText("export-status", `${formatCount(rows.length)} lignes exportées en ${format.toUpperCase()}.`);
  } catch (error) {
    console.error("Export impossible", error);
    setText("export-status", "Export impossible : les séries locales n'ont pas pu être chargées.");
  } finally {
    exportInFlight = false;
  }
}

function bindBundleExport(): void {
  document.querySelectorAll<HTMLAnchorElement>("[data-bundle-format]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (link.getAttribute("aria-disabled") === "true") return;
      void exportBundle(link.dataset.bundleFormat ?? "csv");
    });
  });
}

/* ------------------------------------------------------------------ *
 * Africa average mini chart (single selection only)
 * ------------------------------------------------------------------ */

function ensureData(): Promise<DashboardData> {
  if (!dataPromise) dataPromise = loadDashboardData({ projections: false });
  return dataPromise;
}

function destroyChart(): void {
  chartRequest += 1;
  chart?.destroy();
  chart = null;
}

async function renderChart(entry: CatalogueEntry): Promise<void> {
  const token = ++chartRequest;
  setText("chart-note", "Chargement de la moyenne Afrique…");

  let data: DashboardData;
  try {
    data = await ensureData();
  } catch (error) {
    console.error("Impossible de charger les séries locales", error);
    if (token === chartRequest) setText("chart-note", "Impossible de charger les séries locales pour cet indicateur.");
    return;
  }

  if (token !== chartRequest) return;
  if (selected.size !== 1 || !selected.has(entry.short_name)) return;

  const byYear = new Map<number, { sum: number; count: number }>();
  for (const profile of Object.values(data.profiles)) {
    const points: TrendPoint[] = profile.trends?.[entry.short_name] ?? [];
    for (const point of points) {
      if (point.value == null) continue;
      const bucket = byYear.get(point.year) ?? { sum: 0, count: 0 };
      bucket.sum += point.value;
      bucket.count += 1;
      byYear.set(point.year, bucket);
    }
  }

  const years = [...byYear.keys()].sort((a, b) => a - b);
  const averages = years.map((year) => {
    const bucket = byYear.get(year)!;
    return bucket.sum / bucket.count;
  });
  const valueCount = [...byYear.values()].reduce((total, bucket) => total + bucket.count, 0);

  const canvas = document.getElementById("detail-chart") as HTMLCanvasElement | null;
  if (!canvas) return;

  const label = years.length
    ? `Moyenne Afrique de ${entry.name} de ${years[0]} à ${years[years.length - 1]}`
    : `Aucune donnée disponible pour ${entry.name}`;
  chartAria(canvas, label);

  if (!years.length) {
    chart?.destroy();
    Chart.getChart(canvas)?.destroy();
    chart = null;
    setText("chart-note", "Aucune valeur exploitable pour cet indicateur dans la série locale.");
    return;
  }

  const color = POLE_COLORS[entry.pole] ?? "#1d4ed8";
  const options: any = lineOpts();
  options.plugins.legend = { display: false };
  options.plugins.tooltip = {
    ...(options.plugins.tooltip ?? {}),
    callbacks: {
      label: (context: any) => `${formatValue(Number(context.parsed.y), entry.short_name)} ${entry.unit || ""}`.trim(),
    },
  };

  const drawn = Chart.getChart(canvas);
  drawn?.destroy();
  if (chart && chart !== drawn) chart.destroy();
  chart = null;

  const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
  fresh.removeAttribute("width");
  fresh.removeAttribute("height");
  fresh.style.width = "";
  fresh.style.height = "";
  canvas.replaceWith(fresh);

  chart = new Chart(fresh.getContext("2d")!, {
    type: "line",
    data: {
      labels: years.map(String),
      datasets: [
        {
          label: "Moyenne Afrique",
          data: averages,
          borderColor: color,
          backgroundColor: `${color}22`,
          borderWidth: 2,
          pointRadius: 2.5,
          pointHoverRadius: 4,
          pointBackgroundColor: color,
          pointBorderColor: color,
          tension: 0.32,
          fill: true,
        },
      ],
    },
    options,
  });

  setText(
    "chart-note",
    `${years.length} années (${years[0]}–${years[years.length - 1]}) · ${formatCount(valueCount)} valeurs non nulles · moyenne simple sur les pays couverts, observées et imputées incluses.`
  );
}

/* ------------------------------------------------------------------ *
 * URL state (selection + pole filter)
 * ------------------------------------------------------------------ */

function restoreFromUrl(): void {
  const params = new URLSearchParams(location.search);

  const requestedPole = params.get("pole");
  if (requestedPole) {
    const match = CATALOGUE.find(
      (entry) => entry.pole.toLowerCase() === requestedPole.toLowerCase() || normalize(entry.poleLabel) === normalize(requestedPole)
    );
    if (match) setPoleActive(match.pole);
  }

  const requestedIndicators = params.get("ind");
  if (requestedIndicators) {
    for (const token of requestedIndicators.split(",")) {
      const cleaned = token.trim();
      if (!cleaned) continue;
      const match = CATALOGUE.find((entry) => entry.short_name === cleaned || entry.code === cleaned);
      if (match) selected.add(match.short_name);
    }
  }

  syncAllCards();
}

function syncUrl(): void {
  const url = new URL(location.href);
  const entries = orderedSelection();

  if (entries.length) url.searchParams.set("ind", entries.map((entry) => entry.short_name).join(","));
  else url.searchParams.delete("ind");

  const pole = activePole();
  if (pole === "all") url.searchParams.delete("pole");
  else url.searchParams.set("pole", pole);

  if (url.toString() !== location.href) history.replaceState(null, "", url.toString());
}

/* ------------------------------------------------------------------ *
 * Catalogue CSV export (kept)
 * ------------------------------------------------------------------ */

function bindCatalogueExport(): void {
  document.getElementById("catalogue-export")?.addEventListener("click", exportCatalogue);
}

function exportCatalogue(): void {
  const headers = ["nom", "code", "pôle", "unité", "short_name"];
  const escapeCsv = (value: string | null) => {
    if (value == null) return "";
    return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  };
  const lines = [
    headers.join(","),
    ...CATALOGUE.map((entry) =>
      [entry.name, entry.code, entry.poleLabel, entry.unit, entry.short_name].map((value) => escapeCsv(value)).join(",")
    ),
  ];

  // BOM so Excel detects UTF-8 (accents in headers and pole labels).
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "opendataviz-catalogue-indicateurs.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ *
 * Modal de Prévisualisation des données d'un indicateur en tableau
 * ------------------------------------------------------------------ */

let activePreviewIndicator: CatalogueEntry | null = null;
let currentPreviewRows: {
  country: string;
  iso3: string;
  region: string;
  value: number | null;
  year: number | null;
  isImputed: boolean;
  delta: number | null;
}[] = [];
let availablePreviewYears: number[] = [];

function bindPreviewModal(): void {
  const modal = document.getElementById("data-preview-modal");
  const closeBtn = document.getElementById("modal-close-btn");
  const bottomCloseBtn = document.getElementById("modal-bottom-close");
  const filterInput = document.getElementById("modal-filter-country") as HTMLInputElement | null;
  const yearStartEl = document.getElementById("modal-year-start") as HTMLSelectElement | null;
  const yearEndEl = document.getElementById("modal-year-end") as HTMLSelectElement | null;
  const yearResetBtn = document.getElementById("modal-year-reset");
  const exportBtn = document.getElementById("modal-export-btn");

  const closeModal = () => {
    modal?.classList.add("hidden");
  };

  closeBtn?.addEventListener("click", closeModal);
  bottomCloseBtn?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && !modal.classList.contains("hidden")) {
      closeModal();
    }
  });

  filterInput?.addEventListener("input", () => renderPreviewTable());
  yearStartEl?.addEventListener("change", () => renderPreviewTable());
  yearEndEl?.addEventListener("change", () => renderPreviewTable());
  yearResetBtn?.addEventListener("click", () => {
    if (!availablePreviewYears.length) return;
    if (yearStartEl) yearStartEl.value = String(availablePreviewYears[0]);
    if (yearEndEl) yearEndEl.value = String(availablePreviewYears[availablePreviewYears.length - 1]);
    renderPreviewTable();
  });

  exportBtn?.addEventListener("click", exportPreviewCSV);

  // Delegate click on preview buttons in the grid
  document.getElementById("catalogue-grid")?.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const btn = target.closest("[data-preview-indicator]") as HTMLElement | null;
    if (btn) {
      e.stopPropagation();
      e.preventDefault();
      const shortName = btn.dataset.previewIndicator;
      const entry = CATALOGUE.find((c) => c.short_name === shortName);
      if (entry) openPreviewModal(entry);
    }
  });
}

async function openPreviewModal(entry: CatalogueEntry): Promise<void> {
  activePreviewIndicator = entry;
  const modal = document.getElementById("data-preview-modal");
  if (!modal) return;

  modal.classList.remove("hidden");

  setText("modal-indicator-title", `${entry.name} (${entry.unit || "Valeurs brutes"})`);
  setText("modal-indicator-code", entry.code);
  setText("modal-indicator-pole", entry.poleLabel);
  const poleEl = document.getElementById("modal-indicator-pole");
  if (poleEl) {
    poleEl.className = `px-2 py-0.5 rounded-none text-2xs font-bold uppercase tracking-wider ${POLE_BADGE[entry.pole] || "bg-blue-100 text-blue-700"}`;
  }

  const tbody = document.getElementById("modal-table-body");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-muted">Chargement des séries historiques...</td></tr>`;
  }

  const data = await ensureData();
  const rows: typeof currentPreviewRows = [];
  const yearsSet = new Set<number>();

  for (const [iso3, profile] of Object.entries(data.profiles)) {
    const trends = (profile.trends?.[entry.short_name] || [])
      .filter((p) => p.value != null)
      .sort((a, b) => a.year - b.year);

    for (let i = 0; i < trends.length; i += 1) {
      const point = trends[i];
      const prevPoint = i > 0 ? trends[i - 1] : null;
      let delta: number | null = null;
      if (point.value != null && prevPoint?.value != null && prevPoint.value !== 0) {
        delta = ((point.value - prevPoint.value) / Math.abs(prevPoint.value)) * 100;
      }
      yearsSet.add(point.year);
      rows.push({
        country: profile.name,
        iso3,
        region: profile.region || "Afrique",
        value: point.value,
        year: point.year,
        isImputed: Boolean(point.is_imputed),
        delta,
      });
    }
  }

  // Sort by country name ascending, then year descending
  rows.sort((a, b) => {
    const cmp = a.country.localeCompare(b.country);
    if (cmp !== 0) return cmp;
    return (b.year ?? 0) - (a.year ?? 0);
  });
  currentPreviewRows = rows;
  availablePreviewYears = [...yearsSet].sort((a, b) => a - b);

  const yearStartEl = document.getElementById("modal-year-start") as HTMLSelectElement | null;
  const yearEndEl = document.getElementById("modal-year-end") as HTMLSelectElement | null;
  const optionsHtml = availablePreviewYears.map((y) => `<option value="${y}">${y}</option>`).join("");
  if (yearStartEl) {
    yearStartEl.innerHTML = optionsHtml;
    if (availablePreviewYears.length) yearStartEl.value = String(availablePreviewYears[0]);
  }
  if (yearEndEl) {
    yearEndEl.innerHTML = optionsHtml;
    if (availablePreviewYears.length) yearEndEl.value = String(availablePreviewYears[availablePreviewYears.length - 1]);
  }

  const filterInput = document.getElementById("modal-filter-country") as HTMLInputElement | null;
  if (filterInput) filterInput.value = "";

  renderPreviewTable();
}

function getPreviewFilters(): { query: string; startYear: number | null; endYear: number | null } {
  const filterInput = document.getElementById("modal-filter-country") as HTMLInputElement | null;
  const yearStartEl = document.getElementById("modal-year-start") as HTMLSelectElement | null;
  const yearEndEl = document.getElementById("modal-year-end") as HTMLSelectElement | null;
  const query = filterInput?.value.trim().toLowerCase() ?? "";
  const rawStart = yearStartEl?.value ? Number(yearStartEl.value) : null;
  const rawEnd = yearEndEl?.value ? Number(yearEndEl.value) : null;
  if (rawStart != null && rawEnd != null && rawStart > rawEnd) {
    return { query, startYear: rawEnd, endYear: rawStart };
  }
  return { query, startYear: rawStart, endYear: rawEnd };
}

function getFilteredPreviewRows() {
  const { query, startYear, endYear } = getPreviewFilters();
  return currentPreviewRows.filter((r) => {
    if (query) {
      const match =
        r.country.toLowerCase().includes(query) ||
        r.iso3.toLowerCase().includes(query) ||
        r.region.toLowerCase().includes(query);
      if (!match) return false;
    }
    if (startYear != null && (r.year == null || r.year < startYear)) return false;
    if (endYear != null && (r.year == null || r.year > endYear)) return false;
    return true;
  });
}

function renderPreviewTable(): void {
  const tbody = document.getElementById("modal-table-body");
  if (!tbody || !activePreviewIndicator) return;

  const filtered = getFilteredPreviewRows();
  const validValues = filtered.filter((r) => r.value !== null).map((r) => r.value as number);
  const countrySet = new Set(filtered.map((r) => r.iso3));
  const avg = validValues.length ? validValues.reduce((a, b) => a + b, 0) / validValues.length : null;
  const { startYear, endYear } = getPreviewFilters();
  const periodLabel = startYear != null && endYear != null ? `${startYear}–${endYear}` : "toutes années";

  setText(
    "modal-stats-summary",
    `${formatCount(validValues.length)} valeurs · ${countrySet.size} pays (${periodLabel}) · Moy. : ${avg !== null ? formatValue(avg, activePreviewIndicator.short_name) : "—"}`
  );

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-muted">Aucune donnée ne correspond aux filtres sélectionnés.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((row) => {
      const valStr = row.value != null ? formatValue(row.value, activePreviewIndicator!.short_name) : '<span class="text-muted">—</span>';
      const yearStr = row.year ? String(row.year) : '<span class="text-muted">—</span>';
      const statusBadge = row.value == null
        ? '<span class="text-muted">N/A</span>'
        : row.isImputed
        ? '<span class="inline-flex px-1.5 py-0.5 rounded text-2xs font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">Imputée (ML)</span>'
        : '<span class="inline-flex px-1.5 py-0.5 rounded text-2xs font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">Observée</span>';

      let deltaStr = '<span class="text-muted">—</span>';
      if (row.delta != null) {
        const isPos = row.delta > 0;
        const color = isPos ? "text-emerald-600" : "text-rose-600";
        deltaStr = `<span class="${color} font-mono font-bold">${isPos ? "+" : ""}${row.delta.toFixed(1)} %</span>`;
      }

      return `<tr class="hover:bg-surface-2/40 transition-colors">
        <td data-label="Pays (ISO3)" class="py-2.5 px-4">
          <div class="font-bold text-slate-800">${row.country}</div>
          <div class="font-mono text-2xs text-muted">${row.iso3}</div>
        </td>
        <td data-label="Région" class="py-2.5 px-3 text-muted">${row.region}</td>
        <td data-label="Valeur" class="py-2.5 px-3 text-right font-mono font-bold text-slate-900">${valStr}</td>
        <td data-label="Année" class="py-2.5 px-3 text-right font-mono text-muted">${yearStr}</td>
        <td data-label="Statut" class="py-2.5 px-3 text-right">${statusBadge}</td>
        <td data-label="Évolution" class="py-2.5 px-4 text-right">${deltaStr}</td>
      </tr>`;
    })
    .join("");
}

function exportPreviewCSV(): void {
  const rows = getFilteredPreviewRows();
  if (!activePreviewIndicator || !rows.length) return;
  const { startYear, endYear } = getPreviewFilters();
  const suffix = startYear != null && endYear != null ? `-${startYear}-${endYear}` : "";
  const headers = ["Pays", "ISO3", "Region", "Indicateur", "Valeur", "Annee", "Statut"];
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        `"${r.country}"`,
        r.iso3,
        `"${r.region}"`,
        `"${activePreviewIndicator!.name}"`,
        r.value != null ? r.value : "",
        r.year || "",
        r.isImputed ? "Imputée" : r.value != null ? "Observée" : "N/A",
      ].join(",")
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `opendataviz-${activePreviewIndicator.short_name}${suffix}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function setText(id: string, text: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

// Initialise catalogue preview modal
bindPreviewModal();

main();
