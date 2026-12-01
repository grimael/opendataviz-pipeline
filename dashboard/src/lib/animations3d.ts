/**
 * Motion for OpenDataViz.
 *
 * Principles:
 * - Never hide content that JS cannot reveal.
 * - Opt-in via `data-reveal` / `data-tilt-3d`.
 * - Respect `prefers-reduced-motion`, coarse pointers and small screens.
 * - Animate only compositor-friendly properties (opacity, transform, filter).
 */

export function init3DExperience() {
  if (typeof window === "undefined") return;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return;

  initScrollProgress();
  initReveal();
  initTilt();
}

function initScrollProgress() {
  if (document.getElementById("scroll-progress")) return;
  const bar = document.createElement("div");
  bar.id = "scroll-progress";
  bar.setAttribute("aria-hidden", "true");
  bar.className =
    "fixed left-0 top-0 z-[70] h-[2px] w-full origin-left scale-x-0 bg-gradient-to-r from-blue-700 via-blue-500 to-amber-500 transition-transform duration-150";
  document.body.appendChild(bar);

  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = `scaleX(${ratio})`;
    ticking = false;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    },
    { passive: true },
  );
  update();
}

function initReveal() {
  const targets = [...document.querySelectorAll<HTMLElement>("[data-reveal], .reveal-stagger")];
  if (!targets.length) return;

  if (!("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        el.classList.add("is-visible");
        el.classList.remove("reveal");
        observer.unobserve(el);
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
  );

  targets.forEach((el) => {
    if (!el.classList.contains("reveal-stagger")) el.classList.add("reveal");
    observer.observe(el);
  });
}

function initTilt() {
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  const wide = window.matchMedia("(min-width: 1024px)").matches;
  if (!finePointer || !wide) return;

  const selector = ".kpi-tile, [data-tilt-3d]";
  document.querySelectorAll<HTMLElement>(selector).forEach(setupElement);

  function setupElement(el: HTMLElement) {
    if (el.dataset.tilt3dReady || el.closest("#map, #country-map, #selection-bar, table, form")) return;
    el.dataset.tilt3dReady = "true";

    let rect = el.getBoundingClientRect();
    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const render = () => {
      currentX += (targetX - currentX) * 0.18;
      currentY += (targetY - currentY) * 0.18;
      el.style.transform = `perspective(1200px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg)`;
      if (Math.abs(targetX - currentX) > 0.03 || Math.abs(targetY - currentY) > 0.03) {
        frame = requestAnimationFrame(render);
      } else {
        frame = 0;
      }
    };

    el.addEventListener("pointerenter", () => {
      rect = el.getBoundingClientRect();
    });
    el.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      targetX = -y * 1.6;
      targetY = x * 1.6;
      if (!frame) frame = requestAnimationFrame(render);
    });
    el.addEventListener("pointerleave", () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      targetX = 0;
      targetY = 0;
      currentX = 0;
      currentY = 0;
      el.style.transform = "";
    });
  }
}
