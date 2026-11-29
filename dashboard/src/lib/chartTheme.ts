import { Chart } from "chart.js";
import { isDark } from "./theme";

Chart.defaults.font.family = "Manrope, ui-sans-serif, system-ui, sans-serif";
Chart.defaults.color = "#89a0b9";
Chart.defaults.borderColor = "#1c2e44";

// Terminal palette: signal cyan, amber, coral, indigo, emerald.
export const COLORS = [
  "#22d3ee", "#f5b84b", "#fb7185", "#818cf8", "#34d399", "#ff8a4c",
  "#38bdf8", "#f472b6", "#a3e635", "#94a3b8", "#2dd4bf", "#fbbf24",
];

export const POLE_COLORS: Record<string, string> = {
  Economy: "#f5b84b",
  Health: "#fb7185",
  Education: "#22d3ee",
  Infrastructure: "#818cf8",
};

export function textColor(): string {
  return isDark() ? "#89a0b9" : "#5a6c7d";
}
export function gridColor(): string {
  return isDark() ? "#1c2e44" : "#dbe4f0";
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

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
    plugins: { legend: { display: false }, tooltip: { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 } },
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
      tooltip: { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 },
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
      tooltip: { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 },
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
      tooltip: { backgroundColor: "#0a1421", borderColor: "#1c2e44", borderWidth: 1 },
    },
  };
}
