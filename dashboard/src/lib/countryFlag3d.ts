/**
 * Country 3D Map with Flag Texture & Responsive Gyro/Tilt Animations
 * Renders the accurate country polygon shape extruded in 3D with the official flag draped on top
 */
import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

// High quality canvas flag generator for all 54 African countries
export function generateFlagCanvas(iso3: string, iso2: string, width = 600, height = 400): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const code = (iso2 || "").toUpperCase();

  // Helper draw functions
  const fillRect = (c: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };

  const drawStar = (cx: number, cy: number, spikes: number, outerR: number, innerR: number, color: string, rot = -Math.PI / 2) => {
    ctx.save();
    ctx.beginPath();
    let step = Math.PI / spikes;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    for (let i = 0; i < 2 * spikes; i++) {
      let r = i % 2 === 0 ? outerR : innerR;
      let a = i * step;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  };

  const drawCircle = (cx: number, cy: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  const drawCrescent = (cx: number, cy: number, r: number, cutOffset: number, color: string, bgColor: string) => {
    drawCircle(cx, cy, r, color);
    drawCircle(cx + cutOffset, cy, r * 0.82, bgColor);
  };

  const drawTriangleLeft = (color: string, widthRatio = 0.45) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * widthRatio, height / 2);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  // Default neutral continent aesthetic
  fillRect("#0284c7", 0, 0, width, height);

  switch (code) {
    case "DZ": // Algérie
      fillRect("#006233", 0, 0, width / 2, height);
      fillRect("#ffffff", width / 2, 0, width / 2, height);
      drawCrescent(width / 2, height / 2, height * 0.25, height * 0.08, "#d21034", "#ffffff");
      // restore green side of crescent cut if overlaps
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width / 2, height);
      ctx.clip();
      drawCircle(width / 2 + height * 0.08, height / 2, height * 0.25 * 0.82, "#006233");
      ctx.restore();
      drawStar(width / 2 + height * 0.08, height / 2, 5, height * 0.1, height * 0.04, "#d21034", 0);
      break;

    case "AO": // Angola
      fillRect("#cc092f", 0, 0, width, height / 2);
      fillRect("#000000", 0, height / 2, width, height / 2);
      drawStar(width / 2, height / 2, 5, height * 0.12, height * 0.05, "#ffcb00");
      break;

    case "BJ": // Bénin
      fillRect("#008751", 0, 0, width * 0.4, height);
      fillRect("#fcd116", width * 0.4, 0, width * 0.6, height / 2);
      fillRect("#e8112d", width * 0.4, height / 2, width * 0.6, height / 2);
      break;

    case "BW": // Botswana
      fillRect("#75aadb", 0, 0, width, height);
      fillRect("#ffffff", 0, height * 0.38, width, height * 0.24);
      fillRect("#000000", 0, height * 0.41, width, height * 0.18);
      break;

    case "BF": // Burkina Faso
      fillRect("#ef2b2d", 0, 0, width, height / 2);
      fillRect("#009e49", 0, height / 2, width, height / 2);
      drawStar(width / 2, height / 2, 5, height * 0.18, height * 0.075, "#fcd116");
      break;

    case "BI": // Burundi
      fillRect("#ffffff", 0, 0, width, height);
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(width, 0); ctx.lineTo(width / 2, height / 2); ctx.closePath();
      ctx.fillStyle = "#dc143c"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height); ctx.lineTo(width, height); ctx.lineTo(width / 2, height / 2); ctx.closePath();
      ctx.fillStyle = "#dc143c"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(0, height); ctx.lineTo(width / 2, height / 2); ctx.closePath();
      ctx.fillStyle = "#1eb53a"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(width, 0); ctx.lineTo(width, height); ctx.lineTo(width / 2, height / 2); ctx.closePath();
      ctx.fillStyle = "#1eb53a"; ctx.fill();
      drawCircle(width / 2, height / 2, height * 0.22, "#ffffff");
      drawStar(width / 2, height / 2 - height * 0.08, 6, height * 0.045, height * 0.02, "#dc143c");
      drawStar(width / 2 - height * 0.08, height / 2 + height * 0.05, 6, height * 0.045, height * 0.02, "#dc143c");
      drawStar(width / 2 + height * 0.08, height / 2 + height * 0.05, 6, height * 0.045, height * 0.02, "#dc143c");
      break;

    case "CV": // Cabo Verde
      fillRect("#003893", 0, 0, width, height);
      fillRect("#ffffff", 0, height * 0.5, width, height * 0.25);
      fillRect("#cf2027", 0, height * 0.56, width, height * 0.13);
      for (let i = 0; i < 10; i++) {
        let a = (i * Math.PI * 2) / 10;
        let sx = width * 0.35 + Math.cos(a) * (height * 0.24);
        let sy = height * 0.62 + Math.sin(a) * (height * 0.24);
        drawStar(sx, sy, 5, height * 0.035, height * 0.015, "#ffcf00");
      }
      break;

    case "CM": // Cameroun
      fillRect("#007a5e", 0, 0, width / 3, height);
      fillRect("#ce1126", width / 3, 0, width / 3, height);
      fillRect("#fcd116", (2 * width) / 3, 0, width / 3, height);
      drawStar(width / 2, height / 2, 5, height * 0.14, height * 0.06, "#fcd116");
      break;

    case "CF": // Centrafrique
      for (let i = 0; i < 4; i++) {
        const colors = ["#003082", "#ffffff", "#289728", "#ffce00"];
        fillRect(colors[i], 0, (i * height) / 4, width, height / 4);
      }
      fillRect("#d21034", width / 2 - width * 0.08, 0, width * 0.16, height);
      drawStar(width * 0.15, height * 0.125, 5, height * 0.08, height * 0.035, "#ffce00");
      break;

    case "TD": // Tchad
      fillRect("#002664", 0, 0, width / 3, height);
      fillRect("#fecb00", width / 3, 0, width / 3, height);
      fillRect("#c60c30", (2 * width) / 3, 0, width / 3, height);
      break;

    case "KM": // Comores
      const kColors = ["#ffc61e", "#ffffff", "#ce1126", "#3a75c4"];
      for (let i = 0; i < 4; i++) fillRect(kColors[i], 0, (i * height) / 4, width, height / 4);
      drawTriangleLeft("#3a9c35", 0.46);
      drawCrescent(width * 0.15, height / 2, height * 0.18, height * 0.05, "#ffffff", "#3a9c35");
      for (let i = 0; i < 4; i++) {
        drawStar(width * 0.19, height * 0.35 + i * (height * 0.1), 5, height * 0.025, height * 0.01, "#ffffff");
      }
      break;

    case "CG": // Congo
      fillRect("#dc241f", 0, 0, width, height);
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(width * 0.6, 0); ctx.lineTo(0, height * 0.9); ctx.closePath();
      ctx.fillStyle = "#009543"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.9); ctx.lineTo(0, height); ctx.lineTo(width * 0.4, height);
      ctx.lineTo(width, height * 0.1); ctx.lineTo(width, 0); ctx.lineTo(width * 0.6, 0); ctx.closePath();
      ctx.fillStyle = "#fbde4a"; ctx.fill();
      break;

    case "CD": // RDC
      fillRect("#007fff", 0, 0, width, height);
      ctx.beginPath();
      ctx.moveTo(0, height * 0.8); ctx.lineTo(width * 0.8, 0); ctx.lineTo(width, 0); ctx.lineTo(width, height * 0.2);
      ctx.lineTo(width * 0.2, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#f7d618"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.85); ctx.lineTo(width * 0.85, 0); ctx.lineTo(width * 0.95, 0); ctx.lineTo(width, height * 0.05);
      ctx.lineTo(width * 0.15, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#ce1126"; ctx.fill();
      drawStar(width * 0.18, height * 0.28, 5, height * 0.16, height * 0.07, "#f7d618");
      break;

    case "CI": // Côte d'Ivoire
      fillRect("#f77f00", 0, 0, width / 3, height);
      fillRect("#ffffff", width / 3, 0, width / 3, height);
      fillRect("#009e60", (2 * width) / 3, 0, width / 3, height);
      break;

    case "DJ": // Djibouti
      fillRect("#6ab2e7", 0, 0, width, height / 2);
      fillRect("#12ad2b", 0, height / 2, width, height / 2);
      drawTriangleLeft("#ffffff", 0.45);
      drawStar(width * 0.16, height / 2, 5, height * 0.12, height * 0.05, "#d7141a");
      break;

    case "EG": // Égypte
      fillRect("#ce1126", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#000000", 0, (2 * height) / 3, width, height / 3);
      drawCircle(width / 2, height / 2, height * 0.08, "#c09328");
      break;

    case "GQ": // Guinée Équatoriale
      fillRect("#3e9a00", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#e32118", 0, (2 * height) / 3, width, height / 3);
      drawTriangleLeft("#0073ce", 0.35);
      drawCircle(width / 2, height / 2, height * 0.07, "#587f34");
      break;

    case "ER": // Érythrée
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(width, 0); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#1eb53a"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(width, 0); ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#00a3e0"; ctx.fill();
      drawTriangleLeft("#ea0437", 1.0);
      drawCircle(width * 0.22, height / 2, height * 0.16, "#ffc61e");
      drawCircle(width * 0.22, height / 2, height * 0.12, "#ea0437");
      break;

    case "SZ": // Eswatini
      fillRect("#4169e1", 0, 0, width, height);
      fillRect("#ffd700", 0, height * 0.2, width, height * 0.6);
      fillRect("#b22222", 0, height * 0.25, width, height * 0.5);
      drawCircle(width / 2, height / 2, height * 0.15, "#ffffff");
      drawCircle(width / 2 - height * 0.05, height / 2, height * 0.12, "#000000");
      break;

    case "ET": // Éthiopie
      fillRect("#078930", 0, 0, width, height / 3);
      fillRect("#fcdd09", 0, height / 3, width, height / 3);
      fillRect("#da121a", 0, (2 * height) / 3, width, height / 3);
      drawCircle(width / 2, height / 2, height * 0.18, "#0f47af");
      drawStar(width / 2, height / 2, 5, height * 0.13, height * 0.05, "#fcdd09");
      break;

    case "GA": // Gabon
      fillRect("#009e60", 0, 0, width, height / 3);
      fillRect("#fcd116", 0, height / 3, width, height / 3);
      fillRect("#3a75c4", 0, (2 * height) / 3, width, height / 3);
      break;

    case "GM": // Gambie
      fillRect("#ce1126", 0, 0, width, height * 0.36);
      fillRect("#ffffff", 0, height * 0.36, width, height * 0.28);
      fillRect("#0c1c8c", 0, height * 0.40, width, height * 0.20);
      fillRect("#3ab54a", 0, height * 0.64, width, height * 0.36);
      break;

    case "GH": // Ghana
      fillRect("#ce1126", 0, 0, width, height / 3);
      fillRect("#fcd116", 0, height / 3, width, height / 3);
      fillRect("#006b3f", 0, (2 * height) / 3, width, height / 3);
      drawStar(width / 2, height / 2, 5, height * 0.14, height * 0.06, "#000000");
      break;

    case "GN": // Guinée
      fillRect("#ce1126", 0, 0, width / 3, height);
      fillRect("#fcd116", width / 3, 0, width / 3, height);
      fillRect("#009460", (2 * width) / 3, 0, width / 3, height);
      break;

    case "GW": // Guinée-Bissau
      fillRect("#ce1126", 0, 0, width * 0.35, height);
      fillRect("#fcd116", width * 0.35, 0, width * 0.65, height / 2);
      fillRect("#009e49", width * 0.35, height / 2, width * 0.65, height / 2);
      drawStar(width * 0.175, height / 2, 5, height * 0.14, height * 0.06, "#000000");
      break;

    case "KE": // Kenya
      fillRect("#000000", 0, 0, width, height * 0.34);
      fillRect("#ffffff", 0, height * 0.34, width, height * 0.32);
      fillRect("#bb0000", 0, height * 0.38, width, height * 0.24);
      fillRect("#006600", 0, height * 0.66, width, height * 0.34);
      drawCircle(width / 2, height / 2, height * 0.15, "#bb0000");
      drawStar(width / 2, height / 2, 4, height * 0.12, height * 0.02, "#ffffff");
      break;

    case "LS": // Lesotho
      fillRect("#00209f", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#009543", 0, (2 * height) / 3, width, height / 3);
      drawCircle(width / 2, height / 2, height * 0.09, "#000000");
      break;

    case "LR": // Libéria
      for (let i = 0; i < 11; i++) {
        fillRect(i % 2 === 0 ? "#bf0a30" : "#ffffff", 0, (i * height) / 11, width, height / 11);
      }
      fillRect("#002868", 0, 0, width * 0.35, (5 * height) / 11);
      drawStar((width * 0.35) / 2, (2.5 * height) / 11, 5, height * 0.12, height * 0.05, "#ffffff");
      break;

    case "LY": // Libye
      fillRect("#e70013", 0, 0, width, height / 4);
      fillRect("#000000", 0, height / 4, width, height / 2);
      fillRect("#239e46", 0, (3 * height) / 4, width, height / 4);
      drawCrescent(width / 2 - height * 0.03, height / 2, height * 0.14, height * 0.04, "#ffffff", "#000000");
      drawStar(width / 2 + height * 0.05, height / 2, 5, height * 0.06, height * 0.025, "#ffffff");
      break;

    case "MG": // Madagascar
      fillRect("#ffffff", 0, 0, width / 3, height);
      fillRect("#fc3d32", width / 3, 0, (2 * width) / 3, height / 2);
      fillRect("#007e3a", width / 3, height / 2, (2 * width) / 3, height / 2);
      break;

    case "MW": // Malawi
      fillRect("#000000", 0, 0, width, height / 3);
      fillRect("#ce1126", 0, height / 3, width, height / 3);
      fillRect("#339e35", 0, (2 * height) / 3, width, height / 3);
      drawCircle(width / 2, height * 0.28, height * 0.12, "#ce1126");
      break;

    case "ML": // Mali
      fillRect("#14b53a", 0, 0, width / 3, height);
      fillRect("#fcd116", width / 3, 0, width / 3, height);
      fillRect("#ce1126", (2 * width) / 3, 0, width / 3, height);
      break;

    case "MR": // Mauritanie
      fillRect("#00a950", 0, 0, width, height);
      fillRect("#d01c1f", 0, 0, width, height * 0.18);
      fillRect("#d01c1f", 0, height * 0.82, width, height * 0.18);
      drawCrescent(width / 2, height / 2 + height * 0.02, height * 0.16, -height * 0.04, "#fcd116", "#00a950");
      drawStar(width / 2, height / 2 - height * 0.04, 5, height * 0.07, height * 0.03, "#fcd116");
      break;

    case "MU": // Maurice
      fillRect("#ea2839", 0, 0, width, height / 4);
      fillRect("#1a206d", 0, height / 4, width, height / 4);
      fillRect("#ffd500", 0, height / 2, width, height / 4);
      fillRect("#00a04d", 0, (3 * height) / 4, width, height / 4);
      break;

    case "MA": // Maroc
      fillRect("#c1272d", 0, 0, width, height);
      drawStar(width / 2, height / 2, 5, height * 0.22, height * 0.09, "#006233");
      drawStar(width / 2, height / 2, 5, height * 0.18, height * 0.075, "#c1272d");
      break;

    case "MZ": // Mozambique
      fillRect("#006600", 0, 0, width, height * 0.34);
      fillRect("#ffffff", 0, height * 0.34, width, height * 0.32);
      fillRect("#000000", 0, height * 0.38, width, height * 0.24);
      fillRect("#ffcc00", 0, height * 0.66, width, height * 0.34);
      drawTriangleLeft("#cc0000", 0.44);
      drawStar(width * 0.15, height / 2, 5, height * 0.12, height * 0.05, "#ffcc00");
      break;

    case "NA": // Namibie
      fillRect("#003580", 0, 0, width, height);
      ctx.beginPath();
      ctx.moveTo(0, height); ctx.lineTo(width, 0); ctx.lineTo(width, height); ctx.closePath();
      ctx.fillStyle = "#009543"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.85); ctx.lineTo(width * 0.85, 0); ctx.lineTo(width, 0); ctx.lineTo(width, height * 0.15);
      ctx.lineTo(width * 0.15, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.9); ctx.lineTo(width * 0.9, 0); ctx.lineTo(width * 0.98, 0); ctx.lineTo(width, height * 0.08);
      ctx.lineTo(width * 0.1, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#d21034"; ctx.fill();
      drawCircle(width * 0.22, height * 0.28, height * 0.11, "#ffce00");
      break;

    case "NE": // Niger
      fillRect("#e05206", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#0db02b", 0, (2 * height) / 3, width, height / 3);
      drawCircle(width / 2, height / 2, height * 0.12, "#e05206");
      break;

    case "NG": // Nigéria
      fillRect("#008751", 0, 0, width / 3, height);
      fillRect("#ffffff", width / 3, 0, width / 3, height);
      fillRect("#008751", (2 * width) / 3, 0, width / 3, height);
      break;

    case "RW": // Rwanda
      fillRect("#00a1de", 0, 0, width, height * 0.5);
      fillRect("#fad201", 0, height * 0.5, width, height * 0.25);
      fillRect("#20603d", 0, height * 0.75, width, height * 0.25);
      drawCircle(width * 0.82, height * 0.25, height * 0.12, "#fad201");
      break;

    case "ST": // Sao Tomé-et-Principe
      fillRect("#12ad2b", 0, 0, width, height * 0.28);
      fillRect("#ffce00", 0, height * 0.28, width, height * 0.44);
      fillRect("#12ad2b", 0, height * 0.72, width, height * 0.28);
      drawTriangleLeft("#d21034", 0.35);
      drawStar(width * 0.55, height / 2, 5, height * 0.1, height * 0.04, "#000000");
      drawStar(width * 0.78, height / 2, 5, height * 0.1, height * 0.04, "#000000");
      break;

    case "SN": // Sénégal
      fillRect("#00853f", 0, 0, width / 3, height);
      fillRect("#fdef42", width / 3, 0, width / 3, height);
      fillRect("#e31b23", (2 * width) / 3, 0, width / 3, height);
      drawStar(width / 2, height / 2, 5, height * 0.14, height * 0.06, "#00853f");
      break;

    case "SC": // Seychelles
      fillRect("#007a3d", 0, 0, width, height);
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(0, 0); ctx.lineTo(width / 3, 0); ctx.closePath();
      ctx.fillStyle = "#003d88"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(width / 3, 0); ctx.lineTo((2 * width) / 3, 0); ctx.closePath();
      ctx.fillStyle = "#fed141"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo((2 * width) / 3, 0); ctx.lineTo(width, 0); ctx.lineTo(width, height / 3); ctx.closePath();
      ctx.fillStyle = "#d92323"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(width, height / 3); ctx.lineTo(width, (2 * height) / 3); ctx.closePath();
      ctx.fillStyle = "#ffffff"; ctx.fill();
      break;

    case "SL": // Sierra Leone
      fillRect("#1eb53a", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#0072c6", 0, (2 * height) / 3, width, height / 3);
      break;

    case "SO": // Somalie
      fillRect("#4189dd", 0, 0, width, height);
      drawStar(width / 2, height / 2, 5, height * 0.22, height * 0.09, "#ffffff");
      break;

    case "ZA": // Afrique du Sud
      fillRect("#e03c31", 0, 0, width, height / 2);
      fillRect("#001489", 0, height / 2, width, height / 2);
      // Gold triangle outline
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(width * 0.44, height / 2); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#ffb612"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, height * 0.15); ctx.lineTo(width * 0.32, height / 2); ctx.lineTo(0, height * 0.85); ctx.closePath();
      ctx.fillStyle = "#000000"; ctx.fill();
      // Green Y-band
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(width * 0.2, 0); ctx.lineTo(width * 0.55, height * 0.42); ctx.lineTo(width, height * 0.42);
      ctx.lineTo(width, height * 0.58); ctx.lineTo(width * 0.55, height * 0.58); ctx.lineTo(width * 0.2, height);
      ctx.lineTo(0, height); ctx.lineTo(width * 0.38, height / 2); ctx.closePath();
      ctx.fillStyle = "#007749"; ctx.fill();
      break;

    case "SS": // Soudan du Sud
      fillRect("#000000", 0, 0, width, height * 0.32);
      fillRect("#ffffff", 0, height * 0.32, width, height * 0.36);
      fillRect("#da121a", 0, height * 0.36, width, height * 0.28);
      fillRect("#0f47af", 0, height * 0.68, width, height * 0.32);
      drawTriangleLeft("#0f47af", 0.42);
      drawStar(width * 0.15, height / 2, 5, height * 0.11, height * 0.045, "#fcdd09", 0);
      break;

    case "SD": // Soudan
      fillRect("#d21034", 0, 0, width, height / 3);
      fillRect("#ffffff", 0, height / 3, width, height / 3);
      fillRect("#000000", 0, (2 * height) / 3, width, height / 3);
      drawTriangleLeft("#007229", 0.38);
      break;

    case "TZ": // Tanzanie
      fillRect("#1eb53a", 0, 0, width, height);
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(width, 0); ctx.lineTo(width, height); ctx.closePath();
      ctx.fillStyle = "#00a3e0"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.76); ctx.lineTo(width * 0.76, 0); ctx.lineTo(width, 0); ctx.lineTo(width, height * 0.24);
      ctx.lineTo(width * 0.24, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#ffcd00"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, height * 0.83); ctx.lineTo(width * 0.83, 0); ctx.lineTo(width * 0.94, 0); ctx.lineTo(width, height * 0.17);
      ctx.lineTo(width * 0.17, height); ctx.lineTo(0, height); ctx.closePath();
      ctx.fillStyle = "#000000"; ctx.fill();
      break;

    case "TG": // Togo
      for (let i = 0; i < 5; i++) fillRect(i % 2 === 0 ? "#006a4e" : "#ffce00", 0, (i * height) / 5, width, height / 5);
      fillRect("#d21034", 0, 0, width * 0.36, (3 * height) / 5);
      drawStar((width * 0.36) / 2, (1.5 * height) / 5, 5, height * 0.14, height * 0.06, "#ffffff");
      break;

    case "TN": // Tunisie
      fillRect("#e70013", 0, 0, width, height);
      drawCircle(width / 2, height / 2, height * 0.25, "#ffffff");
      drawCrescent(width / 2 + height * 0.02, height / 2, height * 0.18, height * 0.045, "#e70013", "#ffffff");
      drawStar(width / 2 + height * 0.06, height / 2, 5, height * 0.08, height * 0.035, "#e70013", 0);
      break;

    case "UG": // Ouganda
      for (let i = 0; i < 6; i++) {
        const uColors = ["#000000", "#fcdc04", "#d90000"];
        fillRect(uColors[i % 3], 0, (i * height) / 6, width, height / 6);
      }
      drawCircle(width / 2, height / 2, height * 0.17, "#ffffff");
      drawCircle(width / 2, height / 2, height * 0.08, "#000000");
      break;

    case "ZM": // Zambie
      fillRect("#198a00", 0, 0, width, height);
      const zBoxW = width * 0.32;
      const zBoxH = height * 0.55;
      const zX = width - zBoxW;
      const zY = height - zBoxH;
      fillRect("#de2010", zX, zY, zBoxW / 3, zBoxH);
      fillRect("#000000", zX + zBoxW / 3, zY, zBoxW / 3, zBoxH);
      fillRect("#ef7d00", zX + (2 * zBoxW) / 3, zY, zBoxW / 3, zBoxH);
      drawCircle(zX + zBoxW / 2, zY - height * 0.18, height * 0.12, "#ef7d00");
      break;

    case "ZW": // Zimbabwe
      const zwColors = ["#319200", "#ffd200", "#de2010", "#000000", "#de2010", "#ffd200", "#319200"];
      for (let i = 0; i < 7; i++) fillRect(zwColors[i], 0, (i * height) / 7, width, height / 7);
      drawTriangleLeft("#ffffff", 0.45);
      drawStar(width * 0.15, height / 2, 5, height * 0.13, height * 0.055, "#de2010");
      break;

    default:
      // Neutral pan-African default
      fillRect("#0284c7", 0, 0, width, height);
      break;
  }

  return canvas;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

function computeFeatureBounds(feature: any): Bounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  function process(coords: any) {
    if (typeof coords[0] === "number") {
      const [x, y] = coords;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    } else {
      for (const c of coords) process(c);
    }
  }
  process(feature.geometry.coordinates);
  return { minX, maxX, minY, maxY, width: maxX - minX || 1, height: maxY - minY || 1 };
}

function countryGlowTexture(hex: number, size = 128): THREE.CanvasTexture {
  const color = new THREE.Color(hex);
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.8)`);
  gradient.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.26)`);
  gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Mount interactive 3D Country Map with draped Flag Texture
 */
export async function mountCountry3DMap(container: HTMLElement, iso3: string, iso2: string, profile: any) {
  container.innerHTML = "";
  const rect = container.getBoundingClientRect();
  const width = Math.max(rect.width, 320);
  const height = Math.max(rect.height || 380, 320);

  // Load geojson
  let geo: any = null;
  try {
    const res = await fetch("/data/africa.geojson");
    if (res.ok) geo = await res.json();
  } catch (e) {
    console.warn("Unable to fetch africa.geojson", e);
  }

  let feature = geo?.features?.find((f: any) => f.properties?.["ISO3166-1-Alpha-3"] === iso3);

  // If no feature (e.g. island states), create a circular procedural polygon
  if (!feature && profile.lat != null && profile.lng != null) {
    const r = 0.8;
    const ring: [number, number][] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i * Math.PI * 2) / 32;
      ring.push([profile.lng + Math.cos(a) * r, profile.lat + Math.sin(a) * r]);
    }
    feature = {
      type: "Feature",
      properties: { "ISO3166-1-Alpha-3": iso3 },
      geometry: { type: "Polygon", coordinates: [ring] }
    };
  }

  // Create Scene
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  camera.position.set(0, 0, 15);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.appendChild(renderer.domElement);

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
  dirLight.position.set(10, 15, 20);
  dirLight.castShadow = true;
  scene.add(dirLight);

  const rimLight = new THREE.PointLight(0x38bdf8, 2.5, 30);
  rimLight.position.set(-10, -5, 10);
  scene.add(rimLight);

  // Flag texture
  const flagCanvas = generateFlagCanvas(iso3, iso2, 1024, 680);
  const flagTexture = new THREE.CanvasTexture(flagCanvas);
  flagTexture.wrapS = THREE.ClampToEdgeWrapping;
  flagTexture.wrapT = THREE.ClampToEdgeWrapping;
  flagTexture.generateMipmaps = true;
  flagTexture.minFilter = THREE.LinearMipmapLinearFilter;

  // Build Extruded 3D Shapes
  const group = new THREE.Group();
  scene.add(group);

  if (feature) {
    const bounds = computeFeatureBounds(feature);
    const maxDim = Math.max(bounds.width, bounds.height);
    const scale = 7.5 / maxDim;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;

    const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;

    const shapes: THREE.Shape[] = [];
    polygons.forEach((poly: any) => {
      const outerRing = poly[0];
      if (!outerRing || outerRing.length < 3) return;

      const shape = new THREE.Shape();
      outerRing.forEach(([x, y]: [number, number], index: number) => {
        const sx = (x - cx) * scale;
        const sy = (y - cy) * scale;
        if (index === 0) shape.moveTo(sx, sy);
        else shape.lineTo(sx, sy);
      });

      // Holes
      for (let h = 1; h < poly.length; h++) {
        const holeRing = poly[h];
        if (holeRing && holeRing.length >= 3) {
          const path = new THREE.Path();
          holeRing.forEach(([hx, hy]: [number, number], hIndex: number) => {
            const hsx = (hx - cx) * scale;
            const hsy = (hy - cy) * scale;
            if (hIndex === 0) path.moveTo(hsx, hsy);
            else path.lineTo(hsx, hsy);
          });
          shape.holes.push(path);
        }
      }
      shapes.push(shape);
    });

    // Custom UV Mapping for ExtrudeGeometry to map the flag seamlessly across the bounds
    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: 0.55,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.08,
      bevelThickness: 0.08,
      UVGenerator: {
        generateTopUV: (geometry, vertices, indexA, indexB, indexC) => {
          const ax = vertices[indexA * 3], ay = vertices[indexA * 3 + 1];
          const bx = vertices[indexB * 3], by = vertices[indexB * 3 + 1];
          const cx_ = vertices[indexC * 3], cy_ = vertices[indexC * 3 + 1];
          const halfW = (bounds.width * scale) / 2;
          const halfH = (bounds.height * scale) / 2;
          return [
            new THREE.Vector2((ax + halfW) / (2 * halfW), (ay + halfH) / (2 * halfH)),
            new THREE.Vector2((bx + halfW) / (2 * halfW), (by + halfH) / (2 * halfH)),
            new THREE.Vector2((cx_ + halfW) / (2 * halfW), (cy_ + halfH) / (2 * halfH))
          ];
        },
        generateSideWallUV: () => [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(1, 0),
          new THREE.Vector2(1, 1),
          new THREE.Vector2(0, 1)
        ]
      }
    };

    const sideMaterial = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.4,
      metalness: 0.3
    });

    const topMaterial = new THREE.MeshStandardMaterial({
      map: flagTexture,
      roughness: 0.35,
      metalness: 0.15,
      bumpScale: 0.02
    });

    shapes.forEach((shape) => {
      const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
      const mesh = new THREE.Mesh(geo, [topMaterial, sideMaterial]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      // Liseré néon lumineux tout autour du pays
      const edges = new THREE.EdgesGeometry(geo, 25);
      const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 }));
      group.add(line);
    });

    // Socle / Halo réfléchissant sous le pays
    const glowGeo = new THREE.PlaneGeometry(16, 16);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.12,
      depthWrite: false
    });
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    glowMesh.position.z = -0.5;
    scene.add(glowMesh);
  }

  // --- Décor holographique : halo, anneaux gravitationnels, particules ------
  const glowBack = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: countryGlowTexture(0x2563eb),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glowBack.scale.setScalar(26);
  glowBack.position.z = -3.2;
  scene.add(glowBack);

  const ringTiltGroup = new THREE.Group();
  ringTiltGroup.position.z = -0.4;
  scene.add(ringTiltGroup);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.3, 0.05, 8, 128),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.5, depthWrite: false })
  );
  ringTiltGroup.add(innerRing);

  const segmentRing = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 0.04, 8, 28, Math.PI * 0.38),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.42, depthWrite: false })
    );
    arc.rotation.z = (i * Math.PI) / 2;
    segmentRing.add(arc);
  }
  ringTiltGroup.add(segmentRing);

  // Particules montantes autour du pays.
  const dustCount = 26;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const dustSeeds: { angle: number; radius: number; speed: number; offset: number; z: number }[] = [];
  const dustCyan = new THREE.Color(0x7dd3fc);
  const dustGold = new THREE.Color(0xfbbf24);
  for (let i = 0; i < dustCount; i++) {
    dustSeeds.push({
      angle: Math.random() * Math.PI * 2,
      radius: 4.2 + Math.random() * 5.2,
      speed: 0.04 + Math.random() * 0.05,
      offset: Math.random(),
      z: -2.4 + Math.random() * 3.4,
    });
    const blend = dustCyan.clone().lerp(dustGold, Math.random());
    dustColors[i * 3] = blend.r;
    dustColors[i * 3 + 1] = blend.g;
    dustColors[i * 3 + 2] = blend.b;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute("color", new THREE.BufferAttribute(dustColors, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(dust);

  // --- Flottement « drapeau » + interactions (survol, glisser, toucher) ------
  // Pas de rotation 360° (qui retournerait le drapeau) : la carte se balance
  // doucement comme un drapeau au vent (léger lacet, roulis, tangage) et lévite.
  let targetRotX = 0.24;
  let pointerRotY = 0;
  let dragRotY = 0;
  let dragRotX = 0;
  let dragVelocityY = 0;
  let isDragging = false;
  let dragPointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const onPointerDown = (e: PointerEvent) => {
    isDragging = true;
    dragPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragVelocityY = 0;
    try {
      container.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const b = container.getBoundingClientRect();
    if (!b.width || !b.height) return;
    if (isDragging && e.pointerId === dragPointerId) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      // Balancement borné : la carte oscille mais ne se retourne jamais.
      dragRotY = THREE.MathUtils.clamp(dragRotY + dx * 0.006, -0.75, 0.75);
      dragVelocityY = dx * 0.006;
      dragRotX = THREE.MathUtils.clamp(dragRotX + dy * 0.004, -0.22, 0.32);
      return;
    }
    const nx = ((e.clientX - b.left) / b.width) * 2 - 1;
    const ny = -(((e.clientY - b.top) / b.height) * 2 - 1);
    pointerRotY = nx * 0.36;
    targetRotX = 0.24 - ny * 0.26;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== dragPointerId) return;
    isDragging = false;
    dragPointerId = null;
    try {
      container.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerLeave = () => {
    if (isDragging) return;
    pointerRotY = 0;
    targetRotX = 0.24;
  };

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", onPointerUp);
  container.addEventListener("pointercancel", onPointerUp);
  container.addEventListener("pointerleave", onPointerLeave);

  // --- Boucle d'animation -----------------------------------------------------
  let animId = 0;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastTime = performance.now();
  let elapsed = 0;

  const renderFrame = (delta: number) => {
    const time = elapsed;

    if (!isDragging) {
      // Retour élastique du balancement laissé par un glissement.
      dragVelocityY *= Math.pow(0.9, delta * 60);
      dragRotY = THREE.MathUtils.clamp(dragRotY + dragVelocityY * delta * 60, -0.75, 0.75);
      dragRotY *= Math.pow(0.94, delta * 60);
      dragRotX *= Math.pow(0.94, delta * 60);
    }

    // Flottement « drapeau » : lévitation, lacet et roulis sinusoïdaux doux.
    const swayY = Math.sin(time * 0.8) * 0.32 + Math.sin(time * 0.34 + 0.8) * 0.08;
    const rollZ = Math.sin(time * 0.95 + 0.4) * 0.07;
    const pitchX = Math.sin(time * 0.68 + 1.1) * 0.05;
    group.position.y = Math.sin(time * 1.55) * 0.26;
    group.position.z = Math.sin(time * 1.25 + 0.6) * 0.2;
    group.position.x = Math.sin(time * 0.62) * 0.14;

    const desiredRotY = swayY + pointerRotY + dragRotY;
    const desiredRotX = targetRotX + pitchX + dragRotX;
    group.rotation.x += (desiredRotX - group.rotation.x) * Math.min(1, delta * 5);
    group.rotation.y += (desiredRotY - group.rotation.y) * Math.min(1, delta * 5);
    // Roulis doux : la carte se penche comme un drapeau qui ondule (jamais retournée).
    group.rotation.z += (rollZ - group.rotation.z) * Math.min(1, delta * 4);

    glowBack.material.opacity = 0.46 + Math.sin(time * 0.9) * 0.1;
    innerRing.rotation.z = time * 0.42;
    segmentRing.rotation.z = -time * 0.3;
    ringTiltGroup.rotation.x = Math.sin(time * 0.45) * 0.08;
    ringTiltGroup.rotation.y = Math.cos(time * 0.38) * 0.06;
    ringTiltGroup.scale.setScalar(1 + Math.sin(time * 1.2) * 0.012);

    const dustAttr = dustGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      const seed = dustSeeds[i];
      const t = (seed.offset + time * seed.speed) % 1;
      const y = -5.2 + t * 10.4;
      const angle = seed.angle + time * 0.22;
      const radius = seed.radius * (0.8 + Math.sin(t * Math.PI) * 0.3);
      dustAttr.setXYZ(i, Math.cos(angle) * radius, y, seed.z + Math.sin(angle) * radius * 0.25);
    }
    dustAttr.needsUpdate = true;
  };

  const animate = (now: number) => {
    animId = requestAnimationFrame(animate);
    const delta = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;
    renderFrame(delta);
    renderer.render(scene, camera);
  };

  if (reduceMotion) {
    // Image fixe pour les utilisateurs qui demandent moins de mouvement.
    renderFrame(0.016);
    renderer.render(scene, camera);
  } else {
    animId = requestAnimationFrame(animate);
  }

  // --- Redimensionnement -----------------------------------------------------
  const resizeObserver = new ResizeObserver(() => {
    const b = container.getBoundingClientRect();
    if (!b.width || !b.height) return;
    camera.aspect = b.width / b.height;
    camera.updateProjectionMatrix();
    renderer.setSize(b.width, b.height);
    if (reduceMotion) renderer.render(scene, camera);
  });
  resizeObserver.observe(container);

  return () => {
    cancelAnimationFrame(animId);
    resizeObserver.disconnect();
    container.removeEventListener("pointerdown", onPointerDown);
    container.removeEventListener("pointermove", onPointerMove);
    container.removeEventListener("pointerup", onPointerUp);
    container.removeEventListener("pointercancel", onPointerUp);
    container.removeEventListener("pointerleave", onPointerLeave);
    renderer.dispose();
  };
}
