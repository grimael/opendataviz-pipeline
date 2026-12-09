export interface MapMetric {
  key: string;
  name: string;
  full_name: string;
  unit: string;
  source: string;
  pole: string;
  pole_label: string;
  format: "percent" | "currency" | "compact" | "decimal" | "number";
  log: boolean;
  default: boolean;
  priority: number;
}

export interface MapCountry {
  iso3: string;
  iso2: string;
  name: string;
  name_en: string;
  region: string;
  region_fr: string;
  income: string;
  capital: string | null;
  lat: number;
  lng: number;
  values: Record<string, number>;
  years: Record<string, number | null>;
  imputed: Record<string, boolean>;
  series: Record<string, Array<[number, number]>>;
}

export interface MapSource {
  name: string;
  short: string;
  kind: string;
}

export interface MapHub {
  name: string;
  label: string;
  lat: number;
  lng: number;
}

export interface FlowFamily {
  label: string;
  hint: string;
  metrics: string[];
}

export interface MapPayload {
  generated_at: string;
  source: string;
  countries: MapCountry[];
  metrics: MapMetric[];
  sources: Record<string, MapSource>;
  poles: Record<string, string>;
  hubs: Record<string, MapHub>;
  regions: Record<string, string>;
  flow_families: Record<string, FlowFamily>;
  stats: { countries: number; metrics: number; sources: number };
}
