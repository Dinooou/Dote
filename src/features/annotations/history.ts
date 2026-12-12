import {
  type AnnotationLayer,
  type AnnotationPostItItem,
  type AnnotationStroke,
  type AnnotationsStrokesPayloadV1,
  type AnnotationTextItem,
  createDefaultLayer,
} from '@/core/supabase/database.types';
import type { AnnotationDocument } from '@/features/annotations/types';

const MAX_HISTORY_STEPS = 45;

export interface AnnotationHistoryState {
  readonly present: AnnotationDocument;
  readonly undoStack: AnnotationDocument[];
  readonly redoStack: AnnotationDocument[];
}

/**
 * Normaliza qualquer payload v1 (inclusive desenhos antigos sem `layers`, `textItems`
 * ou `postItItems`) em um `AnnotationDocument` completo e consistente.
 */
export function normalizePayloadToDocument(
  payload?: AnnotationsStrokesPayloadV1 | null,
): AnnotationDocument {
  const defaultLayer = createDefaultLayer();
  const layers: AnnotationLayer[] =
    payload?.layers && payload.layers.length > 0
      ? payload.layers.map((l) => ({ ...l }))
      : [defaultLayer];

  const firstLayerId = layers[0]!.id;
  const activeLayerExists = layers.some((l) => l.id === payload?.activeLayerId);
  const activeLayerId = activeLayerExists
    ? payload!.activeLayerId!
    : firstLayerId;

  const validLayerIds = new Set(layers.map((l) => l.id));

  const strokes: AnnotationStroke[] = (payload?.strokes ?? []).map((s) => ({
    ...s,
    layerId: s.layerId && validLayerIds.has(s.layerId) ? s.layerId : firstLayerId,
  }));

  const textItems: AnnotationTextItem[] = (payload?.textItems ?? []).map(
    (t, idx) => ({
      ...t,
      layerId: validLayerIds.has(t.layerId) ? t.layerId : firstLayerId,
      width: typeof t.width === 'number' && Number.isFinite(t.width) ? t.width : 340,
      zIndex:
        typeof t.zIndex === 'number' && Number.isFinite(t.zIndex)
          ? t.zIndex
          : idx + 1,
    }),
  );

  const baseZ = textItems.length;
  const postItItems: AnnotationPostItItem[] = (payload?.postItItems ?? []).map(
    (p, idx) => ({
      ...p,
      layerId: validLayerIds.has(p.layerId) ? p.layerId : firstLayerId,
      opacity:
        typeof p.opacity === 'number' && Number.isFinite(p.opacity)
          ? Math.min(1, Math.max(0.1, p.opacity))
          : 0.96,
      zIndex:
        typeof p.zIndex === 'number' && Number.isFinite(p.zIndex)
          ? p.zIndex
          : baseZ + idx + 1,
    }),
  );

  return {
    layers,
    activeLayerId,
    strokes,
    textItems,
    postItItems,
  };
}

export function serializeDocumentToPayload(
  doc: AnnotationDocument,
): AnnotationsStrokesPayloadV1 {
  return {
    version: 1,
    layers: doc.layers,
    activeLayerId: doc.activeLayerId,
    strokes: doc.strokes,
    textItems: doc.textItems,
    postItItems: doc.postItItems,
  };
}

export function createAnnotationHistory(
  initialPayload?: AnnotationsStrokesPayloadV1 | null,
): AnnotationHistoryState {
  return {
    present: normalizePayloadToDocument(initialPayload),
    undoStack: [],
    redoStack: [],
  };
}

function pushUndoSnapshot(
  undoStack: readonly AnnotationDocument[],
  snapshot: AnnotationDocument,
): AnnotationDocument[] {
  const next = [...undoStack, snapshot];
  if (next.length > MAX_HISTORY_STEPS) {
    return next.slice(next.length - MAX_HISTORY_STEPS);
  }
  return next;
}

/**
 * Aplica uma mutação que deve entrar na pilha de Desfazer / Refazer.
 */
export function commitDocumentChange(
  state: AnnotationHistoryState,
  updater: (current: AnnotationDocument) => AnnotationDocument,
): AnnotationHistoryState {
  const nextDoc = updater(state.present);
  if (nextDoc === state.present) {
    return state;
  }

  return {
    present: nextDoc,
    undoStack: pushUndoSnapshot(state.undoStack, state.present),
    redoStack: [],
  };
}

/**
 * Atualiza um estado puramente de seleção (como trocar `activeLayerId`) sem sujar a pilha de Undo.
 */
export function updateDocumentSelectionOnly(
  state: AnnotationHistoryState,
  updater: (current: AnnotationDocument) => AnnotationDocument,
): AnnotationHistoryState {
  return {
    ...state,
    present: updater(state.present),
  };
}

export function appendStrokeToHistory(
  state: AnnotationHistoryState,
  stroke: AnnotationStroke,
): AnnotationHistoryState {
  if (stroke.points.length === 0) {
    return state;
  }

  return commitDocumentChange(state, (doc) => ({
    ...doc,
    strokes: [
      ...doc.strokes,
      {
        ...stroke,
        layerId: stroke.layerId ?? doc.activeLayerId,
      },
    ],
  }));
}

export function undoAnnotationHistory(
  state: AnnotationHistoryState,
): AnnotationHistoryState {
  if (state.undoStack.length === 0) {
    return state;
  }

  const previous = state.undoStack[state.undoStack.length - 1]!;
  return {
    present: previous,
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, state.present],
  };
}

export function redoAnnotationHistory(
  state: AnnotationHistoryState,
): AnnotationHistoryState {
  if (state.redoStack.length === 0) {
    return state;
  }

  const restored = state.redoStack[state.redoStack.length - 1]!;
  return {
    present: restored,
    undoStack: pushUndoSnapshot(state.undoStack, state.present),
    redoStack: state.redoStack.slice(0, -1),
  };
}
