import { SqliteImagesRepository } from '@/features/images/sqlite-images-repository.native';
import type { ImagesRepository } from '@/features/images/types';

let instance: ImagesRepository | null = null;

export function getImagesRepository(): ImagesRepository {
  if (!instance) {
    instance = new SqliteImagesRepository();
  }
  return instance;
}
