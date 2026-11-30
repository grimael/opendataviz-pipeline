import Chart from "chart.js/auto";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { loadDashboardData } from "./data";
import { formatValue } from "./format";
import { COLORS, textColor, gridColor, compactNumber, radarOpts } from "./chartTheme";
import { API_BASE_URL } from "./config";
import type { DashboardData } from "./types";
import { POLE_META } from "./types";
import { configuredSources, indicatorSource } from "./catalogue";

declare global {
  interface Window {
    __COUNTRY_ISO3__: string;
  }
}

const ISO3 = window.__COUNTRY_ISO3__;
let DATA: DashboardData;

interface ApiScoreComponent {
  indicator: string;
  label: string;
  value: number;
  year: number;
  is_imputed: boolean;
  percentile: number;
}

interface ApiScore {
  key: string;
  label: string;
  score: number | null;
  coverage: number;
  components: ApiScoreComponent[];
}

interface ApiIntelligence {
  iso3: string;
  name: string;
  region: string | null;
  income_level: string | null;
  capital_city: string | null;
  scores: ApiScore[];
  coverage: {
    indicators: number;
    observed: number;
    imputed: number;
    observed_pct: number;
  };
  headline: Record<string, { value: number; year: number; is_imputed: boolean } | null>;
  ranks: {
    indicator: string;
    value: number;
    year: number;
    is_imputed: boolean;
    continent_rank: number | null;
    region: string | null;
    region_rank: number | null;
    region_size: number;
  }[];
  projections: {
    indicator: string;
    year: number;
    value: number;
    method: string;
    mase: number | null;
  }[];
}

let API: ApiIntelligence | null = null;

type Direction = 1 | -1;

interface ScoreComponent {
  short: string;
  label: string;
  direction: Direction;
}

interface ScoreDefinition {
  key: string;
  label: string;
  accent: string;
  components: ScoreComponent[];
}

const SCORE_DEFINITIONS: ScoreDefinition[] = [
  {
    key: "economic",
    label: "Économie",
    accent: "economy",
    components: [
      { short: "gdp_per_capita_ppp", label: "PIB/habitant", direction: 1 },
      { short: "gdp_growth", label: "Croissance", direction: 1 },
      { short: "inflation", label: "Inflation", direction: -1 },
      { short: "unemployment", label: "Chômage", direction: -1 },
      { short: "government_debt", label: "Dette publique", direction: -1 },
      { short: "fdi_inflows", label: "IDE", direction: 1 },
    ],
  },
  {
    key: "social",
    label: "Santé & social",
    accent: "health",
    components: [
      { short: "life_expectancy", label: "Espérance de vie", direction: 1 },
      { short: "infant_mortality", label: "Mortalité infantile", direction: -1 },
      { short: "under5_mortality", label: "Mortalité < 5 ans", direction: -1 },
      { short: "maternal_mortality", label: "Mortalité maternelle", direction: -1 },
      { short: "health_expenditure_gdp", label: "Dépenses santé", direction: 1 },
      { short: "physicians_density", label: "Médecins", direction: 1 },
      { short: "immunization_dpt", label: "Vaccination DTP", direction: 1 },
    ],
  },
  {
    key: "education",
    label: "Éducation",
    accent: "education",
    components: [
      { short: "literacy_rate", label: "Alphabétisation", direction: 1 },
      { short: "primary_completion", label: "Fin du primaire", direction: 1 },
      { short: "secondary_enrollment", label: "Secondaire", direction: 1 },
      { short: "tertiary_enrollment", label: "Supérieur", direction: 1 },
      { short: "pupil_teacher_ratio", label: "Élèves/enseignant", direction: -1 },
      { short: "education_expenditure_gdp", label: "Dépenses éducation", direction: 1 },
    ],
  },
  {
    key: "infrastructure",
    label: "Infrastructures",
    accent: "infrastructure",
    components: [
      { short: "electricity_access", label: "Électricité", direction: 1 },
      { short: "internet_users", label: "Internet", direction: 1 },
      { short: "safe_water_access", label: "Eau potable", direction: 1 },
      { short: "basic_sanitation_access", label: "Assainissement", direction: 1 },
      { short: "mobile_subscriptions", label: "Mobile", direction: 1 },
      { short: "paved_roads", label: "Routes pavées", direction: 1 },
    ],
  },
];

