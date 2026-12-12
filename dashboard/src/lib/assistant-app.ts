declare global {
  interface Window {
    __API_BASE_URL__: string;
  }
}

import { normalizeCharts, type ChartSpec } from "./chat-chart-spec";

const API_BASE_URL = window.__API_BASE_URL__;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ToolTrace {
  name: string;
}

interface Citation {
  label: string;
  kind: string;
  url: string | null;
}

interface CopilotResponse {
  answer: string;
  citations?: Citation[];
  tools_used?: unknown;
  intent?: string;
  mode?: string;
}

interface AgentChatResponse {
  reply: string;
  tool_calls?: unknown;
  citations?: unknown;
  charts?: unknown;
}

const TOOL_LABELS: Record<string, string> = {
  latest_indicator: "Dernières valeurs",
  country_intelligence: "Digital twin",
  projections: "Projections fiables",
  list_indicators: "Liste des indicateurs",
  list_countries: "Liste des pays",
  get_indicator_timeseries: "Série temporelle",
  get_indicator_ranking: "Classement",
  get_projections: "Projections fiables",
  get_country_profile: "Fiche pays",
  compare_countries: "Comparaison de pays",
  get_data_quality: "Qualité des données",
  get_indicator_growth: "Croissance / CAGR",
  get_regional_aggregate: "Agrégat régional",
  get_correlation: "Corrélation",
  get_outliers: "Valeurs atypiques",
  get_top_movers: "Plus fortes évolutions",
  get_coverage: "Couverture des données",
  get_country_intelligence: "Digital twin",
  make_chart: "Graphique",
  search_documentation: "Documentation",
  run_sql: "Requête SQL",
};

const ICON_COPY = `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></g></svg>`;
const ICON_CHECK = `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_ARROW = `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true" class="shrink-0 text-cyan/70"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_EXTERNAL = `<svg width="9" height="9" viewBox="0 0 24 24" aria-hidden="true" class="shrink-0 text-muted/60"><path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

let history: ChatMessage[] = [];
let sending = false;

const messagesEl = document.getElementById("chat-messages") as HTMLDivElement;
const emptyEl = document.getElementById("chat-empty") as HTMLDivElement;
const form = document.getElementById("chat-form") as HTMLFormElement;
const input = document.getElementById("chat-input") as HTMLTextAreaElement;
const sendBtn = document.getElementById("chat-send") as HTMLButtonElement;
const sendIcon = document.getElementById("chat-send-icon") as unknown as SVGElement;
const sendSpinner = document.getElementById("chat-send-spinner") as unknown as SVGElement;
const resetBtn = document.getElementById("chat-reset") as HTMLButtonElement;

// The header used to claim "En ligne" unconditionally. Probe the API instead
// so the status is truthful and the failure state is explicit.
const statusEl = document.getElementById("assistant-status");
const statusLabel = document.getElementById("assistant-status-label");
const statusDot = document.getElementById("assistant-status-dot");

async function checkApiStatus(): Promise<boolean> {
  if (!statusEl || !statusLabel || !statusDot) return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    statusLabel.textContent = "En ligne";
    statusEl.className =
      "inline-flex items-center gap-1 border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300";
    statusDot.className = "h-1.5 w-1.5 bg-emerald-400";
    statusEl.title = "L'API OpenDataViz répond.";
    return true;
  } catch {
    statusLabel.textContent = "Hors ligne";
    statusEl.className =
      "inline-flex items-center gap-1 border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[11px] font-bold text-amber-300";
    statusDot.className = "h-1.5 w-1.5 bg-amber-400";
    statusEl.title = "L'API est injoignable : les réponses du copilote peuvent échouer.";
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

// Probe lazily: the eager /health call used to fire on every page load and
// produced a CORS console error when the API was asleep, which Lighthouse
// counts under "errors in console". The dock now asks for a check when it is
// opened for the first time.
let statusChecked = false;
function ensureApiStatus() {
  if (statusChecked) return;
  statusChecked = true;
  void checkApiStatus();
}
window.addEventListener("copilot:open", ensureApiStatus);
input?.addEventListener("focus", ensureApiStatus, { once: true });

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Minimal, safe markdown: everything is escaped first, then only a small
// subset of formatting is reintroduced (**bold**, bullet / numbered lists).
// The backend prompt asks for this subset; as a fallback headings are
// downgraded to bold text and horizontal rules are dropped, so an occasional
// slip still renders cleanly instead of leaking raw syntax.
function renderMarkdown(text: string): string {
  const escaped = escapeHtml(text);
  const lines = escaped.split("\n");
  let html = "";
  let inList = false;
  const closeList = () => {
    if (inList) {
      html += "</ul>";
      inList = false;
    }
  };
  for (let line of lines) {
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) continue; // horizontal rule
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*)/);
    if (heading) line = `**${heading[1]}**`;

    const bulletMatch = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)/);
    if (bulletMatch) {
      if (!inList) {
        html += '<ul class="list-disc pl-4 my-1.5 space-y-0.5">';
        inList = true;
      }
      html += `<li>${bulletMatch[1]}</li>`;
    } else {
      closeList();
      html += line ? `<p>${line}</p>` : "<br/>";
    }
  }
  closeList();
  return html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function normalizeTools(raw: unknown): ToolTrace[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolTrace[] = [];
  for (const item of raw as unknown[]) {
    if (typeof item === "string" && item) {
      out.push({ name: item });
    } else if (item && typeof item === "object") {
      const name = (item as { name?: unknown }).name;
      if (typeof name === "string" && name) out.push({ name });
    }
  }
  return out;
}

