import { describe, expect, it } from '@jest/globals';
import { DEFAULT_TOOLBAR_ITEM_ORDER } from '@/features/annotations/types';
import {
  DARK_THEME_COLORS,
  DEFAULT_THEME_MODE,
  getThemeColors,
  LIGHT_THEME_COLORS,
  resolveEffectiveTheme,
} from '@/shared/theme/app-theme';
import {
  DEFAULT_SMOOTH_STROKE_ENABLED,
  normalizeToolbarItemOrder,
  type PreferencesStorageDriver,
  readSmoothStrokePreference,
  readThemeModePreference,
  readToolbarDockEdgePreference,
  readToolbarItemOrderPreference,
  writeSmoothStrokePreference,
  writeThemeModePreference,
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

describe('Preferências locais do Editor, Tema e "Traço suave" (RF12 e RNF09)', () => {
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

  it('inicia o tema no modo "system" (seguindo o aparelho) e persiste Claro / Escuro / Sistema', async () => {
    const driver = createMemoryPrefsDriver();
    expect(DEFAULT_THEME_MODE).toBe('system');
    expect(await readThemeModePreference(driver)).toBe('system');

    await writeThemeModePreference('dark', driver);
    expect(await readThemeModePreference(driver)).toBe('dark');

    await writeThemeModePreference('light', driver);
    expect(await readThemeModePreference(driver)).toBe('light');

    await writeThemeModePreference('system', driver);
    expect(await readThemeModePreference(driver)).toBe('system');
  });

  it('resolve corretamente o tema efetivo conforme o modo escolhido e o esquema do celular', () => {
    expect(resolveEffectiveTheme('system', 'dark')).toBe('dark');
    expect(resolveEffectiveTheme('system', 'light')).toBe('light');
    expect(resolveEffectiveTheme('system', null)).toBe('light');
    expect(resolveEffectiveTheme('light', 'dark')).toBe('light');
    expect(resolveEffectiveTheme('dark', 'light')).toBe('dark');

    expect(getThemeColors('light')).toEqual(LIGHT_THEME_COLORS);
    expect(getThemeColors('dark')).toEqual(DARK_THEME_COLORS);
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
    expect(await readThemeModePreference(brokenDriver)).toBe('system');
    expect(await readToolbarDockEdgePreference(brokenDriver)).toBe('bottom');
    expect(await readToolbarItemOrderPreference(brokenDriver)).toEqual(
      DEFAULT_TOOLBAR_ITEM_ORDER,
    );
  });
});