const CHART_INDICATORS = [
  "gdp",
  "gdp_growth",
  "gdp_per_capita_ppp",
  "life_expectancy",
  "internet_users",
  "literacy_rate",
  "government_debt",
  "inflation",
];

const HEADLINE_INDICATORS = [
  "gdp",
  "gdp_growth",
  "life_expectancy",
  "literacy_rate",
  "internet_users",
  "government_debt",
];

const ACCENT_CLASSES: Record<string, string> = {
  economy: "bg-economy-soft text-economy",
  health: "bg-health-soft text-health",
  education: "bg-education-soft text-education",
  infrastructure: "bg-infrastructure-soft text-infrastructure",
};

const ACCENT_TEXT: Record<string, string> = {
  economy: "text-economy",
  health: "text-health",
  education: "text-education",
  infrastructure: "text-infrastructure",
};

const KEY_ACCENT: Record<string, string> = {
  economic: "economy",
  social: "health",
  education: "education",
  infrastructure: "infrastructure",
};

function setText(id: string, text: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function profileOf(iso3: string) {
  return DATA.profiles[iso3];
}

function latest(iso3: string, short: string): number | null {
  const value = profileOf(iso3)?.latest?.[short];
  return typeof value === "number" ? value : null;
}

function percentile(
  short: string,
  value: number,
  direction: Direction
): number | null {
  const values = Object.keys(DATA.profiles)
    .map((iso3) => latest(iso3, short))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  if (values.length < 5) return null;

  let below = 0;
  let equal = 0;
  for (const candidate of values) {
    if (candidate < value) below += 1;
    else if (candidate === value) equal += 1;
  }
  const pct = (100 * (below + 0.5 * equal)) / values.length;
  return direction === 1 ? pct : 100 - pct;
}

function scoreBand(score: number): string {
  if (score >= 75) return "A";
  if (score >= 50) return "B";
  if (score >= 25) return "C";
  return "D";
}

function computeScores() {
  return SCORE_DEFINITIONS.map((definition) => {
    const components = definition.components
      .map((component) => {
        const value = latest(ISO3, component.short);
        if (value === null) return null;
        const pct = percentile(component.short, value, component.direction);
        if (pct === null) return null;
        return {
          ...component,
          value,
          percentile: pct,
          imputed: Boolean(profileOf(ISO3).latest_is_imputed?.[component.short]),
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    if (components.length === 0) {
      return { definition, score: null, coverage: 0, components };
    }

    const score =
      components.reduce((sum, component) => sum + component.percentile, 0) /
      components.length;
    const observed = components.filter((component) => !component.imputed).length;
    return {
      definition,
      score,
      coverage: observed / components.length,
      components,
    };
  });
}

function renderScores() {
  const container = document.getElementById("country-scores");
  if (!container) return;

  const cards = API
    ? API.scores.map((score) => ({
        label: score.label,
        accent: KEY_ACCENT[score.key] || "economy",
        score: score.score,
        coverage: score.coverage,
      }))
    : computeScores().map(({ definition, score, coverage }) => ({
        label: definition.label,
        accent: definition.accent,
        score,
        coverage,
      }));

  container.innerHTML = cards
    .map(({ label, accent, score, coverage }) => {
      const accentText = ACCENT_TEXT[accent] || "text-muted";
      const value = score === null ? "—" : `${Math.round(score)}`;
      const band = score === null ? "N/A" : scoreBand(score);
      const partial = coverage < 0.5 ? " · partiel" : "";
      return `<div class="min-w-0 rounded-xl border border-border/70 bg-canvas/40 p-3">
        <div class="text-[9px] font-bold uppercase tracking-[0.12em] ${accentText} truncate">${label}</div>
        <div class="flex items-baseline gap-1 mt-2">
          <span class="font-display text-[26px] font-extrabold num leading-none">${value}</span>
          <span class="text-[9px] text-muted">/100</span>
        </div>
        <div class="mt-1.5 text-[9.5px] text-muted truncate">Note ${band} · ${Math.round(coverage * 100)} % obs.${partial}</div>
      </div>`;
    })
    .join("");

  if (API) {
    setText(
      "country-coverage",
      `${API.coverage.observed} / ${API.coverage.indicators} indicateurs observés (${API.coverage.observed_pct} %) · Source : API v1. Les valeurs estimées sont utilisées mais signalées.`
    );
    return;
  }

  const coverageParts = cards
    .filter((card) => card.score !== null)
    .map((card) => Math.round(card.coverage * 100));
  const averageCoverage = coverageParts.length
    ? Math.round(coverageParts.reduce((a, b) => a + b, 0) / coverageParts.length)
    : 0;
  setText(
    "country-coverage",
    `Couverture observée moyenne des composantes : ${averageCoverage} %. Les valeurs imputées restent utilisées mais signalées · calcul local (API indisponible).`
  );
}

function renderRadar() {
  const canvas = document.getElementById("chart-country-radar") as HTMLCanvasElement | null;
  if (!canvas) return;
  const scores = API
    ? API.scores.map((s) => ({ label: s.label, score: s.score }))
    : computeScores().map((s) => ({ label: s.definition.label, score: s.score }));
  const ctx = canvas.getContext("2d")!;
  new Chart(ctx, {
    type: "radar",
    data: {
      labels: scores.map((s) => s.label),
      datasets: [{
        label: "Score /100",
        data: scores.map((s) => Math.round(s.score ?? 0)),
        borderColor: COLORS[0],
        backgroundColor: COLORS[0] + "22",
        pointBackgroundColor: COLORS[0],
        pointBorderColor: "#04121a",
        borderWidth: 1.5,
        pointRadius: 2.5,
      }],
    },
    options: { ...radarOpts(), layout: { padding: { top: 4, bottom: 4, left: 18, right: 18 } } },
  });
}

function renderSummary() {
  const components: { label: string; percentile: number; scoreLabel: string }[] = API
    ? API.scores.flatMap((score) =>
        score.components.map((component) => ({
          label: component.label,
          percentile: component.percentile,
          scoreLabel: score.label,
        }))
      )
    : computeScores()
        .filter((score) => score.score !== null)
        .flatMap((score) =>
          score.components.map((component) => ({
            label: component.label,
            percentile: component.percentile,
            scoreLabel: score.definition.label,
          }))
        );
  components.sort((a, b) => b.percentile - a.percentile);

  const summary = document.getElementById("country-summary");
  if (summary) {
    if (components.length === 0) {
      summary.textContent =
        "Données insuffisantes pour produire une lecture comparative fiable.";
    } else {
      const strengths = components.slice(0, 3);
      const weaknesses = components.slice(-3).reverse();
      summary.innerHTML = `
        <strong>Points forts.</strong> ${strengths
          .map((c) => `${c.label} (${Math.round(c.percentile)}e percentile)`)
          .join(", ")}.<br/>
        <strong>Points de vigilance.</strong> ${weaknesses
          .map((c) => `${c.label} (${Math.round(c.percentile)}e percentile)`)
          .join(", ")}.<br/>
        <span class="text-muted">Lecture relative au continent, sur les dernières valeurs disponibles ; les indicateurs imputés sont pris en compte mais signalés.</span>`;
    }
  }

  const flags = document.getElementById("country-flags");
  if (!flags) return;

  let flagsText: string[];
  if (API) {
    const rank = API.ranks.find((r) => r.indicator === "gdp");
    flagsText = [
      `Rang PIB : ${rank?.continent_rank ?? "—"} / 54`,
      `Rang régional : ${rank?.region_rank ?? "—"} / ${rank?.region_size ?? "—"}`,
      `Couverture : ${API.coverage.observed_pct} %`,
    ];
  } else {
    const rank = regionalRankFor("gdp");
    const scores = computeScores();
    flagsText = [
      `Rang PIB : ${rank.continent} / 54`,
      `Rang régional : ${rank.region} / ${rank.regionSize}`,
      `Couverture : ${Math.round(
        (scores.reduce((sum, s) => sum + s.coverage, 0) / Math.max(scores.length, 1)) * 100
      )} %`,
    ];
  }

  flags.innerHTML = flagsText
    .map(
      (text) =>
        `<span class="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-surface-2 text-muted">${text}</span>`
    )
    .join("");
}

function regionalRankFor(short: string) {
  const profile = profileOf(ISO3);
  const own = latest(ISO3, short);
  const region = profile.region;
  const peers = Object.entries(DATA.profiles)
    .filter(([, p]) => p.region === region)
    .map(([iso3]) => ({ iso3, value: latest(iso3, short) }))
    .filter((p): p is { iso3: string; value: number } => p.value !== null)
    .sort((a, b) => b.value - a.value);
  const all = Object.entries(DATA.profiles)
    .map(([iso3]) => ({ iso3, value: latest(iso3, short) }))
    .filter((p): p is { iso3: string; value: number } => p.value !== null)
    .sort((a, b) => b.value - a.value);

  const regionIndex = peers.findIndex((p) => p.iso3 === ISO3);
  const allIndex = all.findIndex((p) => p.iso3 === ISO3);
  return {
    own,
    region: regionIndex >= 0 ? regionIndex + 1 : "—",
    regionSize: peers.length,
    continent: allIndex >= 0 ? allIndex + 1 : "—",
  };
}

function initChartControls() {
  const select = document.querySelector<HTMLSelectElement>("#country-indicator")!;
  const pole = document.querySelector<HTMLSelectElement>("#country-pole")!;
  const from = document.querySelector<HTMLSelectElement>("#country-year-from")!;
  const to = document.querySelector<HTMLSelectElement>("#country-year-to")!;
  const compare = document.querySelector<HTMLSelectElement>("#country-compare")!;
  const estimates = document.querySelector<HTMLInputElement>("#country-estimates")!;
  const forecasts = document.querySelector<HTMLInputElement>("#country-forecasts")!;
  const back = document.querySelector<HTMLAnchorElement>("#country-back")!;
  const query = new URLSearchParams(location.search);
  const overviewIndicator = query.get("overviewIndicator");
  if (overviewIndicator || query.get("from") === "map") {
    const params = overviewIndicator ? `?${new URLSearchParams({ indicator: overviewIndicator })}` : "";
    back.href = `/${params}${query.get("from") === "map" ? "#map" : ""}`;
  }
  const available = Object.entries(DATA.indicators).flatMap(([category, items]) =>
    items.filter((item) => profileOf(ISO3).trends[item.short_name]?.some((point) => point.value != null))
      .map((item) => ({ ...item, category })),
  );
  const preferred = available.find((item) => [item.short_name, item.code].includes(query.get("indicator") ?? ""));
  pole.replaceChildren(new Option("Tous les pôles", ""), ...[...new Set(available.map((item) => item.category))]
    .map((category) => new Option(POLE_META[category as keyof typeof POLE_META]?.label ?? category, category)));

  function updateIndicators(initial?: string) {
    const items = available.filter((item) => !pole.value || item.category === pole.value);
    const prior = initial ?? select.value;
    select.replaceChildren(...items.map((item) => new Option(item.name, item.short_name)));
    select.value = items.find((item) => item.short_name === prior)?.short_name
      ?? CHART_INDICATORS.find((short) => items.some((item) => item.short_name === short))
      ?? items[0]?.short_name ?? "";
    select.disabled = !items.length;
    updateComparisons();
  }

  function updateComparisons() {
    const prior = compare.value;
    const peers = Object.values(DATA.profiles).filter((profile) =>
      profile.iso3 !== ISO3 && profile.trends[select.value]?.some((point) => point.value != null),
    ).sort((a, b) => a.name.localeCompare(b.name, "fr"));
    compare.replaceChildren(new Option("Aucune comparaison", ""), ...peers.map((peer) => new Option(peer.name, peer.iso3)));
    if (peers.some((peer) => peer.iso3 === prior)) compare.value = prior;
    updateYears();
  }

  function seriesFor(iso3: string) {
    const short = select.value;
    const item = available.find((entry) => entry.short_name === short);
    const source = item && indicatorSource(item);
    const history = (profileOf(iso3).trends[short] ?? []).flatMap((point) => {
      if (point.value == null) return [];
      const status = point.is_imputed ? (source === "imf" ? "Projection FMI" : "Imputée") : "Observée";
      if (status === "Imputée" && !estimates.checked) return [];
      if (status === "Projection FMI" && !forecasts.checked) return [];
      return [{ year: point.year, value: point.value, status }];
    });
    const knownYears = new Set(history.map((point) => point.year));
    const model = forecasts.checked
      ? (DATA.projections[iso3]?.[short] ?? []).filter((point) => point.is_reliable && !knownYears.has(point.year))
          .map((point) => ({ year: point.year, value: point.value, status: "Projection ODIP" }))
      : [];
    return [...history, ...model].sort((a, b) => a.year - b.year);
  }

  function updateYears() {
    const years = [...new Set([ISO3, compare.value].filter(Boolean)
      .flatMap((iso3) => seriesFor(iso3).map((point) => point.year)))].sort((a, b) => a - b);
    const previous = [from.value, to.value];
    [from, to].forEach((control, index) => {
      control.replaceChildren(...years.map((year) => new Option(String(year), String(year))));
      control.disabled = !years.length;
      control.value = years.includes(Number(previous[index]))
        ? previous[index] : String(index === 0 ? years[0] ?? "" : years.at(-1) ?? "");
    });
    if (Number(from.value) > Number(to.value)) from.selectedIndex = 0;
    render();
  }

  const canvas = document.querySelector<HTMLCanvasElement>("#chart-country")!;
  let chart: Chart<"line", { x: number; y: number }[]> | undefined;
  function render() {
    const item = available.find((entry) => entry.short_name === select.value);
    const key = item && indicatorSource(item);
    const provider = configuredSources.find((source) => source.key === key);
    const groups = [ISO3, compare.value].filter(Boolean).map((iso3, index) => ({
      name: profileOf(iso3).name,
      color: COLORS[index],
      points: seriesFor(iso3).filter((point) => point.year >= Number(from.value) && point.year <= Number(to.value)),
    }));
    const rows = groups.flatMap((group) => group.points.map((point) => ({ ...point, name: group.name })))
      .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));
    setText("country-chart-note", rows.length
      ? [provider?.name, item?.unit, `${rows.length} valeurs`].filter(Boolean).join(" · ")
      : "Aucune valeur pour ces filtres.");
    const formatter = new Intl.NumberFormat("fr", { maximumFractionDigits: 2 });
    document.getElementById("country-series")?.replaceChildren(...rows.map((point) => {
      const row = document.createElement("tr");
      for (const value of [point.year, point.name, formatter.format(point.value), point.status]) {
        const cell = document.createElement("td");
        cell.className = "border-t border-border py-2 pr-3";
        cell.textContent = String(value);
        row.append(cell);
      }
      return row;
    }));
    const datasets = groups.flatMap((group) => {
      const history = group.points.filter((point) => !point.status.startsWith("Projection"));
      const projected = group.points.filter((point) => point.status.startsWith("Projection"));
      return [
        { label: group.name, points: history, dashed: false },
        { label: `${group.name} · projections`, points: projected, dashed: true },
      ].filter((series) => series.points.length).map((series) => ({
        label: series.label,
        data: series.points.map((point) => ({ x: point.year, y: point.value })),
        borderColor: group.color,
        pointBackgroundColor: series.points.map((point) => point.status === "Imputée" ? group.color + "55" : group.color),
        borderDash: series.dashed ? [6, 4] : [],
        pointRadius: 3,
        tension: 0.2,
      }));
    });
    if (chart) {
      chart.data.datasets = datasets;
      chart.update();
      return;
    }
    chart = new Chart(canvas, {
      type: "line",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 240 },
        scales: {
          x: { type: "linear", ticks: { precision: 0, callback: (year) => String(year), color: textColor() }, grid: { color: gridColor() } },
          y: { ticks: { callback: (value) => compactNumber(Number(value)), color: textColor() }, grid: { color: gridColor() } },
        },
      },
    });
  }

  pole.addEventListener("change", () => updateIndicators());
  select.addEventListener("change", () => {
    from.value = "";
    to.value = "";
    updateComparisons();
  });
  compare.addEventListener("change", updateYears);
  estimates.addEventListener("change", updateYears);
  forecasts.addEventListener("change", updateYears);
  from.addEventListener("change", () => {
    if (Number(from.value) > Number(to.value)) to.value = from.value;
    render();
  });
  to.addEventListener("change", () => {
    if (Number(to.value) < Number(from.value)) from.value = to.value;
    render();
  });
  updateIndicators(preferred?.short_name);
}

