import Chart from "chart.js/auto";
import { loadDashboardData } from "./data";
import { formatValue } from "./format";
import { lineOpts, POLE_COLORS } from "./chartTheme";
import type { DashboardData, Pole, TrendPoint } from "./types";

/* ------------------------------------------------------------------ *
 * Data library (/data/): catalogue filtering, indicator preview,
 * Africa-average mini chart, format/scope downloads and catalogue CSV.
 * The catalogue itself is server-rendered by data.astro; this module
 * adds the interaction layer on top of it.
 * ------------------------------------------------------------------ */

interface CatalogueEntry {
  code: string;
  short_name: string;
  name: string;
  unit: string;
  pole: Pole;
  poleLabel: string;
  countries: number;
  lastYear: number | null;
}

interface ExportFormat {
  id: string;
  label: string;
  hint: string;
  icon: string;
}

interface PreviewRow {
  country: string;
  iso3: string;
  year: number;
  value: number | null;
  is_imputed: boolean;
}

declare global {
  interface Window {
    __CATALOGUE__: CatalogueEntry[];
    __API_BASE_URL__: string;
    __EXPORT_FORMATS__: ExportFormat[];
  }
}

const CATALOGUE = window.__CATALOGUE__ ?? [];
const API_BASE_URL = window.__API_BASE_URL__ ?? "/api";
const FORMATS = window.__EXPORT_FORMATS__ ?? [];

const POLE_BADGE: Record<string, string> = {
  Economy: "bg-economy-soft text-economy",
  Health: "bg-health-soft text-health",
  Education: "bg-education-soft text-education",
  Infrastructure: "bg-infrastructure-soft text-infrastructure",
};
const BADGE_BASE = "inline-flex items-center rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ";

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

let DATA: DashboardData | null = null;
let selected: CatalogueEntry | null = null;
let scope: "observed" | "all" = "all";
let chart: Chart | null = null;

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

async function main(): Promise<void> {
  DATA = await loadDashboardData();

  bindSearchAndFilters();
  bindCatalogueExport();
  bindScopeTabs();
  bindCatalogueSelection();

  const params = new URLSearchParams(location.search);
  const requestedPole = params.get("pole");
  if (requestedPole) {
    const match = CATALOGUE.find((entry) => entry.pole.toLowerCase() === requestedPole.toLowerCase());
    if (match) setPoleFilter(match.pole);
    else applyFilters();
  } else {
    applyFilters();
  }

  const requestedIndicator = params.get("ind");
  const initial = CATALOGUE.find((entry) => entry.short_name === requestedIndicator) ?? CATALOGUE[0];
  if (initial) selectIndicator(initial.short_name, false);

  document.getElementById("indicator-detail")?.setAttribute("aria-busy", "false");
}

function bindSearchAndFilters(): void {
  const search = document.getElementById("catalogue-search") as HTMLInputElement | null;
  search?.addEventListener("input", applyFilters);

  document.querySelectorAll<HTMLButtonElement>(".pole-filter").forEach((button) => {
    button.addEventListener("click", () => setPoleFilter(button.dataset.poleFilter ?? "all"));
  });
}

function bindCatalogueExport(): void {
  document.getElementById("catalogue-export")?.addEventListener("click", exportCatalogue);
}

function bindScopeTabs(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.scope;
      if (next !== "observed" && next !== "all") return;
      scope = next;
      updateScopeTabs();
      renderDownloads();
    });
  });
}

function bindCatalogueSelection(): void {
  const grid = document.getElementById("catalogue-grid");
  grid?.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const card = target?.closest<HTMLButtonElement>("[data-indicator]");
    if (!card || !grid.contains(card)) return;
    const shortName = card.dataset.indicator;
    if (shortName) selectIndicator(shortName, true);
  });
}

/* ------------------------------------------------------------------ *
 * Catalogue filtering
 * ------------------------------------------------------------------ */

function setPoleFilter(pole: string): void {
  document.querySelectorAll<HTMLButtonElement>(".pole-filter").forEach((button) => {
    button.dataset.active = String((button.dataset.poleFilter ?? "all") === pole);
  });
  applyFilters();
}

function applyFilters(): void {
  const search = document.getElementById("catalogue-search") as HTMLInputElement | null;
  const query = normalize(search?.value ?? "");
  const activePole =
    document.querySelector<HTMLButtonElement>('.pole-filter[data-active="true"]')?.dataset.poleFilter ?? "all";

  let visible = 0;
  document.querySelectorAll<HTMLButtonElement>("#catalogue-grid [data-indicator]").forEach((card) => {
    const matchesPole = activePole === "all" || card.dataset.pole === activePole;
    const matchesQuery = !query || (card.dataset.search ?? "").includes(query);
    const show = matchesPole && matchesQuery;
    card.style.display = show ? "" : "none";
    if (show) visible += 1;
  });

  const count = document.getElementById("catalogue-count");
  if (count) count.textContent = formatCount(visible);

  const empty = document.getElementById("catalogue-empty");
  empty?.classList.toggle("hidden", visible !== 0);
}

