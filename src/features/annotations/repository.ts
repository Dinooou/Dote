import { SupabaseAnnotationsRepository } from '@/features/annotations/supabase-annotations-repository';
import type { AnnotationsRepository } from '@/features/annotations/types';

let instance: AnnotationsRepository | null = null;

export function getAnnotationsRepository(): AnnotationsRepository {
  if (!instance) {
    instance = new SupabaseAnnotationsRepository();
  }
  return instance;
}
