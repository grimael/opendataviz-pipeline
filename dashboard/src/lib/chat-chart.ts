import Chart from "chart.js/auto";
import { barOpts, chartAria, compactNumber, gridColor, lineOpts, textColor } from "./chartTheme";
import type { ChartSpec } from "./chat-chart-spec";
import { downloadCSV } from "./format";

function downloadPng(canvas: HTMLCanvasElement, filename: string) {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  const link = document.createElement("a");
  link.href = out.toDataURL("image/png");
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "graphique"
  );
}

function csvFor(spec: ChartSpec) {
  if (spec.kind === "scatter") {
    const rows = (spec.points ?? []).map((point) => [point.label, point.x, point.y]);
    downloadCSV(
      `${slug(spec.title)}.csv`,
      ["Pays", spec.x_label ?? "X", spec.y_label ?? "Y"],
      rows
    );
    return;
  }
  const labels = spec.labels ?? [];
  const series = spec.series ?? [];
  const rows = labels.map((label, index) => [
    label,
    ...series.map((item) => item.data[index] ?? null),
  ]);
  downloadCSV(
    `${slug(spec.title)}.csv`,
    ["Année / pays", ...series.map((item) => item.label)],
    rows
  );
}

function buildConfig(spec: ChartSpec): ConstructorParameters<typeof Chart>[1] {
  if (spec.kind === "scatter") {
    const points = spec.points ?? [];
    return {
      type: "scatter",
      data: {
        datasets: [
          {
            label: spec.y_label ?? spec.title,
            data: points.map((point) => ({ x: point.x, y: point.y, label: point.label })),
            backgroundColor: "rgba(29, 78, 216, 0.7)",
            borderColor: "#1d4ed8",
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: 8 },
        scales: {
          x: {
            title: { display: true, text: spec.x_label ?? "", color: textColor(), font: { size: 10.5, weight: 600 } },
            ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: unknown) => compactNumber(Number(v)) },
            grid: { color: gridColor() },
            border: { display: false },
          },
          y: {
            title: { display: true, text: spec.y_label ?? "", color: textColor(), font: { size: 10.5, weight: 600 } },
            ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: unknown) => compactNumber(Number(v)) },
            grid: { color: gridColor() },
            border: { display: false },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#ffffff",
            borderColor: "#dbe3ee",
            borderWidth: 1,
            titleColor: "#0b1220",
            bodyColor: "#334155",
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              label: (ctx: { raw: unknown }) => {
                const raw = ctx.raw as { x?: number; y?: number; label?: string };
                const name = raw?.label ? `${raw.label} · ` : "";
                return `${name}${spec.x_label ?? "X"} ${compactNumber(Number(raw?.x))} · ${spec.y_label ?? "Y"} ${compactNumber(Number(raw?.y))}`;
              },
            },
          },
        },
      },
    } as ConstructorParameters<typeof Chart>[1];
  }

  const series = spec.series ?? [];
  const labels = spec.labels ?? [];

  if (spec.kind === "bar") {
    return {
      type: "bar",
      data: {
        labels,
        datasets: series.map((item, index) => ({
          label: item.label,
          data: item.data,
          backgroundColor: item.color ?? "#1d4ed8",
          borderColor: item.color ?? "#1d4ed8",
          borderWidth: 0,
          borderRadius: index === 0 ? 0 : 2,
          maxBarThickness: 22,
        })),
      },
      options: barOpts(),
    } as ConstructorParameters<typeof Chart>[1];
  }

  return {
    type: "line",
    data: {
      labels,
      datasets: series.map((item) => ({
        label: item.label,
        data: item.data,
        borderColor: item.color ?? "#1d4ed8",
        backgroundColor: "transparent",
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 5,
        tension: 0.3,
        spanGaps: true,
      })),
    },
    options: lineOpts(),
  } as ConstructorParameters<typeof Chart>[1];
}

/** Render a chart card with PNG and CSV export actions. */
export function renderChartBlock(spec: ChartSpec): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = "w-full rounded-xl border border-border bg-surface p-3";

  const meta = [spec.subtitle, spec.source ? `Source : ${spec.source}` : ""].filter(
    (value): value is string => Boolean(value)
  );

  figure.innerHTML = `
    <figcaption class="mb-2 flex flex-wrap items-baseline justify-between gap-1">
      <span class="text-[12.5px] font-bold text-ink">${escape(spec.title)}</span>
      ${meta.length ? `<span class="text-[10.5px] font-medium text-muted">${meta.map(escape).join(" · ")}</span>` : ""}
    </figcaption>
    <div class="relative w-full" style="height:220px"><canvas></canvas></div>
    <div class="mt-2 flex items-center gap-2">
      <button type="button" data-png class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-cyan/40 hover:text-ink">PNG</button>
      <button type="button" data-csv class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-cyan/40 hover:text-ink">CSV</button>
    </div>`;

  const canvas = figure.querySelector("canvas")!;
  chartAria(canvas, spec.title);

  // Chart.js measures its container, so instantiate after the node is in the
  // document. A microtask keeps the caller's synchronous DOM flow intact.
  requestAnimationFrame(() => {
    try {
      new Chart(canvas, buildConfig(spec));
    } catch {
      figure.querySelector("div.relative")?.replaceChildren(
        Object.assign(document.createElement("p"), {
          className: "text-[11.5px] text-muted",
          textContent: "Graphique indisponible.",
        })
      );
    }
  });

  figure.querySelector<HTMLButtonElement>("[data-png]")?.addEventListener("click", () => {
    downloadPng(canvas, `${slug(spec.title)}.png`);
  });
  figure.querySelector<HTMLButtonElement>("[data-csv]")?.addEventListener("click", () => csvFor(spec));

  return figure;
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
