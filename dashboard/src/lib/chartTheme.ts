import { Chart } from "chart.js";
import { isDark } from "./theme";

Chart.defaults.font.family = "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif";
Chart.defaults.color = "#64748b";
Chart.defaults.borderColor = "#e2e8f0";

// Modern Fintech palette : Blue, Indigo, Violet, Cyan, Emerald, Rose, Amber
export const COLORS = [
  "#2563eb", "#6366f1", "#0891b2", "#059669", "#e11d48", "#d97706",
  "#7c3aed", "#0284c7", "#10b981", "#f59e0b", "#4f46e5", "#db2777",
];

export const POLE_COLORS: Record<string, string> = {
  Economy: "#2563eb",
  Health: "#e11d48",
  Education: "#0891b2",
  Infrastructure: "#6366f1",
};

export function textColor(): string {
  return "#64748b";
}
export function gridColor(): string {
  return "rgba(226, 232, 240, 0.7)";
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

const tooltip = {
  backgroundColor: "#ffffff",
  borderColor: "#e2e8f0",
  borderWidth: 1,
  titleColor: "#0f172a",
  bodyColor: "#334155",
  titleFont: { weight: 'bold' as const },
  padding: 12,
  boxPadding: 6,
  cornerRadius: 10,
  shadowOffsetX: 0,
  shadowOffsetY: 8,
  shadowBlur: 16,
  shadowColor: "rgba(15, 23, 42, 0.08)",
};

export function barOpts() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y" as const,
    layout: { padding: { right: 14, left: 4, bottom: 8, top: 4 } },
    scales: {
      x: {
        ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: any) => compactNumber(Number(v)) },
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
    layout: { padding: { bottom: 12, top: 8, left: 6, right: 12 } },
    scales: {
      x: {
        ticks: { color: textColor(), autoSkip: true, maxTicksLimit: 8, maxRotation: 0, minRotation: 0, font: { size: 10.5 } },
        grid: { color: gridColor() },
        border: { display: false },
      },
      y: {
        ticks: { color: textColor(), font: { size: 10.5 }, callback: (v: any) => compactNumber(Number(v)) },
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
        ticks: { display: false },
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
