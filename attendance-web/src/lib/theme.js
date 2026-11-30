// Light / dark look. The choice is saved in this browser; the first visit is light.
// index.html applies the saved choice before the page shows, so there is no white flash.
const KEY = 'attendance_theme';

export function getTheme() {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#171d2b' : '#4f6bed');
}

export function setTheme(theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* the choice just will not be remembered */ }
  applyTheme(theme);
}