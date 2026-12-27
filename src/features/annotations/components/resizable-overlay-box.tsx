import React, { useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreferences } from '@/features/settings/preferences-context';
import { HoldToDeleteButton } from '@/shared/ui/hold-to-delete-button';

export type ResizeHandleDirection =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

export interface OverlayBoxGeometryPatch {
  x: number;
  y: number;
  width: number;
  height?: number;
  fontSize?: number;
}

export interface ResizableOverlayBoxProps {
  imageX: number;
  imageY: number;
  imageWidthPx: number;
  imageHeightPx?: number;
  baseFontSize?: number;
  minWidthPx?: number;
  minHeightPx?: number;
  /** Quando true (ex.: Textos), arrastar os 4 cantos também escala a fonte proporcionalmente como no Canva */
  scaleFontOnCorners?: boolean;
  /** Desativa alças verticais quando um Post-it está recolhido */
  disableVerticalResize?: boolean;
  totalScale: number;
  screenX: number;
  screenY: number;
  opacity: number;
  zIndex: number;
  isSelected: boolean;
  isEditingInline: boolean;
  onSelect: () => void;
  onStartInlineEdit: () => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onCommitGeometry: (patch: OverlayBoxGeometryPatch) => void;
  children: (livePreview: {
    scaledWidth: number;
    scaledMinHeight: number | undefined;
    scaledFontSize: number | undefined;
  }) => React.ReactNode;
}

interface LiveBoxTransform {
  dxImage: number;
  dyImage: number;
  widthImage: number;
  heightImage: number | undefined;
  fontSizeImage: number | undefined;
}

function getCursorForHandle(dir: ResizeHandleDirection): string {
  switch (dir) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    case 'n':
    case 's':
      return 'ns-resize';
  }
}

/**
 * Caixa interativa estilo PowerPoint / Canva:
 * - Clique simples seleciona a caixa (exibindo moldura violeta `#7C3AED`, 8 alças de redimensionamento
 *   nas bordas/cantos e pílula rápida flutuante acima da caixa, sem tampar a foto);
 * - Segundo clique (ou botão de lápis) ativa edição de texto inline direto na página;
 * - Arrastar o corpo move `(x, y)`;
 * - Arrastar qualquer uma das 8 alças (`nw, n, ne, e, se, s, sw, w`) redimensiona largura/altura em tempo real!
 */
