import { SupabaseFoldersRepository } from '@/features/folders/supabase-folders-repository';
import type { FoldersRepository } from '@/features/folders/types';

let instance: FoldersRepository | null = null;

/**
 * Ponto de entrada base para checagem estática do TypeScript (`tsc --noEmit`).
 * Em tempo de execução, o Metro Bundler seleciona automaticamente:
 * - `repository.native.ts` no Android/iOS (`SqliteFoldersRepository` offline-first);
 * - `repository.web.ts` na Web (`SupabaseFoldersRepository` online).
 */
export function getFoldersRepository(): FoldersRepository {
  if (!instance) {
    instance = new SupabaseFoldersRepository();
  }
  return instance;
}
