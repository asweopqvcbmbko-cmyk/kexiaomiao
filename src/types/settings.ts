export type ThemeMode = 'system' | 'light' | 'dark';

export type AccentColorKey = 'blue' | 'vermilion' | 'celadon' | 'amber' | 'violet';

export type FontFamilyKey = 'system' | 'song' | 'mono';

export type TextSizeKey = 'compact' | 'standard' | 'comfortable';

export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentColorKey;
  font: FontFamilyKey;
  textSize: TextSizeKey;
  notificationsEnabled: boolean;
}

export type FavoriteTargetType = 'resource' | 'job' | 'ai';

export interface FavoriteEntry {
  id: string;
  type: FavoriteTargetType;
  savedAt: string;
}

export type GpaScale = '5.0' | '4.0';

export interface GpaCourse {
  id: string;
  name: string;
  credits: number;
  score: number; // 0 - 100
}

export type TabKey = 'home' | 'resources' | 'discover' | 'profile';
