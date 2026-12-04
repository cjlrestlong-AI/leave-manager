import { readString, writeString } from '@/lib/storage';

export type ThemeMode = 'light' | 'dark';

const K_THEME = 'theme';

export function loadTheme(): ThemeMode {
  const saved = readString(K_THEME);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode);
  }
  writeString(K_THEME, mode);
}
