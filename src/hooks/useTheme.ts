import { useLayoutEffect, useState } from 'react';
import type { ThemeId } from '../../shared/types';

const STORAGE_KEY = 'rahhala_theme';
const THEME_META_COLORS: Record<ThemeId, string> = {
  dark: '#180416',
  light: '#F8FBEF',
};

function readStoredTheme(): ThemeId {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'sepia') return 'light';
    if (val === 'dark' || val === 'warm-night') return 'dark';
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeId>(readStoredTheme);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const scheme = theme === 'light' ? 'only light' : 'dark';
    document.documentElement.style.colorScheme = scheme;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', scheme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', THEME_META_COLORS[theme]);
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return { theme, setTheme, toggleTheme };
}
