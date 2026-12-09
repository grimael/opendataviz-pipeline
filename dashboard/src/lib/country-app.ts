import Chart from "chart.js/auto";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { loadDashboardData } from "./data";
import { formatValue } from "./format";
import { COLORS, textColor, gridColor, compactNumber, radarOpts, chartAria } from "./chartTheme";
import { API_BASE_URL } from "./config";
import type { DashboardData } from "./types";
import { POLE_META } from "./types";
import { configuredSources, indicatorSource, sourceLabel } from "./catalogue";
import { canRender3D, whenIdle } from "./render-mode";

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
  "gdp_per_capita_ppp",
  "population",
  "life_expectancy",
  "electricity_access",
  "internet_users",
  "basic_water_access",
];

const LOWER_IS_BETTER = new Set([
  "inflation",
  "unemployment",
  "infant_mortality",
  "under5_mortality",
  "maternal_mortality",
  "tuberculosis_incidence",
  "hiv_prevalence",
  "undernourishment",
  "government_debt",
  "child_stunting",
  "external_debt",
  "pupil_teacher_ratio",
]);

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
  const containerEco = document.getElementById("country-scores-eco");
  const containerSoc = document.getElementById("country-scores-soc");

  const cards = API
    ? API.scores.map((score) => ({
        key: score.key,
        label: score.label,
        accent: KEY_ACCENT[score.key] || "economy",
        score: score.score,
        coverage: score.coverage,
      }))
    : computeScores().map(({ definition, score, coverage }) => ({
        key: definition.key,
        label: definition.label,
        accent: definition.accent,
        score,
        coverage,
      }));

  const renderCardHtml = (c: typeof cards[0]) => {
    const accentText = ACCENT_TEXT[c.accent] || "text-muted";
    const value = c.score === null ? "—" : `${Math.round(c.score)}`;
    const band = c.score === null ? "N/A" : scoreBand(c.score);
    const partial = c.coverage < 0.5 ? " · partiel" : "";
    return `<div class="min-w-0 rounded-xl border border-border/70 bg-canvas/40 p-2.5">
      <div class="text-[11px] font-bold uppercase tracking-[0.1em] ${accentText} truncate">${c.label}</div>
      <div class="flex items-baseline gap-1 mt-1">
        <span class="font-display text-[20px] font-extrabold num leading-none">${value}</span>
        <span class="text-[11px] text-muted">/100</span>
      </div>
      <div class="mt-1 text-[11px] text-muted truncate">Note ${band} · ${Math.round(c.coverage * 100)} % obs.${partial}</div>
    </div>`;
  };

  const ecoCards = cards.filter((c) => c.key === "economic" || c.key === "infrastructure");
  const socCards = cards.filter((c) => c.key === "social" || c.key === "education");

  if (containerEco) containerEco.innerHTML = ecoCards.map(renderCardHtml).join("");
  if (containerSoc) containerSoc.innerHTML = socCards.map(renderCardHtml).join("");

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
    `Couverture observée moyenne des composantes : ${averageCoverage} %. Les valeurs imputées restent utilisées mais signalées · calcul local, API non interrogée.`
  );
}

