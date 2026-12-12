/** Portable chart payload returned by the backend `make_chart` tool.
 *
 * Kept free of any Chart.js import so the assistant can validate chart specs
 * without pulling the charting library into its initial bundle. The renderer
 * lives in `chat-chart.ts` and is loaded on demand.
 */
export interface ChartSpec {
  kind: "line" | "bar" | "scatter";
  title: string;
  subtitle?: string;
  unit?: string;
  labels?: string[];
  series?: { label: string; data: (number | null)[]; color?: string }[];
  points?: { x: number; y: number; label: string }[];
  x_label?: string;
  y_label?: string;
  source?: string;
}

function isChartSpec(value: unknown): value is ChartSpec {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    (record.kind === "line" || record.kind === "bar" || record.kind === "scatter") &&
    typeof record.title === "string"
  );
}

export function normalizeCharts(raw: unknown): ChartSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isChartSpec);
}