/* ------------------------------------------------------------------ *
 * Selection + detail rendering
 * ------------------------------------------------------------------ */

function selectIndicator(shortName: string, scroll: boolean): void {
  const entry = CATALOGUE.find((item) => item.short_name === shortName);
  if (!entry) return;
  selected = entry;

  document.querySelectorAll<HTMLButtonElement>("#catalogue-grid [data-indicator]").forEach((card) => {
    const active = card.dataset.indicator === shortName;
    card.dataset.selected = String(active);
    card.setAttribute("aria-pressed", String(active));
  });

  renderDetail(entry);
  syncUrl(shortName);
  if (scroll) scrollToDetail();
}

function syncUrl(shortName: string): void {
  const url = new URL(location.href);
  if (url.searchParams.get("ind") === shortName) return;
  url.searchParams.set("ind", shortName);
  history.replaceState(null, "", url.toString());
}

function scrollToDetail(): void {
  requestAnimationFrame(() => {
    const detail = document.getElementById("indicator-detail");
    if (!detail) return;
    const top = detail.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) {
      detail.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

function renderDetail(entry: CatalogueEntry): void {
  setText("detail-name", entry.name);
  setText("detail-code", `${entry.code} · ${entry.short_name}`);
  setText("detail-unit", `unité : ${entry.unit || "—"}`);

  const poleBadge = document.getElementById("detail-pole");
  if (poleBadge) {
    poleBadge.textContent = entry.poleLabel;
    poleBadge.className = BADGE_BASE + (POLE_BADGE[entry.pole] ?? POLE_BADGE.Economy);
  }

  const rows = buildRows(entry.short_name);
  renderMeta(entry, rows);
  renderChart(entry, rows);
  renderPreview(entry, rows);
  renderDownloads();
}

function setText(id: string, text: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

function buildRows(shortName: string): PreviewRow[] {
  const rows: PreviewRow[] = [];
  if (!DATA) return rows;
  for (const profile of Object.values(DATA.profiles)) {
    const points: TrendPoint[] = profile.trends?.[shortName] ?? [];
    for (const point of points) {
      rows.push({
        country: profile.name,
        iso3: profile.iso3,
        year: point.year,
        value: point.value,
        is_imputed: point.is_imputed,
      });
    }
  }
  rows.sort((a, b) => a.country.localeCompare(b.country, "fr") || a.year - b.year);
  return rows;
}

function renderMeta(entry: CatalogueEntry, rows: PreviewRow[]): void {
  const container = document.getElementById("detail-meta");
  if (!container) return;

  const valid = rows.filter((row) => row.value != null);
  const observed = valid.filter((row) => !row.is_imputed).length;
  const imputed = valid.length - observed;
  const years = [...new Set(valid.map((row) => row.year))].sort((a, b) => a - b);
  const period = years.length ? `${years[0]}–${years[years.length - 1]}` : "—";

  const chips = [
    { label: `${formatCount(entry.countries)} pays couverts` },
    { label: `Période ${period}` },
    { label: `${formatCount(observed)} observées` },
    { label: `${formatCount(imputed)} imputées` },
  ];

  container.innerHTML = chips
    .map(
      (chip) =>
        `<span class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2/60 px-2.5 py-1 font-semibold text-muted">${chip.label}</span>`
    )
    .join("");
}

function renderChart(entry: CatalogueEntry, rows: PreviewRow[]): void {
  const canvas = document.getElementById("detail-chart") as HTMLCanvasElement | null;
  if (!canvas) return;

  const byYear = new Map<number, { sum: number; count: number }>();
  for (const row of rows) {
    if (row.value == null) continue;
    const bucket = byYear.get(row.year) ?? { sum: 0, count: 0 };
    bucket.sum += row.value;
    bucket.count += 1;
    byYear.set(row.year, bucket);
  }

  const years = [...byYear.keys()].sort((a, b) => a - b);
  const averages = years.map((year) => {
    const bucket = byYear.get(year)!;
    return bucket.sum / bucket.count;
  });
  const valueCount = [...byYear.values()].reduce((total, bucket) => total + bucket.count, 0);

  canvas.setAttribute(
    "aria-label",
    years.length
      ? `Moyenne Afrique de ${entry.name} de ${years[0]} à ${years[years.length - 1]}`
      : `Aucune donnée disponible pour ${entry.name}`
  );

  if (!years.length) {
    chart?.destroy();
    chart = null;
    const emptyNote = document.getElementById("chart-note");
    if (emptyNote) emptyNote.textContent = "Aucune valeur exploitable pour cet indicateur dans la série locale.";
    return;
  }

  const color = POLE_COLORS[entry.pole] ?? "#22d3ee";
  const options: any = lineOpts();
  options.plugins.legend = { display: false };
  options.plugins.tooltip = {
    ...(options.plugins.tooltip ?? {}),
    callbacks: {
      label: (context: any) => `${formatValue(Number(context.parsed.y), entry.short_name)} ${entry.unit || ""}`.trim(),
    },
  };

  chart?.destroy();
  chart = new Chart(canvas.getContext("2d")!, {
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

  canvas.setAttribute(
    "aria-label",
    `Moyenne Afrique de ${entry.name} de ${years[0]} à ${years[years.length - 1]}`
  );

  const note = document.getElementById("chart-note");
  if (note) {
    note.textContent = `${years.length} années (${years[0]}–${years[years.length - 1]}) · ${formatCount(valueCount)} valeurs non nulles · moyenne simple sur les pays couverts, observées et imputées incluses.`;
  }
}

function renderPreview(entry: CatalogueEntry, rows: PreviewRow[]): void {
  const summary = document.getElementById("preview-summary");
  const body = document.getElementById("preview-body");
  if (!summary || !body) return;

  const valid = rows.filter((row) => row.value != null);
  const observed = valid.filter((row) => !row.is_imputed).length;
  const imputed = valid.length - observed;
  const missing = rows.length - valid.length;

  const chips = [
    `<span class="rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-ink">${formatCount(rows.length)} lignes</span>`,
    `<span class="rounded-full bg-economy-soft px-2.5 py-1 font-semibold text-economy">${formatCount(observed)} observées</span>`,
    `<span class="rounded-full bg-infrastructure-soft px-2.5 py-1 font-semibold text-infrastructure">${formatCount(imputed)} imputées</span>`,
  ];
  if (missing > 0) {
    chips.push(
      `<span class="rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-muted">${formatCount(missing)} non disponibles</span>`
    );
  }
  summary.innerHTML = chips.join("");

  const preview = rows.slice(0, 300);
  body.innerHTML = preview
    .map((row) => {
      const nature =
        row.value == null
          ? '<span class="text-muted/70">Non disponible</span>'
          : row.is_imputed
            ? '<span class="font-semibold text-infrastructure">Imputée (ML)</span>'
            : '<span class="text-muted">Observée</span>';
      const value = row.value != null ? formatValue(row.value, entry.short_name) : "—";
      return `<tr class="border-b border-border last:border-0">
        <td class="px-3 py-2"><span class="font-medium">${escapeHtml(row.country)}</span><span class="ml-1.5 font-mono text-[10px] text-muted">${escapeHtml(row.iso3)}</span></td>
        <td class="px-3 py-2 tabular-nums">${row.year}</td>
        <td class="px-3 py-2 text-right tabular-nums">${value}</td>
        <td class="px-3 py-2">${nature}</td>
      </tr>`;
    })
    .join("");

  const note = document.getElementById("preview-note");
  const truncated = rows.length > preview.length;
  if (note) {
    note.textContent = truncated
      ? `Aperçu limité aux 300 premières lignes (${formatCount(rows.length)} au total). Utilisez un téléchargement ci-dessus pour la série complète.`
      : `Série complète affichée (${formatCount(rows.length)} lignes).`;
  }
}

/* ------------------------------------------------------------------ *
 * Downloads
 * ------------------------------------------------------------------ */

function buildExportUrl(code: string, format: string, exportScope: "observed" | "all"): string {
  return `${API_BASE_URL}/export/${encodeURIComponent(code)}?format=${format}&scope=${exportScope}`;
}

function updateScopeTabs(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach((button) => {
    const active = button.dataset.scope === scope;
    button.dataset.active = String(active);
    button.setAttribute("aria-selected", String(active));
  });
}

function renderDownloads(): void {
  const entry = selected;
  if (!entry) return;

  const grid = document.getElementById("download-grid");
  if (grid) {
    grid.innerHTML = FORMATS.map((format) => {
      const href = buildExportUrl(entry.code, format.id, scope);
      return `<a href="${href}" rel="noopener" class="group/dl flex flex-col gap-1 rounded-xl border border-border bg-surface-2/70 p-3 transition-colors hover:border-cyan/50 hover:bg-surface-2">
        <span class="flex items-center gap-2">
          <svg width="18" height="18" class="text-brand transition-colors group-hover/dl:text-cyan"><use href="#${format.icon}"/></svg>
          <span class="text-[12px] font-bold text-ink">${format.label}</span>
        </span>
        <span class="text-[10px] leading-snug text-muted">${format.hint}</span>
      </a>`;
    }).join("");
  }

  const apiLink = document.getElementById("api-link");
  if (apiLink) apiLink.textContent = buildExportUrl(entry.code, "csv", scope);

  const scopeNote = document.getElementById("scope-note");
  if (scopeNote) {
    scopeNote.innerHTML =
      scope === "observed"
        ? "Valeurs brutes World Bank uniquement — trous d'origine conservés, aucune valeur comblée."
        : 'Série complète : observé + imputations ML, colonne <code class="rounded bg-surface-2 px-1 py-0.5 text-[10px]">is_imputed</code> incluse.';
  }
}

/* ------------------------------------------------------------------ *
 * Catalogue CSV export (client-side)
 * ------------------------------------------------------------------ */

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

main().catch((error) => {
  console.error("Impossible de charger la bibliothèque de données", error);
  setText("detail-name", "Données indisponibles");
  setText("detail-code", "Le chargement des fichiers public/data a échoué.");
  document.getElementById("indicator-detail")?.setAttribute("aria-busy", "false");
});
