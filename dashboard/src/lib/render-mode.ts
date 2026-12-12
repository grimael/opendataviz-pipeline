/**
 * Progressive enhancement helpers for the WebGL islands.
 *
 * Three.js used to be reserved for large, precise-pointer screens. That left
 * phones with static posters, which broke the visual identity on mobile. It is
 * now enabled on touch devices too, but only when the device can reasonably
 * afford it:
 * - never when the user asks for reduced motion;
 * - never in data-saver mode;
 * - never on very low-memory / single-core devices.
 *
 * Every caller keeps a static poster in the container: the 3D scene replaces
 * it only when it really mounts. `webglPixelRatio()` keeps the mobile GPU
 * budget bounded (dpr 3 phones render at 1.5× instead of 3×).
 */

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
};

type ConnectionLike = {
  saveData?: boolean;
  effectiveType?: string;
};

type NavigatorWithHints = Navigator & {
  deviceMemory?: number;
  connection?: ConnectionLike;
};

export function canRender3D(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  const nav = navigator as NavigatorWithHints;

  // Respect explicit data-saving preferences and very slow connections.
  if (nav.connection?.saveData) return false;
  if (nav.connection?.effectiveType === "slow-2g" || nav.connection?.effectiveType === "2g") {
    return false;
  }

  // Low-end devices keep the poster: three.js would compete with charts,
  // scrolling and the browser UI on a 1–2 GB phone.
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory < 2) {
    return false;
  }
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 1) {
    return false;
  }

  return true;
}

/** Pixel ratio capped for the device class, not just the raw screen DPR. */
export function webglPixelRatio(): number {
  if (typeof window === "undefined") return 1;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = window.matchMedia("(max-width: 1023px)").matches;
  return Math.min(window.devicePixelRatio || 1, coarse || small ? 1.5 : 2);
}

export function whenIdle(callback: () => void, timeout = 1500): void {
  if (typeof window === "undefined") return;
  const idleWindow = window as IdleWindow;
  if (typeof idleWindow.requestIdleCallback === "function") {
    idleWindow.requestIdleCallback(callback, { timeout });
    return;
  }
  window.setTimeout(callback, 220);
}
