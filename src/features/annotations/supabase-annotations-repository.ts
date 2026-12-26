import { getSupabaseClient } from '@/core/supabase/client';
import {
  type AnnotationRow,
  type AnnotationsStrokesPayloadV1,
  createEmptyStrokesPayload,
  isValidStrokesPayloadV1,
} from '@/core/supabase/database.types';
import type {
  AnnotationRecord,
  AnnotationsRepository,
} from '@/features/annotations/types';
import { generateUuid } from '@/shared/utils/uuid';

function mapDbAnnotation(row: AnnotationRow): AnnotationRecord {
  const safeStrokes = isValidStrokesPayloadV1(row.strokes)
    ? row.strokes
    : createEmptyStrokesPayload();

  return {
    id: row.id,
    ownerId: row.owner_id,
    imageId: row.image_id,
    strokes: safeStrokes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export class SupabaseAnnotationsRepository implements AnnotationsRepository {
  async getByImageId(params: {
    ownerId: string;
    imageId: string;
  }): Promise<AnnotationRecord | null> {
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('annotations')
      .select('*')
      .eq('image_id', params.imageId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      throw new Error('Não foi possível carregar os desenhos desta imagem.');
    }

    return data ? mapDbAnnotation(data) : null;
  }

  async saveStrokes(params: {
    ownerId: string;
    imageId: string;
    payload: AnnotationsStrokesPayloadV1;
  }): Promise<AnnotationRecord> {
    if (!isValidStrokesPayloadV1(params.payload)) {
      throw new Error('Formato de traços inválido (esperado version: 1).');
    }

    const supabase = getSupabaseClient();

    // Reaproveita o ID existente para a imagem (restrição UNIQUE em image_id)
    const { data: existing } = await supabase
      .from('annotations')
      .select('id')
      .eq('image_id', params.imageId)
      .eq('owner_id', params.ownerId)
      .maybeSingle();

    const id = existing?.id ?? generateUuid();

    const { data, error } = await supabase
      .from('annotations')
      .upsert(
        {
          id,
          owner_id: params.ownerId,
          image_id: params.imageId,
          strokes: params.payload,
          deleted_at: null,
        },
        { onConflict: 'image_id' },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new Error('Não foi possível salvar suas marcações.');
    }

    return mapDbAnnotation(data);
  }
}
