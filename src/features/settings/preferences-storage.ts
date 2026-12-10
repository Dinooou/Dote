import AsyncStorage from '@react-native-async-storage/async-storage';

export const SMOOTH_STROKE_STORAGE_KEY =
  '@dote/preferences:smooth_stroke_v1' as const;

/**
 * Conforme RF12, "Traço suave" inicia SEMPRE desativado na primeira instalação.
 */
export const DEFAULT_SMOOTH_STROKE_ENABLED = false as const;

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
