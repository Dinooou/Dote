import { SqliteAnnotationsRepository } from '@/features/annotations/sqlite-annotations-repository.native';
import type { AnnotationsRepository } from '@/features/annotations/types';

let instance: AnnotationsRepository | null = null;

export function getAnnotationsRepository(): AnnotationsRepository {
  if (!instance) {
    instance = new SqliteAnnotationsRepository();
  }
  return instance;
}