function normalizeCitations(raw: unknown): Citation[] {
  if (!Array.isArray(raw)) return [];
  const out: Citation[] = [];
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const label = typeof record.label === "string" ? record.label.trim() : "";
    if (!label) continue;
    out.push({
      label,
      kind: typeof record.kind === "string" && record.kind ? record.kind : "source",
      url: typeof record.url === "string" && record.url ? record.url : null,
    });
  }
  return out;
}

// Only absolute http(s) links are rendered as anchors: citation labels/URLs
// come from the API, so a defensive protocol check avoids javascript: URLs.
function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function autoResize() {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 128)}px`;
}

function setSending(active: boolean) {
  sending = active;
  sendBtn.disabled = active;
  resetBtn.disabled = active;
  sendBtn.setAttribute("aria-busy", String(active));
  sendIcon.classList.toggle("hidden", active);
  sendSpinner.classList.toggle("hidden", !active);
}

function renderToolBadges(tools: ToolTrace[]): string {
  if (!tools.length) return "";
  const seen = new Set<string>();
  const chips = tools
    .filter((tool) => {
      if (seen.has(tool.name)) return false;
      seen.add(tool.name);
      return true;
    })
    .map((tool) => {
      const label = TOOL_LABELS[tool.name] ?? tool.name;
      return `<span class="inline-flex items-center gap-1 rounded-none border border-cyan/20 bg-cyan/10 px-2 py-0.5 text-[11px] font-semibold text-cyan">
        <svg width="9" height="9"><use href="#ic-node"/></svg>${escapeHtml(label)}
      </span>`;
    })
    .join("");
  return `<div class="flex flex-wrap items-center gap-1.5">
    <span class="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Outils</span>${chips}
  </div>`;
}

function renderCitations(citations: Citation[]): string {
  const items = citations
    .map((citation) => {
      const url = safeUrl(citation.url);
      const kind = escapeHtml(citation.kind);
      const label = escapeHtml(citation.label);
      const dotClass = citation.kind === "model" ? "bg-gold" : "bg-cyan";
      const body = `<span class="h-1 w-1 shrink-0 rounded-full ${dotClass}"></span>
        <span class="max-w-[16rem] truncate">${label}</span>
        <span class="text-[11px] uppercase tracking-[0.1em] text-muted/60">${kind}</span>`;
      if (url) {
        return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${label} — ${kind}" class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-cyan/40 hover:text-ink">${body}${ICON_EXTERNAL}</a>`;
      }
      return `<span class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted">${body}</span>`;
    })
    .join("");
  if (!items) return "";
  return `<div class="flex flex-wrap items-center gap-1.5">
    <span class="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Sources</span>${items}
  </div>`;
}

