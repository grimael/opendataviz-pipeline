import { searchCountries, type CountryIndexEntry } from "./countries";

declare global {
  interface Window {
    __openCountry?: (iso3: string, indicatorKey?: string) => void;
  }
}

const input = document.getElementById("global-country-search") as HTMLInputElement | null;
const results = document.getElementById("global-country-search-results");
const panel = document.getElementById("global-search-panel");
const toggle = document.getElementById("global-search-toggle");
const status = document.getElementById("global-country-search-status");

if (input && results && panel) {
  let matches: CountryIndexEntry[] = [];
  let activeIndex = -1;

  const isMobileLayout = () => window.matchMedia("(max-width: 639px)").matches;

  function close(clear = false) {
    results!.classList.add("hidden");
    input!.setAttribute("aria-expanded", "false");
    input!.removeAttribute("aria-activedescendant");
    activeIndex = -1;
    panel!.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
    if (clear) {
      results!.replaceChildren();
      matches = [];
    }
  }

  function open() {
    if (!matches.length && !input!.value.trim()) return;
    results!.classList.remove("hidden");
    input!.setAttribute("aria-expanded", "true");
  }

  function navigate(iso3: string) {
    close(true);
    input!.value = "";
    if (window.__openCountry) {
      window.__openCountry(iso3);
    } else {
      window.location.href = `/country/${iso3}/`;
    }
  }

  function syncActive() {
    const options = [...results!.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    options.forEach((option, index) => {
      const selected = index === activeIndex;
      option.setAttribute("aria-selected", String(selected));
      option.classList.toggle("is-active", selected);
      if (selected) {
        input!.setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest" });
      }
    });
    if (activeIndex === -1) input!.removeAttribute("aria-activedescendant");
  }

  function render(query: string) {
    const trimmed = query.trim();
    if (!trimmed) {
      close(true);
      if (status) status.textContent = "";
      return;
    }

    matches = searchCountries(trimmed, 6);
    activeIndex = matches.length ? 0 : -1;

    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "px-3.5 py-3 text-sm text-muted";
      empty.textContent = `Aucun pays ne correspond à « ${trimmed} ».`;
      results!.replaceChildren(empty);
      if (status) status.textContent = "Aucun pays trouvé.";
    } else {
      const fragment = document.createDocumentFragment();
      matches.forEach((country, index) => {
        const option = document.createElement("button");
        option.type = "button";
        option.id = `global-country-option-${index}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.dataset.iso3 = country.iso3;
        option.className =
          "w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 transition-colors";
        const left = document.createElement("span");
        left.className = "min-w-0 flex items-center gap-2";
        const flag = document.createElement("span");
        flag.className = "font-mono text-2xs text-slate-500 bg-slate-100 rounded px-1.5 py-0.5";
        flag.textContent = country.iso3;
        const name = document.createElement("span");
        name.className = "font-semibold text-slate-800 truncate";
        name.textContent = country.name;
        left.append(flag, name);
        const region = document.createElement("span");
        region.className = "text-2xs text-slate-500 shrink-0";
        region.textContent = country.region;
        option.append(left, region);
        option.addEventListener("mousedown", (event) => event.preventDefault());
        option.addEventListener("click", () => navigate(country.iso3));
        fragment.append(option);
      });
      results!.replaceChildren(fragment);
      if (status) status.textContent = `${matches.length} pays trouvé${matches.length > 1 ? "s" : ""}.`;
    }

    open();
    syncActive();
  }

  input.addEventListener("input", () => render(input.value));
  input.addEventListener("focus", () => {
    if (input.value.trim()) render(input.value);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      if (!matches.length) return;
      event.preventDefault();
      activeIndex = (activeIndex + 1) % matches.length;
      syncActive();
    } else if (event.key === "ArrowUp") {
      if (!matches.length) return;
      event.preventDefault();
      activeIndex = (activeIndex - 1 + matches.length) % matches.length;
      syncActive();
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && matches[activeIndex]) {
        event.preventDefault();
        navigate(matches[activeIndex].iso3);
      } else if (matches.length === 1) {
        event.preventDefault();
        navigate(matches[0].iso3);
      }
    } else if (event.key === "Escape") {
      close(true);
      input.blur();
    } else if (event.key === "Tab") {
      close();
    }
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Node)) return;
    if (!panel.contains(event.target) && event.target !== toggle) close();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    const typing =
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      reveal();
      input.focus();
      input.select();
    } else if (event.key === "/" && !typing) {
      event.preventDefault();
      reveal();
      input.focus();
    }
  });

  function reveal() {
    if (isMobileLayout()) {
      panel!.classList.add("is-open");
      toggle?.setAttribute("aria-expanded", "true");
    }
  }

  toggle?.addEventListener("click", () => {
    const open = panel!.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      input.focus();
    } else {
      close();
    }
  });

  window.matchMedia("(min-width: 640px)").addEventListener("change", () => {
    panel!.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
  });
}
