import type { DashboardData, IndicatorMeta, IndicatorsByPole } from "./types";

export interface DashboardLoadOptions {
  /** Projections are a 2 MB payload only needed on pages that display them. */
  projections?: boolean;
}

const cache = new Map<string, Promise<DashboardData>>();

const DATA_ATTEMPTS = 2;
const SNAPSHOT_ATTEMPTS = 2;

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
};

let loadedVersion: string | null = null;

async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < DATA_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        cache: "no-store",
        ...init,
        headers: {
          Accept: "application/json",
          ...NO_CACHE_HEADERS,
          ...init.headers,
        },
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
 * for that exact pipeline run. `cache: "no-store"` plus explicit no-cache
 * request headers force the Render/CDN edge to revalidate with the origin:
 * query strings alone are ignored by that cache, and after a publish it would
 * otherwise keep serving the previous daily snapshot for up to five minutes.
 */
async function fetchDatasetVersion(): Promise<string | null> {
  try {
    const quality = await fetchJson<{ last_run?: string }>(
      `/data/quality_report.json?probe=${Date.now()}-${Math.random().toString(36).slice(2)}`,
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

async function loadSnapshot(withProjections: boolean): Promise<DashboardData> {
  let lastError: unknown;
  for (let attempt = 0; attempt < SNAPSHOT_ATTEMPTS; attempt += 1) {
    const version = await fetchDatasetVersion();
    try {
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

      // A publish may land while the parallel requests are in flight. Check
      // the version again and retry once rather than mixing two data runs.
      const after = await fetchDatasetVersion();
      if (version && after && after !== version && attempt < SNAPSHOT_ATTEMPTS - 1) {
        continue;
      }
      loadedVersion = after ?? version;
      return { profiles, rankings, summary, quality, indicators, projections };
    } catch (error) {
      lastError = error;
      if (attempt < SNAPSHOT_ATTEMPTS - 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Impossible de charger les données du dashboard");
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

  const promise = loadSnapshot(withProjections);
  cache.set(key, promise);
  // A failed load must not poison the cache for the next attempt.
  promise.catch(() => cache.delete(key));
  return promise;
}

/** Force a fresh network snapshot (used when a new data version is detected). */
export function reloadDashboardData(options: DashboardLoadOptions = {}): Promise<DashboardData> {
  cache.clear();
  return loadDashboardData(options);
}

/**
 * Poll the small quality report for a new pipeline run and call `onChange`
 * once when the published data changes. Also checks when the tab regains
 * focus, so an open dashboard updates itself without a manual refresh.
 */
export function watchDashboardData(onChange: (version: string) => void, intervalMs = 60_000): () => void {
  let stopped = false;
  let checking = false;
  let timer: number | undefined;

  async function check(): Promise<void> {
    if (stopped || checking) return;
    if (document.visibilityState === "hidden") return;
    const baseline = loadedVersion;
    if (!baseline) return;
    checking = true;
    try {
      const next = await fetchDatasetVersion();
      if (!stopped && next && next !== baseline) {
        stop();
        onChange(next);
      }
    } finally {
      checking = false;
    }
  }

  function stop(): void {
    stopped = true;
    if (timer !== undefined) window.clearInterval(timer);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  }

  timer = window.setInterval(check, intervalMs);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return stop;
}

export function allIndicatorsFlat(byPole: IndicatorsByPole): IndicatorMeta[] {
  return Object.values(byPole).flat();
}

export function buildIndicatorLabelMap(byPole: IndicatorsByPole): Record<string, string> {
  const map: Record<string, string> = {};
  for (const i of allIndicatorsFlat(byPole)) map[i.short_name] = i.label_fr ?? i.name;
  return map;
}
