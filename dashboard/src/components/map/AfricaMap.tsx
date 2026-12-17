import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { AnimatePresence, motion } from "motion/react";
import { cn, formatMetric } from "../../lib/utils";
import { Badge } from "../ui/badge";
import type { MapCountry, MapMetric, MapPayload } from "../../lib/map-types";
import "./africa-map.css";

type Mode = "choropleth" | "bubbles" | "flows";
type FlowFamilyKey = keyof MapPayload["flow_families"];

const MAP_W = 760;
const MAP_H = 720;

const SCALE = ["#e8f0fe", "#cdd9f8", "#a8bdf0", "#7d9fe8", "#4f75d8", "#1d4ed8"];
const DIVERGING = ["#9a3412", "#c2673d", "#f3d5b5", "#eef2f7", "#b7d0f7", "#5b8ae6", "#1d4ed8"];
const FLOW_COLORS: Record<string, string> = {
  trade: "#1d4ed8",
  finance: "#b45309",
  energy: "#9a3412",
};

interface Props {
  initialMetric?: string;
}

interface HoverState {
  iso: string;
  x: number;
  y: number;
}

function quantileThresholds(values: number[], bins: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return Array.from({ length: bins - 1 }, (_, i) => {
    const p = (i + 1) / bins;
    const index = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
    return sorted[index];
  });
}

function makeColorScale(values: number[]) {
  if (!values.length) return () => "#e5ecf6";
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min < 0 && max > 0) {
    const bound = Math.max(Math.abs(min), Math.abs(max));
    return (value: number) => {
      const t = Math.min(1, Math.max(0, (value + bound) / (bound * 2)));
      const index = Math.min(DIVERGING.length - 1, Math.floor(t * DIVERGING.length));
      return DIVERGING[index];
    };
  }
  const thresholds = quantileThresholds(values, SCALE.length);
  return (value: number) => {
    const index = thresholds.findIndex((threshold) => value <= threshold);
    return SCALE[index === -1 ? SCALE.length - 1 : index];
  };
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function countryFeatureId(feature: Feature<Geometry>) {
  return String(feature.properties?.["ISO3166-1-Alpha-3"] ?? "");
}

