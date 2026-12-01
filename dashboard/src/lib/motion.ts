/**
 * Micro-interactions shared by every screen.
 *
 * Everything here is progressive enhancement: markup stays readable without
 * JavaScript, animations are compositor-friendly (opacity/transform) and all
 * of it shuts down under `prefers-reduced-motion`.
 */

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function initMotionSystem() {
  if (typeof window === "undefined" || reduceMotion()) return;

  initSpotlight();
  initMagnetic();
  initSplitHeadlines();
  initHeaderState();
  initParallax();
  initCounters();
}

/** Pointer-tracked halo for `.spotlight` cards. One delegated listener. */
function initSpotlight() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  let frame = 0;
  let pending: { el: HTMLElement; x: number; y: number } | null = null;

  const flush = () => {
    frame = 0;
    if (!pending) return;
    pending.el.style.setProperty("--mx", `${pending.x}px`);
    pending.el.style.setProperty("--my", `${pending.y}px`);
    pending = null;
  };

  document.addEventListener(
    "pointermove",
    (event) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>(".spotlight");
      if (!target) return;
      const rect = target.getBoundingClientRect();
      pending = { el: target, x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (!frame) frame = requestAnimationFrame(flush);
    },
    { passive: true },
  );
}

/** Buttons that lean slightly towards the cursor. */
function initMagnetic() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const targets = document.querySelectorAll<HTMLElement>("[data-magnetic]");

  targets.forEach((el) => {
    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const render = () => {
      currentX += (targetX - currentX) * 0.2;
      currentY += (targetY - currentY) * 0.2;
      el.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0)`;
      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        frame = requestAnimationFrame(render);
      } else {
        frame = 0;
      }
    };

    el.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = el.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 8;
      targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 6;
      if (!frame) frame = requestAnimationFrame(render);
    });
    el.addEventListener("pointerleave", () => {
      targetX = 0;
      targetY = 0;
      if (!frame) frame = requestAnimationFrame(render);
    });
  });
}

/**
 * Word-by-word reveal for editorial headlines. The accessible name is kept on
 * the parent via aria-label so screen readers never read the split fragments.
 */
function initSplitHeadlines() {
  const targets = [...document.querySelectorAll<HTMLElement>("[data-split]")];
  if (!targets.length || !("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        const words = el.querySelectorAll<HTMLElement>(".split-word");
        words.forEach((word, index) => {
          word.animate(
            [
              { opacity: 0, transform: "translateY(0.55em)", filter: "blur(6px)" },
              { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
            ],
            {
              duration: 720,
              delay: index * 55,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              fill: "forwards",
            },
          );
        });
        observer.unobserve(el);
      }
    },
    { threshold: 0.2 },
  );

  targets.forEach((el) => {
    const label = el.textContent?.trim() ?? "";
    if (!label) return;
    if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", label);

    // Split text nodes only so inline styling (`<em>` accents, gradients) and
    // links inside a headline survive the reveal.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

    textNodes.forEach((node) => {
      const parts = (node.textContent ?? "").split(/(\s+)/);
      const fragment = document.createDocumentFragment();
      parts.forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
          fragment.appendChild(document.createTextNode(" "));
          return;
        }
        const span = document.createElement("span");
        span.className = "split-word";
        span.setAttribute("aria-hidden", "true");
        span.style.display = "inline-block";
        span.style.opacity = "0";
        span.textContent = part;
        fragment.appendChild(span);
      });
      node.replaceWith(fragment);
    });

    observer.observe(el);
  });
}

/** Compact the header once the page starts scrolling. */
function initHeaderState() {
  const header = document.getElementById("app-header");
  if (!header) return;
  let ticking = false;
  const update = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 8);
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

  // Publish the real header height so secondary sticky bars can sit right
  // below it. The mobile header has a second nav row, so a hard-coded Tailwind
  // offset drifted by ~10px between 375px and 1024px.
  const syncHeight = () => {
    document.documentElement.style.setProperty("--header-h", `${header.offsetHeight}px`);
  };
  syncHeight();
  window.addEventListener("resize", syncHeight, { passive: true });
  if ("ResizeObserver" in window) {
    new ResizeObserver(syncHeight).observe(header);
  }
}

/** Slow depth on decorative hero layers. */
function initParallax() {
  const layers = [...document.querySelectorAll<HTMLElement>("[data-parallax]")];
  if (!layers.length) return;
  let ticking = false;
  const update = () => {
    const y = window.scrollY;
    layers.forEach((layer) => {
      const strength = Number(layer.dataset.parallax || 0.12);
      layer.style.transform = `translate3d(0, ${(y * strength).toFixed(1)}px, 0)`;
    });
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
}

/** Count-up for `[data-count]` figures. */
function initCounters() {
  const items = [...document.querySelectorAll<HTMLElement>("[data-count]")];
  if (!items.length || !("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        const target = Number(el.dataset.count);
        const decimals = Number(el.dataset.decimals || 0);
        const suffix = el.dataset.suffix || "";
        const start = performance.now();
        const duration = 1100;
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          el.textContent = `${(target * eased).toLocaleString("fr-FR", {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          })}${suffix}`;
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        observer.unobserve(el);
      }
    },
    { threshold: 0.4 },
  );
  items.forEach((el) => observer.observe(el));
}
