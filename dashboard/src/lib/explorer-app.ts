import Chart from "chart.js/auto";

import { loadDashboardData } from "./data";
import { downloadCSV, formatValue } from "./format";
import { COLORS, textColor, gridColor, compactNumber } from "./chartTheme";
import { POLE_META, POLES } from "./types";
import type { DashboardData, IndicatorMeta, Pole } from "./types";

let DATA: DashboardData;
let chart: Chart | null = null;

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

function renderChart(data: ExplorerRow[]) {
  const meta = indicatorMeta(state.indicator);
  const top = data.slice(0, 15);
  const canvas = document.getElementById("exp-chart") as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext("2d")!;
  chart?.destroy();
  chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: top.map((row) => row.name),
      datasets: [
        {
          label: meta?.name || state.indicator,
          data: top.map((row) => row.value),
          backgroundColor: top.map((row) => (row.isImputed ? COLORS[1] + "aa" : COLORS[0] + "cc")),
          borderRadius: 4,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: textColor(), font: { size: 10 }, callback: (v: any) => compactNumber(Number(v)) },
          grid: { color: gridColor() },
          border: { display: false },
        },
        y: {
          ticks: { color: textColor(), font: { size: 10.5 } },
          grid: { display: false },
          border: { display: false },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 },
      },
      onClick: (_: any, elements: any) => {
        const index = elements[0]?.index;
        if (index != null) window.location.href = `/country/${top[index].iso3}/`;
      },
    },
  });

  const note = document.getElementById("exp-note");
  if (note) {
    note.innerHTML = `Indicateur : <strong>${meta?.name || state.indicator}</strong> (${meta?.unit || "—"}).<br/>
      Année : <strong>${state.year}</strong>.<br/>
      ${data.length} pays affichés, dont ${data.filter((row) => !row.isImputed).length} valeurs observées.
      Les barres orange signalent une valeur estimée par ML ; cliquez une barre ou une ligne pour ouvrir la fiche pays.`;
  }
}

function renderTable(data: ExplorerRow[]) {
  const meta = indicatorMeta(state.indicator);
  const body = document.getElementById("exp-table");
  if (!body) return;
  body.innerHTML = data
    .map(
      (row, index) => `<tr class="border-b border-border last:border-0 hover:bg-surface-2 cursor-pointer" data-iso3="${row.iso3}">
        <td class="py-2 px-3 font-mono text-muted">${index + 1}</td>
        <td class="py-2 px-3 font-medium">${row.name}</td>
        <td class="py-2 px-3 text-muted">${row.region}</td>
        <td class="py-2 px-3 text-right font-mono tabular-nums">${formatValue(row.value, state.indicator)}</td>
        <td class="py-2 px-3">${row.isImputed ? '<span class="text-infrastructure font-semibold">Estimée</span>' : '<span class="text-muted">Observée</span>'}</td>
        <td class="py-2 px-3 text-right text-muted">${row.year}</td>
      </tr>`
    )
    .join("");
  body.querySelectorAll<HTMLTableRowElement>("tr[data-iso3]").forEach((row) => {
    row.addEventListener("click", () => {
      window.location.href = `/country/${row.dataset.iso3}/`;
    });
  });

  if (!data.length) {
    body.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-muted">Aucune donnée pour cette sélection (${meta?.name || state.indicator}, ${state.year}).</td></tr>`;
  }
}

function render() {
  const data = rows();
  renderKpis(data);
  renderChart(data);
  renderTable(data);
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
  render();
}

main();
