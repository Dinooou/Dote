import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_SMOOTH_STROKE_ENABLED,
  readSmoothStrokePreference,
  writeSmoothStrokePreference,
} from '@/features/settings/preferences-storage';

export interface PreferencesContextValue {
  smoothStrokeEnabled: boolean;
  isLoaded: boolean;
  setSmoothStrokeEnabled: (enabled: boolean) => Promise<void>;
  toggleSmoothStroke: () => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [smoothStrokeEnabled, setSmoothStrokeState] = useState<boolean>(
    DEFAULT_SMOOTH_STROKE_ENABLED,
  );
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;
    readSmoothStrokePreference()
      .then((stored) => {
        if (isMounted) {
          setSmoothStrokeState(stored);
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

  const value = useMemo<PreferencesContextValue>(
    () => ({
      smoothStrokeEnabled,
      isLoaded,
      setSmoothStrokeEnabled,
      toggleSmoothStroke,
    }),
    [isLoaded, setSmoothStrokeEnabled, smoothStrokeEnabled, toggleSmoothStroke],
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
