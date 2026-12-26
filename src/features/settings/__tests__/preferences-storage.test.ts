import { describe, expect, it } from '@jest/globals';
import { DEFAULT_TOOLBAR_ITEM_ORDER } from '@/features/annotations/types';
import {
  DEFAULT_SMOOTH_STROKE_ENABLED,
  normalizeToolbarItemOrder,
  type PreferencesStorageDriver,
  readSmoothStrokePreference,
  readToolbarDockEdgePreference,
  readToolbarItemOrderPreference,
  writeSmoothStrokePreference,
  writeToolbarDockEdgePreference,
  writeToolbarItemOrderPreference,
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

describe('Preferências locais do Editor e "Traço suave" (RF12 e RNF09)', () => {
  it('inicia "Traço suave" DESATIVADO (false) por padrão na primeira instalação', async () => {
    const driver = createMemoryPrefsDriver();
    expect(DEFAULT_SMOOTH_STROKE_ENABLED).toBe(false);
    expect(await readSmoothStrokePreference(driver)).toBe(false);
  });

  it('persiste ativação e desativação de "Traço suave" localmente', async () => {
    const driver = createMemoryPrefsDriver();

    await writeSmoothStrokePreference(true, driver);
    expect(await readSmoothStrokePreference(driver)).toBe(true);

    await writeSmoothStrokePreference(false, driver);
    expect(await readSmoothStrokePreference(driver)).toBe(false);
  });

  it('persiste a extremidade escolhida da barra (bottom, top, left, right)', async () => {
    const driver = createMemoryPrefsDriver();
    expect(await readToolbarDockEdgePreference(driver)).toBe('bottom');

    await writeToolbarDockEdgePreference('left', driver);
    expect(await readToolbarDockEdgePreference(driver)).toBe('left');

    await writeToolbarDockEdgePreference('top', driver);
    expect(await readToolbarDockEdgePreference(driver)).toBe('top');

    await writeToolbarDockEdgePreference('right', driver);
    expect(await readToolbarDockEdgePreference(driver)).toBe('right');
  });

  it('persiste e normaliza a reordenação dos itens da barra (estilo barra do Windows)', async () => {
    const driver = createMemoryPrefsDriver();
    expect(await readToolbarItemOrderPreference(driver)).toEqual(
      DEFAULT_TOOLBAR_ITEM_ORDER,
    );

    const customOrder = [
      'postit',
      'text',
      'brushes',
      'color',
      'tuning',
      'eraser',
      'layers',
    ] as const;
    await writeToolbarItemOrderPreference(customOrder, driver);
    expect(await readToolbarItemOrderPreference(driver)).toEqual(customOrder);

    // Mesmo que faltem itens ou haja duplicatas em versões antigas, normaliza sem perder nenhum botão
    const repaired = normalizeToolbarItemOrder(['layers', 'layers', 'brushes']);
    expect(repaired[0]).toBe('layers');
    expect(repaired[1]).toBe('brushes');
    expect(repaired).toHaveLength(DEFAULT_TOOLBAR_ITEM_ORDER.length);
  });

  it('retorna padrões seguros caso o driver local lance erro', async () => {
    const brokenDriver: PreferencesStorageDriver = {
      async getItem() {
        throw new Error('Falha de leitura');
      },
      async setItem() {
        // noop
      },
    };

    expect(await readSmoothStrokePreference(brokenDriver)).toBe(false);
    expect(await readToolbarDockEdgePreference(brokenDriver)).toBe('bottom');
    expect(await readToolbarItemOrderPreference(brokenDriver)).toEqual(
      DEFAULT_TOOLBAR_ITEM_ORDER,
    );
  });
});
