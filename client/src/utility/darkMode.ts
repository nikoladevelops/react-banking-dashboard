/**
 * The theme is applied by public/theme.js before React starts (so there is no
 * white flash); these helpers read and change it afterwards.
 */
function apply(isDark: boolean): void {
  if (window.__applyDarkMode) {
    window.__applyDarkMode(isDark);
  } else {
    // Only in tests, where index.html (and so theme.js) is not loaded.
    document.documentElement.classList.toggle("dark", isDark);
  }
}

export function initDarkMode(): boolean {
  const saved = localStorage.getItem("darkMode");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = saved === "true" || (saved === null && prefersDark);
  apply(isDark);
  return isDark;
}

export function setDarkModePreference(isDark: boolean): void {
  localStorage.setItem("darkMode", String(isDark));
  apply(isDark);
}
