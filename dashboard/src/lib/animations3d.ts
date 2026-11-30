/**
 * 3D Advanced Responsive Experience for OpenDataViz
 * Provides:
 * - Parallax scroll 3D layers
 * - Floating Holographic 3D Cards with dynamic light specular reflections
 * - Smooth inertial 3D Tilt on all cards & KPI tiles
 * - Staggered 3D reveal on navigation
 */

export function init3DExperience() {
  if (typeof window === "undefined") return;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return;

  initCard3DTiltAndSpecular();
  initClickPhysics();
  initScroll3DParallax();
  initStaggered3DEntrance();
}

/**
 * 3D Tilt with dynamic specular shine reflection effect
 */
function initCard3DTiltAndSpecular() {
  const isTouch = window.matchMedia("(pointer: coarse)").matches;
  if (isTouch) return;

  // Only apply 3D tilt to small individual cards/tiles, NEVER to large wrappers, panels or catalogues
  const selector = ".bento-card-3d, [data-tilt-3d], [data-indicator-card], .kpi-tile";

  function setupElement(el: HTMLElement) {
    if (
      el.dataset.tilt3dReady ||
      el.id === "map" ||
      el.id === "country-map" ||
      el.id === "selection-bar" ||
      el.closest("#map, #country-map, #selection-bar, #section-data, form, table") ||
      el.tagName === "SECTION" ||
      el.clientHeight > 420 ||
      el.clientWidth > 650
    ) {
      return;
    }
    el.dataset.tilt3dReady = "true";

    // Create specular shine layer
    let shine = el.querySelector<HTMLElement>(".tilt-specular-shine");
    if (!shine) {
      shine = document.createElement("div");
      shine.className = "tilt-specular-shine pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 z-30";
      shine.style.background = "radial-gradient(circle at 50% 50%, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 65%)";
      shine.style.mixBlendMode = "overlay";
      el.appendChild(shine);
    }

    let rect = el.getBoundingClientRect();
    let frameId: number | null = null;
    let targetRotX = 0;
    let targetRotY = 0;
    let curRotX = 0;
    let curRotY = 0;

    const onMouseEnter = () => {
      rect = el.getBoundingClientRect();
      if (shine) shine.style.opacity = "1";
      el.style.transition = "transform 120ms cubic-bezier(0.2, 0, 0, 1), box-shadow 120ms ease";
    };

    const onMouseMove = (e: MouseEvent) => {
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const normX = (mouseX / rect.width) * 2 - 1;
      const normY = (mouseY / rect.height) * 2 - 1;

      // Very subtle 3D Tilt angles (max 2.5deg) for perfect stability and usability
      targetRotX = -normY * 2.5;
      targetRotY = normX * 2.5;

      // Position the shine right at the cursor position
      if (shine) {
        shine.style.background = `radial-gradient(circle at ${mouseX}px ${mouseY}px, rgba(255, 255, 255, 0.4) 0%, rgba(255, 255, 255, 0) 65%)`;
      }

      if (!frameId) {
        frameId = requestAnimationFrame(render);
      }
    };

    const render = () => {
      curRotX += (targetRotX - curRotX) * 0.22;
      curRotY += (targetRotY - curRotY) * 0.22;

      el.style.transform = `perspective(1000px) rotateX(${curRotX.toFixed(2)}deg) rotateY(${curRotY.toFixed(2)}deg) translateZ(8px)`;

      if (Math.abs(targetRotX - curRotX) > 0.05 || Math.abs(targetRotY - curRotY) > 0.05) {
        frameId = requestAnimationFrame(render);
      } else {
        frameId = null;
      }
    };

    const onMouseLeave = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = null;
      targetRotX = 0;
      targetRotY = 0;
      curRotX = 0;
      curRotY = 0;
      if (shine) shine.style.opacity = "0";
      el.style.transition = "transform 450ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 450ms ease";
      el.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px)";
    };

    el.addEventListener("mouseenter", onMouseEnter);
    el.addEventListener("mousemove", onMouseMove);
    el.addEventListener("mouseleave", onMouseLeave);
  }

  document.querySelectorAll<HTMLElement>(selector).forEach(setupElement);

  // Auto attach to dynamic cards
  const observer = new MutationObserver(() => {
    document.querySelectorAll<HTMLElement>(selector).forEach(setupElement);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

/**
 * Responsive 3D Physics on Button and Card Clicks
 */
function initClickPhysics() {
  document.addEventListener("pointerdown", (e) => {
    const target = (e.target as HTMLElement)?.closest("button, a, select, .kpi-tile") as HTMLElement;
    if (!target) return;

    target.style.transition = "transform 90ms cubic-bezier(0.2, 0, 0, 1)";
    target.style.transform = "scale3d(0.96, 0.96, 0.96) translateZ(-4px)";

    const release = () => {
      target.style.transform = "";
      target.removeEventListener("pointerup", release);
      target.removeEventListener("pointercancel", release);
      target.removeEventListener("pointerleave", release);
    };

    target.addEventListener("pointerup", release, { once: true });
    target.addEventListener("pointercancel", release, { once: true });
    target.addEventListener("pointerleave", release, { once: true });
  });
}

/**
 * 3D Parallax Scrolling effect on page sections
 */
function initScroll3DParallax() {
  let ticking = false;

  const onScroll = () => {
    if (ticking) return;
    ticking = true;

    requestAnimationFrame(() => {
      const scrollY = window.scrollY;
      const elements = document.querySelectorAll<HTMLElement>("[data-parallax-3d]");

      elements.forEach((el) => {
        const speed = parseFloat(el.dataset.parallax3d || "0.08");
        const offset = scrollY * speed;
        el.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      });

      ticking = false;
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
}

/**
 * Cinematic 3D Reveal Stagger on load
 */
function initStaggered3DEntrance() {
  const sections = document.querySelectorAll<HTMLElement>("main > section");
  sections.forEach((section, index) => {
    section.style.opacity = "0";
    section.style.transform = "perspective(1200px) translateY(24px) rotateX(4deg)";
    section.style.transition = `opacity 650ms cubic-bezier(0.16, 1, 0.3, 1) ${index * 70}ms, transform 650ms cubic-bezier(0.16, 1, 0.3, 1) ${index * 70}ms`;

    requestAnimationFrame(() => {
      section.style.opacity = "1";
      section.style.transform = "none";
    });
  });
}
