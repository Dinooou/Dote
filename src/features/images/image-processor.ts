import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {
  MAIN_IMAGE_COMPRESS_QUALITY,
  MAX_MAIN_IMAGE_DIMENSION,
  MAX_THUMB_IMAGE_DIMENSION,
  THUMB_IMAGE_COMPRESS_QUALITY,
  computeResizeTarget,
} from '@/features/images/image-domain';
import type {
  ProcessedImageResult,
  RawPickedImageAsset,
} from '@/features/images/types';

/**
 * Redimensiona e comprime uma imagem selecionada/capturada seguindo o RNF03:
 * 1. Imagem principal: lado maior limitado a ~2000 px (sem upscale), JPEG qualidade 0.8;
 * 2. Miniatura: gerada a partir da imagem já reduzida (economia de ~16x de RAM em fotos de 48 MP),
 *    lado maior limitado a ~400 px, JPEG qualidade 0.75.
 */
export async function processPickedImage(
  asset: RawPickedImageAsset,
): Promise<ProcessedImageResult> {
  const mainResize = computeResizeTarget(
    asset.width,
    asset.height,
    MAX_MAIN_IMAGE_DIMENSION,
  );

  const mainResult = await manipulateAsync(
    asset.uri,
    mainResize ? [{ resize: mainResize }] : [],
    {
      compress: MAIN_IMAGE_COMPRESS_QUALITY,
      format: SaveFormat.JPEG,
    },
  );

  const thumbResize = computeResizeTarget(
    mainResult.width,
    mainResult.height,
    MAX_THUMB_IMAGE_DIMENSION,
  );

  const thumbResult = await manipulateAsync(
    mainResult.uri,
    thumbResize ? [{ resize: thumbResize }] : [],
    {
      compress: THUMB_IMAGE_COMPRESS_QUALITY,
      format: SaveFormat.JPEG,
    },
  );

  return {
    mainUri: mainResult.uri,
    thumbUri: thumbResult.uri,
    width: mainResult.width,
    height: mainResult.height,
    extension: 'jpg',
  };
}
