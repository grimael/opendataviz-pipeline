import Chart from "chart.js/auto";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { loadDashboardData } from "./data";
import { downloadCSV, formatValue } from "./format";
import { COLORS, textColor, gridColor, compactNumber } from "./chartTheme";
import { POLE_META, POLES } from "./types";
import type { DashboardData, IndicatorMeta, Pole } from "./types";

let DATA: DashboardData;
let chart: Chart | null = null;
let countryMap: L.Map | null = null;
let currentMarker: L.CircleMarker | null = null;
let selectedIso3: string | null = null;

interface ExplorerRow {
  iso3: string;
  name: string;
  region: string;
  income: string;
  value: number;
  year: number;
  isImputed: boolean;
}

const state = {
  pole: "all" as "all" | Pole,
  indicator: "gdp",
  region: "all",
  income: "all",
  year: 2024,
  includeImputed: true,
  sort: "desc" as "desc" | "asc" | "name",
  mode: "ranking" as "ranking" | "distribution" | "regions" | "scatter",
};

function allIndicators(): IndicatorMeta[] {
  return Object.values(DATA.indicators).flat();
}

function indicatorMeta(short: string): IndicatorMeta | undefined {
  return allIndicators().find((indicator) => indicator.short_name === short);
}

function fillPoleSelect() {
  const select = document.getElementById("exp-pole") as HTMLSelectElement;
  select.innerHTML = [
    `<option value="all">Tous les pôles</option>`,
    ...POLES.map((pole) => `<option value="${pole}">${POLE_META[pole].label}</option>`),
  ].join("");
  select.value = state.pole;
}

function fillIndicatorSelect() {
  const select = document.getElementById("exp-indicator") as HTMLSelectElement;
  const entries = state.pole === "all"
    ? Object.entries(DATA.indicators)
    : [[state.pole, DATA.indicators[state.pole] || []]];
  select.innerHTML = entries
    .map(
      ([pole, list]) =>
        `<optgroup label="${POLE_META[pole as Pole]?.label || pole}">${list
          .map((indicator) => `<option value="${indicator.short_name}">${indicator.name}</option>`)
          .join("")}</optgroup>`
    )
    .join("");
  if (!entries.flatMap(([, list]) => list).some((indicator) => indicator.short_name === state.indicator)) {
    state.indicator = entries[0]?.[1]?.[0]?.short_name || "gdp";
  }
  select.value = state.indicator;
}

function fillRegionIncomeSelects() {
  const regions = [...new Set(Object.values(DATA.profiles).map((p) => p.region))].sort();
  const incomes = [...new Set(Object.values(DATA.profiles).map((p) => p.income_level))].sort();
  const regionSelect = document.getElementById("exp-region") as HTMLSelectElement;
  const incomeSelect = document.getElementById("exp-income") as HTMLSelectElement;
  regionSelect.innerHTML = [`<option value="all">Toutes les régions</option>`, ...regions.map((r) => `<option value="${r}">${r}</option>`)].join("");
  incomeSelect.innerHTML = [`<option value="all">Tous les revenus</option>`, ...incomes.map((i) => `<option value="${i}">${i}</option>`)].join("");
  regionSelect.value = state.region;
  incomeSelect.value = state.income;
}

function rows(): ExplorerRow[] {
  const result: ExplorerRow[] = [];
  for (const [iso3, profile] of Object.entries(DATA.profiles)) {
    if (state.region !== "all" && profile.region !== state.region) continue;
    if (state.income !== "all" && profile.income_level !== state.income) continue;
    const point = (profile.trends[state.indicator] || []).find((t) => t.year === state.year);
    if (!point || point.value === null) continue;
    if (!state.includeImputed && point.is_imputed) continue;
    result.push({
      iso3,
      name: profile.name,
      region: profile.region,
      income: profile.income_level,
      value: point.value,
      year: point.year,
      isImputed: point.is_imputed,
    });
  }
  if (state.sort === "name") result.sort((a, b) => a.name.localeCompare(b.name));
  else result.sort((a, b) => (state.sort === "desc" ? b.value - a.value : a.value - b.value));
  return result;
}