function renderRadar() {
  const canvasEco = document.getElementById("chart-country-radar-eco") as HTMLCanvasElement | null;
  const canvasSoc = document.getElementById("chart-country-radar-soc") as HTMLCanvasElement | null;

  const allScores = API
    ? API.scores.map((s) => ({ key: s.key, label: s.label, score: s.score }))
    : computeScores().map((s) => ({ key: s.definition.key, label: s.definition.label, score: s.score }));

  const ecoScores = allScores.filter((s) => s.key === "economic" || s.key === "infrastructure");
  const socScores = allScores.filter((s) => s.key === "social" || s.key === "education");

  if (canvasEco) {
    Chart.getChart(canvasEco)?.destroy();
    chartAria(
      canvasEco,
      `Scores macroéconomiques et infrastructure de ${profileOf(ISO3).name} : ${ecoScores.map((s) => `${s.label} ${Math.round(s.score ?? 0)} sur 100`).join(", ")}`
    );
    const ctx = canvasEco.getContext("2d")!;
    new Chart(ctx, {
      type: "radar",
      data: {
        labels: ecoScores.map((s) => s.label),
        datasets: [{
          label: "Macro & Infrastructure",
          data: ecoScores.map((s) => Math.round(s.score ?? 0)),
          borderColor: "#10b981",
          backgroundColor: "#10b98122",
          pointBackgroundColor: "#10b981",
          pointBorderColor: "#04121a",
          borderWidth: 2,
          pointRadius: 3,
        }],
      },
      options: {
        ...radarOpts(),
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 6, bottom: 6, left: 14, right: 14 } }
      },
    });
  }

  if (canvasSoc) {
    Chart.getChart(canvasSoc)?.destroy();
    chartAria(
      canvasSoc,
      `Scores humains, santé et éducation de ${profileOf(ISO3).name} : ${socScores.map((s) => `${s.label} ${Math.round(s.score ?? 0)} sur 100`).join(", ")}`
    );
    const ctx = canvasSoc.getContext("2d")!;
    new Chart(ctx, {
      type: "radar",
      data: {
        labels: socScores.map((s) => s.label),
        datasets: [{
          label: "Humain & Santé",
          data: socScores.map((s) => Math.round(s.score ?? 0)),
          borderColor: "#ec4899",
          backgroundColor: "#ec489922",
          pointBackgroundColor: "#ec4899",
          pointBorderColor: "#04121a",
          borderWidth: 2,
          pointRadius: 3,
        }],
      },
      options: {
        ...radarOpts(),
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 6, bottom: 6, left: 14, right: 14 } }
      },
    });
  }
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
        `<span class="text-[11.5px] font-semibold px-2.5 py-1 rounded-none bg-surface-2 text-muted">${text}</span>`
    )
    .join("");
}

