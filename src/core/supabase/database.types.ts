/**
 * Tipos estritos do schema PostgreSQL (Supabase) e do payload JSONB `annotations.strokes`.
 *
 * Mantidos sincronizados com `supabase/migrations/` para garantir segurança de tipos
 * de ponta a ponta entre cliente (Expo/SQLite) e servidor (Supabase Data API).
 *
 * Nota técnica de TypeScript: `Row`, `Insert`, `Update` e `Database` são declarados
 * como `type` (e não `interface`) porque `@supabase/postgrest-js` exige compatibilidade
 * estrutural com `Record<string, unknown>` (`GenericTable` / `GenericSchema`).
 */

export type StrokeTool =
  | 'pen'
  | 'pencil'
  | 'brush'
  | 'highlighter'
  | 'eraser';

export type TextHeadingPreset = 'title1' | 'title2' | 'title3' | 'body';

export type AnnotationFontFamily = 'sans' | 'serif' | 'mono' | 'handwriting';

/**
 * Tupla [x, y, pressure] onde:
 * - x, y estão em pixels da imagem base (0..width e 0..height da tabela `images`);
 * - pressure está no intervalo [0, 1] (padrão 0.5 quando o hardware não informa pressão).
 */
export type StrokePointTuple = readonly [x: number, y: number, pressure: number];

export type AnnotationLayer = {
  id: string;
  name: string;
  visible: boolean;
  /** Opacidade da camada entre 0 e 1 */
  opacity: number;
};

export type AnnotationStroke = {
  id: string;
  /** ID da camada à qual o traço pertence (opcional em registros legados, normalizado ao carregar) */
  layerId?: string;
  tool: StrokeTool;
  color: string;
  /** Espessura em pixels da imagem base */
  width: number;
  /** Opacidade individual do traço entre 0.05 e 1 */
  opacity?: number;
  /** Dureza da borda do pincel entre 0 (macio/esfumado) e 1 (borda nítida) */
  hardness?: number;
  points: StrokePointTuple[];
};

export type AnnotationTextItem = {
  id: string;
  layerId: string;
  /** Posição X em pixels da imagem base */
  x: number;
  /** Posição Y em pixels da imagem base */
  y: number;
  /** Largura da caixa de texto em pixels da imagem base (permite redimensionar pelas bordas) */
  width?: number;
  /** Altura mínima da caixa de texto em pixels da imagem base */
  height?: number;
  /** Ordem de empilhamento visual entre textos e post-its (maior fica na frente) */
  zIndex?: number;
  content: string;
  preset: TextHeadingPreset;
  fontFamily: AnnotationFontFamily;
  /** Tamanho da fonte em pixels da imagem base */
  fontSize: number;
  textColor: string;
  /** `#RRGGBB` ou `'transparent'` */
  backgroundColor: string;
};

export type AnnotationPostItItem = {
  id: string;
  layerId: string;
  /** Posição X em pixels da imagem base */
  x: number;
  /** Posição Y em pixels da imagem base */
  y: number;
  /** Largura do cartão Post-it em pixels da imagem base */
  width: number;
  /** Altura mínima do cartão Post-it em pixels da imagem base */
  height?: number;
  /** Opacidade individual do Post-it entre 0.1 e 1.0 */
  opacity?: number;
  /** Ordem de empilhamento visual entre textos e post-its (maior fica na frente) */
  zIndex?: number;
  title: string;
  content: string;
  paperColor: string;
  textColor: string;
  fontSize: number;
  collapsed?: boolean;
};

export type AnnotationsStrokesPayloadV1 = {
  version: 1;
  layers?: AnnotationLayer[];
  activeLayerId?: string;
  strokes: AnnotationStroke[];
  textItems?: AnnotationTextItem[];
  postItItems?: AnnotationPostItItem[];
};

export const DEFAULT_LAYER_ID = 'layer-default-1';

export function createDefaultLayer(): AnnotationLayer {
  return {
    id: DEFAULT_LAYER_ID,
    name: 'Camada 1',
    visible: true,
    opacity: 1,
  };
}

/**
 * Cria um documento vazio válido para `annotations.strokes` (versão 1).
 */
export function createEmptyStrokesPayload(): AnnotationsStrokesPayloadV1 {
  const defaultLayer = createDefaultLayer();
  return {
    version: 1,
    layers: [defaultLayer],
    activeLayerId: defaultLayer.id,
    strokes: [],
    textItems: [],
    postItItems: [],
  };
}

const VALID_STROKE_TOOLS = new Set<string>([
  'pen',
  'pencil',
  'brush',
  'highlighter',
  'eraser',
]);

const VALID_TEXT_PRESETS = new Set<string>([
  'title1',
  'title2',
  'title3',
  'body',
]);

const VALID_FONT_FAMILIES = new Set<string>([
  'sans',
  'serif',
  'mono',
  'handwriting',
]);

