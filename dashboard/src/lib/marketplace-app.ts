import { API_BASE_URL } from "./config";

const dot = document.getElementById("marketplace-api-dot");
const status = document.getElementById("marketplace-api-status");
const version = document.getElementById("marketplace-version");
const countries = document.getElementById("marketplace-countries");
const indicators = document.getElementById("marketplace-indicators");

function setStatus(ok: boolean, label: string) {
  if (dot) {
    dot.className = `w-2 h-2 rounded-full ${ok ? "bg-health" : "bg-gold"}`;
  }
  if (status) status.textContent = label;
}

async function loadMeta() {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/meta`);
    if (!response.ok) {
      setStatus(false, "Indisponible");
      return;
    }
    const meta = await response.json();
    setStatus(true, "Opérationnelle");
    if (version) version.textContent = `v${meta.version} · ${meta.status}`;
    if (countries) countries.textContent = String(meta.coverage?.countries ?? "—");
    if (indicators) indicators.textContent = String(meta.coverage?.indicators ?? "—");
  } catch {
    setStatus(false, "Indisponible");
    if (version) version.textContent = "v1";
  }
}

loadMeta();
