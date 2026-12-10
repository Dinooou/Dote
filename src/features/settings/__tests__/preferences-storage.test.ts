import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_SMOOTH_STROKE_ENABLED,
  type PreferencesStorageDriver,
  readSmoothStrokePreference,
  writeSmoothStrokePreference,
} from '../preferences-storage';

function createMemoryPrefsDriver(): PreferencesStorageDriver & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
  };
}

describe('Preferência local "Traço suave" (RF12 e RNF09)', () => {
  it('inicia DESATIVADA (false) por padrão na primeira instalação', async () => {
    const driver = createMemoryPrefsDriver();
    expect(DEFAULT_SMOOTH_STROKE_ENABLED).toBe(false);
    expect(await readSmoothStrokePreference(driver)).toBe(false);
  });

  it('persiste ativação e desativação localmente sem afetar outros dados', async () => {
    const driver = createMemoryPrefsDriver();

    await writeSmoothStrokePreference(true, driver);
    expect(await readSmoothStrokePreference(driver)).toBe(true);

    await writeSmoothStrokePreference(false, driver);
    expect(await readSmoothStrokePreference(driver)).toBe(false);
  });

  it('retorna false com segurança caso o driver local lance erro', async () => {
    const brokenDriver: PreferencesStorageDriver = {
      async getItem() {
        throw new Error('Falha de leitura');
      },
      async setItem() {
        // noop
      },
    };

    expect(await readSmoothStrokePreference(brokenDriver)).toBe(false);
  });
});