function renderKpis(data: ExplorerRow[]) {
  const values = data.map((row) => row.value);
  const observed = data.filter((row) => !row.isImputed).length;
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const median = values.length
    ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
    : null;
  const items = [
    { label: "Pays", value: String(data.length) },
    { label: "Observés", value: `${observed} (${data.length ? Math.round((100 * observed) / data.length) : 0} %)` },
    { label: "Moyenne", value: average != null ? formatValue(average, state.indicator) : "—" },
    { label: "Médiane", value: median != null ? formatValue(median, state.indicator) : "—" },
    { label: "Min / max", value: values.length ? `${formatValue(Math.min(...values), state.indicator)} – ${formatValue(Math.max(...values), state.indicator)}` : "—" },
  ];
  const container = document.getElementById("exp-kpis");
  if (!container) return;
  container.innerHTML = items
    .map(
      (item) => `<div class="rounded-2xl bg-surface border border-border p-4">
        <div class="font-display text-lg font-extrabold tabular-nums truncate">${item.value}</div>
        <div class="text-[11px] text-muted mt-0.5">${item.label}</div>
      </div>`
    )
    .join("");
}

function setChartHeader(title: string, subtitle: string) {
  document.getElementById("exp-chart-title")!.textContent = title;
  document.getElementById("exp-chart-subtitle")!.textContent = subtitle;
}

function renderChart(data: ExplorerRow[]) {
  const meta = indicatorMeta(state.indicator);
  const canvas = document.getElementById("exp-chart") as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext("2d")!;
  chart?.destroy();

  const baseTooltip = { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 };
  const axisX = { ticks: { color: textColor(), font: { size: 10 }, callback: (v: any) => compactNumber(Number(v)) }, grid: { color: gridColor() }, border: { display: false } };
  const axisY = { ticks: { color: textColor(), font: { size: 10.5 } }, grid: { display: false }, border: { display: false } };

  if (state.mode === "ranking") {
    const top = data.slice(0, 20);
    setChartHeader("Classement", `Top ${top.length} · ${meta?.name || state.indicator} · ${state.year}`);
    chart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: top.map((row) => row.name),
        datasets: [{ label: meta?.name || state.indicator, data: top.map((row) => row.value), backgroundColor: top.map((row) => (row.isImputed ? COLORS[1] + "aa" : COLORS[0] + "cc")), borderRadius: 4 }],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        scales: { x: axisX, y: axisY },
        plugins: { legend: { display: false }, tooltip: baseTooltip },
        onClick: (_: any, elements: any) => {
          const i = elements[0]?.index;
          if (i != null && top[i]) {
            updateCountryMap(top[i].iso3);
            const card = document.getElementById("exp-country-map");
            if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        },
      },
    });
  } else if (state.mode === "distribution") {
    const values = data.map((row) => row.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const bins = 10;
    const width = max === min ? 1 : (max - min) / bins;
    const counts = new Array(bins).fill(0);
    values.forEach((value) => { const i = Math.min(bins - 1, Math.max(0, Math.floor((value - min) / width))); counts[i] += 1; });
    const labels = counts.map((_, i) => `${compactNumber(min + i * width)}–${compactNumber(min + (i + 1) * width)}`);
    setChartHeader("Distribution", `${data.length} pays · ${meta?.name || state.indicator} · ${state.year}`);
    chart = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets: [{ label: "Pays", data: counts, backgroundColor: COLORS[2] + "cc", borderRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: textColor(), font: { size: 9 }, maxRotation: 45, minRotation: 0 }, grid: { display: false }, border: { display: false } },
          y: { ticks: { color: textColor(), font: { size: 10 }, precision: 0 }, grid: { color: gridColor() }, border: { display: false } },
        },
        plugins: { legend: { display: false }, tooltip: baseTooltip },
      },
    });
  } else if (state.mode === "regions") {
    const groups = new Map<string, { sum: number; count: number }>();
    data.forEach((row) => {
      const current = groups.get(row.region) || { sum: 0, count: 0 };
      current.sum += row.value; current.count += 1; groups.set(row.region, current);
    });
    const entries = [...groups.entries()].map(([region, group]) => ({ region, value: group.sum / group.count, count: group.count })).sort((a, b) => b.value - a.value);
    setChartHeader("Moyennes régionales", `Moyenne ${meta?.name || state.indicator} · ${state.year}`);
    chart = new Chart(ctx, {
      type: "bar",
      data: { labels: entries.map((e) => e.region), datasets: [{ label: "Moyenne", data: entries.map((e) => e.value), backgroundColor: entries.map((_, i) => COLORS[i % COLORS.length] + "cc"), borderRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: { x: { ticks: { color: textColor(), font: { size: 10 } }, grid: { display: false }, border: { display: false } }, y: axisX },
        plugins: { legend: { display: false }, tooltip: baseTooltip },
      },
    });
  } else {
    const points = data.map((row) => ({ iso3: row.iso3, name: row.name, x: DATA.profiles[row.iso3]?.latest?.population, y: row.value })).filter((p): p is { iso3: string; name: string; x: number; y: number } => typeof p.x === "number" && p.x > 0);
    setChartHeader("Nuage de pays", `Population vs ${meta?.name || state.indicator} · ${state.year}`);
    chart = new Chart(ctx, {
      type: "scatter",
      data: { datasets: [{ label: "Pays", data: points.map((p) => ({ x: p.x, y: p.y })), backgroundColor: COLORS[0] + "aa", borderColor: COLORS[0], pointRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { type: "logarithmic", ticks: { color: textColor(), font: { size: 9 }, callback: (v: any) => compactNumber(Number(v)) }, grid: { color: gridColor() }, border: { display: false } },
          y: { ticks: { color: textColor(), font: { size: 10 }, callback: (v: any) => compactNumber(Number(v)) }, grid: { color: gridColor() }, border: { display: false } },
        },
        plugins: { legend: { display: false }, tooltip: { ...baseTooltip, callbacks: { label: (c: any) => `${points[c.dataIndex].name}: ${formatValue(points[c.dataIndex].y, state.indicator)}` } } },
        onClick: (_: any, elements: any) => { const i = elements[0]?.index; if (i != null) window.location.href = `/country/${points[i].iso3}/`; },
      },
    });
  }

  renderHighlights(data);
  const note = document.getElementById("exp-note");
  if (note) {
    note.innerHTML = `Indicateur : <strong>${meta?.name || state.indicator}</strong> (${meta?.unit || "—"}).<br/>
      Année : <strong>${state.year}</strong>.<br/>
      ${data.length} pays, dont ${data.filter((row) => !row.isImputed).length} valeurs observées.
      ${state.mode === "ranking" ? "Cliquez une barre pour ouvrir la fiche pays." : "Les valeurs estimées par ML sont prises en compte et signalées."}`;
  }
}

function initCountryMap() {
  const container = document.getElementById("exp-country-map");
  if (!container || countryMap) return;

  countryMap = L.map("exp-country-map", {
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false,
  }).setView([2, 18], 2.8);

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 9,
  }).addTo(countryMap);

  L.control.zoom({ position: "topright" }).addTo(countryMap);
}

