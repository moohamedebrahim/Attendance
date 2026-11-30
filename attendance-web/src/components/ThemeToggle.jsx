import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { getTheme, setTheme } from '../lib/theme.js';
import '../styles-dark.css';

// A small button in the top bar: moon in the light look, sun in the dark look
export default function ThemeToggle() {
  const { lang } = useI18n();
  const [theme, setLocal] = useState(getTheme);
  const dark = theme === 'dark';

  function toggle() {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
    setLocal(next);
  }

  const label = dark ? (lang === 'ar' ? 'الوضع الفاتح' : 'Light mode') : (lang === 'ar' ? 'الوضع الغامق' : 'Dark mode');

  return (
    <button type="button" className="iconbtn" onClick={toggle} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        )}
      </svg>
    </button>
  );
}