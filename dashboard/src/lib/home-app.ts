import Chart from "chart.js/auto";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { loadDashboardData, buildIndicatorLabelMap } from "./data";
import { formatCurrency, formatLargeNum, formatValue } from "./format";
import { COLORS, textColor, gridColor, barOpts, lineOpts, donutOpts } from "./chartTheme";
import { initHeroGlobe3D } from "./globe3d";
import type { DashboardData } from "./types";

declare global {
  interface Window {
    __openCountry?: (iso3: string) => void;
  }
}

let DATA: DashboardData;
let LABELS: Record<string, string> = {};
let UNITS: Record<string, string> = {};
const CHARTS: Record<string, Chart> = {};
let MAP: L.Map | null = null;
let GEO_LAYER: L.GeoJSON | null = null;
let BUBBLE_LAYER: L.LayerGroup | null = null;

async function main() {
  DATA = await loadDashboardData();
  LABELS = buildIndicatorLabelMap(DATA.indicators);
  UNITS = Object.fromEntries(Object.values(DATA.indicators).flat().map((item) => [item.short_name, item.unit]));

  renderQualityMini();
  chartGDPBar();
  chartGrowthLine();
  chartScatter();
  chartGrowthInflation();
  renderCoverageBars();
  initHeroGlobe3D("hero-globe-3d");
  initMapIndicatorSelect();
  initMapObserver();

  window.__openCountry = openCountry;
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("openCountry");
  if (requested && DATA.profiles[requested]) openCountry(requested);
}

function renderKPIs() {
  const totals = DATA.summary._africa_totals || {};
  const avgGrowth = DATA.summary.gdp_growth?.avg || 0;
  const avgLife = DATA.summary.life_expectancy?.avg || 0;
  const avgLiteracy = DATA.summary.literacy_rate?.avg || 0;
  const avgInternet = DATA.summary.internet_users?.avg || 0;
  setText("kpi-gdp", formatCurrency(totals.total_gdp));
  setText("kpi-population", formatLargeNum(totals.total_population));
  setText("kpi-growth", avgGrowth.toFixed(1) + "%");
  setText("kpi-life", avgLife.toFixed(1) + " ans");
  setText("kpi-literacy", avgLiteracy.toFixed(1) + "%");
  setText("kpi-internet", avgInternet.toFixed(1) + "%");
}

function setText(id: string, text: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function renderQualityMini() {
  const dims = DATA.quality.dimensions || ({} as any);
  const items = [
    { label: "Complétude", score: dims.completeness?.score },
    { label: "Validité", score: dims.validity?.score },
    { label: "Fraîcheur", score: dims.freshness?.score },
    { label: "Imputé (ML)", score: DATA.quality.imputation?.imputed_pct, suffix: "%" },
  ];
  const el = document.getElementById("quality-mini");
  if (!el) return;
  el.innerHTML = items
    .map(
      (i) => `
    <div class="rounded-2xl bg-surface-2 p-3">
      <div class="font-display text-xl font-extrabold tabular-nums">${i.score != null ? i.score : "—"}${i.suffix || ""}</div>
      <div class="text-[11px] text-muted mt-0.5">${i.label}</div>
    </div>`
    )
    .join("");
}

function chartGDPBar() {
  const ranked = (DATA.rankings.gdp || []).slice(0, 10);
  const ctx = (document.getElementById("chart-gdp-bar") as HTMLCanvasElement).getContext("2d")!;
  CHARTS.gdpBar = new Chart(ctx, {
    type: "bar",
    data: {
      labels: ranked.map((r) => r.country),
      datasets: [
        {
          label: "PIB (Md US$)",
          data: ranked.map((r) => r.value / 1e9),
          backgroundColor: ranked.map((_, i) => COLORS[i % COLORS.length] + "cc"),
          borderRadius: 6,
        },
      ],
    },
    options: { ...barOpts(), onClick: (_: any, els: any) => els[0] && openCountry(ranked[els[0].index].iso3) },
  });
}

// Custom HTML legend instead of Chart.js's built-in one: full control over
// wrapping/truncation means nothing ever gets clipped by the card bounds.
function renderHtmlLegend(containerId: string, labels: string[], colors: string[], formatValue: (i: number) => string) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = labels
    .map(
      (label, i) => `
    <div class="flex items-center gap-2 min-w-0">
      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${colors[i]}"></span>
      <span class="truncate text-ink">${label}</span>
      <span class="ml-auto pl-2 text-muted font-semibold tabular-nums shrink-0">${formatValue(i)}</span>
    </div>`
    )
    .join("");
}