function buildFollowUps(intent: string): string[] {
  switch (intent) {
    case "profile":
      return [
        "Compare ce pays avec deux voisins",
        "Quelles sont ses projections à 2030 ?",
        "Quel est son score de qualité des données ?",
      ];
    case "compare":
      return [
        "Quel pays arrive en tête en 2023 ?",
        "Montre l'évolution sur les 10 dernières années",
        "Quelles sont les projections pour le premier pays ?",
      ];
    case "projection":
      return [
        "Compare la projection avec la dernière valeur observée",
        "Sur quelles années le backtest est-il le plus fiable ?",
        "Quelle est la qualité des données sources ?",
      ];
    case "ranking":
      return [
        "Montre le top 10 complet",
        "Compare le premier et le dernier du classement",
        "Quelle est la tendance sur 10 ans ?",
      ];
    case "indicator":
      return [
        "Compare avec deux autres pays",
        "Montre la série des 10 dernières années",
        "Quelles sont les projections à 2030 ?",
      ];
    default:
      return [
        "Quel est le PIB du Nigeria en 2023 ?",
        "Compare l'espérance de vie entre le Kenya et le Ghana",
        "Classe les 10 pays avec le meilleur accès à internet",
      ];
  }
}

async function copyAnswer(text: string, button: HTMLButtonElement) {
  const original = `${ICON_COPY}<span>Copier</span>`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard API can be unavailable (insecure context / permission).
    try {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      document.execCommand("copy");
      helper.remove();
    } catch {
      return;
    }
  }
  button.innerHTML = `${ICON_CHECK}<span>Copié</span>`;
  button.classList.add("text-success", "border-success/40");
  window.setTimeout(() => {
    button.innerHTML = original;
    button.classList.remove("text-success", "border-success/40");
  }, 1600);
}