function renderProjections() {
  const body = document.getElementById("country-projections");
  if (!body) return;
  const flat = Object.values(DATA.indicators).flat();
  const projections = DATA.projections[ISO3] || {};

  const rows: string[] = [];
  for (const short of HEADLINE_INDICATORS) {
    const meta = flat.find((i) => i.short_name === short);
    if (API) {
      const apiProjection = API.projections.find((p) => p.indicator === short);
      if (!apiProjection) {
        rows.push(`<tr class="border-b border-border last:border-0">
          <td class="py-2 pr-2 text-muted">${meta?.name || short}</td>
          <td class="py-2 pr-2 text-right text-muted">—</td>
          <td class="py-2 text-right text-muted">—</td>
        </tr>`);
        continue;
      }
      rows.push(`<tr class="border-b border-border last:border-0">
        <td class="py-2 pr-2">${meta?.name || short}</td>
        <td class="py-2 pr-2 text-right tabular-nums">${formatValue(apiProjection.value, short)}</td>
        <td class="py-2 text-right tabular-nums text-muted">${apiProjection.mase != null ? apiProjection.mase.toFixed(2) : "—"}</td>
      </tr>`);
      continue;
    }

    const points = (projections[short] || []).filter(
      (p) => p.is_reliable === true
    );
    if (!points.length) {
      rows.push(`<tr class="border-b border-border last:border-0">
        <td class="py-2 pr-2 text-muted">${meta?.name || short}</td>
        <td class="py-2 pr-2 text-right text-muted">—</td>
        <td class="py-2 text-right text-muted">—</td>
      </tr>`);
      continue;
    }
    const last = points[points.length - 1];
    rows.push(`<tr class="border-b border-border last:border-0">
      <td class="py-2 pr-2">${meta?.name || short}</td>
      <td class="py-2 pr-2 text-right tabular-nums">${formatValue(last.value, short)}</td>
      <td class="py-2 text-right tabular-nums text-muted">${last.mase != null ? last.mase.toFixed(2) : "—"}</td>
    </tr>`);
  }
  body.innerHTML = rows.join("");
}

