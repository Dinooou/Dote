import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import {
  DEFAULT_TOOLBAR_DOCK_EDGE,
  DEFAULT_TOOLBAR_ITEM_ORDER,
  type ToolbarDockEdge,
  type ToolbarItemId,
} from '@/features/annotations/types';
import {
  DEFAULT_SMOOTH_STROKE_ENABLED,
  normalizeToolbarItemOrder,
  readSmoothStrokePreference,
  readThemeModePreference,
  readToolbarDockEdgePreference,
  readToolbarItemOrderPreference,
  writeSmoothStrokePreference,
  writeThemeModePreference,
  writeToolbarDockEdgePreference,
  writeToolbarItemOrderPreference,
} from '@/features/settings/preferences-storage';
import {
  type AppThemeColors,
  DEFAULT_THEME_MODE,
  getThemeColors,
  type ResolvedTheme,
  resolveEffectiveTheme,
  type ThemeMode,
} from '@/shared/theme/app-theme';

export interface PreferencesContextValue {
  smoothStrokeEnabled: boolean;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  colors: AppThemeColors;
  toolbarDockEdge: ToolbarDockEdge;
  toolbarItemOrder: ToolbarItemId[];
  isLoaded: boolean;
  setSmoothStrokeEnabled: (enabled: boolean) => Promise<void>;
  toggleSmoothStroke: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setToolbarDockEdge: (edge: ToolbarDockEdge) => Promise<void>;
  setToolbarItemOrder: (order: readonly ToolbarItemId[]) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const systemColorScheme = useColorScheme();

  const [smoothStrokeEnabled, setSmoothStrokeState] = useState<boolean>(
    DEFAULT_SMOOTH_STROKE_ENABLED,
  );
  const [themeMode, setThemeModeState] =
    useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [toolbarDockEdge, setToolbarDockEdgeState] = useState<ToolbarDockEdge>(
    DEFAULT_TOOLBAR_DOCK_EDGE,
  );
  const [toolbarItemOrder, setToolbarItemOrderState] = useState<ToolbarItemId[]>(
    () => [...DEFAULT_TOOLBAR_ITEM_ORDER],
  );
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      readSmoothStrokePreference(),
      readThemeModePreference(),
      readToolbarDockEdgePreference(),
      readToolbarItemOrderPreference(),
    ])
      .then(([storedSmooth, storedTheme, storedEdge, storedOrder]) => {
        if (isMounted) {
          setSmoothStrokeState(storedSmooth);
          setThemeModeState(storedTheme);
          setToolbarDockEdgeState(storedEdge);
          setToolbarItemOrderState(storedOrder);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoaded(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Sincroniza Appearance nativa no Android/iOS quando o usuário força Claro/Escuro ou volta para Sistema
  useEffect(() => {
    if (
      Platform.OS !== 'web' &&
      typeof Appearance.setColorScheme === 'function'
    ) {
      try {
        Appearance.setColorScheme(
          themeMode === 'system' ? 'unspecified' : themeMode,
        );
      } catch {
        // Fallback seguro caso o SO não suporte override imperativo
      }
    }
  }, [themeMode]);

  const setSmoothStrokeEnabled = useCallback(async (nextValue: boolean) => {
    setSmoothStrokeState(nextValue);
    await writeSmoothStrokePreference(nextValue);
  }, []);

  const toggleSmoothStroke = useCallback(async () => {
    setSmoothStrokeState((prev) => {
      const next = !prev;
      void writeSmoothStrokePreference(next);
      return next;
    });
  }, []);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    await writeThemeModePreference(mode);
  }, []);

  const setToolbarDockEdge = useCallback(async (edge: ToolbarDockEdge) => {
    setToolbarDockEdgeState(edge);
    await writeToolbarDockEdgePreference(edge);
  }, []);

  const setToolbarItemOrder = useCallback(
    async (order: readonly ToolbarItemId[]) => {
      const normalized = normalizeToolbarItemOrder(order);
      setToolbarItemOrderState(normalized);
      await writeToolbarItemOrderPreference(normalized);
    },
    [],
  );

  const resolvedTheme = resolveEffectiveTheme(themeMode, systemColorScheme);
  const isDark = resolvedTheme === 'dark';
  const colors = useMemo(() => getThemeColors(resolvedTheme), [resolvedTheme]);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      smoothStrokeEnabled,
      themeMode,
      resolvedTheme,
      isDark,
      colors,
      toolbarDockEdge,
      toolbarItemOrder,
      isLoaded,
      setSmoothStrokeEnabled,
      toggleSmoothStroke,
      setThemeMode,
      setToolbarDockEdge,
      setToolbarItemOrder,
    }),
    [
      colors,
      isDark,
      isLoaded,
      resolvedTheme,
      setSmoothStrokeEnabled,
      setThemeMode,
      setToolbarDockEdge,
      setToolbarItemOrder,
      smoothStrokeEnabled,
      themeMode,
      toggleSmoothStroke,
      toolbarDockEdge,
      toolbarItemOrder,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error(
      'usePreferences deve ser utilizado dentro de um <PreferencesProvider>.',
    );
  }
  return ctx;
}
