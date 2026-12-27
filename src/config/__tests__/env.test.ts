import { describe, expect, it } from '@jest/globals';
import { readPublicEnv, requirePublicEnv } from '../env';

describe('Validação de variáveis de ambiente públicas (env.ts)', () => {
  it('retorna isValid=true quando URL e chave anon estão preenchidas', () => {
    const result = readPublicEnv({
      EXPO_PUBLIC_SUPABASE_URL: 'https://exemplo.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'chave-publica-de-teste',
    });

    expect(result.isValid).toBe(true);
    expect(result.missingVars).toEqual([]);
    expect(result.env).toEqual({
      supabaseUrl: 'https://exemplo.supabase.co',
      supabaseAnonKey: 'chave-publica-de-teste',
    });
  });

  it('lê diretamente process.env.EXPO_PUBLIC_* quando nenhum dicionário é passado (compatível com inlining do Metro)', () => {
    const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    try {
      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://prod-inline.supabase.co';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_inline_test';

      const result = readPublicEnv();
      expect(result.isValid).toBe(true);
      expect(result.env?.supabaseUrl).toBe('https://prod-inline.supabase.co');
      expect(result.env?.supabaseAnonKey).toBe('sb_publishable_inline_test');
    } finally {
      process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });

  it('identifica variáveis ausentes ou em branco sem lançar erro em readPublicEnv', () => {
    const result = readPublicEnv({
      EXPO_PUBLIC_SUPABASE_URL: '   ',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined,
    });

    expect(result.isValid).toBe(false);
    expect(result.env).toBeNull();
    expect(result.missingVars).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    ]);
  });

  it('lança erro explicativo em português ao chamar requirePublicEnv sem configuração', () => {
    expect(() => requirePublicEnv({})).toThrow(
      /Variáveis de ambiente obrigatórias ausentes/,
    );
  });
});