function chartPopRegion() {
  const regions: Record<string, number> = {};
  Object.values(DATA.profiles).forEach((p) => {
    const r = p.region || "Autre";
    regions[r] = (regions[r] || 0) + (p.latest?.population || 0);
  });
  const labels = Object.keys(regions).sort((a, b) => regions[b] - regions[a]);
  const colors = labels.map((_, i) => COLORS[i % COLORS.length]);
  const total = labels.reduce((sum, l) => sum + regions[l], 0);

  const ctx = (document.getElementById("chart-pop-region") as HTMLCanvasElement).getContext("2d")!;
  CHARTS.popRegion = new Chart(ctx, {
    type: "doughnut",
    data: { labels, datasets: [{ data: labels.map((l) => regions[l]), backgroundColor: colors, borderWidth: 0 }] },
    options: {
      ...donutOpts(),
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c: any) => c.label + ": " + formatLargeNum(c.raw) } } },
    },
  });
  renderHtmlLegend("pop-region-legend", labels, colors, (i) => `${Math.round((regions[labels[i]] / total) * 100)}%`);
}

function chartIncomeLevel() {
  const levels: Record<string, number> = {};
  Object.values(DATA.profiles).forEach((p) => {
    const lvl = p.income_level || "Inconnu";
    levels[lvl] = (levels[lvl] || 0) + 1;
  });
  const labels = Object.keys(levels).sort((a, b) => levels[b] - levels[a]);
  const colors = labels.map((_, i) => COLORS[(i + 4) % COLORS.length]);

  const ctx = (document.getElementById("chart-income-level") as HTMLCanvasElement).getContext("2d")!;
  CHARTS.incomeLevel = new Chart(ctx, {
    type: "pie",
    data: { labels, datasets: [{ data: labels.map((l) => levels[l]), backgroundColor: colors, borderWidth: 0 }] },
    options: {
      ...donutOpts(),
      cutout: 0,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c: any) => `${c.label}: ${c.raw} pays` } } },
    },
  });
  renderHtmlLegend("income-level-legend", labels, colors, (i) => `${levels[labels[i]]}`);
}

function chartGrowthLine() {
  const yearData: Record<string, number[]> = {};
  Object.values(DATA.profiles).forEach((p) => {
    (p.trends?.gdp_growth || []).forEach((t) => {
      if (t.value == null) return;
      (yearData[t.year] ||= []).push(t.value);
    });
  });
  const years = Object.keys(yearData).sort();
  const avgs = years.map((y) => {
    const vals = yearData[y];
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  });
  const ctx = (document.getElementById("chart-growth-line") as HTMLCanvasElement).getContext("2d")!;
  CHARTS.growth = new Chart(ctx, {
    type: "line",
    data: { labels: years, datasets: [{ label: "Croissance PIB moy. (%)", data: avgs, borderColor: COLORS[0], backgroundColor: COLORS[0] + "22", fill: true, tension: 0.35, pointRadius: 2 }] },
    options: lineOpts(),
  });
}

function chartScatter() {
  const points: { x: number; y: number; iso3: string; name: string; pop: number }[] = [];
  Object.entries(DATA.profiles).forEach(([iso3, p]) => {
    const gdp = p.latest?.gdp;
    const pop = p.latest?.population;
    const le = p.latest?.life_expectancy;
    if (gdp && pop && le) points.push({ x: gdp / pop, y: le, iso3, name: p.name, pop });
  });
  const ctx = (document.getElementById("chart-scatter") as HTMLCanvasElement).getContext("2d")!;
  CHARTS.scatter = new Chart(ctx, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Pays",
          data: points.map((p) => ({ x: p.x, y: p.y })),
          backgroundColor: COLORS[6] + "aa",
          pointRadius: points.map((p) => Math.max(3, Math.sqrt(p.pop / 1e6))),
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { bottom: 16, right: 12, top: 8, left: 6 } },
      scales: {
        x: {
          type: "logarithmic",
          title: { display: true, text: "PIB / habitant (US$)", color: textColor(), font: { size: 11, weight: "bold" }, padding: { top: 6 } },
          ticks: { color: textColor(), maxRotation: 0, minRotation: 0, autoSkip: true, maxTicksLimit: 6, font: { size: 10.5 } },
          grid: { color: gridColor() },
        },
        y: {
          title: { display: true, text: "Espérance de vie (années)", color: textColor(), font: { size: 11, weight: "bold" } },
          ticks: { color: textColor(), font: { size: 10.5 } },
          grid: { color: gridColor() },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c: any) => { const p = points[c.dataIndex]; return `${p.name}: $${Math.round(p.x).toLocaleString("en-US")}/hab, ${p.y.toFixed(1)} ans`; } } },
      },
      onClick: (_: any, els: any) => els[0] && openCountry(points[els[0].index].iso3),
    } as any,
  });
}

