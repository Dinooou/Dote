export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const DEFAULT_THEME_MODE: ThemeMode = 'system';

export interface AppThemeColors {
  readonly bgScreen: string;
  readonly bgStudio: string;
  readonly bgSurface: string;
  readonly bgFloating: string;
  readonly bgSubtle: string;
  readonly bgInput: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentBorder: string;
  readonly accentText: string;
  readonly dangerBg: string;
  readonly dangerBorder: string;
  readonly dangerText: string;
  readonly backdrop: string;
}

export const LIGHT_THEME_COLORS: AppThemeColors = {
  bgScreen: '#F8FAFC',
  bgStudio: '#EEF2F7',
  bgSurface: '#FFFFFF',
  bgFloating: 'rgba(255, 255, 255, 0.97)',
  bgSubtle: '#F1F5F9',
  bgInput: '#F8FAFC',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  accent: '#4F46E5',
  accentSoft: '#EEF2FF',
  accentBorder: '#C7D2FE',
  accentText: '#4F46E5',
  dangerBg: '#FEF2F2',
  dangerBorder: '#FECACA',
  dangerText: '#DC2626',
  backdrop: 'rgba(15, 23, 42, 0.48)',
};

export const DARK_THEME_COLORS: AppThemeColors = {
  bgScreen: '#0B1120',
  bgStudio: '#0F172A',
  bgSurface: '#1E293B',
  bgFloating: 'rgba(30, 41, 59, 0.97)',
  bgSubtle: '#273549',
  bgInput: '#0F172A',
  border: '#334155',
  borderStrong: '#475569',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  accent: '#6366F1',
  accentSoft: 'rgba(99, 102, 241, 0.18)',
  accentBorder: 'rgba(129, 140, 248, 0.4)',
  accentText: '#A5B4FC',
  dangerBg: 'rgba(225, 29, 72, 0.16)',
  dangerBorder: 'rgba(244, 63, 94, 0.35)',
  dangerText: '#FB7185',
  backdrop: 'rgba(2, 6, 23, 0.68)',
};

export function resolveEffectiveTheme(
  mode: ThemeMode,
  systemScheme?: string | null,
): ResolvedTheme {
  if (mode === 'light') {
    return 'light';
  }
  if (mode === 'dark') {
    return 'dark';
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function getThemeColors(resolved: ResolvedTheme): AppThemeColors {
  return resolved === 'dark' ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
}
