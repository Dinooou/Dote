import React, { useEffect, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StrokeTool } from '@/core/supabase/database.types';
import {
  type BrushOnlyTool,
  type BrushSettings,
  type EditorTool,
  MAX_BRUSH_WIDTH,
  MIN_BRUSH_WIDTH,
  QUICK_COLOR_SWATCHES,
  type ToolbarDockEdge,
  type ToolbarItemId,
} from '@/features/annotations/types';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';

export interface DrawingToolbarProps {
  activeTool: EditorTool;
  activeBrushTool: BrushOnlyTool;
  brushSettings: BrushSettings;
  layerCount: number;
  activeLayerName: string;
  canUndo: boolean;
  canRedo: boolean;
  dockEdge: ToolbarDockEdge;
  itemOrder: readonly ToolbarItemId[];
  containerWidth: number;
  containerHeight: number;
  onSelectTool: (tool: EditorTool) => void;
  onUpdateBrush: (patch: Partial<BrushSettings>) => void;
  onOpenColorMatrix: () => void;
  onOpenLayers: () => void;
  onChangeDockEdge: (edge: ToolbarDockEdge) => void;
  onReorderItems: (nextOrder: ToolbarItemId[]) => void;
  onUndo: () => void;
  onRedo: () => void;
}

const BRUSH_FLYOUT_OPTIONS: {
  id: BrushOnlyTool;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'pen',
    title: 'Ferramenta Caneta',
    subtitle: 'Traço firme e preciso',
    icon: 'pencil',
  },
  {
    id: 'pencil',
    title: 'Ferramenta Lápis',
    subtitle: 'Grafite suave para rascunho',
    icon: 'create-outline',
  },
  {
    id: 'brush',
    title: 'Ferramenta Pincel',
    subtitle: 'Ponta expressiva sensível',
    icon: 'brush',
  },
  {
    id: 'highlighter',
    title: 'Ferramenta Marca-texto',
    subtitle: 'Destaque translúcido',
    icon: 'color-wand-outline',
  },
];

const DOCK_EDGE_OPTIONS: {
  edge: ToolbarDockEdge;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { edge: 'bottom', label: 'Inferior', icon: 'chevron-down-circle-outline' },
  { edge: 'top', label: 'Superior', icon: 'chevron-up-circle-outline' },
  { edge: 'left', label: 'Esquerda', icon: 'chevron-back-circle-outline' },
  { edge: 'right', label: 'Direita', icon: 'chevron-forward-circle-outline' },
];

export function isBrushOrEraserTool(tool: EditorTool): tool is StrokeTool {
  return (
    tool === 'pen' ||
    tool === 'pencil' ||
    tool === 'brush' ||
    tool === 'highlighter' ||
    tool === 'eraser'
  );
}

export function isBrushOnlyTool(tool: EditorTool): tool is BrushOnlyTool {
  return (
    tool === 'pen' ||
    tool === 'pencil' ||
    tool === 'brush' ||
    tool === 'highlighter'
  );
}

const SLOT_SIZE = 44;
const SLOT_GAP = 6;
const SLOT_STEP = SLOT_SIZE + SLOT_GAP;

type OpenFlyoutKind = 'brushes' | 'tuning' | 'dockEdge' | null;

/**
 * Dock flutuante estilo Sketchbook / Canva / Photoshop:
 * - Pode ser ancorado em qualquer uma das 4 extremidades (`bottom`, `top`, `left`, `right`);
 * - Agrupa os pincéis em um único botão com triângulo indicador (`◢`) e menu flyout que fecha ao escolher;
 * - Os flyouts abrem dinamicamente para o interior da tela de acordo com a extremidade atual;
 * - Permite arrastar os ícones ao longo da barra para reordená-los (como na barra de tarefas do Windows).
 */