// ── Map (lazy-init on visibility, since it's below the fold) ──
function initMapIndicatorSelect() {
  const sel = document.getElementById("map-indicator") as HTMLSelectElement;
  sel.innerHTML = Object.entries(DATA.indicators)
    .map(([pole, list]) => `<optgroup label="${pole}">${list.map((i) => `<option value="${i.short_name}" ${i.short_name === "gdp" ? "selected" : ""}>${i.name}</option>`).join("")}</optgroup>`)
    .join("");
  const restored = new URLSearchParams(location.search).get("indicator");
  if (restored && UNITS[restored] !== undefined) sel.value = restored;
  if (location.hash === "#map") document.getElementById("map")?.scrollIntoView();
  sel.addEventListener("change", () => {
    setText("map-country-preview", "");
    if (GEO_LAYER && MAP) renderChoropleth((GEO_LAYER as any)._geoData, sel.value);
  });
  document.getElementById("map-bubble-toggle")?.addEventListener("change", () => {
    if (GEO_LAYER && MAP) renderChoropleth((GEO_LAYER as any)._geoData, sel.value);
  });
}

function initMapObserver() {
  const el = document.getElementById("map")!;
  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && !MAP) {
      void initMap().catch(() => setText("map-country-preview", "La carte n’a pas pu être chargée. La recherche par pays reste disponible."));
      observer.disconnect();
    }
  });
  observer.observe(el);
}

async function initMap() {
  const map = L.map("map", {
    scrollWheelZoom: false, zoomControl: false, dragging: false, touchZoom: false,
    doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0,
    zoomAnimation: false, trackResize: false,
  });
  MAP = map;
  map.attributionControl.setPrefix(false).addAttribution("Natural Earth · frontières de facto");
  const bounds = L.latLngBounds([-36, -27], [38, 59]);
  const fit = () => map.invalidateSize({ pan: false }).fitBounds(bounds, { animate: false, padding: [12, 12] });
  new ResizeObserver(fit).observe(map.getContainer());
  fit();

  const response = await fetch("/data/africa.geojson");
  if (!response.ok) throw new Error("Impossible de charger la carte de l’Afrique");
  const geo = await response.json();
  const mapped = new Set(geo.features.map((feature: any) => feature.properties["ISO3166-1-Alpha-3"]));
  for (const [iso3, profile] of Object.entries(DATA.profiles)) {
    if (mapped.has(iso3) || !profile.lat || !profile.lng) continue;
    geo.features.push({
      type: "Feature", properties: { "ISO3166-1-Alpha-3": iso3 },
      geometry: { type: "Point", coordinates: [profile.lng, profile.lat] },
    });
  }

  renderChoropleth(geo, (document.getElementById("map-indicator") as HTMLSelectElement).value || "gdp");
}

const MAP_STOPS = ["#e7f2ed", "#b9dcd0", "#7cbfae", "#2f8a73", "#0b5d4b"];

function getColor(value: number, min: number, max: number): string {
  if (max === min) return MAP_STOPS[2];
  const t = (value - min) / (max - min);
  const idx = Math.min(Math.floor(t * (MAP_STOPS.length - 1)), MAP_STOPS.length - 2);
  const f = t * (MAP_STOPS.length - 1) - idx;
  const a = MAP_STOPS[idx];
  const b = MAP_STOPS[idx + 1];
  const mix = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [r1, g1, b1] = mix(a);
  const [r2, g2, b2] = mix(b);
  return `rgb(${Math.round(r1 + f * (r2 - r1))},${Math.round(g1 + f * (g2 - g1))},${Math.round(b1 + f * (b2 - b1))})`;
}

function renderMapLegend(min: number, max: number, indicator: string) {
  const gradient = document.getElementById("map-legend-gradient");
  if (gradient) gradient.style.background = `linear-gradient(90deg, ${MAP_STOPS.join(",")})`;
  setText("map-legend-min", formatValue(min, indicator));
  setText("map-legend-max", formatValue(max, indicator));
}