export function ResizableOverlayBox({
  imageX,
  imageY,
  imageWidthPx,
  imageHeightPx,
  baseFontSize,
  minWidthPx = 90,
  minHeightPx = 44,
  scaleFontOnCorners = false,
  disableVerticalResize = false,
  totalScale,
  screenX,
  screenY,
  opacity,
  zIndex,
  isSelected,
  isEditingInline,
  onSelect,
  onStartInlineEdit,
  onBringForward,
  onSendBackward,
  onDuplicate,
  onDelete,
  onCommitGeometry,
  children,
}: ResizableOverlayBoxProps) {
  const { colors } = usePreferences();
  const safeScale = Math.max(0.05, totalScale);

  const measuredScreenHeightRef = useRef<number>(
    (imageHeightPx ?? minHeightPx) * safeScale,
  );

  const moveDragRef = useRef<{
    startPageX: number;
    startPageY: number;
    moved: boolean;
  } | null>(null);

  const resizeDragRef = useRef<{
    dir: ResizeHandleDirection;
    startPageX: number;
    startPageY: number;
    startWidthImg: number;
    startHeightImg: number;
    startFontImg: number | undefined;
  } | null>(null);

  const [liveTransform, setLiveTransform] = useState<LiveBoxTransform | null>(
    null,
  );

  const handleBoxLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0) {
      measuredScreenHeightRef.current = h;
    }
  };

  // ---------------------------------------------------------------------------
  // Arraste do corpo (Mover caixa ou Selecionar / Editar no clique)
  // ---------------------------------------------------------------------------
  const handleBodyGrant = (e: GestureResponderEvent) => {
    if (isEditingInline || resizeDragRef.current) {
      return;
    }
    moveDragRef.current = {
      startPageX: e.nativeEvent.pageX,
      startPageY: e.nativeEvent.pageY,
      moved: false,
    };
  };

  const handleBodyMove = (e: GestureResponderEvent) => {
    const start = moveDragRef.current;
    if (!start || resizeDragRef.current) {
      return;
    }
    const dxScreen = e.nativeEvent.pageX - start.startPageX;
    const dyScreen = e.nativeEvent.pageY - start.startPageY;
    if (Math.abs(dxScreen) > 4 || Math.abs(dyScreen) > 4) {
      start.moved = true;
    }
    if (start.moved) {
      setLiveTransform({
        dxImage: dxScreen / safeScale,
        dyImage: dyScreen / safeScale,
        widthImage: imageWidthPx,
        heightImage: imageHeightPx,
        fontSizeImage: baseFontSize,
      });
    }
  };

  const handleBodyRelease = (e: GestureResponderEvent) => {
    const start = moveDragRef.current;
    moveDragRef.current = null;
    if (!start) {
      return;
    }

    const dxScreen = e.nativeEvent.pageX - start.startPageX;
    const dyScreen = e.nativeEvent.pageY - start.startPageY;
    setLiveTransform(null);

    if (!start.moved) {
      if (!isSelected) {
        onSelect();
      } else {
        onStartInlineEdit();
      }
      return;
    }

    onCommitGeometry({
      x: Math.max(0, Math.round((imageX + dxScreen / safeScale) * 100) / 100),
      y: Math.max(0, Math.round((imageY + dyScreen / safeScale) * 100) / 100),
      width: imageWidthPx,
      height: imageHeightPx,
      fontSize: baseFontSize,
    });
  };

  // ---------------------------------------------------------------------------
  // Redimensionamento pelas 8 alças de borda e canto (PowerPoint / Canva)
  // ---------------------------------------------------------------------------
  const computeResizedBox = (
    dir: ResizeHandleDirection,
    dxScreen: number,
    dyScreen: number,
    startWidthImg: number,
    startHeightImg: number,
    startFontImg: number | undefined,
  ): LiveBoxTransform => {
    const dxImg = dxScreen / safeScale;
    const dyImg = dyScreen / safeScale;

    let nextWidth = startWidthImg;
    let nextHeight: number | undefined = imageHeightPx;
    let dxImage = 0;
    let dyImage = 0;

    const affectsEast = dir === 'e' || dir === 'ne' || dir === 'se';
    const affectsWest = dir === 'w' || dir === 'nw' || dir === 'sw';
    const affectsSouth =
      !disableVerticalResize && (dir === 's' || dir === 'se' || dir === 'sw');
    const affectsNorth =
      !disableVerticalResize && (dir === 'n' || dir === 'ne' || dir === 'nw');

    if (affectsEast) {
      nextWidth = Math.max(minWidthPx, startWidthImg + dxImg);
    } else if (affectsWest) {
      nextWidth = Math.max(minWidthPx, startWidthImg - dxImg);
      dxImage = startWidthImg - nextWidth;
    }

    if (affectsSouth) {
      nextHeight = Math.max(minHeightPx, startHeightImg + dyImg);
    } else if (affectsNorth) {
      nextHeight = Math.max(minHeightPx, startHeightImg - dyImg);
      dyImage = startHeightImg - nextHeight;
    }

    let nextFont = startFontImg;
    const isCorner =
      dir === 'nw' || dir === 'ne' || dir === 'sw' || dir === 'se';
    if (scaleFontOnCorners && isCorner && startFontImg && startWidthImg > 0) {
      const ratio = nextWidth / startWidthImg;
      nextFont = Math.min(
        260,
        Math.max(10, Math.round(startFontImg * ratio * 10) / 10),
      );
    }

    return {
      dxImage,
      dyImage,
      widthImage: Math.round(nextWidth * 100) / 100,
      heightImage:
        nextHeight !== undefined
          ? Math.round(nextHeight * 100) / 100
          : undefined,
      fontSizeImage: nextFont,
    };
  };

  const makeHandleResponder = (dir: ResizeHandleDirection) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      e.stopPropagation?.();
      moveDragRef.current = null;
      const startHeightImg =
        imageHeightPx ??
        Math.max(minHeightPx, measuredScreenHeightRef.current / safeScale);
      resizeDragRef.current = {
        dir,
        startPageX: e.nativeEvent.pageX,
        startPageY: e.nativeEvent.pageY,
        startWidthImg: imageWidthPx,
        startHeightImg,
        startFontImg: baseFontSize,
      };
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const active = resizeDragRef.current;
      if (!active) {
        return;
      }
      const dxScreen = e.nativeEvent.pageX - active.startPageX;
      const dyScreen = e.nativeEvent.pageY - active.startPageY;
      setLiveTransform(
        computeResizedBox(
          active.dir,
          dxScreen,
          dyScreen,
          active.startWidthImg,
          active.startHeightImg,
          active.startFontImg,
        ),
      );
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const active = resizeDragRef.current;
      resizeDragRef.current = null;
      if (!active) {
        setLiveTransform(null);
        return;
      }
      const dxScreen = e.nativeEvent.pageX - active.startPageX;
      const dyScreen = e.nativeEvent.pageY - active.startPageY;
      const finalBox = computeResizedBox(
        active.dir,
        dxScreen,
        dyScreen,
        active.startWidthImg,
        active.startHeightImg,
        active.startFontImg,
      );
      setLiveTransform(null);

      onCommitGeometry({
        x: Math.max(0, Math.round((imageX + finalBox.dxImage) * 100) / 100),
        y: Math.max(0, Math.round((imageY + finalBox.dyImage) * 100) / 100),
        width: finalBox.widthImage,
        height: finalBox.heightImage,
        fontSize: finalBox.fontSizeImage,
      });
    },
    onResponderTerminate: () => {
      resizeDragRef.current = null;
      setLiveTransform(null);
    },
  });

  const effectiveLeft =
    screenX + (liveTransform ? liveTransform.dxImage * safeScale : 0);
  const effectiveTop =
    screenY + (liveTransform ? liveTransform.dyImage * safeScale : 0);
  const effectiveWidthImg = liveTransform
    ? liveTransform.widthImage
    : imageWidthPx;
  const effectiveHeightImg = liveTransform
    ? liveTransform.heightImage
    : imageHeightPx;
  const effectiveFontImg = liveTransform
    ? liveTransform.fontSizeImage
    : baseFontSize;

  const scaledWidth = Math.max(64, effectiveWidthImg * safeScale);
  const scaledMinHeight =
    effectiveHeightImg !== undefined
      ? Math.max(28, effectiveHeightImg * safeScale)
      : undefined;
  const scaledFontSize =
    effectiveFontImg !== undefined
      ? Math.max(9, effectiveFontImg * safeScale)
      : undefined;

  // Se a caixa estiver muito perto do topo da tela, mostra a pílula rápida abaixo dela
  const showQuickPillBelow = effectiveTop < 56;

  const webMoveCursor =
    Platform.OS === 'web' && !isEditingInline
      ? ({ cursor: 'move' } as Record<string, unknown>)
      : {};

  const renderResizeHandle = (
    dir: ResizeHandleDirection,
    positionStyle: object,
    isPillHorizontal?: boolean,
    isPillVertical?: boolean,
  ) => {
    const webCursor =
      Platform.OS === 'web'
        ? ({ cursor: getCursorForHandle(dir) } as Record<string, unknown>)
        : {};
    return (
      <View
        key={dir}
        {...makeHandleResponder(dir)}
        style={[styles.handleHitArea, positionStyle, webCursor]}
      >
        <View
          style={[
            styles.handleVisualBase,
            isPillHorizontal
              ? styles.handlePillHorizontal
              : isPillVertical
                ? styles.handlePillVertical
                : styles.handleCornerCircle,
          ]}
        />
      </View>
    );
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          left: effectiveLeft,
          top: effectiveTop,
          zIndex: isSelected ? 99999 : 100 + zIndex,
        },
      ]}
    >
      {/* Pílula flutuante compacta de ações rápidas (estilo Canva acima da caixa selecionada) */}
      {isSelected ? (
        <View
          style={[
            styles.quickActionPill,
            {
              backgroundColor: colors.bgSurface,
              borderColor: colors.border,
            },
            showQuickPillBelow
              ? styles.quickActionPillBelow
              : styles.quickActionPillAbove,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isEditingInline ? 'Concluir digitação' : 'Editar texto na caixa'
            }
            onPress={onStartInlineEdit}
            style={[
              styles.quickIconBtn,
              isEditingInline ? styles.quickIconBtnActive : null,
            ]}
          >
            <Ionicons
              name={isEditingInline ? 'checkmark' : 'create-outline'}
              size={15}
              color={isEditingInline ? '#FFFFFF' : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Trazer para frente"
            onPress={onBringForward}
            style={styles.quickIconBtn}
          >
            <Ionicons
              name="arrow-up-outline"
              size={15}
              color={colors.textSecondary}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Enviar para trás"
            onPress={onSendBackward}
            style={styles.quickIconBtn}
          >
            <Ionicons
              name="arrow-down-outline"
              size={15}
              color={colors.textSecondary}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Duplicar item"
            onPress={onDuplicate}
            style={styles.quickIconBtn}
          >
            <Ionicons
              name="copy-outline"
              size={15}
              color={colors.textSecondary}
            />
          </Pressable>

          <HoldToDeleteButton
            variant="icon"
            iconSize={15}
            accessibilityLabel="Segure por 2 segundos para excluir item"
            onConfirmDelete={onDelete}
            style={styles.quickIconBtn}
          />
        </View>
      ) : null}

      {/* Corpo da caixa + Moldura Violeta de Seleção */}
      <View
        onLayout={handleBoxLayout}
        onStartShouldSetResponder={() => !isEditingInline}
        onMoveShouldSetResponder={() => !isEditingInline}
        onResponderGrant={handleBodyGrant}
        onResponderMove={handleBodyMove}
        onResponderRelease={handleBodyRelease}
        onResponderTerminate={() => {
          moveDragRef.current = null;
          setLiveTransform(null);
        }}
        style={[
          styles.boxFrame,
          isSelected ? styles.boxFrameSelected : styles.boxFrameIdle,
          { opacity },
          webMoveCursor,
        ]}
      >
        {children({
          scaledWidth,
          scaledMinHeight,
          scaledFontSize,
        })}
      </View>

      {/* 8 Alças de Redimensionamento pelas Bordas e Cantos (PowerPoint / Canva) */}
      {isSelected ? (
        <>
          {renderResizeHandle('nw', styles.posNW)}
          {renderResizeHandle('ne', styles.posNE)}
          {renderResizeHandle('sw', styles.posSW)}
          {renderResizeHandle('se', styles.posSE)}
          {renderResizeHandle('w', styles.posW, false, true)}
          {renderResizeHandle('e', styles.posE, false, true)}
          {!disableVerticalResize
            ? renderResizeHandle('n', styles.posN, true, false)
            : null}
          {!disableVerticalResize
            ? renderResizeHandle('s', styles.posS, true, false)
            : null}
        </>
      ) : null}
    </View>
  );
}

