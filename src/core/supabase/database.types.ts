/**
 * Tipos estritos do schema PostgreSQL (Supabase) e do payload JSONB `annotations.strokes`.
 *
 * Mantidos sincronizados com `supabase/migrations/` para garantir segurança de tipos
 * de ponta a ponta entre cliente (Expo/SQLite) e servidor (Supabase Data API).
 */

export type StrokeTool = 'pen' | 'highlighter';

/**
 * Tupla [x, y, pressure] onde:
 * - x, y estão em pixels da imagem base (0..width e 0..height da tabela `images`);
 * - pressure está no intervalo [0, 1] (padrão 0.5 quando o hardware não informa pressão).
 */
export type StrokePointTuple = readonly [x: number, y: number, pressure: number];

export interface AnnotationStroke {
  id: string;
  tool: StrokeTool;
  color: string;
  width: number;
  points: StrokePointTuple[];
}

export interface AnnotationsStrokesPayloadV1 {
  version: 1;
  strokes: AnnotationStroke[];
}

/**
 * Cria um documento vazio válido para `annotations.strokes` (versão 1).
 */
export function createEmptyStrokesPayload(): AnnotationsStrokesPayloadV1 {
  return {
    version: 1,
    strokes: [],
  };
}

/**
 * Valida em tempo de execução se um valor desconhecido respeita o contrato
 * estrutural da versão 1 exigido pela constraint `annotations_strokes_envelope_check`.
 */
export function isValidStrokesPayloadV1(
  value: unknown,
): value is AnnotationsStrokesPayloadV1 {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || !Array.isArray(candidate.strokes)) {
    return false;
  }

  return candidate.strokes.every((stroke) => {
    if (typeof stroke !== 'object' || stroke === null || Array.isArray(stroke)) {
      return false;
    }
    const s = stroke as Record<string, unknown>;
    if (
      typeof s.id !== 'string' ||
      s.id.trim().length === 0 ||
      (s.tool !== 'pen' && s.tool !== 'highlighter') ||
      typeof s.color !== 'string' ||
      s.color.trim().length === 0 ||
      typeof s.width !== 'number' ||
      !Number.isFinite(s.width) ||
      s.width <= 0 ||
      !Array.isArray(s.points)
    ) {
      return false;
    }

    return s.points.every(
      (pt) =>
        Array.isArray(pt) &&
        pt.length === 3 &&
        typeof pt[0] === 'number' &&
        Number.isFinite(pt[0]) &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[1]) &&
        typeof pt[2] === 'number' &&
        Number.isFinite(pt[2]) &&
        pt[2] >= 0 &&
        pt[2] <= 1,
    );
  });
}

// ---------------------------------------------------------------------------
// Tipos das tabelas públicas do Supabase (`public` schema)
// ---------------------------------------------------------------------------

export interface ProfileRow {
  id: string;
  display_name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProfileInsert {
  id: string;
  display_name?: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface ProfileUpdate {
  display_name?: string;
  deleted_at?: string | null;
}

export interface FolderRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface FolderInsert {
  id: string;
  owner_id: string;
  parent_id?: string | null;
  name: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface FolderUpdate {
  parent_id?: string | null;
  name?: string;
  deleted_at?: string | null;
}

export interface ImageRow {
  id: string;
  owner_id: string;
  folder_id: string;
  name: string;
  storage_path: string;
  thumb_path: string;
  width: number;
  height: number;
  size_bytes: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ImageInsert {
  id: string;
  owner_id: string;
  folder_id: string;
  name: string;
  storage_path: string;
  thumb_path: string;
  width: number;
  height: number;
  size_bytes: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface ImageUpdate {
  folder_id?: string;
  name?: string;
  storage_path?: string;
  thumb_path?: string;
  width?: number;
  height?: number;
  size_bytes?: number;
  deleted_at?: string | null;
}

export interface AnnotationRow {
  id: string;
  owner_id: string;
  image_id: string;
  strokes: AnnotationsStrokesPayloadV1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AnnotationInsert {
  id: string;
  owner_id: string;
  image_id: string;
  strokes?: AnnotationsStrokesPayloadV1;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface AnnotationUpdate {
  strokes?: AnnotationsStrokesPayloadV1;
  deleted_at?: string | null;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: ProfileInsert;
        Update: ProfileUpdate;
        Relationships: [];
      };
      folders: {
        Row: FolderRow;
        Insert: FolderInsert;
        Update: FolderUpdate;
        Relationships: [
          {
            foreignKeyName: 'folders_parent_id_fkey';
            columns: ['parent_id'];
            isOneToOne: false;
            referencedRelation: 'folders';
            referencedColumns: ['id'];
          },
        ];
      };
      images: {
        Row: ImageRow;
        Insert: ImageInsert;
        Update: ImageUpdate;
        Relationships: [
          {
            foreignKeyName: 'images_folder_id_fkey';
            columns: ['folder_id'];
            isOneToOne: false;
            referencedRelation: 'folders';
            referencedColumns: ['id'];
          },
        ];
      };
      annotations: {
        Row: AnnotationRow;
        Insert: AnnotationInsert;
        Update: AnnotationUpdate;
        Relationships: [
          {
            foreignKeyName: 'annotations_image_id_fkey';
            columns: ['image_id'];
            isOneToOne: true;
            referencedRelation: 'images';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