function renderMapRanking(indicator: string) {
  const rows = Object.entries(DATA.profiles)
    .map(([iso3, p]) => ({ iso3, name: p.name, value: p.latest?.[indicator] }))
    .filter((r): r is { iso3: string; name: string; value: number } => typeof r.value === "number")
    .sort((a, b) => b.value - a.value);
  const top = rows.slice(0, 5);
  const bottom = rows.slice(-3).reverse();
  const el = document.getElementById("map-ranking");
  if (!el) return;
  setText("map-ranking-indicator", LABELS[indicator] || indicator);
  const block = (title: string, list: typeof rows, tone: string) =>
    `<div class="text-[9px] font-bold uppercase tracking-[0.14em] ${tone} mt-1">${title}</div>` +
    list
      .map(
        (r) => `<button type="button" data-iso3="${r.iso3}" class="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2 transition-colors">
          <span class="text-[11px] text-ink truncate">${r.name}</span>
          <span class="text-[10px] font-mono text-muted tabular-nums shrink-0">${formatValue(r.value, indicator)}</span>
        </button>`
      )
      .join("");
  el.innerHTML = block("Top 5", top, "text-cyan") + block("À surveiller", bottom, "text-economy") +
    `<p class="text-[9.5px] text-muted mt-2">${rows.length} pays couverts pour cet indicateur.</p>`;
  el.querySelectorAll<HTMLButtonElement>("button[data-iso3]").forEach((btn) => {
    btn.addEventListener("click", () => openCountry(btn.dataset.iso3!, indicator));
  });
}

function renderBubbles(indicator: string) {
  if (!MAP) return;
  if (BUBBLE_LAYER) {
    MAP.removeLayer(BUBBLE_LAYER);
    BUBBLE_LAYER = null;
  }
  const toggle = document.getElementById("map-bubble-toggle") as HTMLInputElement | null;
  if (!toggle?.checked) return;
  const values = Object.entries(DATA.profiles)
    .map(([iso3, p]) => ({ iso3, p, value: p.latest?.[indicator] }))
    .filter((r): r is { iso3: string; p: any; value: number } => typeof r.value === "number");
  const max = Math.max(...values.map((r) => r.value));
  const min = Math.min(...values.map((r) => r.value));
  const layer = L.layerGroup();
  values.forEach(({ iso3, p, value }) => {
    if (p.lat == null || p.lng == null) return;
    const t = max === min ? 0.5 : (value - min) / (max - min);
    L.circleMarker([p.lat, p.lng], {
      radius: 4 + t * 12,
      color: "#fffdf8",
      weight: 1,
      fillColor: t > 0.66 ? "#d9552b" : t > 0.33 ? "#0b5d4b" : "#0e7490",
      fillOpacity: 0.72,
    })
      .bindTooltip(`<strong>${p.name}</strong><br>${LABELS[indicator] || indicator}: ${formatValue(value, indicator)}`, { sticky: true })
      .on("click", () => openCountry(iso3, indicator))
      .addTo(layer);
  });
  BUBBLE_LAYER = layer.addTo(MAP);
}

function renderChoropleth(geo: any, indicator: string) {
  if (!MAP) return;
  if (GEO_LAYER) MAP.removeLayer(GEO_LAYER);

  const values: Record<string, number | null> = {};
  Object.entries(DATA.profiles).forEach(([iso3, p]) => { values[iso3] = p.latest?.[indicator] ?? null; });
  const nums = Object.values(values).filter((v): v is number => v !== null);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  renderMapLegend(min, max, indicator);
  renderMapRanking(indicator);

  GEO_LAYER = L.geoJSON(geo, {
    pointToLayer: (_feature, location) => L.circleMarker(location, { radius: 7 }),
    style: (feature: any) => {
      const iso3 = feature.properties["ISO3166-1-Alpha-3"];
      const val = values[iso3];
      return { className: DATA.profiles[iso3] ? "africa-country" : "", fillColor: val != null ? getColor(val, min, max) : "#e9e0d0", weight: 1, color: "#fffdf8", fillOpacity: 0.95 };
    },
    onEachFeature: (feature: any, layer: any) => {
      const iso3 = feature.properties["ISO3166-1-Alpha-3"];
      const profile = DATA.profiles[iso3];
      if (profile) {
        const val = profile.latest?.[indicator];
        const year = profile.trends[indicator]?.at(-1)?.year;
        const description = `${LABELS[indicator] || indicator} : ${val != null ? formatWithUnit(val, indicator) : "Aucune donnée"}${year ? ` (${year})` : ""}`;
        layer.bindTooltip(`<strong>${profile.name}</strong><br>${description}`, { sticky: true });
        layer.on("click", () => {
          layer.closeTooltip();
          openCountry(iso3, indicator);
        });
        layer.on("add", () => {
          const shape = layer.getElement() as SVGElement | undefined;
          shape?.setAttribute("tabindex", "0");
          shape?.setAttribute("role", "button");
          shape?.setAttribute("aria-label", `${profile.name} · ${description}`);
          shape?.addEventListener("focus", () => layer.openTooltip());
          shape?.addEventListener("blur", () => layer.closeTooltip());
          shape?.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              openCountry(iso3, indicator);
            }
          });
        });
      }
    },
  }).addTo(MAP);
  (GEO_LAYER as any)._geoData = geo;
  renderBubbles(indicator);
}