function updateCountryMap(iso3: string | null) {
  if (!countryMap) initCountryMap();
  if (!countryMap) return;

  const overlayName = document.getElementById("exp-map-country-name");
  const overlayVal = document.getElementById("exp-map-country-val");
  const badge = document.getElementById("exp-selected-badge");

  if (!iso3) {
    countryMap.setView([2, 18], 2.8);
    if (currentMarker) {
      currentMarker.remove();
      currentMarker = null;
    }
    if (overlayName) overlayName.textContent = "Vue Afrique (Sélectionnez un pays)";
    if (overlayVal) overlayVal.textContent = "";
    if (badge) badge.textContent = "Vue d'ensemble";
    return;
  }

  const profile = DATA.profiles[iso3];
  if (!profile || profile.lat == null || profile.lng == null) return;

  selectedIso3 = iso3;
  const point = (profile.trends[state.indicator] || []).find((t) => t.year === state.year);
  const formattedVal = point && point.value != null ? formatValue(point.value, state.indicator) : "N/D";

  if (overlayName) overlayName.textContent = `${profile.name} (${iso3})`;
  if (overlayVal) overlayVal.textContent = formattedVal;
  if (badge) badge.textContent = profile.name;

  if (currentMarker) currentMarker.remove();

  currentMarker = L.circleMarker([profile.lat, profile.lng], {
    radius: 10,
    fillColor: "#2563eb",
    color: "#ffffff",
    weight: 3,
    opacity: 1,
    fillOpacity: 0.9,
  }).addTo(countryMap);

  currentMarker.bindPopup(`<strong>${profile.name}</strong><br/>${formattedVal}`).openPopup();
  countryMap.setView([profile.lat, profile.lng], 5, { animate: true });
}

function renderHighlights(data: ExplorerRow[]) {
  const el = document.getElementById("exp-highlights");
  if (!el) return;
  const meta = indicatorMeta(state.indicator);
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, 3);
  const bottom = sorted.slice(-3).reverse();
  document.getElementById("exp-extremes-count")!.textContent = `${data.length} pays`;
  const list = (title: string, rows: ExplorerRow[], tone: string) =>
    `<div><div class="text-[9px] font-bold uppercase tracking-[0.14em] ${tone}">${title}</div>` +
    rows.map((row) => `<button type="button" data-iso3="${row.iso3}" class="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2 text-left transition-colors">
      <span class="text-[11px] text-ink truncate">${row.name}</span>
      <span class="text-[10px] font-mono text-muted tabular-nums shrink-0">${formatValue(row.value, state.indicator)}</span>
    </button>`).join("") + `</div>`;
  el.innerHTML = list("Top 3", top, "text-cyan") + list("À surveiller", bottom, "text-economy") +
    `<p class="text-[9.5px] text-muted">${meta?.name || state.indicator} · ${state.year}</p>`;
  el.querySelectorAll<HTMLButtonElement>("button[data-iso3]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const iso3 = btn.dataset.iso3;
      if (iso3) {
        updateCountryMap(iso3);
        const card = document.getElementById("exp-country-map");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  });
}

