import { describe, expect, it } from '@jest/globals';
import {
  IMAGES_BUCKET_ID,
  buildImageStoragePaths,
  isOwnedStoragePath,
} from '../storage-paths';

const OWNER_ID = '11111111-2222-4333-8444-555555555555';
const IMAGE_ID = 'aaaaaaaa-bbbb-4ccc-9ddd-eeeeeeeeeeee';

describe('Caminhos do bucket privado de imagens (storage-paths.ts)', () => {
  it('usa o identificador oficial "images" para o bucket privado', () => {
    expect(IMAGES_BUCKET_ID).toBe('images');
  });

  it('constrói storagePath e thumbPath normalizados em minúsculas no padrão {owner_id}/{image_id}', () => {
    const paths = buildImageStoragePaths({
      ownerId: OWNER_ID.toUpperCase(),
      imageId: IMAGE_ID.toUpperCase(),
      extension: 'webp',
    });

    expect(paths).toEqual({
      storagePath: `${OWNER_ID}/${IMAGE_ID}.webp`,
      thumbPath: `${OWNER_ID}/${IMAGE_ID}_thumb.webp`,
    });
  });

  it('rejeita ownerId ou imageId que não sejam UUIDs válidos (prevenção de path traversal)', () => {
    expect(() =>
      buildImageStoragePaths({
        ownerId: '../outro-usuario',
        imageId: IMAGE_ID,
        extension: 'jpg',
      }),
    ).toThrow(/ownerId inválido/);

    expect(() =>
      buildImageStoragePaths({
        ownerId: OWNER_ID,
        imageId: 'arquivo/../../secreto',
        extension: 'jpg',
      }),
    ).toThrow(/imageId inválido/);
  });

  it('valida corretamente se um caminho pertence ao primeiro segmento do ownerId', () => {
    expect(isOwnedStoragePath(`${OWNER_ID}/${IMAGE_ID}.jpg`, OWNER_ID)).toBe(true);
    expect(isOwnedStoragePath(`${OWNER_ID}/${IMAGE_ID}_thumb.jpg`, OWNER_ID)).toBe(
      true,
    );

    // Tentativas inválidas: outro dono, subpastas extras ou path traversal
    expect(
      isOwnedStoragePath(
        `99999999-2222-4333-8444-555555555555/${IMAGE_ID}.jpg`,
        OWNER_ID,
      ),
    ).toBe(false);
    expect(
      isOwnedStoragePath(`${OWNER_ID}/subpasta/${IMAGE_ID}.jpg`, OWNER_ID),
    ).toBe(false);
    expect(isOwnedStoragePath(`${OWNER_ID}/../${IMAGE_ID}.jpg`, OWNER_ID)).toBe(
      false,
    );
  });
});