function formatWithUnit(value: number, indicator: string) {
  const number = new Intl.NumberFormat("fr", { maximumFractionDigits: 2 }).format(value);
  return `${number} ${UNITS[indicator] ?? ""}`.trim();
}


function chartGrowthInflation() {
  const canvas = document.getElementById("chart-growth-inflation") as HTMLCanvasElement | null;
  if (!canvas) return;
  const points = Object.entries(DATA.profiles)
    .map(([iso3, p]) => ({ iso3, name: p.name, x: p.latest?.inflation, y: p.latest?.gdp_growth }))
    .filter((p): p is { iso3: string; name: string; x: number; y: number } => typeof p.x === "number" && typeof p.y === "number" && p.x > -20 && p.x < 60);
  const ctx = canvas.getContext("2d")!;
  CHARTS.growthInflation = new Chart(ctx, {
    type: "scatter",
    data: {
      datasets: [{
        label: "Pays",
        data: points.map((p) => ({ x: p.x, y: p.y })),
        backgroundColor: COLORS[1] + "aa",
        borderColor: COLORS[1],
        pointRadius: 4,
        pointHoverRadius: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { bottom: 16, left: 6, right: 12, top: 8 } },
      scales: {
        x: { title: { display: true, text: "Inflation (%)", color: textColor(), font: { size: 10.5, weight: "bold" }, padding: { top: 6 } }, ticks: { color: textColor(), font: { size: 10 } }, grid: { color: gridColor() } },
        y: { title: { display: true, text: "Croissance (%)", color: textColor(), font: { size: 10.5, weight: "bold" } }, ticks: { color: textColor(), font: { size: 10 } }, grid: { color: gridColor() } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c: any) => `${points[c.dataIndex].name}: ${c.parsed.x.toFixed(1)}% inflation, ${c.parsed.y.toFixed(1)}% croissance` } },
      },
      onClick: (_: any, els: any) => els[0] && openCountry(points[els[0].index].iso3),
    } as any,
  });
}

function renderCoverageBars() {
  const el = document.getElementById("coverage-bars");
  if (!el) return;
  const poles = Object.entries(DATA.indicators);
  el.innerHTML = poles
    .map(([pole, list]) => {
      let observed = 0;
      let total = 0;
      Object.values(DATA.profiles).forEach((p) => {
        list.forEach((ind) => {
          const v = p.latest?.[ind.short_name];
          if (typeof v === "number") {
            total += 1;
            if (!p.latest_is_imputed?.[ind.short_name]) observed += 1;
          }
        });
      });
      const pct = total ? Math.round((100 * observed) / total) : 0;
      const tone = pole === "Economy" ? "bg-economy" : pole === "Health" ? "bg-health" : pole === "Education" ? "bg-education" : "bg-infrastructure";
      return `<div>
        <div class="flex items-center justify-between text-[11px]"><span class="font-semibold">${pole}</span><span class="text-muted tabular-nums">${pct}% observé · ${total} valeurs</span></div>
        <div class="h-1.5 rounded-full bg-surface-2 mt-1.5 overflow-hidden"><div class="h-full ${tone}" style="width:${pct}%"></div></div>
      </div>`;
    })
    .join("");
}

function openCountry(iso3: string, preferred?: string) {
  const mapIndicator = document.querySelector<HTMLSelectElement>("#map-indicator")?.value;
  const params = new URLSearchParams({ indicator: preferred || mapIndicator || "gdp" });
  if (mapIndicator) params.set("overviewIndicator", mapIndicator);
  if (preferred) params.set("from", "map");
  window.location.href = `/country/${iso3}/?${params}`;
}

main();