function renderRegional() {
  const body = document.getElementById("country-regional");
  if (!body) return;
  const flat = Object.values(DATA.indicators).flat();
  body.innerHTML = HEADLINE_INDICATORS.map((short) => {
    const meta = flat.find((i) => i.short_name === short);
    if (API) {
      const rank = API.ranks.find((r) => r.indicator === short);
      return `<tr class="border-b border-border last:border-0">
        <td class="py-2 pr-3">${meta?.name || short}</td>
        <td class="py-2 pr-3 text-right tabular-nums">${rank ? formatValue(rank.value, short) : "—"}</td>
        <td class="py-2 pr-3 text-right tabular-nums">${rank?.continent_rank ?? "—"} / 54</td>
        <td class="py-2 text-right tabular-nums">${rank?.region_rank ?? "—"} / ${rank?.region_size ?? "—"}</td>
      </tr>`;
    }
    const rank = regionalRankFor(short);
    const value = rank.own;
    return `<tr class="border-b border-border last:border-0">
      <td class="py-2 pr-3">${meta?.name || short}</td>
      <td class="py-2 pr-3 text-right tabular-nums">${value != null ? formatValue(value, short) : "—"}</td>
      <td class="py-2 pr-3 text-right tabular-nums">${rank.continent} / 54</td>
      <td class="py-2 text-right tabular-nums">${rank.region} / ${rank.regionSize}</td>
    </tr>`;
  }).join("");
}

