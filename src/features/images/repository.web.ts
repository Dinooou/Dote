import { SupabaseImagesRepository } from '@/features/images/supabase-images-repository';
import type { ImagesRepository } from '@/features/images/types';

let instance: ImagesRepository | null = null;

export function getImagesRepository(): ImagesRepository {
  if (!instance) {
    instance = new SupabaseImagesRepository();
  }
  return instance;
}
