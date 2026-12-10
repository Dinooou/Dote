import { SupabaseImagesRepository } from '@/features/images/supabase-images-repository';
import type { ImagesRepository } from '@/features/images/types';

let instance: ImagesRepository | null = null;

/**
 * Ponto de entrada base para checagem estática do TypeScript (`tsc --noEmit`).
 * Em tempo de execução, o Metro Bundler seleciona automaticamente:
 * - `repository.native.ts` no Android/iOS (`SqliteImagesRepository` + `expo-file-system`);
 * - `repository.web.ts` na Web (`SupabaseImagesRepository` + URLs assinadas do Storage).
 */
export function getImagesRepository(): ImagesRepository {
  if (!instance) {
    instance = new SupabaseImagesRepository();
  }
  return instance;
}
