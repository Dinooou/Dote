import { SqliteFoldersRepository } from '@/features/folders/sqlite-folders-repository.native';
import type { FoldersRepository } from '@/features/folders/types';

let instance: FoldersRepository | null = null;

export function getFoldersRepository(): FoldersRepository {
  if (!instance) {
    instance = new SqliteFoldersRepository();
  }
  return instance;
}
