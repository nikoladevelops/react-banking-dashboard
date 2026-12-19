// Runs before the app, in <head>: applies the saved theme (or the system's)
// before the first paint, so a dark-mode user never sees a white flash.
// src/utility/darkMode.ts calls window.__applyDarkMode when the user switches.
(function () {
  const darkBackground = "#0c0e36"; // --color-custom-dark in src/index.css
  const lightBackground = "#f3f4f6"; // Tailwind gray-100

  function applyDarkMode(isDark) {
    const html = document.documentElement;
    html.classList.toggle("dark", isDark);
    html.style.backgroundColor = isDark ? darkBackground : lightBackground;
  }

  let isDark = false;
  try {
    const saved = localStorage.getItem("darkMode");
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    isDark = saved === "true" || (saved === null && prefersDark);
  } catch {
    // Storage can be blocked (private mode, strict settings): stay light.
  }

  applyDarkMode(isDark);
  window.__applyDarkMode = applyDarkMode;
})();