function renderCountryGrid(data: ExplorerRow[]) {
  const el = document.getElementById("exp-countries");
  if (!el) return;
  document.getElementById("exp-countries-count")!.textContent = `${data.length} pays`;
  el.innerHTML = data
    .map((row) => `<button type="button" data-iso3="${row.iso3}" class="group rounded-xl border border-border bg-surface-2/40 p-3 text-left hover:border-cyan/40 hover:bg-surface-2/80 transition-colors">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[12px] font-semibold text-ink truncate">${row.name}</span>
        <span class="text-[9px] font-bold uppercase tracking-[0.1em] ${row.isImputed ? "text-economy" : "text-muted"}">${row.isImputed ? "ML" : "OBS"}</span>
      </div>
      <div class="mt-2 font-display text-[18px] font-bold num text-ink">${formatValue(row.value, state.indicator)}</div>
      <div class="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-muted">
        <span class="truncate">${row.region}</span>
        <span>${row.year}</span>
      </div>
    </button>`)
    .join("");
  el.querySelectorAll<HTMLButtonElement>("button[data-iso3]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const iso3 = btn.dataset.iso3;
      if (iso3) {
        updateCountryMap(iso3);
        const card = document.getElementById("exp-country-map");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  });
}

function render() {
  const data = rows();
  renderKpis(data);
  renderChart(data);
  renderCountryGrid(data);
}

function bind() {
  const poleSelect = document.getElementById("exp-pole") as HTMLSelectElement;
  const indicatorSelect = document.getElementById("exp-indicator") as HTMLSelectElement;
  const regionSelect = document.getElementById("exp-region") as HTMLSelectElement;
  const incomeSelect = document.getElementById("exp-income") as HTMLSelectElement;
  const yearInput = document.getElementById("exp-year") as HTMLInputElement;
  const imputedInput = document.getElementById("exp-imputed") as HTMLInputElement;
  const sortSelect = document.getElementById("exp-sort") as HTMLSelectElement;
  const csvButton = document.getElementById("exp-csv") as HTMLButtonElement;

  poleSelect.addEventListener("change", () => {
    state.pole = poleSelect.value as typeof state.pole;
    fillIndicatorSelect();
    render();
  });
  indicatorSelect.addEventListener("change", () => {
    state.indicator = indicatorSelect.value;
    render();
  });
  regionSelect.addEventListener("change", () => {
    state.region = regionSelect.value;
    render();
  });
  incomeSelect.addEventListener("change", () => {
    state.income = incomeSelect.value;
    render();
  });
  yearInput.addEventListener("change", () => {
    state.year = Math.min(2029, Math.max(2000, Number(yearInput.value) || 2024));
    yearInput.value = String(state.year);
    render();
  });
  imputedInput.addEventListener("change", () => {
    state.includeImputed = imputedInput.checked;
    render();
  });
  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value as typeof state.sort;
    render();
  });
  document.querySelectorAll<HTMLButtonElement>(".exp-mode").forEach((button) => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.mode as typeof state.mode;
      document.querySelectorAll<HTMLButtonElement>(".exp-mode").forEach((item) => {
        const active = item === button;
        item.dataset.active = String(active);
        item.classList.toggle("bg-cyan", active);
        item.classList.toggle("text-[#04121a]", active);
        item.classList.toggle("text-muted", !active);
      });
      renderChart(rows());
    });
  });

  csvButton.addEventListener("click", () => {
    const data = rows();
    downloadCSV(
      `opendataviz-${state.indicator}-${state.year}.csv`,
      ["iso3", "country", "region", "indicator", "year", "value", "is_imputed"],
      data.map((row) => [row.iso3, row.name, row.region, state.indicator, row.year, row.value, row.isImputed])
    );
  });
}

async function main() {
  DATA = await loadDashboardData();
  fillPoleSelect();
  fillIndicatorSelect();
  fillRegionIncomeSelects();
  bind();
  initCountryMap();
  render();
  const firstCountry = rows()[0]?.iso3 || "NGA";
  updateCountryMap(firstCountry);
}

main();