export default function AfricaMap({ initialMetric = "gdp" }: Props) {
  const [payload, setPayload] = useState<MapPayload | null>(null);
  const [geojson, setGeojson] = useState<FeatureCollection<Geometry> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metricKey, setMetricKey] = useState(initialMetric);
  const [mode, setMode] = useState<Mode>("choropleth");
  const [region, setRegion] = useState("all");
  const [flowFamily, setFlowFamily] = useState<FlowFamilyKey>("trade");
  const [hover, setHover] = useState<HoverState | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [year, setYear] = useState<number | "latest">("latest");

  const wrapperRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/data/map-data.json", { signal: controller.signal }).then((r) => {
        if (!r.ok) throw new Error(`map-data ${r.status}`);
        return r.json() as Promise<MapPayload>;
      }),
      fetch("/data/africa.geojson", { signal: controller.signal }).then((r) => {
        if (!r.ok) throw new Error(`geojson ${r.status}`);
        return r.json() as Promise<FeatureCollection<Geometry>>;
      }),
    ])
      .then(([data, geo]) => {
        setPayload(data);
        setGeojson(geo);
        const requested = new URLSearchParams(window.location.search).get("indicator");
        if (requested && data.metrics.some((metric) => metric.key === requested)) {
          setMetricKey(requested);
        }
        const requestedCountry = new URLSearchParams(window.location.search).get("country");
        if (requestedCountry && data.countries.some((country) => country.iso3 === requestedCountry)) {
          // Plus de fiche rapide intermédiaire : on ouvre directement la fiche complète.
          const indicator = requested && data.metrics.some((item) => item.key === requested) ? requested : "gdp";
          window.location.replace(`/country/${requestedCountry}/?indicator=${indicator}`);
        }
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name !== "AbortError") {
          setError("La carte n’a pas pu être chargée. La recherche par pays reste disponible.");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

  const metrics = payload?.metrics ?? [];
  const metric: MapMetric | undefined = useMemo(
    () => metrics.find((item) => item.key === metricKey) ?? metrics[0],
    [metrics, metricKey],
  );

  const countryByIso = useMemo(() => {
    const map = new Map<string, MapCountry>();
    for (const country of payload?.countries ?? []) map.set(country.iso3, country);
    return map;
  }, [payload]);

  const projection = useMemo(() => {
    if (!geojson) return null;
    return geoMercator().fitExtent(
      [
        [12, 12],
        [MAP_W - 12, MAP_H - 12],
      ],
      geojson,
    );
  }, [geojson]);

  const pathFor = useMemo(() => (projection ? geoPath(projection) : null), [projection]);

  const geojsonPath = useMemo(() => {
    if (!geojson || !pathFor) return "";
    return pathFor(geojson) ?? "";
  }, [geojson, pathFor]);

  /** Only default indicators embed a historical series; others fall back to their latest value. */
  const yearOptions = useMemo(() => {
    if (!metric || !payload) return [] as number[];
    const coverage = new Map<number, number>();
    for (const country of payload.countries) {
      for (const [pointYear] of country.series?.[metric.key] ?? []) {
        coverage.set(pointYear, (coverage.get(pointYear) ?? 0) + 1);
      }
    }
    const minimum = Math.max(12, Math.round(payload.countries.length * 0.2));
    return [...coverage.entries()]
      .filter(([, count]) => count >= minimum)
      .map(([pointYear]) => pointYear)
      .sort((a, b) => b - a);
  }, [metric, payload]);

  const activeYear = year === "latest" || !yearOptions.includes(year) ? "latest" : year;

  const valueAt = useCallback(
    (country: MapCountry): number | undefined => {
      if (!metric) return undefined;
      if (activeYear === "latest") return country.values[metric.key];
      const point = (country.series?.[metric.key] ?? []).find(([pointYear]) => pointYear === activeYear);
      return point?.[1];
    },
    [metric, activeYear],
  );

  const viewValues = useMemo(() => {
    if (!payload) return [] as number[];
    return payload.countries
      .map((country) => valueAt(country))
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  }, [payload, valueAt]);

  const isImputed = useCallback(
    (country: MapCountry) => Boolean(metric && activeYear === "latest" && country.imputed?.[metric.key]),
    [metric, activeYear],
  );

  const imputedCount = useMemo(() => {
    if (!payload) return 0;
    return payload.countries.filter((country) => isImputed(country) && valueAt(country) != null).length;
  }, [payload, isImputed, valueAt]);

  const colorFor = useMemo(() => makeColorScale(viewValues), [viewValues]);
  const medianValue = useMemo(() => median(viewValues), [viewValues]);

  const hovered = hover ? countryByIso.get(hover.iso) ?? null : null;

  const regions = useMemo(() => {
    const unique = new Map<string, string>();
    for (const country of payload?.countries ?? []) {
      unique.set(country.region, country.region_fr);
    }
    return [...unique.entries()];
  }, [payload]);

  const ranking = useMemo(() => {
    if (!metric) return [];
    return (payload?.countries ?? [])
      .filter((country) => region === "all" || country.region === region)
      .map((country) => ({ country, value: valueAt(country) }))
      .filter((row): row is { country: MapCountry; value: number } => typeof row.value === "number")
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [payload, metric, region, valueAt]);

  const filteredMetrics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return metrics;
    return metrics.filter((item) =>
      `${item.name} ${item.full_name} ${item.key} ${item.pole_label}`.toLowerCase().includes(q),
    );
  }, [metrics, query]);

  const grouped = useMemo(() => {
    const groups = new Map<string, MapMetric[]>();
    for (const item of filteredMetrics) {
      const list = groups.get(item.pole_label) ?? [];
      list.push(item);
      groups.set(item.pole_label, list);
    }
    return [...groups.entries()];
  }, [filteredMetrics]);

  const flowMetric = useMemo(() => {
    if (!payload || !metric) return metric;
    const family = payload.flow_families[flowFamily];
    const preferred = family?.metrics.map((key) => metrics.find((item) => item.key === key)).find(Boolean);
    return preferred ?? metric;
  }, [payload, metric, metrics, flowFamily]);

  const changeMode = useCallback(
    (next: Mode) => {
      setMode(next);
      if (next === "flows" && payload) {
        const family = payload.flow_families[flowFamily];
        if (family && !family.metrics.includes(metricKey)) {
          const first = family.metrics.find((key) => metrics.some((item) => item.key === key));
          if (first) setMetricKey(first);
        }
      }
    },
    [payload, flowFamily, metricKey, metrics],
  );

  const changeFamily = useCallback(
    (key: FlowFamilyKey) => {
      setFlowFamily(key);
      const first = payload?.flow_families[key]?.metrics.find((metricName) =>
        metrics.some((item) => item.key === metricName),
      );
      if (first) setMetricKey(first);
    },
    [payload, metrics],
  );

  const flows = useMemo(() => {
    if (!projection || !payload || !flowMetric) return [];
    const raw = payload.countries
      .map((country) => {
        const value = valueAt(country);
        if (typeof value !== "number" || value <= 0) return null;
        const hub = payload.hubs[country.region];
        if (!hub) return null;
        const from = projection([country.lng, country.lat]);
        const to = projection([hub.lng, hub.lat]);
        if (!from || !to) return null;
        return { country, value, from, to };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const max = Math.max(...raw.map((item) => item.value), 1);
    const min = Math.min(...raw.map((item) => item.value));
    return raw
      .map((item) => {
        const [x1, y1] = item.from;
        const [x2, y2] = item.to;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const distance = Math.hypot(dx, dy) || 1;
        const bend = Math.min(90, distance * 0.28);
        const cx = (x1 + x2) / 2 + (-dy / distance) * bend;
        const cy = (y1 + y2) / 2 + (dx / distance) * bend;
        const t = max === min ? 0.6 : (Math.log10(item.value + 1) - Math.log10(min + 1)) /
          (Math.log10(max + 1) - Math.log10(min + 1) || 1);
        return {
          iso: item.country.iso3,
          region: item.country.region,
          d: `M${x1.toFixed(1)},${y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`,
          width: 0.7 + Math.max(0, t) * 4.2,
          value: item.value,
        };
      })
      .sort((a, b) => a.width - b.width);
  }, [projection, payload, flowMetric, valueAt]);

  // Un clic sur un pays (carte, île, bulle ou palmarès) ouvre directement la
  // fiche pays complète, sans fiche rapide intermédiaire.
  const openCountry = useCallback(
    (
      iso: string,
      event?: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number },
    ) => {
      const href = `/country/${iso}/?indicator=${metric?.key ?? "gdp"}`;
      if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button === 1)) {
        window.open(href, "_blank", "noopener");
        return;
      }
      window.location.assign(href);
    },
    [metric],
  );

  const toggleFullscreen = useCallback(async () => {
    const node = wrapperRef.current;
    if (!node) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await node.requestFullscreen();
    } catch {
      setFullscreen(Boolean(document.fullscreenElement));
    }
  }, []);

  const downloadCsv = useCallback(() => {
    if (!payload || !metric) return;
    const rows = [["iso3", "pays", "region", "annee", "valeur", "unite", "statut"]];
    for (const country of payload.countries) {
      const value = valueAt(country);
      if (typeof value !== "number") continue;
      const pointYear = activeYear === "latest" ? country.years[metric.key] : activeYear;
      rows.push([
        country.iso3,
        country.name,
        country.region_fr,
        String(pointYear ?? ""),
        String(value),
        metric.unit,
        isImputed(country) ? "estimé" : "observé",
      ]);
    }
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `opendataviz-${metric.key}${activeYear === "latest" ? "" : `-${activeYear}`}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [payload, metric, valueAt, activeYear, isImputed]);

  const valueOf = (country: MapCountry) => valueAt(country);
  const formatValue = (value: number | undefined) =>
    typeof value === "number" && metric ? formatMetric(value, metric.format, "") : "—";
  const formatValueWithUnit = (value: number | undefined) =>
    typeof value === "number" && metric ? formatMetric(value, metric.format, metric.unit) : "—";

  const geoIsoSet = useMemo(
    () => new Set((geojson?.features ?? []).map((feature) => countryFeatureId(feature))),
    [geojson],
  );
  const islands = useMemo(
    () => (payload?.countries ?? []).filter((country) => !geoIsoSet.has(country.iso3)),
    [payload, geoIsoSet],
  );

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted" role="alert">
        {error}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={cn(
        "africa-map-card relative overflow-hidden rounded-2xl border border-border bg-surface",
        fullscreen && "africa-map-card--fullscreen",
      )}
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              <h2 className="font-display text-[14px] font-semibold tracking-tight">Cartographie de l’Afrique</h2>
              <Badge variant="brand">54 pays</Badge>
            </div>
            <p className="mt-1 text-[11.5px] text-muted">
              {payload
                ? `${payload.stats.metrics} indicateurs · ${payload.stats.sources} sources · mise à jour ${payload.generated_at}`
                : "Chargement de la couche cartographique…"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="africa-map-segmented" role="group" aria-label="Mode de visualisation">
              {([
                ["choropleth", "Choroplèthe"],
                ["bubbles", "Bulles"],
                ["flows", "Flux"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => changeMode(value)}
                  className={cn("africa-map-segment", mode === value && "is-active")}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="africa-map-icon-btn" onClick={downloadCsv} aria-label="Télécharger les données de l’indicateur en CSV" title="Export CSV">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" /></svg>
            </button>
            <button type="button" className="africa-map-icon-btn" onClick={toggleFullscreen} aria-label={fullscreen ? "Quitter le plein écran" : "Afficher la carte en plein écran"} aria-pressed={fullscreen} title="Plein écran">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </button>
          </div>
        </div>

        {/* Metric picker + region filter */}
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div ref={pickerRef} className="relative min-w-0 md:w-[330px]">
            <button
              type="button"
              className="africa-map-metric"
              aria-haspopup="listbox"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((open) => !open)}
            >
              <span className="flex min-w-0 flex-col items-start">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Indicateur</span>
                <span className="truncate text-[12.5px] font-semibold text-ink">
                  {metric?.name ?? "Choisir un indicateur"}
                </span>
              </span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>

            <AnimatePresence>
              {pickerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.985 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="africa-map-picker"
                  role="dialog"
                  aria-label="Choisir un indicateur cartographié"
                >
                  <div className="africa-map-picker-search">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                    <input
                      ref={searchRef}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Rechercher un indicateur…"
                      aria-label="Rechercher un indicateur"
                      className="bg-transparent text-[12px] outline-none placeholder:text-muted/70"
                    />
                    <kbd className="africa-map-kbd">Échap</kbd>
                  </div>
                  <div className="max-h-[290px] overflow-y-auto p-1.5" role="listbox" aria-label="Indicateurs disponibles">
                    {grouped.length === 0 && (
                      <p className="px-2.5 py-4 text-center text-[12px] text-muted">Aucun indicateur ne correspond.</p>
                    )}
                    {grouped.map(([pole, list]) => (
                      <div key={pole} className="mb-1">
                        <div className="px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">{pole}</div>
                        {list.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            role="option"
                            aria-selected={item.key === metric?.key}
                            className={cn("africa-map-option", item.key === metric?.key && "is-active")}
                            onClick={() => {
                              setMetricKey(item.key);
                              setPickerOpen(false);
                              setQuery("");
                            }}
                          >
                            <span className="flex min-w-0 flex-col items-start">
                              <span className="truncate text-[12px] font-semibold text-ink">{item.name}</span>
                              <span className="truncate text-[11px] text-muted">{item.full_name}</span>
                            </span>
                            <span className="ml-2 shrink-0 rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted">
                              {payload?.sources[item.source]?.short ?? item.source}
                            </span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="africa-map-year">
            <label htmlFor="africa-map-year">Année</label>
            <select
              id="africa-map-year"
              value={activeYear === "latest" ? "latest" : String(activeYear)}
              onChange={(event) => setYear(event.target.value === "latest" ? "latest" : Number(event.target.value))}
              disabled={yearOptions.length === 0}
              title={yearOptions.length === 0 ? "Série historique non disponible pour cet indicateur" : undefined}
            >
              <option value="latest">Dernière</option>
              {yearOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </div>

          <div className="africa-map-regions flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible" role="group" aria-label="Filtrer par région">
            <button type="button" aria-pressed={region === "all"} onClick={() => setRegion("all")} className={cn("africa-map-chip shrink-0", region === "all" && "is-active")}>
              Toutes
            </button>
            {regions.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={region === key} onClick={() => setRegion(key)} className={cn("africa-map-chip shrink-0", region === key && "is-active")}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {mode === "flows" && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/60 p-1.5" role="group" aria-label="Famille de flux">
            {payload && Object.entries(payload.flow_families).map(([key, family]) => (
              <button
                key={key}
                type="button"
                aria-pressed={flowFamily === key}
                onClick={() => changeFamily(key as FlowFamilyKey)}
                className={cn("africa-map-chip", flowFamily === key && "is-active")}
              >
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: FLOW_COLORS[key] }} aria-hidden="true" />
                {family.label}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-muted">
              Agrégats régionaux dérivés · pas de volumes bilatéraux
            </span>
          </div>
        )}
      </div>

      <div className="grid min-[1150px]:grid-cols-[minmax(0,1fr)_330px]">
        {/* Map canvas */}
        <div className="relative min-w-0 border-b border-border/70 min-[1150px]:border-b-0 min-[1150px]:border-r">
          {!payload || !geojson ? (
            <div className="africa-map-skeleton" aria-hidden="true">
              <div className="africa-map-skeleton-shape" />
              <span className="text-[11.5px] text-muted">Chargement de la carte…</span>
            </div>
          ) : (
            <div
              className="relative"
              onMouseLeave={() => setHover(null)}
            >
              <svg
                viewBox={`0 0 ${MAP_W} ${MAP_H}`}
                className="africa-map-svg block h-auto w-full"
                role="group"
                aria-label={`Carte de l’Afrique — ${metric?.name ?? "indicateur"}. Utilisez Tab pour parcourir les pays, Entrée pour ouvrir la fiche.`}
              >
                <defs>
                  <filter id="map-shadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="1.4" stdDeviation="1.6" floodColor="#0f172a" floodOpacity="0.18" />
                  </filter>
                  <radialGradient id="map-ocean" cx="50%" cy="45%" r="65%">
                    <stop offset="0%" stopColor="#f8fbff" />
                    <stop offset="100%" stopColor="#edf3fa" />
                  </radialGradient>
                  <pattern id="map-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="5" stroke="#0f172a" strokeWidth="0.9" strokeOpacity="0.5" />
                  </pattern>
                </defs>
                <rect width={MAP_W} height={MAP_H} fill="url(#map-ocean)" />
                <path d={geojsonPath} fill="#e5ecf4" stroke="#ffffff" strokeWidth={0.6} aria-hidden="true" />

                {mode === "flows" && flows.map((flow) => (
                  <path
                    key={flow.iso}
                    d={flow.d}
                    fill="none"
                    stroke={FLOW_COLORS[flowFamily] ?? "#1d4ed8"}
                    strokeWidth={flow.width}
                    strokeLinecap="round"
                    className={cn(
                      "africa-map-flow",
                      region !== "all" && flow.region !== region && "is-dimmed",
                    )}
                    opacity={region !== "all" && flow.region !== region ? 0.1 : 0.42}
                    aria-hidden="true"
                  />
                ))}

                {geojson.features.map((feature) => {
                  const iso = countryFeatureId(feature);
                  const country = countryByIso.get(iso);
                  const d = pathFor?.(feature) ?? "";
                  if (!d) return null;
                  if (!country) {
                    return (
                      <path
                        key={`${iso}-${d.slice(0, 12)}`}
                        d={d}
                        fill={mode === "flows" ? "#eef2f7" : "#e9eef6"}
                        stroke="#ffffff"
                        strokeWidth={0.8}
                        aria-hidden="true"
                      />
                    );
                  }
                  const value = valueOf(country);
                  const fill = mode !== "choropleth" ? "#e8eef6" : typeof value === "number" ? colorFor(value) : "#eef2f7";
                  const showHatch = mode === "choropleth" && typeof value === "number" && isImputed(country);
                  return (
                    <g key={`${iso}-${d.slice(0, 12)}`}>
                      <path
                        d={d}
                        role="img"
                        tabIndex={0}
                        aria-label={`${country.name} : ${formatValueWithUnit(value)}${showHatch ? " — valeur estimée" : ""}`}
                        className={cn("africa-map-country", hover?.iso === iso && "is-hover")}
                        fill={fill}
                        stroke="#ffffff"
                        strokeWidth={0.7}
                        onMouseMove={(event) => {
                          const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
                          if (!rect) return;
                          setHover({ iso, x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 });
                        }}
                        onFocus={() => setHover({ iso, x: 50, y: 10 })}
                        onBlur={() => setHover(null)}
                        onClick={(event) => openCountry(iso, event)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openCountry(iso, event);
                          }
                        }}
                        style={{ cursor: "pointer" }}
                      />
                      {showHatch && (
                        <path d={d} fill="url(#map-hatch)" pointerEvents="none" aria-hidden="true" />
                      )}
                    </g>
                  );
                })}

                {islands.map((country) => {
                  if (!projection) return null;
                  const point = projection([country.lng, country.lat]);
                  if (!point) return null;
                  const value = valueOf(country);
                  return (
                    <g key={`island-${country.iso3}`}>
                      <circle cx={point[0]} cy={point[1]} r={7} fill="transparent" aria-hidden="true" />
                      <circle
                        cx={point[0]}
                        cy={point[1]}
                        r={4.2}
                        fill={typeof value === "number" ? colorFor(value) : "#eef2f7"}
                        stroke="#ffffff"
                        strokeWidth={1}
                        role="img"
                        tabIndex={0}
                        aria-label={`${country.name} (île) : ${formatValueWithUnit(value)}`}
                        className="africa-map-island"
                        onMouseMove={(event) => {
                          const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
                          if (!rect) return;
                          setHover({ iso: country.iso3, x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 });
                        }}
                        onFocus={() => setHover({ iso: country.iso3, x: 50, y: 10 })}
                        onBlur={() => setHover(null)}
                        onClick={(event) => openCountry(country.iso3, event)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openCountry(country.iso3, event);
                          }
                        }}
                      />
                    </g>
                  );
                })}

                {mode === "bubbles" && payload.countries.map((country) => {
                  const value = valueOf(country);
                  if (typeof value !== "number" || !projection) return null;
                  const point = projection([country.lng, country.lat]);
                  if (!point) return null;
                  const max = Math.max(...viewValues, 1);
                  const min = Math.min(...viewValues);
                  const t = max === min ? 0.5 : (value - min) / (max - min);
                  const radius = 2.5 + Math.sqrt(Math.max(0, t)) * 17;
                  return (
                    <circle
                      key={`bubble-${country.iso3}`}
                      cx={point[0]}
                      cy={point[1]}
                      r={radius}
                      fill={colorFor(value)}
                      fillOpacity={0.55}
                      stroke="#1d4ed8"
                      strokeWidth={0.7}
                      className="africa-map-bubble"
                      aria-hidden="true"
                    />
                  );
                })}

                {payload.countries.map((country) => {
                  if (!projection) return null;
                  const point = projection([country.lng, country.lat]);
                  if (!point) return null;
                  return (
                    <circle
                      key={`hub-${country.iso3}`}
                      cx={point[0]}
                      cy={point[1]}
                      r={mode === "flows" ? 1.6 : 0}
                      fill={mode === "flows" ? FLOW_COLORS[flowFamily] : "transparent"}
                      aria-hidden="true"
                    />
                  );
                })}

                {mode === "flows" && payload && Object.values(payload.hubs).map((hub) => {
                  if (!projection) return null;
                  const point = projection([hub.lng, hub.lat]);
                  if (!point) return null;
                  return (
                    <g key={hub.name} aria-hidden="true">
                      <circle cx={point[0]} cy={point[1]} r={10} fill={FLOW_COLORS[flowFamily]} opacity={0.12} />
                      <circle cx={point[0]} cy={point[1]} r={3.2} fill={FLOW_COLORS[flowFamily]} />
                      <text x={point[0]} y={point[1] - 14} textAnchor="middle" className="africa-map-hub-label">
                        {hub.name}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {hovered && hover && (
                <div
                  className="africa-map-tooltip"
                  style={{
                    left: `${Math.min(82, (hover.x / MAP_W) * 100)}%`,
                    top: `${Math.min(84, (hover.y / MAP_H) * 100)}%`,
                  }}
                  aria-hidden="true"
                >
                  <div className="text-[12px] font-semibold text-ink">{hovered.name}</div>
                  <div className="text-[11px] text-muted">{hovered.region_fr} · {hovered.income}</div>
                  <div className="mt-1 font-display text-[16px] font-extrabold tabular-nums text-ink">
                    {formatValue(valueOf(hovered))}
                    {metric?.unit && <span className="ml-1 text-[11px] font-semibold text-muted">{metric.unit}</span>}
                  </div>
                  <div className="text-[11px] text-muted">
                    {metric?.name} · {hovered.years[metric.key] ?? "année n.d."}
                  </div>
                </div>
              )}

              {/* Legend */}
              <div className="africa-map-legend">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                    {metric?.name ?? "Légende"}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted">{metric?.unit}</span>
                </div>
                <div
                  className="mt-1.5 h-1.5 w-full"
                  style={{
                    background:
                      mode === "flows"
                        ? `linear-gradient(90deg, ${FLOW_COLORS[flowFamily]}22, ${FLOW_COLORS[flowFamily]})`
                        : `linear-gradient(90deg, ${SCALE.join(",")})`,
                  }}
                  aria-hidden="true"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-muted">
                  <span>{viewValues.length ? formatMetric(Math.min(...viewValues), metric?.format ?? "number", metric?.unit ?? "") : "—"}</span>
                  <span>{viewValues.length ? formatMetric(Math.max(...viewValues), metric?.format ?? "number", metric?.unit ?? "") : "—"}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-snug text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 shrink-0 border border-border bg-surface-3" aria-hidden="true"></span>
                    Aucune donnée
                  </span>
                  {imputedCount > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="africa-map-legend-hatch h-2 w-2 shrink-0 border border-border" aria-hidden="true"></span>
                      Estimé · {imputedCount}
                    </span>
                  )}
                  <span className="ml-auto shrink-0">{viewValues.length} pays couverts</span>
                </div>
                <p className="mt-0.5 flex items-start justify-between gap-2 text-[11px] leading-snug text-muted">
                  <span className="line-clamp-2">{payload?.sources[metric?.source ?? ""]?.name ?? "Source officielle"}</span>
                  <span className="shrink-0 tabular-nums">{activeYear === "latest" ? "Dernière valeur" : activeYear}</span>
                </p>
              </div>

              <div className="africa-map-hint">
                <span className="hidden sm:inline">Cliquez un pays pour ouvrir sa fiche complète · Tab + Entrée au clavier</span>
                <span className="sm:hidden">Touchez un pays pour ouvrir sa fiche</span>
              </div>
            </div>
          )}
        </div>

        {/* Side panel : statistiques + palmarès (plus de fiche rapide) */}
        <div className="flex min-w-0 flex-col">
          <div className="grid grid-cols-3 gap-2 border-b border-border/70 p-3">
            <div className="africa-map-stat">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Médiane</div>
              <div className="mt-0.5 truncate text-[12px] font-bold tabular-nums text-ink">{viewValues.length ? formatMetric(medianValue, metric?.format ?? "number", metric?.unit ?? "") : "—"}</div>
            </div>
            <div className="africa-map-stat">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Couverture</div>
              <div className="mt-0.5 truncate text-[12px] font-bold tabular-nums text-ink">{viewValues.length}<span className="text-[11px] font-medium text-muted">/54</span></div>
            </div>
            <div className="africa-map-stat">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Leader</div>
              <div className="mt-0.5 line-clamp-2 text-[11.5px] font-bold leading-tight text-ink">{ranking[0]?.country.name ?? "—"}</div>
            </div>
          </div>

          <div className="flex-1 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[11.5px] font-semibold text-ink">Palmarès</h3>
              <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-brand">{region === "all" ? "Afrique" : payload?.regions[region] ?? ""}</span>
            </div>
            <div className="mt-2.5 flex flex-col gap-1.5">
              {ranking.map((row, index) => {
                const share = viewValues.length ? (row.value / Math.max(...viewValues)) * 100 : 0;
                return (
                  <a
                    key={row.country.iso3}
                    href={`/country/${row.country.iso3}/?indicator=${metric?.key ?? "gdp"}`}
                    onClick={(event) => {
                      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
                      openCountry(row.country.iso3, event);
                    }}
                    className="africa-map-rank group"
                  >
                    <span className="w-4 shrink-0 text-[11px] font-bold tabular-nums text-muted">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-semibold text-ink group-hover:text-brand">{row.country.name}</span>
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted">{formatMetric(row.value, metric?.format ?? "number", "")}</span>
                      </span>
                      <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-surface-2">
                        <span className="block h-full bg-brand/60 transition-[width] duration-500 group-hover:bg-brand" style={{ width: `${Math.max(3, share)}%` }} />
                      </span>
                    </span>
                  </a>
                );
              })}
            </div>
            <p className="mt-3 border-t border-border-subtle pt-2 text-[11px] leading-snug text-muted">
              Cliquez un pays sur la carte ou dans le palmarès pour ouvrir directement sa fiche complète. Les valeurs imputées y restent signalées.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
