import type {
  AnnotationFontFamily,
  AnnotationLayer,
  AnnotationPostItItem,
  AnnotationStroke,
  AnnotationsStrokesPayloadV1,
  AnnotationTextItem,
  StrokeTool,
  TextHeadingPreset,
} from '@/core/supabase/database.types';

export type EditorTool = StrokeTool | 'text' | 'postit';

export type BrushOnlyTool = Exclude<StrokeTool, 'eraser'>;

export type ToolbarDockEdge = 'bottom' | 'top' | 'left' | 'right';

export type ToolbarItemId =
  | 'brushes'
  | 'eraser'
  | 'tuning'
  | 'color'
  | 'text'
  | 'postit'
  | 'layers';

export const DEFAULT_TOOLBAR_DOCK_EDGE: ToolbarDockEdge = 'bottom';

export const DEFAULT_TOOLBAR_ITEM_ORDER: readonly ToolbarItemId[] = [
  'brushes',
  'eraser',
  'tuning',
  'color',
  'text',
  'postit',
  'layers',
] as const;

export interface SelectedOverlayRef {
  kind: 'text' | 'postit';
  id: string;
}

export interface BrushSettings {
  color: string;
  /** Espessura em pixels da imagem base (1 a 120) */
  width: number;
  /** Opacidade de 0.05 a 1.0 */
  opacity: number;
  /** Dureza da ponta de 0.0 (esfumado) a 1.0 (borda nítida) */
  hardness: number;
}

export type BrushSettingsMap = Record<StrokeTool, BrushSettings>;

export const DEFAULT_BRUSH_SETTINGS: BrushSettingsMap = {
  pen: {
    color: '#1D4ED8',
    width: 6,
    opacity: 1,
    hardness: 1,
  },
  pencil: {
    color: '#334155',
    width: 3.5,
    opacity: 0.78,
    hardness: 0.85,
  },
  brush: {
    color: '#0F172A',
    width: 16,
    opacity: 0.92,
    hardness: 0.45,
  },
  highlighter: {
    color: '#FACC15',
    width: 32,
    opacity: 0.36,
    hardness: 0.95,
  },
  eraser: {
    color: '#000000',
    width: 28,
    opacity: 1,
    hardness: 0.95,
  },
};

export interface AnnotationDocument {
  layers: AnnotationLayer[];
  activeLayerId: string;
  strokes: AnnotationStroke[];
  textItems: AnnotationTextItem[];
  postItItems: AnnotationPostItItem[];
}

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

export const QUICK_COLOR_SWATCHES = [
  '#0F172A',
  '#1D4ED8',
  '#DC2626',
  '#16A34A',
  '#FACC15',
  '#EA580C',
  '#9333EA',
  '#FFFFFF',
] as const;

export const POST_IT_PAPER_COLORS = [
  { label: 'Amarelo', paper: '#FEF08A', text: '#1E293B' },
  { label: 'Rosa', paper: '#FBCFE8', text: '#1E293B' },
  { label: 'Azul', paper: '#BAE6FD', text: '#0F172A' },
  { label: 'Verde', paper: '#BBF7D0', text: '#0F172A' },
  { label: 'Lavanda', paper: '#E9D5FF', text: '#1E293B' },
  { label: 'Pêssego', paper: '#FED7AA', text: '#1E293B' },
] as const;

export const TEXT_PRESET_CONFIG: Record<
  TextHeadingPreset,
  { label: string; defaultSize: number; fontWeight: '800' | '700' | '600' | '400' }
> = {
  title1: { label: 'Título 1', defaultSize: 54, fontWeight: '800' },
  title2: { label: 'Título 2', defaultSize: 40, fontWeight: '700' },
  title3: { label: 'Título 3', defaultSize: 30, fontWeight: '600' },
  body: { label: 'Texto', defaultSize: 22, fontWeight: '400' },
};

export const FONT_FAMILY_OPTIONS: {
  id: AnnotationFontFamily;
  label: string;
  platformFont: string | undefined;
}[] = [
  { id: 'sans', label: 'Padrão', platformFont: undefined },
  { id: 'serif', label: 'Serifada', platformFont: 'serif' },
  { id: 'mono', label: 'Código', platformFont: 'monospace' },
  { id: 'handwriting', label: 'Cursiva', platformFont: 'cursive' },
];

export const MIN_BRUSH_WIDTH = 1;
export const MAX_BRUSH_WIDTH = 120;

export const MIN_CAMERA_SCALE = 1;
export const MAX_CAMERA_SCALE = 6;

export type RenderableStrokeDescriptor = {
  id: string;
  layerId: string;
  color: string;
  opacity: number;
  blurSigma: number;
  isEraser: boolean;
  svgPath: string;
  mode: 'stroke' | 'fill';
  strokeWidth: number;
  sourceStroke: AnnotationStroke;
};