function isFiniteInRange(val: unknown, min: number, max: number): boolean {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

/**
 * Valida em tempo de execução se um valor desconhecido respeita o contrato
 * estrutural da versão 1 compatível com a constraint `annotations_strokes_envelope_check`.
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

  if (candidate.layers !== undefined) {
    if (!Array.isArray(candidate.layers)) {
      return false;
    }
    const layersOk = candidate.layers.every((layer) => {
      if (typeof layer !== 'object' || layer === null || Array.isArray(layer)) {
        return false;
      }
      const l = layer as Record<string, unknown>;
      return (
        typeof l.id === 'string' &&
        l.id.trim().length > 0 &&
        typeof l.name === 'string' &&
        l.name.trim().length > 0 &&
        typeof l.visible === 'boolean' &&
        isFiniteInRange(l.opacity, 0, 1)
      );
    });
    if (!layersOk) {
      return false;
    }
  }

  const strokesOk = candidate.strokes.every((stroke) => {
    if (typeof stroke !== 'object' || stroke === null || Array.isArray(stroke)) {
      return false;
    }
    const s = stroke as Record<string, unknown>;
    if (
      typeof s.id !== 'string' ||
      s.id.trim().length === 0 ||
      typeof s.tool !== 'string' ||
      !VALID_STROKE_TOOLS.has(s.tool) ||
      typeof s.color !== 'string' ||
      s.color.trim().length === 0 ||
      typeof s.width !== 'number' ||
      !Number.isFinite(s.width) ||
      s.width <= 0 ||
      !Array.isArray(s.points)
    ) {
      return false;
    }

    if (s.opacity !== undefined && !isFiniteInRange(s.opacity, 0.01, 1)) {
      return false;
    }
    if (s.hardness !== undefined && !isFiniteInRange(s.hardness, 0, 1)) {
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
        isFiniteInRange(pt[2], 0, 1),
    );
  });

  if (!strokesOk) {
    return false;
  }

  if (candidate.textItems !== undefined) {
    if (!Array.isArray(candidate.textItems)) {
      return false;
    }
    const textsOk = candidate.textItems.every((item) => {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        return false;
      }
      const t = item as Record<string, unknown>;
      if (t.width !== undefined && !isFiniteInRange(t.width, 40, 4000)) {
        return false;
      }
      if (t.height !== undefined && !isFiniteInRange(t.height, 20, 4000)) {
        return false;
      }
      if (t.zIndex !== undefined && !isFiniteInRange(t.zIndex, -10000, 100000)) {
        return false;
      }
      return (
        typeof t.id === 'string' &&
        t.id.trim().length > 0 &&
        typeof t.layerId === 'string' &&
        typeof t.x === 'number' &&
        Number.isFinite(t.x) &&
        typeof t.y === 'number' &&
        Number.isFinite(t.y) &&
        typeof t.content === 'string' &&
        typeof t.preset === 'string' &&
        VALID_TEXT_PRESETS.has(t.preset) &&
        typeof t.fontFamily === 'string' &&
        VALID_FONT_FAMILIES.has(t.fontFamily) &&
        isFiniteInRange(t.fontSize, 6, 400) &&
        typeof t.textColor === 'string' &&
        typeof t.backgroundColor === 'string'
      );
    });
    if (!textsOk) {
      return false;
    }
  }

  if (candidate.postItItems !== undefined) {
    if (!Array.isArray(candidate.postItItems)) {
      return false;
    }
    const postItsOk = candidate.postItItems.every((item) => {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        return false;
      }
      const p = item as Record<string, unknown>;
      if (p.height !== undefined && !isFiniteInRange(p.height, 40, 4000)) {
        return false;
      }
      if (p.opacity !== undefined && !isFiniteInRange(p.opacity, 0.05, 1)) {
        return false;
      }
      if (p.zIndex !== undefined && !isFiniteInRange(p.zIndex, -10000, 100000)) {
        return false;
      }
      return (
        typeof p.id === 'string' &&
        p.id.trim().length > 0 &&
        typeof p.layerId === 'string' &&
        typeof p.x === 'number' &&
        Number.isFinite(p.x) &&
        typeof p.y === 'number' &&
        Number.isFinite(p.y) &&
        isFiniteInRange(p.width, 60, 4000) &&
        typeof p.title === 'string' &&
        typeof p.content === 'string' &&
        typeof p.paperColor === 'string' &&
        typeof p.textColor === 'string' &&
        isFiniteInRange(p.fontSize, 8, 200)
      );
    });
    if (!postItsOk) {
      return false;
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Tipos das tabelas públicas do Supabase (`public` schema)
// ---------------------------------------------------------------------------

export type ProfileRow = {
  id: string;
  display_name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type ProfileInsert = {
  id: string;
  display_name?: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export type ProfileUpdate = {
  display_name?: string;
  deleted_at?: string | null;
};

export type FolderRow = {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type FolderInsert = {
  id: string;
  owner_id: string;
  parent_id?: string | null;
  name: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export type FolderUpdate = {
  parent_id?: string | null;
  name?: string;
  deleted_at?: string | null;
};

export type ImageRow = {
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
};

export type ImageInsert = {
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
};

export type ImageUpdate = {
  folder_id?: string;
  name?: string;
  storage_path?: string;
  thumb_path?: string;
  width?: number;
  height?: number;
  size_bytes?: number;
  deleted_at?: string | null;
};

export type AnnotationRow = {
  id: string;
  owner_id: string;
  image_id: string;
  strokes: AnnotationsStrokesPayloadV1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type AnnotationInsert = {
  id: string;
  owner_id: string;
  image_id: string;
  strokes?: AnnotationsStrokesPayloadV1;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export type AnnotationUpdate = {
  strokes?: AnnotationsStrokesPayloadV1;
  deleted_at?: string | null;
};

export type Database = {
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
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
