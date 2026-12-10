import { SupabaseFoldersRepository } from '@/features/folders/supabase-folders-repository';
import type { FoldersRepository } from '@/features/folders/types';

let instance: FoldersRepository | null = null;

export function getFoldersRepository(): FoldersRepository {
  if (!instance) {
    instance = new SupabaseFoldersRepository();
  }
  return instance;
}