export function DrawingToolbar({
  activeTool,
  activeBrushTool,
  brushSettings,
  layerCount,
  activeLayerName,
  canUndo,
  canRedo,
  dockEdge,
  itemOrder,
  containerWidth,
  containerHeight,
  onSelectTool,
  onUpdateBrush,
  onOpenColorMatrix,
  onOpenLayers,
  onChangeDockEdge,
  onReorderItems,
  onUndo,
  onRedo,
}: DrawingToolbarProps) {
  const [openFlyout, setOpenFlyout] = useState<OpenFlyoutKind>(null);

  // Estado local da ordem para animação imediata durante o arraste estilo Windows Taskbar
  const [liveOrder, setLiveOrder] = useState<ToolbarItemId[]>(() => [
    ...itemOrder,
  ]);
  const [draggingItemId, setDraggingItemId] = useState<ToolbarItemId | null>(
    null,
  );
  const [dragAxisOffset, setDragAxisOffset] = useState<number>(0);

  useEffect(() => {
    if (!draggingItemId) {
      setLiveOrder([...itemOrder]);
    }
  }, [draggingItemId, itemOrder]);

  const isHorizontal = dockEdge === 'bottom' || dockEdge === 'top';
  const isEraser = activeTool === 'eraser';
  const isBrushSelected = isBrushOnlyTool(activeTool);

  const itemDragRef = useRef<{
    id: ToolbarItemId;
    anchorAxisCoord: number;
    moved: boolean;
    workingOrder: ToolbarItemId[];
  } | null>(null);

  const dockGripDragRef = useRef<{
    startPageX: number;
    startPageY: number;
    moved: boolean;
  } | null>(null);

  const currentBrushOption =
    BRUSH_FLYOUT_OPTIONS.find((b) => b.id === activeBrushTool) ??
    BRUSH_FLYOUT_OPTIONS[0]!;

  // ---------------------------------------------------------------------------
  // Ação de clique de cada slot da barra
  // ---------------------------------------------------------------------------
  const triggerSlotClick = (id: ToolbarItemId) => {
    switch (id) {
      case 'brushes': {
        if (!isBrushSelected) {
          onSelectTool(activeBrushTool);
          setOpenFlyout('brushes');
        } else {
          setOpenFlyout((prev) => (prev === 'brushes' ? null : 'brushes'));
        }
        break;
      }
      case 'eraser': {
        setOpenFlyout(null);
        onSelectTool('eraser');
        break;
      }
      case 'tuning': {
        if (!isBrushOrEraserTool(activeTool)) {
          onSelectTool(activeBrushTool);
        }
        setOpenFlyout((prev) => (prev === 'tuning' ? null : 'tuning'));
        break;
      }
      case 'color': {
        setOpenFlyout(null);
        if (!isBrushOnlyTool(activeTool)) {
          onSelectTool(activeBrushTool);
        }
        onOpenColorMatrix();
        break;
      }
      case 'text': {
        setOpenFlyout(null);
        onSelectTool('text');
        break;
      }
      case 'postit': {
        setOpenFlyout(null);
        onSelectTool('postit');
        break;
      }
      case 'layers': {
        setOpenFlyout(null);
        onOpenLayers();
        break;
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Arraste para reordenar ícones na barra (como na barra de tarefas do Windows)
  // ---------------------------------------------------------------------------
  const makeSlotResponder = (id: ToolbarItemId) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      const coord = isHorizontal ? e.nativeEvent.pageX : e.nativeEvent.pageY;
      itemDragRef.current = {
        id,
        anchorAxisCoord: coord,
        moved: false,
        workingOrder: [...liveOrder],
      };
      setDragAxisOffset(0);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const state = itemDragRef.current;
      if (!state) {
        return;
      }
      const coord = isHorizontal ? e.nativeEvent.pageX : e.nativeEvent.pageY;
      let delta = coord - state.anchorAxisCoord;

      if (!state.moved && Math.abs(delta) > 7) {
        state.moved = true;
        setDraggingItemId(state.id);
        setOpenFlyout(null);
      }

      if (!state.moved) {
        return;
      }

      const currentIndex = state.workingOrder.indexOf(state.id);
      if (currentIndex >= 0) {
        const threshold = SLOT_STEP * 0.56;
        if (
          delta > threshold &&
          currentIndex < state.workingOrder.length - 1
        ) {
          const next = [...state.workingOrder];
          const neighbor = next[currentIndex + 1]!;
          next[currentIndex + 1] = state.id;
          next[currentIndex] = neighbor;
          state.workingOrder = next;
          state.anchorAxisCoord += SLOT_STEP;
          delta = coord - state.anchorAxisCoord;
          setLiveOrder(next);
        } else if (delta < -threshold && currentIndex > 0) {
          const next = [...state.workingOrder];
          const neighbor = next[currentIndex - 1]!;
          next[currentIndex - 1] = state.id;
          next[currentIndex] = neighbor;
          state.workingOrder = next;
          state.anchorAxisCoord -= SLOT_STEP;
          delta = coord - state.anchorAxisCoord;
          setLiveOrder(next);
        }
      }

      setDragAxisOffset(delta);
    },
    onResponderRelease: () => {
      const state = itemDragRef.current;
      itemDragRef.current = null;
      setDraggingItemId(null);
      setDragAxisOffset(0);

      if (!state) {
        return;
      }

      if (!state.moved) {
        triggerSlotClick(state.id);
      } else {
        onReorderItems(state.workingOrder);
      }
    },
    onResponderTerminate: () => {
      itemDragRef.current = null;
      setDraggingItemId(null);
      setDragAxisOffset(0);
    },
  });

  // ---------------------------------------------------------------------------
  // Alça da extremidade: clique abre menu 4 bordas OU arraste solta na borda mais próxima!
  // ---------------------------------------------------------------------------
  const gripResponder = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => {
      dockGripDragRef.current = {
        startPageX: e.nativeEvent.pageX,
        startPageY: e.nativeEvent.pageY,
        moved: false,
      };
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const start = dockGripDragRef.current;
      if (!start) {
        return;
      }
      const dx = e.nativeEvent.pageX - start.startPageX;
      const dy = e.nativeEvent.pageY - start.startPageY;
      if (Math.abs(dx) > 14 || Math.abs(dy) > 14) {
        start.moved = true;
      }
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const start = dockGripDragRef.current;
      dockGripDragRef.current = null;
      if (!start) {
        return;
      }
      if (!start.moved) {
        setOpenFlyout((prev) => (prev === 'dockEdge' ? null : 'dockEdge'));
        return;
      }

      if (containerWidth > 0 && containerHeight > 0) {
        const relX = e.nativeEvent.pageX / containerWidth;
        const relY = e.nativeEvent.pageY / containerHeight;
        const distLeft = relX;
        const distRight = 1 - relX;
        const distTop = relY;
        const distBottom = 1 - relY;
        const minDist = Math.min(distLeft, distRight, distTop, distBottom);

        let nextEdge: ToolbarDockEdge = dockEdge;
        if (minDist === distTop) {
          nextEdge = 'top';
        } else if (minDist === distBottom) {
          nextEdge = 'bottom';
        } else if (minDist === distLeft) {
          nextEdge = 'left';
        } else {
          nextEdge = 'right';
        }
        setOpenFlyout(null);
        onChangeDockEdge(nextEdge);
      }
    },
    onResponderTerminate: () => {
      dockGripDragRef.current = null;
    },
  };

  // ---------------------------------------------------------------------------
  // Renderização visual individual de cada item reordenável
  // ---------------------------------------------------------------------------
  const renderSlotVisual = (id: ToolbarItemId) => {
    switch (id) {
      case 'brushes': {
        const active = isBrushSelected;
        return (
          <View
            accessibilityLabel={`Pincéis (${currentBrushOption.title})`}
            style={[
              styles.slotBtn,
              active ? styles.slotBtnActiveIndigo : null,
            ]}
          >
            <Ionicons
              name={currentBrushOption.icon}
              size={20}
              color={active ? '#FFFFFF' : '#334155'}
            />
            {/* Triângulo no canto inferior direito igual aos apps de design/sketch (Imagem 2) */}
            <View
              style={[
                styles.flyoutCornerTriangle,
                active
                  ? styles.flyoutCornerTriangleLight
                  : styles.flyoutCornerTriangleDark,
              ]}
            />
          </View>
        );
      }

      case 'eraser': {
        const active = isEraser;
        return (
          <View
            accessibilityLabel="Borracha"
            style={[styles.slotBtn, active ? styles.slotBtnActiveRose : null]}
          >
            <Ionicons
              name="tablet-landscape-outline"
              size={19}
              color={active ? '#FFFFFF' : '#334155'}
            />
          </View>
        );
      }

      case 'tuning': {
        const dotDiameter = Math.min(
          18,
          Math.max(5, Math.round(brushSettings.width * 0.38)),
        );
        const active = openFlyout === 'tuning';
        return (
          <View
            accessibilityLabel="Ajustar espessura, dureza e opacidade"
            style={[styles.slotBtn, active ? styles.slotBtnSoftActive : null]}
          >
            <View
              style={[
                styles.strokeDotPreview,
                {
                  width: dotDiameter,
                  height: dotDiameter,
                  backgroundColor: isEraser ? '#94A3B8' : brushSettings.color,
                  opacity: Math.max(0.3, brushSettings.opacity),
                },
              ]}
            />
            <Text style={styles.microValueTag}>
              {Math.round(brushSettings.width)}
            </Text>
          </View>
        );
      }

      case 'color': {
        return (
          <View
            accessibilityLabel="Matriz e escala de cores"
            style={styles.slotBtn}
          >
            <View
              style={[
                styles.colorRingSwatch,
                { backgroundColor: brushSettings.color },
              ]}
            />
          </View>
        );
      }

      case 'text': {
        const active = activeTool === 'text';
        return (
          <View
            accessibilityLabel="Adicionar texto"
            style={[
              styles.slotBtn,
              active ? styles.slotBtnActiveIndigo : null,
            ]}
          >
            <Ionicons
              name="text"
              size={20}
              color={active ? '#FFFFFF' : '#334155'}
            />
          </View>
        );
      }

      case 'postit': {
        const active = activeTool === 'postit';
        return (
          <View
            accessibilityLabel="Adicionar Post-it"
            style={[
              styles.slotBtn,
              active ? styles.slotBtnActiveIndigo : null,
            ]}
          >
            <Ionicons
              name="document-text-outline"
              size={20}
              color={active ? '#FFFFFF' : '#334155'}
            />
          </View>
        );
      }

      case 'layers': {
        return (
          <View
            accessibilityLabel={`Camadas (${activeLayerName})`}
            style={styles.slotBtn}
          >
            <Ionicons name="layers-outline" size={20} color="#4F46E5" />
            <View style={styles.layerCountBadge}>
              <Text style={styles.layerCountBadgeText}>{layerCount}</Text>
            </View>
          </View>
        );
      }
    }
  };

  // Posicionamento dinâmico do dock nas 4 extremidades
  const dockAnchorStyle =
    dockEdge === 'bottom'
      ? styles.dockAnchorBottom
      : dockEdge === 'top'
        ? styles.dockAnchorTop
        : dockEdge === 'left'
          ? styles.dockAnchorLeft
          : styles.dockAnchorRight;

  // Posicionamento dinâmico dos flyouts apontando sempre para dentro do canvas!
  const flyoutPositionStyle =
    dockEdge === 'bottom'
      ? styles.flyoutFromBottom
      : dockEdge === 'top'
        ? styles.flyoutFromTop
        : dockEdge === 'left'
          ? styles.flyoutFromLeft
          : styles.flyoutFromRight;

  const webGrabCursor =
    Platform.OS === 'web'
      ? ({ cursor: 'grab' } as Record<string, unknown>)
      : {};

  return (
    <>
      {/* Camada invisível para fechar o flyout ao tocar fora dele */}
      {openFlyout !== null ? (
        <Pressable
          accessibilityLabel="Fechar menu flutuante"
          onPress={() => setOpenFlyout(null)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <View
        pointerEvents="box-none"
        style={[styles.dockOuterWrapper, dockAnchorStyle]}
      >
        {/* =====================================================================
            FLYOUT 1: Lista única de Pincéis (abre no clique e fecha ao escolher!)
           ===================================================================== */}
        {openFlyout === 'brushes' ? (
          <View style={[styles.flyoutCard, styles.brushFlyoutWidth, flyoutPositionStyle]}>
            <Text style={styles.flyoutHeaderLabel}>Escolher pincel</Text>
            {BRUSH_FLYOUT_OPTIONS.map((opt) => {
              const selected =
                isBrushSelected && activeBrushTool === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  accessibilityRole="button"
                  accessibilityLabel={opt.title}
                  onPress={() => {
                    onSelectTool(opt.id);
                    setOpenFlyout(null); // Fecha imediatamente após escolher (Item 6)
                  }}
                  style={({ pressed }) => [
                    styles.brushFlyoutRow,
                    selected ? styles.brushFlyoutRowActive : null,
                    pressed ? styles.brushFlyoutRowPressed : null,
                  ]}
                >
                  <View style={styles.brushActiveIndicatorCol}>
                    {selected ? <View style={styles.brushActiveSquare} /> : null}
                  </View>

                  <View
                    style={[
                      styles.brushFlyoutIconBox,
                      selected ? styles.brushFlyoutIconBoxActive : null,
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={18}
                      color={selected ? '#4F46E5' : '#334155'}
                    />
                  </View>

                  <View style={styles.brushFlyoutTextCol}>
                    <Text
                      style={[
                        styles.brushFlyoutTitle,
                        selected ? styles.brushFlyoutTitleActive : null,
                      ]}
                    >
                      {opt.title}
                    </Text>
                    <Text style={styles.brushFlyoutSubtitle}>
                      {opt.subtitle}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* =====================================================================
            FLYOUT 2: Sliders + Números de Espessura, Dureza, Opacidade e Cores Rápidas
           ===================================================================== */}
        {openFlyout === 'tuning' ? (
          <View style={[styles.flyoutCard, styles.tuningFlyoutWidth, flyoutPositionStyle]}>
            <View style={styles.flyoutTitleRow}>
              <Text style={styles.flyoutHeaderLabel}>
                {isEraser
                  ? 'Ajustes da Borracha'
                  : `Ajustes · ${currentBrushOption.title.replace('Ferramenta ', '')}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpenFlyout(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </Pressable>
            </View>

            <NumericSliderRow
              label="Espessura"
              value={brushSettings.width}
              min={MIN_BRUSH_WIDTH}
              max={MAX_BRUSH_WIDTH}
              step={0.5}
              unit="px"
              onChange={(width) => onUpdateBrush({ width })}
            />

            <NumericSliderRow
              label="Dureza da ponta"
              value={Math.round(brushSettings.hardness * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(pct) => onUpdateBrush({ hardness: pct / 100 })}
            />

            <NumericSliderRow
              label={isEraser ? 'Força da borracha' : 'Opacidade'}
              value={Math.round(brushSettings.opacity * 100)}
              min={5}
              max={100}
              step={1}
              unit="%"
              onChange={(pct) => onUpdateBrush({ opacity: pct / 100 })}
            />

            {!isEraser ? (
              <View style={styles.quickSwatchesRow}>
                {QUICK_COLOR_SWATCHES.map((hex) => {
                  const active =
                    brushSettings.color.toUpperCase() === hex.toUpperCase();
                  return (
                    <Pressable
                      key={hex}
                      accessibilityRole="button"
                      accessibilityLabel={`Cor rápida ${hex}`}
                      onPress={() => onUpdateBrush({ color: hex })}
                      style={[
                        styles.miniQuickSwatch,
                        { backgroundColor: hex },
                        active ? styles.miniQuickSwatchSelected : null,
                      ]}
                    />
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* =====================================================================
            FLYOUT 3: Mover a Barra para qualquer uma das 4 Extremidades (Item 3)
           ===================================================================== */}
        {openFlyout === 'dockEdge' ? (
          <View style={[styles.flyoutCard, styles.dockEdgeFlyoutWidth, flyoutPositionStyle]}>
            <Text style={styles.flyoutHeaderLabel}>Posição da barra</Text>
            {DOCK_EDGE_OPTIONS.map((opt) => {
              const selected = dockEdge === opt.edge;
              return (
                <Pressable
                  key={opt.edge}
                  accessibilityRole="button"
                  onPress={() => {
                    onChangeDockEdge(opt.edge);
                    setOpenFlyout(null);
                  }}
                  style={[
                    styles.edgeOptionRow,
                    selected ? styles.brushFlyoutRowActive : null,
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={18}
                    color={selected ? '#4F46E5' : '#475569'}
                  />
                  <Text
                    style={[
                      styles.edgeOptionText,
                      selected ? styles.brushFlyoutTitleActive : null,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* =====================================================================
            PÍLULA PRINCIPAL DO DOCK FLUTUANTE
           ===================================================================== */}
        <View
          style={[
            styles.dockPill,
            isHorizontal ? styles.dockPillHorizontal : styles.dockPillVertical,
          ]}
        >
          {/* Alça de posição nas 4 bordas (clique ou arraste até outra extremidade) */}
          <View
            accessibilityLabel="Mudar posição da barra (clique ou arraste para qualquer borda)"
            {...gripResponder}
            style={[
              styles.gripBtn,
              openFlyout === 'dockEdge' ? styles.slotBtnSoftActive : null,
              webGrabCursor,
            ]}
          >
            <Ionicons name="move-outline" size={17} color="#64748B" />
          </View>

          <View
            style={
              isHorizontal ? styles.separatorVertical : styles.separatorHorizontal
            }
          />

          {/* Ícones de ferramentas reordenáveis por arraste (estilo barra do Windows!) */}
          <View
            style={
              isHorizontal ? styles.itemsTrackRow : styles.itemsTrackColumn
            }
          >
            {liveOrder.map((id) => {
              const isBeingDragged = draggingItemId === id;
              const translateStyle = isBeingDragged
                ? isHorizontal
                  ? { transform: [{ translateX: dragAxisOffset }, { scale: 1.1 }] }
                  : { transform: [{ translateY: dragAxisOffset }, { scale: 1.1 }] }
                : undefined;

              return (
                <View
                  key={id}
                  {...makeSlotResponder(id)}
                  style={[
                    styles.slotWrapper,
                    isBeingDragged ? styles.slotWrapperDragging : null,
                    translateStyle,
                  ]}
                >
                  {renderSlotVisual(id)}
                </View>
              );
            })}
          </View>

          <View
            style={
              isHorizontal ? styles.separatorVertical : styles.separatorHorizontal
            }
          />

          {/* Desfazer / Refazer (também acionáveis por Ctrl+Z / Ctrl+Y) */}
          <View
            style={
              isHorizontal ? styles.historyGroupRow : styles.historyGroupColumn
            }
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Desfazer (Ctrl+Z)"
              disabled={!canUndo}
              onPress={onUndo}
              style={[
                styles.historyMiniBtn,
                !canUndo ? styles.historyMiniBtnDisabled : null,
              ]}
            >
              <Ionicons
                name="arrow-undo-outline"
                size={18}
                color={canUndo ? '#1E293B' : '#CBD5E1'}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refazer (Ctrl+Y)"
              disabled={!canRedo}
              onPress={onRedo}
              style={[
                styles.historyMiniBtn,
                !canRedo ? styles.historyMiniBtnDisabled : null,
              ]}
            >
              <Ionicons
                name="arrow-redo-outline"
                size={18}
                color={canRedo ? '#1E293B' : '#CBD5E1'}
              />
            </Pressable>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  dockOuterWrapper: {
    position: 'absolute',
    zIndex: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockAnchorBottom: {
    bottom: 14,
    left: 12,
    right: 12,
  },
  dockAnchorTop: {
    top: 14,
    left: 12,
    right: 12,
  },
  dockAnchorLeft: {
    left: 14,
    top: 12,
    bottom: 12,
  },
  dockAnchorRight: {
    right: 14,
    top: 12,
    bottom: 12,
  },
  dockPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 7,
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.13,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    alignItems: 'center',
  },
  dockPillHorizontal: {
    flexDirection: 'row',
    gap: 6,
  },
  dockPillVertical: {
    flexDirection: 'column',
    gap: 6,
  },
  gripBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  separatorVertical: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },
  separatorHorizontal: {
    width: 24,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  itemsTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SLOT_GAP,
  },
  itemsTrackColumn: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: SLOT_GAP,
  },
  slotWrapper: {
    width: SLOT_SIZE,
    height: SLOT_SIZE,
    zIndex: 1,
  },
  slotWrapperDragging: {
    zIndex: 30,
    shadowColor: '#4F46E5',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  slotBtn: {
    width: SLOT_SIZE,
    height: SLOT_SIZE,
    borderRadius: 15,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  slotBtnActiveIndigo: {
    backgroundColor: '#4F46E5',
    shadowColor: '#4F46E5',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  slotBtnActiveRose: {
    backgroundColor: '#E11D48',
    shadowColor: '#E11D48',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  slotBtnSoftActive: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#818CF8',
  },
  flyoutCornerTriangle: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 0,
    height: 0,
    borderStyle: 'solid',
    borderLeftWidth: 5,
    borderBottomWidth: 5,
    borderLeftColor: 'transparent',
  },
  flyoutCornerTriangleDark: {
    borderBottomColor: '#64748B',
  },
  flyoutCornerTriangleLight: {
    borderBottomColor: '#FFFFFF',
  },
  strokeDotPreview: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.2)',
  },
  microValueTag: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    fontSize: 9,
    fontWeight: '800',
    color: '#475569',
  },
  colorRingSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  layerCountBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerCountBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#4F46E5',
  },
  historyGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  historyGroupColumn: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
  },
  historyMiniBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyMiniBtnDisabled: {
    opacity: 0.4,
  },
  // ---------------------------------------------------------------------------
  // Flyouts Dinâmicos (abrem sempre em direção ao centro da tela)
  // ---------------------------------------------------------------------------
  flyoutCard: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
    gap: 6,
    zIndex: 100,
  },
  brushFlyoutWidth: {
    width: 256,
  },
  tuningFlyoutWidth: {
    width: 288,
    padding: 14,
    gap: 10,
  },
  dockEdgeFlyoutWidth: {
    width: 176,
  },
  flyoutFromBottom: {
    bottom: 68,
  },
  flyoutFromTop: {
    top: 68,
  },
  flyoutFromLeft: {
    left: 68,
  },
  flyoutFromRight: {
    right: 68,
  },
  flyoutTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flyoutHeaderLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 4,
    marginBottom: 2,
  },
  brushFlyoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 13,
    gap: 9,
  },
  brushFlyoutRowActive: {
    backgroundColor: '#EEF2FF',
  },
  brushFlyoutRowPressed: {
    backgroundColor: '#F1F5F9',
  },
  brushActiveIndicatorCol: {
    width: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brushActiveSquare: {
    width: 6,
    height: 6,
    borderRadius: 2,
    backgroundColor: '#4F46E5',
  },
  brushFlyoutIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brushFlyoutIconBoxActive: {
    backgroundColor: '#FFFFFF',
  },
  brushFlyoutTextCol: {
    flex: 1,
  },
  brushFlyoutTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  brushFlyoutTitleActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  brushFlyoutSubtitle: {
    fontSize: 11,
    color: '#64748B',
  },
  quickSwatchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  miniQuickSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  miniQuickSwatchSelected: {
    borderWidth: 2.5,
    borderColor: '#4F46E5',
    transform: [{ scale: 1.12 }],
  },
  edgeOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 11,
  },
  edgeOptionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
});
