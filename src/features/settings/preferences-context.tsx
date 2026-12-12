import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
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
  readToolbarDockEdgePreference,
  readToolbarItemOrderPreference,
  writeSmoothStrokePreference,
  writeToolbarDockEdgePreference,
  writeToolbarItemOrderPreference,
} from '@/features/settings/preferences-storage';

export interface PreferencesContextValue {
  smoothStrokeEnabled: boolean;
  toolbarDockEdge: ToolbarDockEdge;
  toolbarItemOrder: ToolbarItemId[];
  isLoaded: boolean;
  setSmoothStrokeEnabled: (enabled: boolean) => Promise<void>;
  toggleSmoothStroke: () => Promise<void>;
  setToolbarDockEdge: (edge: ToolbarDockEdge) => Promise<void>;
  setToolbarItemOrder: (order: readonly ToolbarItemId[]) => Promise<void>;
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
      readToolbarDockEdgePreference(),
      readToolbarItemOrderPreference(),
    ])
      .then(([storedSmooth, storedEdge, storedOrder]) => {
        if (isMounted) {
          setSmoothStrokeState(storedSmooth);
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

  const value = useMemo<PreferencesContextValue>(
    () => ({
      smoothStrokeEnabled,
      toolbarDockEdge,
      toolbarItemOrder,
      isLoaded,
      setSmoothStrokeEnabled,
      toggleSmoothStroke,
      setToolbarDockEdge,
      setToolbarItemOrder,
    }),
    [
      isLoaded,
      setSmoothStrokeEnabled,
      setToolbarDockEdge,
      setToolbarItemOrder,
      smoothStrokeEnabled,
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
