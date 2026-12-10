import { describe, expect, it } from '@jest/globals';
import {
  type AuthStorageAdapter,
  LargeSecureStore,
  sanitizeSecureStoreKey,
} from '../session-storage';

function createMemoryDriver(): AuthStorageAdapter & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    async getItem(key: string) {
      return store.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      store.set(key, value);
    },
    async removeItem(key: string) {
      store.delete(key);
    },
  };
}

function createDeterministicRandomBytes(): (byteCount: number) => Uint8Array {
  let seed = 17;
  return (byteCount: number) => {
    const out = new Uint8Array(byteCount);
    for (let i = 0; i < byteCount; i += 1) {
      seed = (seed * 31 + 13) % 251;
      out[i] = seed;
    }
    return out;
  };
}

describe('LargeSecureStore (persistência criptografada de sessão)', () => {
  it('sanitiza chaves para o formato aceito nativamente pelo expo-secure-store', () => {
    expect(sanitizeSecureStoreKey('sb-abc123-auth-token')).toBe(
      'sb-abc123-auth-token',
    );
    expect(sanitizeSecureStoreKey('sb-http://localhost:54321-auth')).toBe(
      'sb-http___localhost_54321-auth',
    );
    expect(sanitizeSecureStoreKey('   ')).toBe('dote_auth_session_key');
  });

  it('criptografa payloads grandes (> 4 KB) mantendo apenas 64 bytes no SecureStore e restaura UTF-8 exato', async () => {
    const secureDriver = createMemoryDriver();
    const payloadDriver = createMemoryDriver();
    const storage = new LargeSecureStore({
      secureDriver,
      payloadDriver,
      getRandomBytes: createDeterministicRandomBytes(),
    });

    const largeFakeSession = JSON.stringify({
      access_token: 'jwt_super_secreto_' + 'a'.repeat(2400),
      refresh_token: 'refresh_secreto_' + 'b'.repeat(2200),
      user: {
        id: '11111111-2222-4333-8444-555555555555',
        email: 'joao@ufam.edu.br',
        user_metadata: {
          display_name: 'João Conceição — Cálculo II',
        },
      },
    });

    expect(largeFakeSession.length).toBeGreaterThan(4096);

    await storage.setItem('sb-proj-auth-token', largeFakeSession);

    const rawSecureKey = secureDriver.store.get('sb-proj-auth-token');
    const rawEncryptedPayload = payloadDriver.store.get('sb-proj-auth-token');

    // A chave salva no SecureStore deve ter exatamente 64 caracteres hex (32 bytes << limite de 2048 bytes)
    expect(rawSecureKey).toBeDefined();
    expect(rawSecureKey?.length).toBe(64);

    // O payload salvo no AsyncStorage não pode conter os tokens em texto puro
    expect(rawEncryptedPayload).toBeDefined();
    expect(rawEncryptedPayload).not.toContain('jwt_super_secreto_');
    expect(rawEncryptedPayload).not.toContain('refresh_secreto_');

    // A leitura descriptografa de volta para o JSON original exato
    const restored = await storage.getItem('sb-proj-auth-token');
    expect(restored).toBe(largeFakeSession);
  });

  it('rotaciona a chave AES e o IV a cada nova gravação da sessão', async () => {
    const secureDriver = createMemoryDriver();
    const payloadDriver = createMemoryDriver();
    const storage = new LargeSecureStore({
      secureDriver,
      payloadDriver,
      getRandomBytes: createDeterministicRandomBytes(),
    });

    await storage.setItem('sb-token', '{"token":"mesmo-valor"}');
    const firstKey = secureDriver.store.get('sb-token');
    const firstPayload = payloadDriver.store.get('sb-token');

    await storage.setItem('sb-token', '{"token":"mesmo-valor"}');
    const secondKey = secureDriver.store.get('sb-token');
    const secondPayload = payloadDriver.store.get('sb-token');

    expect(secondKey).not.toBe(firstKey);
    expect(secondPayload).not.toBe(firstPayload);
    expect(await storage.getItem('sb-token')).toBe('{"token":"mesmo-valor"}');
  });

  it('remove tanto a chave quanto o texto cifrado no removeItem (logout)', async () => {
    const secureDriver = createMemoryDriver();
    const payloadDriver = createMemoryDriver();
    const storage = new LargeSecureStore({
      secureDriver,
      payloadDriver,
      getRandomBytes: createDeterministicRandomBytes(),
    });

    await storage.setItem('sb-token', '{"session":true}');
    await storage.removeItem('sb-token');

    expect(secureDriver.store.size).toBe(0);
    expect(payloadDriver.store.size).toBe(0);
    expect(await storage.getItem('sb-token')).toBeNull();
  });

  it('retorna null e limpa resíduos sem quebrar o app quando o payload está corrompido', async () => {
    const secureDriver = createMemoryDriver();
    const payloadDriver = createMemoryDriver();
    const storage = new LargeSecureStore({
      secureDriver,
      payloadDriver,
      getRandomBytes: createDeterministicRandomBytes(),
    });

    await secureDriver.setItem('sb-token', 'a'.repeat(64));
    await payloadDriver.setItem('sb-token', 'formato-corrompido-sem-iv');

    const result = await storage.getItem('sb-token');
    expect(result).toBeNull();
    expect(secureDriver.store.size).toBe(0);
    expect(payloadDriver.store.size).toBe(0);
  });
});
