import { Chart, type Plugin } from "chart.js";

const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

Chart.defaults.font.family = "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif";
Chart.defaults.color = "#5b6b80";
Chart.defaults.borderColor = "#e2e8f0";
Chart.defaults.animation = reducedMotion ? false : { duration: 420, easing: "easeOutQuart" };

// Institutional palette restricted to the site identity: cobalt, navy,
// gold and clay — no decorative rainbow series.
export const COLORS = [
  "#1d4ed8", "#172554", "#b45309", "#c2673d", "#7d9fe8", "#9a3412",
  "#4f74d8", "#e3b04b", "#5b6b80", "#93a7c4", "#0b1220", "#dbe3ee",
];

// Country comparison: the page's country keeps the primary cobalt; up to
// three peers get distinct, colour-blind-friendly hues that stay attached to
// their country when the oldest peer is replaced.
export const COUNTRY_BASE_COLOR = "#1d4ed8";
export const COUNTRY_COMPARE_COLORS = ["#b45309", "#0f766e", "#9f1239"] as const;

export const POLE_COLORS: Record<string, string> = {
  Economy: "#1d4ed8",
  Health: "#9a3412",
  Education: "#b45309",
  Infrastructure: "#172554",
  Agriculture: "#b45309",
  Labour: "#4f74d8",
  Environment: "#9a3412",
  Governance: "#172554",
  Demography: "#7d9fe8",
  Trade: "#c2673d",
};

export function textColor(): string {
  return "#5b6b80";
}
export function gridColor(): string {
  return "rgba(226, 232, 240, 0.75)";
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function chartAria(canvas: HTMLCanvasElement | null, label: string): void {
  if (!canvas) return;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  if (!canvas.hasAttribute("tabindex")) canvas.setAttribute("tabindex", "0");
}

const tooltip = {
  backgroundColor: "#ffffff",
  borderColor: "#dbe3ee",
  borderWidth: 1,
  titleColor: "#0b1220",
  bodyColor: "#334155",
  titleFont: { weight: "bold" as const, size: 12 },
  bodyFont: { size: 11.5 },
  padding: 12,
  boxPadding: 6,
  cornerRadius: 10,
  displayColors: true,
  boxWidth: 8,
  boxHeight: 8,
  usePointStyle: true,
  shadowOffsetX: 0,
  shadowOffsetY: 10,
  shadowBlur: 20,
  shadowColor: "rgba(15, 23, 42, 0.12)",
};

export function barOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y" as const,
    layout: { padding: { right: 16, left: 4, bottom: 8, top: 4 } },
    scales: {
      x: {
        ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: unknown) => compactNumber(Number(v)) },
        grid: { color: gridColor() },
        border: { display: false },
      },
      y: { ticks: { color: textColor(), font: { size: 10.5, weight: 500 } }, grid: { display: false }, border: { display: false } },
    },
    plugins: { legend: { display: false }, tooltip },
  };
}

export function lineOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, intersect: false },
    layout: { padding: { bottom: 12, top: 16, left: 6, right: 12 } },
    scales: {
      x: {
        ticks: { color: textColor(), autoSkip: true, maxTicksLimit: 8, maxRotation: 0, minRotation: 0, font: { size: 10.5 } },
        grid: { color: gridColor() },
        border: { display: false },
      },
      y: {
        ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: unknown) => compactNumber(Number(v)) },
        grid: { color: gridColor() },
        border: { display: false },
      },
    },
    plugins: {
      legend: {
        position: "top" as const,
        align: "end" as const,
        labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: "circle", color: textColor(), font: { size: 10.5, weight: 600 } },
      },
      tooltip,
    },
  };
}

export function donutOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "68%",
    plugins: {
      legend: {
        position: "bottom" as const,
        labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: "circle", color: textColor(), font: { size: 11 } },
      },
      tooltip,
    },
  };
}

export function radarOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      r: {
        angleLines: { color: gridColor() },
        grid: { color: gridColor() },
        pointLabels: { color: textColor(), font: { size: 10.5, weight: 600 } },
        ticks: { display: false, stepSize: 25 },
        suggestedMin: 0,
        suggestedMax: 100,
      },
    },
    plugins: { legend: { display: false }, tooltip },
  };
}

export function polarOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      r: {
        grid: { color: gridColor() },
        ticks: { display: false },
      },
    },
    plugins: { legend: { display: false }, tooltip },
  };
}

/**
 * Lightweight average annotation drawn directly on the canvas: no annotation
 * plugin dependency, no extra bundle weight, readable in a screenshot.
 */
export function averageLine(value: number, label: string, color = "#b45309"): Plugin {
  return {
    id: `averageLine-${label.replace(/\s+/g, "-")}`,
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      const y = scales.y?.getPixelForValue(value);
      if (!Number.isFinite(y)) return;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      ctx.font = "600 10px 'Plus Jakarta Sans', sans-serif";
      const text = `${label} ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} %`;
      const width = ctx.measureText(text).width + 12;
      const x = chartArea.right - width - 4;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.strokeStyle = "rgba(190,18,60,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y - 16, width, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(text, x + 6, y - 4);
      ctx.restore();
    },
  };
}
