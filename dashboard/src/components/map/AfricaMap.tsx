import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { AnimatePresence, motion } from "motion/react";
import { cn, formatMetric } from "../../lib/utils";
import type { MapCountry, MapMetric, MapPayload } from "../../lib/map-types";
import "./africa-map.css";

type Mode = "choropleth" | "bubbles" | "flows";
type FlowFamilyKey = keyof MapPayload["flow_families"];

const MAP_W = 760;
const MAP_H = 720;

const SCALE = ["#EEF3FF", "#C7D8FF", "#94B5FF", "#5C8EFF", "#2968FF", "#0047FF"];
const DIVERGING = ["#B76E00", "#D99B38", "#F2D49B", "#F4F5F7", "#94B5FF", "#2968FF", "#0047FF"];
const FLOW_COLORS: Record<string, string> = {
  trade: "#0047FF",
  finance: "#B76E00",
  energy: "#5B46F6",
};

function formatRank(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function getProvenance(country: MapCountry, metricKey: string, pointYear?: number | null) {
  if (country.imputed?.[metricKey]) {
    return { label: "Imputé", cls: "provenance-badge provenance-imputed" };
  }
  if (typeof pointYear === "number" && pointYear >= 2025) {
    return { label: "Projeté", cls: "provenance-badge provenance-projected" };
  }
  return { label: "Observé", cls: "provenance-badge provenance-observed" };
}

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

  // Un clic sur un pays (carte, île, bulle ou palmarès) ouvre le tiroir pays
  // (avec lien direct vers la fiche complète en Ctrl/Cmd+clic).
  const openCountry = useCallback(
    (
      iso: string,
      event?: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number },
    ) => {
      const key = metric?.key ?? "gdp";
      const href = `/country/${iso}/?indicator=${key}`;
      if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button === 1)) {
        window.open(href, "_blank", "noopener");
        return;
      }
      const w = window as unknown as { __openCountry?: (iso3: string, indicatorKey?: string) => void };
      if (w.__openCountry) {
        w.__openCountry(iso, key);
      } else {
        window.location.assign(href);
      }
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
        "africa-map-card relative overflow-hidden border border-[#D8DCE3] bg-white",
        fullscreen && "africa-map-card--fullscreen",
      )}
    >
      {/* Header & Barre de contrôle horizontale */}
      <div className="flex flex-col gap-3 border-b border-[#D8DCE3] bg-[#F4F5F7] p-4 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 bg-[#0047FF]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold tracking-[-0.02em] text-[#0D0F12]">
                Cartographie & Palmarès Afrique
              </h2>
              <span className="border border-[#D8DCE3] bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0D0F12]">
                54 PAYS
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#4A505C]">
              {payload
                ? `${payload.stats.metrics} indicateurs · ${payload.stats.sources} sources · mise à jour ${payload.generated_at}`
                : "Chargement de la couche cartographique…"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 3 métriques d'état en ligne */}
            <div className="hidden xl:flex items-stretch border border-[#D8DCE3] bg-white">
              <div className="border-r border-[#D8DCE3] px-3 py-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Médiane</div>
                <div className="font-mono text-xs font-bold tabular-nums text-[#0D0F12]">
                  {viewValues.length ? formatMetric(medianValue, metric?.format ?? "number", metric?.unit ?? "") : "—"}
                </div>
              </div>
              <div className="border-r border-[#D8DCE3] px-3 py-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Couverture</div>
                <div className="font-mono text-xs font-bold tabular-nums text-[#0D0F12]">
                  {viewValues.length}<span className="text-[#7A818E]">/54</span>
                </div>
              </div>
              <div className="px-3 py-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Leader</div>
                <div className="max-w-[140px] truncate font-mono text-xs font-bold text-[#0047FF]">
                  {ranking[0]?.country.name ?? "—"}
                </div>
              </div>
            </div>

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

        {/* Metric picker + year + region filter */}
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div ref={pickerRef} className="relative min-w-0 md:w-[320px]">
            <button
              type="button"
              className="africa-map-metric"
              aria-haspopup="listbox"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((open) => !open)}
            >
              <span className="flex min-w-0 flex-col items-start">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7A818E]">Indicateur</span>
                <span className="truncate text-xs font-bold text-[#0D0F12]">
                  {metric?.name ?? "Chargement…"}
                </span>
              </span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-[#4A505C]" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>

            <AnimatePresence>
              {pickerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.12 }}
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
                      className="flex-1 bg-transparent text-xs outline-none placeholder:text-[#7A818E]"
                    />
                    <kbd className="africa-map-kbd">Échap</kbd>
                  </div>
                  <div className="max-h-[290px] overflow-y-auto p-1.5" role="listbox" aria-label="Indicateurs disponibles">
                    {grouped.length === 0 && (
                      <p className="px-2.5 py-4 text-center font-mono text-2xs text-[#7A818E]">Aucun indicateur ne correspond.</p>
                    )}
                    {grouped.map(([pole, list]) => (
                      <div key={pole} className="mb-1">
                        <div className="px-2.5 pb-1 pt-2 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A818E]">{pole}</div>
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
                              <span className="truncate text-2xs font-semibold text-[#0D0F12]">{item.name}</span>
                              <span className="truncate text-[11px] text-[#4A505C]">{item.full_name}</span>
                            </span>
                            <span className="ml-2 shrink-0 border border-[#D8DCE3] bg-[#F4F5F7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4A505C]">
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
            <label htmlFor="africa-map-year">Période</label>
            <select
              id="africa-map-year"
              value={activeYear === "latest" ? "latest" : String(activeYear)}
              onChange={(event) => setYear(event.target.value === "latest" ? "latest" : Number(event.target.value))}
              disabled={yearOptions.length === 0}
              title={yearOptions.length === 0 ? "Série historique non disponible pour cet indicateur" : undefined}
            >
              <option value="latest">Dernière (2024–2025*)</option>
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option >= 2025 ? `${option}* Estimée` : `${option} Publiée`}
                </option>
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

        {/* 3 métriques d'état sur mobile / tablette */}
        <div className="grid grid-cols-3 border border-[#D8DCE3] bg-white xl:hidden">
          <div className="border-r border-[#D8DCE3] px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Médiane</div>
            <div className="truncate font-mono text-xs font-bold tabular-nums text-[#0D0F12]">
              {viewValues.length ? formatMetric(medianValue, metric?.format ?? "number", metric?.unit ?? "") : "—"}
            </div>
          </div>
          <div className="border-r border-[#D8DCE3] px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Couverture</div>
            <div className="font-mono text-xs font-bold tabular-nums text-[#0D0F12]">
              {viewValues.length}<span className="text-[#7A818E]">/54</span>
            </div>
          </div>
          <div className="px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7A818E]">Leader</div>
            <div className="truncate font-mono text-xs font-bold text-[#0047FF]">
              {ranking[0]?.country.name ?? "—"}
            </div>
          </div>
        </div>

        {mode === "flows" && (
          <div className="flex flex-wrap items-center gap-1.5 border border-[#D8DCE3] bg-white p-1.5" role="group" aria-label="Famille de flux">
            {payload && Object.entries(payload.flow_families).map(([key, family]) => (
              <button
                key={key}
                type="button"
                aria-pressed={flowFamily === key}
                onClick={() => changeFamily(key as FlowFamilyKey)}
                className={cn("africa-map-chip", flowFamily === key && "is-active")}
              >
                <span className="mr-1.5 inline-block h-2 w-2" style={{ background: FLOW_COLORS[key] }} aria-hidden="true" />
                {family.label}
              </button>
            ))}
            <span className="ml-auto font-mono text-[11px] text-[#7A818E]">
              Agrégats régionaux dérivés
            </span>
          </div>
        )}
      </div>

      {/* Layout en miroir : Carte ~65% à gauche, Palmarès ~35% à droite */}
      <div className="grid min-[1150px]:grid-cols-[minmax(0,1.85fr)_minmax(340px,1fr)]">
        {/* Map canvas */}
        <div className="relative min-w-0 border-b border-[#D8DCE3] min-[1150px]:border-b-0 min-[1150px]:border-r">
          {!payload || !geojson ? (
            <div className="africa-map-skeleton" aria-hidden="true">
              <div className="africa-map-skeleton-shape" />
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#7A818E]">
                Chargement de la carte…
              </span>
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
                  <pattern id="map-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="5" stroke="#B76E00" strokeWidth="1" strokeOpacity="0.55" />
                  </pattern>
                </defs>
                <rect width={MAP_W} height={MAP_H} fill="#FFFFFF" />
                <path d={geojsonPath} fill="#F4F5F7" stroke="#D8DCE3" strokeWidth={0.7} aria-hidden="true" />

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

              {hovered && hover && metric && (() => {
                const hoveredYear = activeYear === "latest" ? hovered.years[metric.key] : activeYear;
                const prov = getProvenance(hovered, metric.key, hoveredYear);
                return (
                  <div
                    className="africa-map-tooltip"
                    style={{
                      left: `${Math.min(78, hover.x)}%`,
                      top: `${Math.min(82, hover.y)}%`,
                    }}
                    aria-hidden="true"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-[#0047FF]">{hovered.iso3}</span>
                      <span className={prov.cls}>{prov.label}</span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-[#0D0F12]">{hovered.name}</div>
                    <div className="font-mono text-[10px] text-[#7A818E]">{hovered.region_fr}</div>
                    <div className="mt-1.5 font-mono text-base font-bold tabular-nums text-[#0D0F12]">
                      {formatValue(valueOf(hovered))}
                      {metric.unit && <span className="ml-1 text-[11px] font-medium text-[#4A505C]">{metric.unit}</span>}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#7A818E]">
                      {hoveredYear ? (hoveredYear >= 2025 ? `${hoveredYear}* Estimé` : `${hoveredYear} Publié`) : "n.d."}
                    </div>
                  </div>
                );
              })()}

              {/* Legend */}
              <div className="africa-map-legend">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-2xs font-bold uppercase tracking-[0.12em] text-muted">
                    {metric?.name ?? "Légende"}
                  </span>
                  <span className="shrink-0 text-2xs text-muted">{metric?.unit}</span>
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
                <div className="mt-1 flex justify-between text-2xs tabular-nums text-muted">
                  <span>{viewValues.length ? formatMetric(Math.min(...viewValues), metric?.format ?? "number", metric?.unit ?? "") : "—"}</span>
                  <span>{viewValues.length ? formatMetric(Math.max(...viewValues), metric?.format ?? "number", metric?.unit ?? "") : "—"}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs leading-snug text-muted">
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
                <p className="mt-0.5 flex items-start justify-between gap-2 text-2xs leading-snug text-muted">
                  <span className="line-clamp-2">{payload?.sources[metric?.source ?? ""]?.name ?? "Source officielle"}</span>
                  <span className="shrink-0 tabular-nums">{activeYear === "latest" ? "Dernière valeur" : activeYear}</span>
                </p>
              </div>
            </div>
          )}
          <div className="africa-map-hint">
            <span className="hidden sm:inline">Cliquez un pays pour ouvrir sa fiche complète · Tab + Entrée au clavier</span>
            <span className="sm:hidden">Touchez un pays pour ouvrir sa fiche</span>
          </div>
        </div>

        {/* Side panel : Palmarès Afrique (synchronisé au survol & au clic) */}
        <div className="flex min-w-0 flex-col bg-white">
          <div className="flex items-center justify-between border-b border-[#D8DCE3] bg-[#F4F5F7] px-4 py-3">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#0D0F12]">
              Palmarès Afrique
            </h3>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0047FF]">
              {region === "all" ? "Continent" : payload?.regions[region] ?? ""}
            </span>
          </div>

          <div className="flex-1 divide-y divide-[#D8DCE3]">
            {!payload ? (
              <div className="space-y-2 p-4" aria-hidden="true">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="h-10 w-full bg-[#EBEDF0]" />
                ))}
              </div>
            ) : (
              ranking.map((row, index) => {
                const share = viewValues.length ? (row.value / Math.max(...viewValues)) * 100 : 0;
                const isRowHover = hover?.iso === row.country.iso3;
                const rowYear = metric ? (activeYear === "latest" ? row.country.years[metric.key] : activeYear) : undefined;
                const prov = metric ? getProvenance(row.country, metric.key, rowYear) : { label: "Observé", cls: "provenance-badge provenance-observed" };
                return (
                  <a
                    key={row.country.iso3}
                    href={`/country/${row.country.iso3}/?indicator=${metric?.key ?? "gdp"}`}
                    onMouseEnter={() => {
                      const pt = projection?.([row.country.lng, row.country.lat]);
                      setHover({
                        iso: row.country.iso3,
                        x: pt ? (pt[0] / MAP_W) * 100 : 50,
                        y: pt ? (pt[1] / MAP_H) * 100 : 20,
                      });
                    }}
                    onMouseLeave={() => setHover(null)}
                    onClick={(event) => {
                      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
                      openCountry(row.country.iso3, event);
                    }}
                    className={cn("africa-map-rank group", isRowHover && "is-hover")}
                  >
                    <span className={cn("w-6 shrink-0 font-mono text-xs font-bold tabular-nums", isRowHover ? "text-[#0047FF]" : "text-[#7A818E]")}>
                      {formatRank(index)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={cn("truncate text-xs font-bold", isRowHover ? "text-[#0047FF]" : "text-[#0D0F12]")}>
                          {row.country.name}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#0D0F12]">
                          {formatMetric(row.value, metric?.format ?? "number", "")}
                        </span>
                      </span>
                      <span className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="block h-1 flex-1 bg-[#EBEDF0]">
                          <span
                            className={cn("block h-full transition-[width] duration-300", isRowHover ? "bg-[#0047FF]" : "bg-[#0D0F12]")}
                            style={{ width: `${Math.max(4, share)}%` }}
                          />
                        </span>
                        <span className={prov.cls}>{prov.label}</span>
                      </span>
                    </span>
                  </a>
                );
              })
            )}
          </div>

          <div className="border-t border-[#D8DCE3] bg-[#F4F5F7] px-4 py-3 font-mono text-[11px] leading-snug text-[#4A505C]">
            Survol synchronisé carte ↔ palmarès. Cliquez un pays pour ouvrir sa fiche latérale.
          </div>
        </div>
      </div>
    </div>
  );
}