function renderKpis() {
  const p = profileOf(ISO3);
  const pairs: [string, string][] = [
    ["country-kpi-gdp", "gdp"],
    ["country-kpi-growth", "gdp_growth"],
    ["country-kpi-life", "life_expectancy"],
    ["country-kpi-internet", "internet_users"],
    ["country-kpi-literacy", "literacy_rate"],
    ["country-kpi-debt", "government_debt"],
  ];
  for (const [id, short] of pairs) {
    const apiPoint = API?.headline?.[short];
    const value = apiPoint ? apiPoint.value : p.latest?.[short];
    const imputed = apiPoint ? apiPoint.is_imputed : p.latest_is_imputed?.[short];
    setText(
      id,
      value != null
        ? `${formatValue(value, short)}${imputed ? " (est.)" : ""}`
        : "N/A"
    );
  }
}

async function renderCountryMap() {
  const container = document.getElementById("country-map");
  if (!container) return;

  const profile = DATA.profiles[ISO3];
  if (!profile) return;

  const coordsEl = document.getElementById("country-map-coords");
  if (coordsEl && profile.lat != null && profile.lng != null) {
    coordsEl.textContent = `${profile.lat.toFixed(2)}°, ${profile.lng.toFixed(2)}°`;
  }

  // Load geojson data for the continent
  let geo: any = null;
  try {
    const res = await fetch("/data/africa.geojson");
    if (res.ok) geo = await res.json();
  } catch (e) {
    console.warn("Unable to fetch africa.geojson", e);
  }

  // Exact same interactive map behavior as Overview map (clean, no external tiles, isolated country)
  const map = L.map(container, {
    scrollWheelZoom: false,
    zoomControl: false,
    dragging: false,
    touchZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    zoomSnap: 0,
    zoomAnimation: false,
    trackResize: false,
  });

  map.attributionControl.setPrefix(false).addAttribution("Natural Earth · " + profile.name);

  let targetFeature: any = null;

  if (geo && Array.isArray(geo.features)) {
    targetFeature = geo.features.find(
      (f: any) => f.properties?.["ISO3166-1-Alpha-3"] === ISO3
    );

    // Display ONLY the selected country, exactly without any neighbors around
    if (targetFeature) {
      const countryLayer = L.geoJSON(targetFeature, {
        style: {
          className: "africa-country",
          fillColor: "#0284c7",
          fillOpacity: 0.9,
          color: "#0369a1",
          weight: 2,
        },
      }).addTo(map);

      countryLayer.bindTooltip(
        `<strong>${profile.name}</strong><br/>Capitale : ${profile.capital_city || "—"}<br/>Région : ${profile.region || "—"}`,
        { sticky: true }
      );

      const bounds = countryLayer.getBounds();
      if (bounds.isValid()) {
        const fit = () => map.invalidateSize({ pan: false }).fitBounds(bounds, { animate: false, padding: [24, 24] });
        new ResizeObserver(fit).observe(map.getContainer());
        fit();
      }
    }
  }

  // If no polygon feature was found (e.g. small island states)
  if (!targetFeature && profile.lat != null && profile.lng != null) {
    const marker = L.circleMarker([profile.lat, profile.lng], {
      radius: 14,
      fillColor: "#0284c7",
      color: "#0369a1",
      weight: 3,
      fillOpacity: 0.9,
    }).addTo(map);

    marker.bindTooltip(
      `<strong>${profile.name}</strong><br/>Capitale : ${profile.capital_city || "—"}<br/>Région : ${profile.region || "—"}`,
      { sticky: true }
    );
    map.setView([profile.lat, profile.lng], 7);
  }

  setTimeout(() => {
    map.invalidateSize();
  }, 100);
}

async function main() {
  DATA = await loadDashboardData();
  if (!DATA.profiles[ISO3]) return;
  initChartControls();

  try {
    const response = await fetch(`${API_BASE_URL}/v1/countries/${ISO3}/intelligence`);
    if (response.ok) {
      API = (await response.json()) as ApiIntelligence;
    }
  } catch {
    API = null;
  }

  renderKpis();
  renderScores();
  renderRadar();
  renderSummary();
  renderProjections();
  renderRegional();
  renderCountryMap();
}

main();