function appendUserMessage(text: string) {
  emptyEl.classList.add("hidden");
  const el = document.createElement("div");
  el.className = "flex justify-end rise";
  el.innerHTML = `<div class="max-w-[88%] rounded-2xl rounded-br-md bg-cyan px-4 py-2.5 text-[13px] font-medium leading-relaxed text-white sm:max-w-[75%]">${escapeHtml(text)}</div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
}

function appendAssistantMessage(
  text: string,
  tools: ToolTrace[],
  citations: Citation[],
  intent: string,
  charts: ChartSpec[] = []
) {
  emptyEl.classList.add("hidden");
  const wrap = document.createElement("div");
  wrap.className = "flex w-full flex-col items-start gap-2 rise";

  const followUps = buildFollowUps(intent);
  const followUpsHtml = followUps.length
    ? `<div class="mt-0.5 w-full rounded-xl border border-border/70 bg-surface/60 p-2">
        <div class="px-1 pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Continuer l'analyse</div>
        <div class="flex flex-col gap-0.5">
          ${followUps
            .map(
              (question) =>
                `<button type="button" data-followup="${escapeHtml(question)}" class="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[12px] font-medium text-ink/90 transition-colors hover:bg-surface-2">
                  ${ICON_ARROW}<span class="min-w-0 truncate">${escapeHtml(question)}</span>
                </button>`
            )
            .join("")}
        </div>
      </div>`
    : "";

  wrap.innerHTML = `
    ${renderToolBadges(tools)}
    <div class="flex w-full items-start gap-2.5">
      <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/10 text-cyan">
        <svg width="14" height="14"><use href="#ic-spark"/></svg>
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-[85%]">
        <div class="rounded-2xl rounded-tl-md border border-border bg-surface-2/70 px-4 py-3 text-[13px] leading-relaxed text-ink [&_li]:my-0.5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-bold [&_strong]:text-ink">
          ${renderMarkdown(text)}
        </div>
        ${charts.length ? '<div data-charts class="flex w-full flex-col gap-2"></div>' : ""}
        ${renderCitations(citations)}
        <div class="flex items-center gap-2">
          <button type="button" data-copy class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-cyan/40 hover:text-ink">
            ${ICON_COPY}<span>Copier</span>
          </button>
        </div>
        ${followUpsHtml}
      </div>
    </div>`;

  messagesEl.appendChild(wrap);
  scrollToBottom();

  const chartHost = wrap.querySelector<HTMLElement>("[data-charts]");
  if (chartHost && charts.length) {
    // Chart.js is ~200 kB: load it only when the answer actually contains a
    // chart, so a normal text answer keeps the assistant bundle small.
    void import("./chat-chart").then(({ renderChartBlock }) => {
      for (const spec of charts) chartHost.appendChild(renderChartBlock(spec));
      scrollToBottom();
    });
  }

  wrap.querySelector<HTMLButtonElement>("[data-copy]")?.addEventListener("click", (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    void copyAnswer(text, button);
  });
  wrap.querySelectorAll<HTMLButtonElement>("[data-followup]").forEach((button) => {
    button.addEventListener("click", () => {
      const question = button.dataset.followup;
      if (question) void sendMessage(question);
    });
  });
}

function appendTypingIndicator(): HTMLElement {
  emptyEl.classList.add("hidden");
  const el = document.createElement("div");
  el.className = "flex items-start gap-2.5";
  el.innerHTML = `
    <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/10 text-cyan">
      <svg width="14" height="14"><use href="#ic-spark"/></svg>
    </span>
    <div class="flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-border bg-surface-2/70 px-4 py-3">
      <span class="flex items-center gap-1">
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-cyan" style="animation-delay:0ms"></span>
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-cyan" style="animation-delay:150ms"></span>
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-cyan" style="animation-delay:300ms"></span>
      </span>
      <span class="text-[11.5px] text-muted">Interrogation de l'entrepôt…</span>
    </div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

interface StreamingView {
  setBody: (text: string) => void;
  setTools: (tools: ToolTrace[]) => void;
  remove: () => void;
}

// Progressive assistant bubble used while the SSE stream is open. The final
// message (citations, copy action, follow-ups) replaces it on completion.
function createStreamingView(): StreamingView {
  emptyEl.classList.add("hidden");
  const wrap = document.createElement("div");
  wrap.className = "flex w-full flex-col items-start gap-2 rise";
  wrap.innerHTML = `
    <div data-tools class="hidden flex-wrap items-center gap-1.5"></div>
    <div class="flex w-full items-start gap-2.5">
      <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/10 text-cyan">
        <svg width="14" height="14"><use href="#ic-spark"/></svg>
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-[85%]">
        <div data-body class="rounded-2xl rounded-tl-md border border-border bg-surface-2/70 px-4 py-3 text-[13px] leading-relaxed text-ink [&_li]:my-0.5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-bold [&_strong]:text-ink">
          <span class="inline-flex items-center gap-2 text-[11.5px] text-muted">Interrogation de l'entrepôt…</span>
        </div>
      </div>
    </div>`;
  messagesEl.appendChild(wrap);
  scrollToBottom();

  const body = wrap.querySelector<HTMLElement>("[data-body]")!;
  const toolsEl = wrap.querySelector<HTMLElement>("[data-tools]")!;

  return {
    setBody(text: string) {
      body.innerHTML = renderMarkdown(text);
      scrollToBottom();
    },
    setTools(tools: ToolTrace[]) {
      toolsEl.classList.toggle("hidden", tools.length === 0);
      toolsEl.classList.toggle("flex", tools.length > 0);
      toolsEl.innerHTML = tools
        .map(
          (tool) =>
            `<span class="inline-flex items-center gap-1 rounded-none border border-cyan/20 bg-cyan/10 px-2 py-0.5 text-[11px] font-semibold text-cyan"><svg width="9" height="9"><use href="#ic-node"/></svg>${escapeHtml(TOOL_LABELS[tool.name] ?? tool.name)}</span>`
        )
        .join("");
    },
    remove() {
      wrap.remove();
    },
  };
}

async function tryStreamAgent(text: string, typing: HTMLElement): Promise<string | null> {
  const res = await fetch(`${API_BASE_URL}/agent/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ message: text, history: history.slice(0, -1) }),
  });
  if (!res.ok || !res.body) return null;

  typing.remove();
  const view = createStreamingView();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer = "";
  const tools: ToolTrace[] = [];
  let citations: Citation[] = [];
  let charts: ChartSpec[] = [];
  let failure: string | null = null;

  const handle = (payload: Record<string, unknown>) => {
    switch (payload.type) {
      case "delta":
        if (typeof payload.text === "string") {
          answer += payload.text;
          view.setBody(answer);
        }
        break;
      case "tool":
        if (typeof payload.name === "string" && !tools.some((tool) => tool.name === payload.name)) {
          tools.push({ name: payload.name });
          view.setTools(tools);
        }
        break;
      case "done":
        citations = normalizeCitations(payload.citations);
        charts = normalizeCharts(payload.charts);
        break;
      case "error":
        failure = typeof payload.message === "string" ? payload.message : "Le fournisseur IA n'a pas répondu.";
        break;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const chunk = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
        const line = chunk.split("\n").find((entry) => entry.startsWith("data: "));
        if (!line) continue;
        try {
          handle(JSON.parse(line.slice(6)) as Record<string, unknown>);
        } catch {
          // Keep-alive or partial frame: ignore.
        }
      }
    }
  } finally {
    view.remove();
  }

  if (failure) {
    if (answer.trim()) {
      appendAssistantMessage(answer, tools, citations, "help", charts);
      appendErrorMessage(failure);
      return answer;
    }
    throw new Error(failure);
  }
  if (!answer.trim()) throw new Error("Réponse vide");
  appendAssistantMessage(answer, tools, citations, "help", charts);
  return answer;
}

function appendErrorMessage(text: string, title = "Réponse indisponible.") {
  emptyEl.classList.add("hidden");
  const el = document.createElement("div");
  el.className = "flex items-start gap-2.5 rise";
  el.innerHTML = `
    <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-health/25 bg-health-soft text-health">
      <svg width="13" height="13"><use href="#ic-close"/></svg>
    </span>
    <div class="max-w-[85%] rounded-2xl rounded-tl-md border border-health/25 bg-health-soft/60 px-4 py-3 text-[12.5px] leading-relaxed text-health">
      <span class="font-bold">${escapeHtml(title)}</span> ${escapeHtml(text)}
    </div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
}

function rollbackUserTurn() {
  if (history[history.length - 1]?.role === "user") history.pop();
}

async function sendMessage(raw: string) {
  const text = raw.trim();
  if (sending || !text) return;
  if (text.length < 3) {
    appendErrorMessage("Pose une question d'au moins 3 caractères pour interroger l'entrepôt.", "Question trop courte");
    return;
  }

  setSending(true);
  appendUserMessage(text);
  history.push({ role: "user", content: text });
  const typing = appendTypingIndicator();

  try {
    // 1) Streaming agent: the LLM is the primary brain and answers with tools.
    try {
      const streamed = await tryStreamAgent(text, typing);
      if (streamed) {
        history.push({ role: "assistant", content: streamed });
        return;
      }
    } catch {
      // Network or stream failure: fall through to the non-streaming paths.
    }

    // 2) Non-streaming agent (same loop, useful when SSE is blocked by a proxy).
    let agentDetail = "";
    try {
      const res = await fetch(`${API_BASE_URL}/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: history.slice(0, -1) }),
      });
      typing.remove();
      if (res.ok) {
        const data = (await res.json()) as AgentChatResponse;
        const reply = typeof data.reply === "string" ? data.reply : "";
        if (reply.trim()) {
          appendAssistantMessage(
            reply,
            normalizeTools(data.tool_calls),
            normalizeCitations(data.citations),
            "help",
            normalizeCharts(data.charts)
          );
          history.push({ role: "assistant", content: reply });
          return;
        }
      } else {
        const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
        agentDetail =
          typeof body.detail === "string" ? body.detail : `Erreur ${res.status} — la question n'a pas pu être traitée.`;
      }
    } catch {
      typing.remove();
    }

    // 3) Deterministic copilot: still gives a grounded answer when the LLM is down.
    try {
      const v1 = await fetch(`${API_BASE_URL}/v1/copilot/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      typing.remove();
      if (v1.ok) {
        const body = (await v1.json()) as CopilotResponse;
        const answer = typeof body.answer === "string" ? body.answer : "";
        if (answer.trim()) {
          appendAssistantMessage(
            answer,
            normalizeTools(body.tools_used),
            normalizeCitations(body.citations),
            body.intent ?? "help"
          );
          history.push({ role: "assistant", content: answer });
          return;
        }
      }
    } catch {
      typing.remove();
    }

    appendErrorMessage(
      agentDetail || "Impossible de contacter l'API OpenDataViz. Vérifie que le service est démarré et accessible."
    );
    rollbackUserTurn();
  } finally {
    typing.remove();
    setSending(false);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (sending) return;
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  autoResize();
  void sendMessage(text);
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener("input", autoResize);

// One delegated listener covers the empty-state prompt cards, the
// "3 façons d'interroger" shortcuts and every follow-up suggestion.
document.addEventListener("click", (event) => {
  const target = event.target as Element | null;
  const trigger = target?.closest<HTMLElement>("[data-prompt]");
  if (!trigger) return;
  const question = trigger.dataset.prompt;
  if (question) void sendMessage(question);
});

resetBtn.addEventListener("click", () => {
  if (sending) return;
  history = [];
  messagesEl.innerHTML = "";
  messagesEl.appendChild(emptyEl);
  emptyEl.classList.remove("hidden");
  input.value = "";
  autoResize();
  input.focus();
});

if (window.matchMedia("(min-width: 1024px)").matches) {
  input.focus();
}

export {};
