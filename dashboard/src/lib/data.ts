import type { DashboardData, IndicatorMeta, IndicatorsByPole } from "./types";

export interface DashboardLoadOptions {
  /** Projections are a 2 MB payload only needed on pages that display them. */
  projections?: boolean;
}

const cache = new Map<string, Promise<DashboardData>>();

const DATA_ATTEMPTS = 2;

async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < DATA_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: { Accept: "application/json", ...init.headers },
      });
      if (!response.ok) {
        throw new Error(`Impossible de charger ${url} (${response.status})`);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Impossible de charger ${url}`);
}

/**
 * Read the small quality report first so every other data file can be fetched
 * for that exact pipeline run. Without a shared version, the CDN can briefly
 * serve files from two different daily publishes (some cached before the ETL,
 * some after), which produces a dashboard whose indicator catalogue and
 * country series disagree. The version query keeps one consistent snapshot.
 */
async function fetchDatasetVersion(): Promise<string | null> {
  try {
    const quality = await fetchJson<{ last_run?: string }>(
      `/data/quality_report.json?probe=${Date.now()}`,
      { cache: "no-store" },
    );
    return quality.last_run ?? null;
  } catch {
    // The regular data files still have a chance to load; never block the
    // dashboard because the optional version probe failed.
    return null;
  }
}

function versioned(path: string, version: string | null): string {
  return version ? `${path}?v=${encodeURIComponent(version)}` : path;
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

  const promise = (async () => {
    const version = await fetchDatasetVersion();
    const [profiles, rankings, summary, quality, indicators, projections] = await Promise.all([
      fetchJson<DashboardData["profiles"]>(versioned("/data/country_profiles.json", version)),
      fetchJson<DashboardData["rankings"]>(versioned("/data/rankings.json", version)),
      fetchJson<DashboardData["summary"]>(versioned("/data/summary_stats.json", version)),
      fetchJson<DashboardData["quality"]>(versioned("/data/quality_report.json", version)),
      fetchJson<DashboardData["indicators"]>(versioned("/data/indicators.json", version)),
      withProjections
        ? fetchJson<DashboardData["projections"]>(versioned("/data/projections.json", version))
        : Promise.resolve({} as DashboardData["projections"]),
    ]);
    return { profiles, rankings, summary, quality, indicators, projections };
  })();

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
