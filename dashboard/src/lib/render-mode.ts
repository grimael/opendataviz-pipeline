/**
 * Progressive enhancement helpers for the WebGL islands.
 *
 * The three.js scenes look great on a large screen but cost far more than they
 * return on a phone: the bundle is heavy, the canvas is tiny and the GPU budget
 * is shared with the charts. We therefore only boot WebGL when the device can
 * actually show it, and we wait for an idle frame so the initial paint stays
 * quick. Every caller must keep a static poster in the container: the 3D scene
 * replaces it only when it really mounts.
 */

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
};

export function canRender3D(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (!window.matchMedia("(min-width: 1024px)").matches) return false;
  if (!window.matchMedia("(pointer: fine)").matches) return false;
  return true;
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
