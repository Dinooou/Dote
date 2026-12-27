import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_TOOLBAR_DOCK_EDGE,
  DEFAULT_TOOLBAR_ITEM_ORDER,
  type ToolbarDockEdge,
  type ToolbarItemId,
} from '@/features/annotations/types';
import {
  DEFAULT_THEME_MODE,
  type ThemeMode,
} from '@/shared/theme/app-theme';

export const SMOOTH_STROKE_STORAGE_KEY =
  '@dote/preferences:smooth_stroke_v1' as const;

export const THEME_MODE_STORAGE_KEY =
  '@dote/preferences:theme_mode_v1' as const;

export const TOOLBAR_DOCK_EDGE_STORAGE_KEY =
  '@dote/preferences:toolbar_dock_edge_v1' as const;

export const TOOLBAR_ITEM_ORDER_STORAGE_KEY =
  '@dote/preferences:toolbar_item_order_v1' as const;

/**
 * Conforme RF12, "Traço suave" inicia SEMPRE desativado na primeira instalação.
 */
export const DEFAULT_SMOOTH_STROKE_ENABLED = false as const;

const VALID_THEME_MODES = new Set<string>(['system', 'light', 'dark']);
const VALID_DOCK_EDGES = new Set<string>(['bottom', 'top', 'left', 'right']);
const VALID_TOOLBAR_ITEMS = new Set<string>(DEFAULT_TOOLBAR_ITEM_ORDER);

export interface PreferencesStorageDriver {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const defaultPreferencesDriver: PreferencesStorageDriver = {
  async getItem(key: string): Promise<string | null> {
    return AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(key, value);
  },
};

export async function readSmoothStrokePreference(
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<boolean> {
  try {
    const raw = await driver.getItem(SMOOTH_STROKE_STORAGE_KEY);
    if (raw === null) {
      return DEFAULT_SMOOTH_STROKE_ENABLED;
    }
    return raw === 'true';
  } catch {
    return DEFAULT_SMOOTH_STROKE_ENABLED;
  }
}

export async function writeSmoothStrokePreference(
  enabled: boolean,
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<void> {
  await driver.setItem(SMOOTH_STROKE_STORAGE_KEY, enabled ? 'true' : 'false');
}

export async function readThemeModePreference(
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<ThemeMode> {
  try {
    const raw = await driver.getItem(THEME_MODE_STORAGE_KEY);
    if (raw && VALID_THEME_MODES.has(raw)) {
      return raw as ThemeMode;
    }
    return DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

export async function writeThemeModePreference(
  mode: ThemeMode,
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<void> {
  await driver.setItem(THEME_MODE_STORAGE_KEY, mode);
}

export async function readToolbarDockEdgePreference(
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<ToolbarDockEdge> {
  try {
    const raw = await driver.getItem(TOOLBAR_DOCK_EDGE_STORAGE_KEY);
    if (raw && VALID_DOCK_EDGES.has(raw)) {
      return raw as ToolbarDockEdge;
    }
    return DEFAULT_TOOLBAR_DOCK_EDGE;
  } catch {
    return DEFAULT_TOOLBAR_DOCK_EDGE;
  }
}

export async function writeToolbarDockEdgePreference(
  edge: ToolbarDockEdge,
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<void> {
  await driver.setItem(TOOLBAR_DOCK_EDGE_STORAGE_KEY, edge);
}

export function normalizeToolbarItemOrder(raw: unknown): ToolbarItemId[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_TOOLBAR_ITEM_ORDER];
  }
  const seen = new Set<ToolbarItemId>();
  const result: ToolbarItemId[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && VALID_TOOLBAR_ITEMS.has(entry)) {
      const typed = entry as ToolbarItemId;
      if (!seen.has(typed)) {
        seen.add(typed);
        result.push(typed);
      }
    }
  }
  for (const required of DEFAULT_TOOLBAR_ITEM_ORDER) {
    if (!seen.has(required)) {
      result.push(required);
    }
  }
  return result;
}

export async function readToolbarItemOrderPreference(
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<ToolbarItemId[]> {
  try {
    const raw = await driver.getItem(TOOLBAR_ITEM_ORDER_STORAGE_KEY);
    if (!raw) {
      return [...DEFAULT_TOOLBAR_ITEM_ORDER];
    }
    return normalizeToolbarItemOrder(JSON.parse(raw));
  } catch {
    return [...DEFAULT_TOOLBAR_ITEM_ORDER];
  }
}

export async function writeToolbarItemOrderPreference(
  order: readonly ToolbarItemId[],
  driver: PreferencesStorageDriver = defaultPreferencesDriver,
): Promise<void> {
  const normalized = normalizeToolbarItemOrder(order);
  await driver.setItem(
    TOOLBAR_ITEM_ORDER_STORAGE_KEY,
    JSON.stringify(normalized),
  );
}
