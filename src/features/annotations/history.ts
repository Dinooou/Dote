import type { AnnotationStroke } from '@/core/supabase/database.types';

const MAX_HISTORY_STEPS = 50;

export interface AnnotationHistoryState {
  readonly present: AnnotationStroke[];
  readonly undoStack: AnnotationStroke[][];
  readonly redoStack: AnnotationStroke[][];
}

export function createAnnotationHistory(
  initialStrokes: readonly AnnotationStroke[] = [],
): AnnotationHistoryState {
  return {
    present: [...initialStrokes],
    undoStack: [],
    redoStack: [],
  };
}

function pushUndoSnapshot(
  undoStack: readonly AnnotationStroke[][],
  snapshot: AnnotationStroke[],
): AnnotationStroke[][] {
  const next = [...undoStack, snapshot];
  if (next.length > MAX_HISTORY_STEPS) {
    return next.slice(next.length - MAX_HISTORY_STEPS);
  }
  return next;
}

export function appendStrokeToHistory(
  state: AnnotationHistoryState,
  stroke: AnnotationStroke,
): AnnotationHistoryState {
  if (stroke.points.length === 0) {
    return state;
  }

  return {
    present: [...state.present, stroke],
    undoStack: pushUndoSnapshot(state.undoStack, state.present),
    redoStack: [],
  };
}

export function eraseStrokeFromHistory(
  state: AnnotationHistoryState,
  strokeId: string,
): { nextState: AnnotationHistoryState; didErase: boolean } {
  const exists = state.present.some((s) => s.id === strokeId);
  if (!exists) {
    return { nextState: state, didErase: false };
  }

  return {
    nextState: {
      present: state.present.filter((s) => s.id !== strokeId),
      undoStack: pushUndoSnapshot(state.undoStack, state.present),
      redoStack: [],
    },
    didErase: true,
  };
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