const HANDLE_HIT = 26;
const HALF_HIT = HANDLE_HIT / 2;

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
  },
  boxFrame: {
    borderRadius: 6,
  },
  boxFrameIdle: {
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  boxFrameSelected: {
    borderWidth: 2,
    borderColor: '#7C3AED',
  },
  quickActionPill: {
    position: 'absolute',
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
    zIndex: 20,
  },
  quickActionPillAbove: {
    bottom: '100%',
    marginBottom: 10,
  },
  quickActionPillBelow: {
    top: '100%',
    marginTop: 10,
  },
  quickIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconBtnActive: {
    backgroundColor: '#7C3AED',
  },
  handleHitArea: {
    position: 'absolute',
    width: HANDLE_HIT,
    height: HANDLE_HIT,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
  },
  handleVisualBase: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#7C3AED',
    shadowColor: '#0F172A',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
  },
  handleCornerCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  handlePillVertical: {
    width: 7,
    height: 18,
    borderRadius: 4,
  },
  handlePillHorizontal: {
    width: 18,
    height: 7,
    borderRadius: 4,
  },
  posNW: {
    left: -HALF_HIT,
    top: -HALF_HIT,
  },
  posNE: {
    right: -HALF_HIT,
    top: -HALF_HIT,
  },
  posSW: {
    left: -HALF_HIT,
    bottom: -HALF_HIT,
  },
  posSE: {
    right: -HALF_HIT,
    bottom: -HALF_HIT,
  },
  posW: {
    left: -HALF_HIT,
    top: '50%',
    marginTop: -HALF_HIT,
  },
  posE: {
    right: -HALF_HIT,
    top: '50%',
    marginTop: -HALF_HIT,
  },
  posN: {
    top: -HALF_HIT,
    left: '50%',
    marginLeft: -HALF_HIT,
  },
  posS: {
    bottom: -HALF_HIT,
    left: '50%',
    marginLeft: -HALF_HIT,
  },
});