function regionalRankFor(short: string) {
  const profile = profileOf(ISO3);
  const own = latest(ISO3, short);
  const region = profile.region;
  const isLowerBetter = LOWER_IS_BETTER.has(short);

  const peers = Object.entries(DATA.profiles)
    .filter(([, p]) => p.region === region)
    .map(([iso3]) => ({ iso3, value: latest(iso3, short) }))
    .filter((p): p is { iso3: string; value: number } => p.value !== null)
    .sort((a, b) => isLowerBetter ? a.value - b.value : b.value - a.value);

  const all = Object.entries(DATA.profiles)
    .map(([iso3]) => ({ iso3, value: latest(iso3, short) }))
    .filter((p): p is { iso3: string; value: number } => p.value !== null)
    .sort((a, b) => isLowerBetter ? a.value - b.value : b.value - a.value);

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
    select.replaceChildren(...items.map((item) => new Option(item.label_fr ?? item.name, item.short_name)));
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
    chartAria(
      canvas,
      `${item?.name ?? select.value} — ${groups.map((group) => group.name).join(" et ")}, de ${from.value} à ${to.value}`
    );
    setText("country-chart-note", rows.length
      ? [provider?.name, item?.unit, `${rows.length} valeurs`].filter(Boolean).join(" · ")
      : "Aucune valeur pour ces filtres.");
    const formatter = new Intl.NumberFormat("fr", { maximumFractionDigits: 2 });
    const labels = ["Année", "Pays", "Valeur", "Statut"];
    document.getElementById("country-series")?.replaceChildren(...rows.map((point) => {
      const row = document.createElement("tr");
      [point.year, point.name, formatter.format(point.value), point.status].forEach((value, index) => {
        const cell = document.createElement("td");
        cell.className = "border-t border-border py-2 pr-3";
        cell.dataset.label = labels[index];
        cell.textContent = String(value);
        row.append(cell);
      });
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

  const row = (name: string, value: string, mase: string, muted = false) => `<tr class="border-b border-border last:border-0">
      <td data-label="Indicateur" class="py-2 pr-2${muted ? " text-muted" : ""}">${name}</td>
      <td data-label="2029" class="py-2 pr-2 text-right tabular-nums${muted ? " text-muted" : ""}">${value}</td>
      <td data-label="MASE" class="py-2 text-right tabular-nums text-muted">${mase}</td>
    </tr>`;

  const rows: string[] = [];
  for (const short of HEADLINE_INDICATORS) {
    const meta = flat.find((i) => i.short_name === short);
    const label = meta?.name || short;
    if (API) {
      const apiProjection = API.projections.find((p) => p.indicator === short);
      rows.push(
        apiProjection
          ? row(label, formatValue(apiProjection.value, short), apiProjection.mase != null ? apiProjection.mase.toFixed(2) : "—")
          : row(label, "—", "—", true),
      );
      continue;
    }

    const points = (projections[short] || []).filter((p) => p.is_reliable === true);
    if (!points.length) {
      rows.push(row(label, "—", "—", true));
      continue;
    }
    const last = points[points.length - 1];
    rows.push(row(label, formatValue(last.value, short), last.mase != null ? last.mase.toFixed(2) : "—"));
  }
  body.innerHTML = rows.join("");
}

function renderRegional() {
  const body = document.getElementById("country-regional");
  if (!body) return;
  const flat = Object.values(DATA.indicators).flat();
  const row = (name: string, value: string, continent: string, region: string) => `<tr class="border-b border-border last:border-0">
      <td data-label="Indicateur" class="py-2 pr-3">${name}</td>
      <td data-label="Valeur" class="py-2 pr-3 text-right tabular-nums">${value}</td>
      <td data-label="Rang Afrique" class="py-2 pr-3 text-right tabular-nums">${continent}</td>
      <td data-label="Rang région" class="py-2 text-right tabular-nums">${region}</td>
    </tr>`;

  body.innerHTML = HEADLINE_INDICATORS.map((short) => {
    const meta = flat.find((i) => i.short_name === short);
    const label = meta?.name || short;
    if (API) {
      const rank = API.ranks.find((r) => r.indicator === short);
      return row(
        label,
        rank ? formatValue(rank.value, short) : "—",
        `${rank?.continent_rank ?? "—"} / 54`,
        `${rank?.region_rank ?? "—"} / ${rank?.region_size ?? "—"}`,
      );
    }
    const rank = regionalRankFor(short);
    return row(
      label,
      rank.own != null ? formatValue(rank.own, short) : "—",
      `${rank.continent} / 54`,
      `${rank.region} / ${rank.regionSize}`,
    );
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
    const meta = Object.values(DATA.indicators).flat().find((item) => item.short_name === short);
    const year = [...(p.trends?.[short] ?? [])].reverse().find((point) => point.value != null)?.year;
    const source = document.getElementById(`${id}-source`);
    if (source) {
      source.textContent = meta
        ? `${sourceLabel(indicatorSource(meta))}${year ? ` · ${year}` : ""}${imputed ? " · estimé" : " · observé"}`
        : "Provenance non renseignée";
    }
  }
}

async function renderCountryMap() {
  const container3d = document.getElementById("country-map-3d");
  const profile = DATA.profiles[ISO3];
  if (!profile) return;

  const coordsEl = document.getElementById("country-map-coords");
  if (coordsEl && profile.lat != null && profile.lng != null) {
    coordsEl.textContent = `${profile.lat.toFixed(2)}°, ${profile.lng.toFixed(2)}°`;
  }

  if (container3d) {
    if (!canRender3D()) return;
    whenIdle(async () => {
      try {
        const { mountCountry3DMap } = await import("./countryFlag3d");
        mountCountry3DMap(container3d, ISO3, profile.iso2 || "", profile);
      } catch (error) {
        console.warn("Carte 3D indisponible", error);
        container3d.innerHTML =
          '<p class="p-6 text-center text-xs text-muted">La carte 3D n\'est pas disponible sur cet appareil. Les indicateurs, scores et tableaux ci-dessous restent complets.</p>';
      }
    });
  }
}

function initApiRefresh() {
  const button = document.getElementById("country-api-refresh") as HTMLButtonElement | null;
  if (!button) return;

  button.addEventListener("click", async () => {
    const original = button.textContent;
    button.disabled = true;
    button.textContent = "Connexion…";
    try {
      const response = await fetch(`${API_BASE_URL}/v1/countries/${ISO3}/intelligence`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      API = (await response.json()) as ApiIntelligence;
      renderKpis();
      renderScores();
      renderRadar();
      renderSummary();
      renderProjections();
      renderRegional();
      button.textContent = "API connectée ✓";
    } catch {
      button.textContent = "API indisponible";
    } finally {
      window.setTimeout(() => {
        button.disabled = false;
        button.textContent = original;
      }, 2600);
    }
  });
}

async function main() {
  DATA = await loadDashboardData();
  if (!DATA.profiles[ISO3]) return;
  initChartControls();

  // The public instance is cross-origin and often asleep. We do not call it at
  // load time: that produced a console CORS error and a needless request on
  // every visit. The "Enrichir via l'API" button opts in explicitly.
  API = null;

  renderKpis();
  renderScores();
  renderRadar();
  renderSummary();
  renderProjections();
  renderRegional();
  renderCountryMap();
  initApiRefresh();
}

main();
