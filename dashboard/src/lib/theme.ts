// Single terminal-dark theme. Kept as a small module so chart helpers can
// ask whether the active surface is dark.
export function initTheme(): void {
  document.documentElement.classList.add("dark");
}

export function isDark(): boolean {
  return true;
}

export const INLINE_THEME_SCRIPT = "";
