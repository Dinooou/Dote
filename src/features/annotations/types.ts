import type {
  AnnotationStroke,
  AnnotationsStrokesPayloadV1,
  StrokeTool,
} from '@/core/supabase/database.types';

export type EditorTool = StrokeTool | 'eraser';

export interface CameraViewportState {
  scale: number;
  translateX: number;
  translateY: number;
}

export interface ImageContainRect {
  offsetX: number;
  offsetY: number;
  drawWidth: number;
  drawHeight: number;
  fitScale: number;
}

export interface AnnotationRecord {
  id: string;
  ownerId: string;
  imageId: string;
  strokes: AnnotationsStrokesPayloadV1;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AnnotationsRepository {
  getByImageId(params: {
    ownerId: string;
    imageId: string;
  }): Promise<AnnotationRecord | null>;

  saveStrokes(params: {
    ownerId: string;
    imageId: string;
    payload: AnnotationsStrokesPayloadV1;
  }): Promise<AnnotationRecord>;
}

export const DRAWING_PALETTE = [
  { label: 'Preto', hex: '#0F172A' },
  { label: 'Azul', hex: '#1D4ED8' },
  { label: 'Vermelho', hex: '#DC2626' },
  { label: 'Verde', hex: '#16A34A' },
  { label: 'Amarelo', hex: '#FACC15' },
  { label: 'Laranja', hex: '#EA580C' },
  { label: 'Roxo', hex: '#9333EA' },
  { label: 'Branco', hex: '#FFFFFF' },
] as const;

/** Espessuras em pixels do espaço da imagem base (~2000 px) */
export const PEN_WIDTH_PRESETS = [
  { label: 'Fina', width: 4 },
  { label: 'Média', width: 8 },
  { label: 'Grossa', width: 14 },
] as const;

export const HIGHLIGHTER_WIDTH_PRESETS = [
  { label: 'Fino', width: 22 },
  { label: 'Médio', width: 34 },
  { label: 'Grosso', width: 48 },
] as const;

export const HIGHLIGHTER_OPACITY = 0.36 as const;

export const MIN_CAMERA_SCALE = 1;
export const MAX_CAMERA_SCALE = 6;

export type RenderableStrokeDescriptor = {
  id: string;
  color: string;
  opacity: number;
  svgPath: string;
  mode: 'stroke' | 'fill';
  strokeWidth: number;
  sourceStroke: AnnotationStroke;
};
