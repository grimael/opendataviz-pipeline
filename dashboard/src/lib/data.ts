import type { DashboardData, IndicatorMeta, IndicatorsByPole } from "./types";

export interface DashboardLoadOptions {
  /** Projections are a 2 MB payload only needed on pages that display them. */
  projections?: boolean;
}

const cache = new Map<string, Promise<DashboardData>>();

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`Impossible de charger ${url} (${response.status})`);
  }
  return (await response.json()) as T;
}

/**
 * Loads the dashboard dataset once per page and shares the in-flight promise
 * between callers (header search, page app, widgets). Heavy optional payloads
 * are opt-in so a page never downloads data it does not render.
 */
export function loadDashboardData(options: DashboardLoadOptions = {}): Promise<DashboardData> {
  const withProjections = options.projections !== false;
  const key = withProjections ? "full" : "light";

  const existing = cache.get(key);
  if (existing) return existing;

  const promise = Promise.all([
    fetchJson<DashboardData["profiles"]>("/data/country_profiles.json"),
    fetchJson<DashboardData["rankings"]>("/data/rankings.json"),
    fetchJson<DashboardData["summary"]>("/data/summary_stats.json"),
    fetchJson<DashboardData["quality"]>("/data/quality_report.json"),
    fetchJson<DashboardData["indicators"]>("/data/indicators.json"),
    withProjections
      ? fetchJson<DashboardData["projections"]>("/data/projections.json")
      : Promise.resolve({} as DashboardData["projections"]),
  ]).then(([profiles, rankings, summary, quality, indicators, projections]) => ({
    profiles,
    rankings,
    summary,
    quality,
    indicators,
    projections,
  }));

  cache.set(key, promise);
  // A failed load must not poison the cache for the next attempt.
  promise.catch(() => cache.delete(key));
  return promise;
}

export function allIndicatorsFlat(byPole: IndicatorsByPole): IndicatorMeta[] {
  return Object.values(byPole).flat();
}

export function buildIndicatorLabelMap(byPole: IndicatorsByPole): Record<string, string> {
  const map: Record<string, string> = {};
  for (const i of allIndicatorsFlat(byPole)) map[i.short_name] = i.label_fr ?? i.name;
  return map;
}
