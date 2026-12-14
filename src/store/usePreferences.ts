import { useCallback, useEffect, useState } from 'react';
import { syncNativeStatusBar } from '../native/statusBar';
import type {
  AccentColorKey,
  FontFamilyKey,
  TextSizeKey,
  ThemeMode,
  UserPreferences,
} from '../types/settings';

const PREFS_STORAGE_KEY = 'hekehui:prefs:v1';

const DEFAULT_PREFS: UserPreferences = {
  theme: 'system',
  accent: 'blue',
  font: 'system',
  textSize: 'standard',
  notificationsEnabled: true,
};

const ALLOWED_ACCENTS = new Set<AccentColorKey>(['blue', 'indigo', 'celadon', 'amber', 'violet']);

function readInitialPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const accent =
      parsed.accent && ALLOWED_ACCENTS.has(parsed.accent) ? parsed.accent : DEFAULT_PREFS.accent;
    return {
      theme: parsed.theme ?? DEFAULT_PREFS.theme,
      accent,
      font: parsed.font ?? DEFAULT_PREFS.font,
      textSize: parsed.textSize ?? DEFAULT_PREFS.textSize,
      notificationsEnabled: parsed.notificationsEnabled ?? DEFAULT_PREFS.notificationsEnabled,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<UserPreferences>(readInitialPreferences);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveThemeMode(readInitialPreferences().theme),
  );

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }

    const root = document.documentElement;
    root.setAttribute('data-accent', prefs.accent);
    root.setAttribute('data-font', prefs.font);
    root.setAttribute('data-text-size', prefs.textSize);

    const applyTheme = () => {
      const next = resolveThemeMode(prefs.theme);
      root.setAttribute('data-theme', next);
      setResolvedTheme(next);
      void syncNativeStatusBar(next);
    };

    applyTheme();

    if (prefs.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => applyTheme();
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [prefs]);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
  }, []);

  return {
    prefs,
    resolvedTheme,
    setTheme: (theme: ThemeMode) => updatePrefs({ theme }),
    setAccent: (accent: AccentColorKey) => updatePrefs({ accent }),
    setFont: (font: FontFamilyKey) => updatePrefs({ font }),
    setTextSize: (textSize: TextSizeKey) => updatePrefs({ textSize }),
    setNotificationsEnabled: (notificationsEnabled: boolean) =>
      updatePrefs({ notificationsEnabled }),
    resetPrefs,
  };
}
