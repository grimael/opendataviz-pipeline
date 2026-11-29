import { Chart } from "chart.js";
import { isDark } from "./theme";

Chart.defaults.font.family = "Manrope, ui-sans-serif, system-ui, sans-serif";
Chart.defaults.color = "#6b7a74";
Chart.defaults.borderColor = "#e4dccd";

// Editorial palette: jade, terracotta, ochre, teal, wine, indigo.
export const COLORS = [
  "#0b5d4b", "#d9552b", "#c98a1b", "#0e7490", "#9f1239", "#4f46e5",
  "#15803d", "#b45309", "#7c3aed", "#0f766e", "#be123c", "#a16207",
];

export const POLE_COLORS: Record<string, string> = {
  Economy: "#c2410c",
  Health: "#9f1239",
  Education: "#0e7490",
  Infrastructure: "#4f46e5",
};

export function textColor(): string {
  return isDark() ? "#5e6e68" : "#5e6e68";
}
export function gridColor(): string {
  return isDark() ? "#e4dccd" : "#e4dccd";
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

const tooltip = {
  backgroundColor: "#fffdf8",
  borderColor: "#ddd2bf",
  borderWidth: 1,
  titleColor: "#14201d",
  bodyColor: "#14201d",
  padding: 10,
  boxPadding: 4,
};

export function barOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y" as const,
    layout: { padding: { right: 8 } },
    scales: {
      x: {
        ticks: { color: textColor(), font: { size: 10 }, callback: (v: any) => compactNumber(Number(v)) },
        grid: { color: gridColor() },
        border: { display: false },
      },
      y: { ticks: { color: textColor(), font: { size: 10.5 } }, grid: { display: false }, border: { display: false } },
    },
    plugins: { legend: { display: false }, tooltip },
  };
}

export function lineOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { bottom: 18, top: 8, left: 4, right: 10 } },
    scales: {
      x: {
        ticks: { color: textColor(), autoSkip: true, maxTicksLimit: 8, maxRotation: 0, minRotation: 0, font: { size: 10 } },
        grid: { color: gridColor() },
        border: { display: false },
      },
      y: {
        ticks: { color: textColor(), font: { size: 10 }, callback: (v: any) => compactNumber(Number(v)) },
        grid: { color: gridColor() },
        border: { display: false },
      },
    },
    plugins: {
      legend: { labels: { color: textColor(), font: { size: 10.5 }, boxWidth: 10, boxHeight: 10, usePointStyle: true } },
      tooltip,
    },
  };
}

export function donutOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "72%",
    plugins: {
      legend: {
        position: "bottom" as const,
        labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, font: { size: 10 }, color: textColor(), padding: 10 },
      },
      tooltip,
    },
  };
}

export function radarOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 12, bottom: 12, left: 34, right: 34 } },
    scales: {
      r: {
        angleLines: { color: gridColor() },
        grid: { color: gridColor() },
        pointLabels: { color: textColor(), font: { size: 10.5, weight: 600 } },
        ticks: { display: false, backdropColor: "transparent" },
      },
    },
    plugins: {
      legend: { labels: { color: textColor(), boxWidth: 8, boxHeight: 8, usePointStyle: true, font: { size: 10 } } },
      tooltip,
    },
  };
}
