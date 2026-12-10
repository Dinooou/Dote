import * as Crypto from 'expo-crypto';

/**
 * Gera um identificador UUID v4 criptograficamente seguro no cliente,
 * permitindo criação offline de pastas, imagens e anotações sem colisão.
 */
export function generateUuid(): string {
  if (typeof Crypto.randomUUID === 'function') {
    return Crypto.randomUUID().toLowerCase();
  }

  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID().toLowerCase();
  }

  throw new Error('Gerador de UUID v4 indisponível neste ambiente.');
}
