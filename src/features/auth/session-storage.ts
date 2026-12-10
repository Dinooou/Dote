import AsyncStorage from '@react-native-async-storage/async-storage';
import * as aesjs from 'aes-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Interface compatível com `SupportedStorage` do `@supabase/supabase-js`.
 */
export interface AuthStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface LargeSecureStoreDependencies {
  secureDriver?: AuthStorageAdapter;
  payloadDriver?: AuthStorageAdapter;
  getRandomBytes?: (byteCount: number) => Uint8Array;
}

/**
 * O `expo-secure-store` aceita apenas caracteres alfanuméricos, `.`, `-` e `_` nas chaves.
 * Sanitizamos qualquer caractere fora desse conjunto (como `:` ou `/`) para evitar exceções nativas.
 */
export function sanitizeSecureStoreKey(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.length > 0 ? cleaned : 'dote_auth_session_key';
}

const defaultSecureDriver: AuthStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(sanitizeSecureStoreKey(key));
  },
  async setItem(key: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(sanitizeSecureStoreKey(key), value);
  },
  async removeItem(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(sanitizeSecureStoreKey(key));
  },
};

const defaultPayloadDriver: AuthStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    return AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
  },
};

/**
 * Implementação do padrão `LargeSecureStore` para persistência segura da sessão no celular.
 *
 * Por que este padrão existe:
 * O `expo-secure-store` (Keystore no Android / Keychain no iOS) possui limite prático
 * de ~2048 bytes, enquanto o JSON completo da sessão do Supabase frequentemente ultrapassa 2 KB.
 *
 * Como funciona:
 * 1. Em cada gravação (`setItem`), gera uma nova chave AES-256 aleatória (32 bytes) e um
 *    vetor inicial de contador de 128 bits (16 bytes) usando `expo-crypto`.
 * 2. Guarda APENAS a chave AES em hexadecimal (64 bytes) dentro do `expo-secure-store`.
 * 3. Guarda o texto cifrado (`ivHex:ciphertextHex`) no `AsyncStorage` (sem limite de 2 KB).
 */
export class LargeSecureStore implements AuthStorageAdapter {
  private readonly secureDriver: AuthStorageAdapter;
  private readonly payloadDriver: AuthStorageAdapter;
  private readonly getRandomBytes: (byteCount: number) => Uint8Array;

  constructor(deps: LargeSecureStoreDependencies = {}) {
    this.secureDriver = deps.secureDriver ?? defaultSecureDriver;
    this.payloadDriver = deps.payloadDriver ?? defaultPayloadDriver;
    this.getRandomBytes =
      deps.getRandomBytes ?? ((count: number) => Crypto.getRandomBytes(count));
  }

  async getItem(key: string): Promise<string | null> {
    try {
      const [keyHex, storedPayload] = await Promise.all([
        this.secureDriver.getItem(key),
        this.payloadDriver.getItem(key),
      ]);

      if (!keyHex || !storedPayload) {
        return null;
      }

      const separatorIndex = storedPayload.indexOf(':');
      if (separatorIndex <= 0) {
        await this.removeItem(key);
        return null;
      }

      const ivHex = storedPayload.slice(0, separatorIndex);
      const ciphertextHex = storedPayload.slice(separatorIndex + 1);

      if (keyHex.length !== 64 || ivHex.length !== 32 || ciphertextHex.length === 0) {
        await this.removeItem(key);
        return null;
      }

      const keyBytes = aesjs.utils.hex.toBytes(keyHex);
      const ivBytes = aesjs.utils.hex.toBytes(ivHex);
      const encryptedBytes = aesjs.utils.hex.toBytes(ciphertextHex);

      const cipher = new aesjs.ModeOfOperation.ctr(
        keyBytes,
        new aesjs.Counter(ivBytes),
      );
      const decryptedBytes = cipher.decrypt(encryptedBytes);

      return aesjs.utils.utf8.fromBytes(decryptedBytes);
    } catch {
      // Se o cache local estiver corrompido ou dessincronizado, limpa de forma segura
      // para permitir um novo login em vez de travar a inicialização do app.
      await this.removeItem(key).catch(() => undefined);
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    const encryptionKey = this.getRandomBytes(32); // 256 bits
    const iv = this.getRandomBytes(16); // 128 bits

    const cipher = new aesjs.ModeOfOperation.ctr(
      encryptionKey,
      new aesjs.Counter(iv),
    );
    const encryptedBytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));

    const keyHex = aesjs.utils.hex.fromBytes(encryptionKey);
    const ivHex = aesjs.utils.hex.fromBytes(iv);
    const ciphertextHex = aesjs.utils.hex.fromBytes(encryptedBytes);

    await this.secureDriver.setItem(key, keyHex);
    await this.payloadDriver.setItem(key, `${ivHex}:${ciphertextHex}`);
  }

  async removeItem(key: string): Promise<void> {
    await Promise.all([
      this.payloadDriver.removeItem(key),
      this.secureDriver.removeItem(key),
    ]);
  }
}

/**
 * Adaptador para navegadores Web com proteção contra ambientes sem `window`
 * (como durante a pré-renderização/export estático do Expo Router).
 */
export function createWebAuthStorage(): AuthStorageAdapter {
  const canUseWindowStorage = (): boolean =>
    typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

  return {
    async getItem(key: string): Promise<string | null> {
      if (!canUseWindowStorage()) {
        return null;
      }
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    async setItem(key: string, value: string): Promise<void> {
      if (!canUseWindowStorage()) {
        return;
      }
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignora falhas de storage bloqueado em modo privado restrito
      }
    },
    async removeItem(key: string): Promise<void> {
      if (!canUseWindowStorage()) {
        return;
      }
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignora falhas de remoção em storage restrito
      }
    },
  };
}

/**
 * Seleciona automaticamente o armazenamento de sessão ideal para a plataforma atual:
 * - Android / iOS: `LargeSecureStore` (`expo-secure-store` + `AsyncStorage` criptografado com AES-256);
 * - Web: `window.localStorage` com guarda contra ausência de `window`.
 */
export function createPlatformAuthStorage(): AuthStorageAdapter {
  if (Platform.OS === 'web') {
    return createWebAuthStorage();
  }
  return new LargeSecureStore();
}
