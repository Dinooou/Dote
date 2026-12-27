import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  clampUnit,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
} from '@/features/annotations/color-utils';
import {
  QUICK_COLOR_SWATCHES,
  type ToolbarDockEdge,
} from '@/features/annotations/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface ColorMatrixPickerModalProps {
  visible: boolean;
  title?: string;
  initialColor: string;
  allowTransparent?: boolean;
  dockEdge?: ToolbarDockEdge;
  onClose: () => void;
  onSelectColor: (color: string) => void;
}

const MATRIX_COLS = 18;
const MATRIX_ROWS = 13;
const HUE_STOPS = 36;

/**
 * Seletor de cores estilo Sketchbook:
 * 1. Matriz 2D (Saturação no eixo X e Brilho no eixo Y);
 * 2. Escala deslizante de Matiz (Hue 0°..360°);
 * 3. Código #HEX editável + amostras rápidas (e opção Transparente para fundo de textos).
 */
export function ColorMatrixPickerModal({
  visible,
  title = 'Escolher cor',
  initialColor,
  allowTransparent = false,
  dockEdge = 'bottom',
  onClose,
  onSelectColor,
}: ColorMatrixPickerModalProps) {
  const { colors } = usePreferences();
  const isInitialTransparent = initialColor === 'transparent';
  const parsedInitial = useMemo(
    () => hexToHsv(isInitialTransparent ? '#1D4ED8' : initialColor),
    [initialColor, isInitialTransparent],
  );

  const [hue, setHue] = useState<number>(parsedInitial.h);
  const [sat, setSat] = useState<number>(parsedInitial.s);
  const [val, setVal] = useState<number>(parsedInitial.v);
  const [isTransparent, setIsTransparent] =
    useState<boolean>(isInitialTransparent);
  const [hexDraft, setHexDraft] = useState<string>(
    isInitialTransparent
      ? 'TRANSPARENTE'
      : hsvToHex(parsedInitial.h, parsedInitial.s, parsedInitial.v),
  );

  const matrixSizeRef = useRef<{ width: number; height: number }>({
    width: 1,
    height: 1,
  });
  const [matrixLayout, setMatrixLayout] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  const hueWidthRef = useRef<number>(1);
  const [hueTrackWidth, setHueTrackWidth] = useState<number>(0);

  useEffect(() => {
    if (visible) {
      const transp = initialColor === 'transparent';
      const hsv = hexToHsv(transp ? '#1D4ED8' : initialColor);
      setHue(hsv.h);
      setSat(hsv.s);
      setVal(hsv.v);
      setIsTransparent(transp);
      setHexDraft(transp ? 'TRANSPARENTE' : hsvToHex(hsv.h, hsv.s, hsv.v));
    }
  }, [initialColor, visible]);

  const currentHex = useMemo(() => hsvToHex(hue, sat, val), [hue, sat, val]);

  const matrixRows = useMemo(() => {
    const rows: string[][] = [];
    for (let r = 0; r < MATRIX_ROWS; r += 1) {
      const v = 1 - r / (MATRIX_ROWS - 1);
      const cols: string[] = [];
      for (let c = 0; c < MATRIX_COLS; c += 1) {
        const s = c / (MATRIX_COLS - 1);
        cols.push(hsvToHex(hue, s, v));
      }
      rows.push(cols);
    }
    return rows;
  }, [hue]);

  const hueColors = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < HUE_STOPS; i += 1) {
      arr.push(hsvToHex((i / HUE_STOPS) * 360, 1, 1));
    }
    return arr;
  }, []);

  const handleMatrixTouch = (evt: GestureResponderEvent) => {
    const { width, height } = matrixSizeRef.current;
    if (width <= 0 || height <= 0) {
      return;
    }
    const nextSat = clampUnit(evt.nativeEvent.locationX / width);
    const nextVal = clampUnit(1 - evt.nativeEvent.locationY / height);
    setIsTransparent(false);
    setSat(nextSat);
    setVal(nextVal);
    setHexDraft(hsvToHex(hue, nextSat, nextVal));
  };

  const handleHueTouch = (evt: GestureResponderEvent) => {
    const width = hueWidthRef.current;
    if (width <= 0) {
      return;
    }
    const ratio = clampUnit(evt.nativeEvent.locationX / width);
    const nextHue = Math.min(359.9, ratio * 360);
    setIsTransparent(false);
    setHue(nextHue);
    setHexDraft(hsvToHex(nextHue, sat, val));
  };

  const handleApplyHexText = () => {
    const normalized = normalizeHexColor(hexDraft);
    if (!normalized) {
      setHexDraft(isTransparent ? 'TRANSPARENTE' : currentHex);
      return;
    }
    const nextHsv = hexToHsv(normalized);
    setIsTransparent(false);
    setHue(nextHsv.h);
    setSat(nextHsv.s);
    setVal(nextHsv.v);
    setHexDraft(normalized);
  };

  const applySwatch = (hex: string) => {
    const nextHsv = hexToHsv(hex);
    setIsTransparent(false);
    setHue(nextHsv.h);
    setSat(nextHsv.s);
    setVal(nextHsv.v);
    setHexDraft(hex.toUpperCase());
  };

  const cursorLeft = Math.max(
    0,
    Math.min(matrixLayout.width - 22, sat * matrixLayout.width - 11),
  );
  const cursorTop = Math.max(
    0,
    Math.min(matrixLayout.height - 22, (1 - val) * matrixLayout.height - 11),
  );
  const hueThumbLeft = Math.max(
    0,
    Math.min(hueTrackWidth - 22, (hue / 360) * hueTrackWidth - 11),
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          dockEdge === 'left'
            ? styles.anchorLeft
            : dockEdge === 'right'
              ? styles.anchorRight
              : dockEdge === 'top'
                ? styles.anchorTop
                : styles.anchorBottom,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bgSurface,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {title}
          </Text>

          {/* Matriz 2D: Saturação (X) x Brilho (Y) */}
          <View
            accessibilityLabel="Matriz bidimensional de saturação e brilho"
            onLayout={(e: LayoutChangeEvent) => {
              const { width, height } = e.nativeEvent.layout;
              matrixSizeRef.current = { width, height };
              setMatrixLayout({ width, height });
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={handleMatrixTouch}
            onResponderMove={handleMatrixTouch}
            style={[styles.matrixBox, { borderColor: colors.borderStrong }]}
          >
            {matrixRows.map((cols, rIdx) => (
              <View key={rIdx} pointerEvents="none" style={styles.matrixRow}>
                {cols.map((cellColor, cIdx) => (
                  <View
                    key={cIdx}
                    style={[
                      styles.matrixCell,
                      { backgroundColor: cellColor },
                    ]}
                  />
                ))}
              </View>
            ))}

            {matrixLayout.width > 0 && !isTransparent ? (
              <View
                pointerEvents="none"
                style={[
                  styles.matrixCursor,
                  {
                    left: cursorLeft,
                    top: cursorTop,
                    backgroundColor: currentHex,
                  },
                ]}
              />
            ) : null}
          </View>

          {/* Escala de Matiz (Hue 0°..360°) */}
          <View style={styles.hueSection}>
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              Escala de matiz
            </Text>
            <View
              accessibilityLabel="Escala deslizante de matiz"
              onLayout={(e: LayoutChangeEvent) => {
                const w = e.nativeEvent.layout.width;
                hueWidthRef.current = w;
                setHueTrackWidth(w);
              }}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={handleHueTouch}
              onResponderMove={handleHueTouch}
              style={styles.hueHitArea}
            >
              <View
                pointerEvents="none"
                style={[styles.hueBar, { borderColor: colors.borderStrong }]}
              >
                {hueColors.map((c, idx) => (
                  <View
                    key={idx}
                    style={[styles.hueSegment, { backgroundColor: c }]}
                  />
                ))}
              </View>
              {hueTrackWidth > 0 ? (
                <View
                  pointerEvents="none"
                  style={[styles.hueThumb, { left: hueThumbLeft }]}
                />
              ) : null}
            </View>
          </View>

          {/* Prévia + Código #HEX + Opção Sem Fundo */}
          <View style={styles.previewAndHexRow}>
            <View
              style={[
                styles.previewBox,
                { borderColor: colors.borderStrong },
                isTransparent
                  ? [
                      styles.transparentPreview,
                      { backgroundColor: colors.bgInput },
                    ]
                  : { backgroundColor: currentHex },
              ]}
            >
              {isTransparent ? (
                <Text
                  style={[styles.transparentTag, { color: colors.textMuted }]}
                >
                  Sem fundo
                </Text>
              ) : null}
            </View>

            <TextInput
              accessibilityLabel="Código hexadecimal da cor"
              value={hexDraft}
              onChangeText={setHexDraft}
              onBlur={handleApplyHexText}
              onSubmitEditing={handleApplyHexText}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              style={[
                styles.hexInput,
                {
                  backgroundColor: colors.bgInput,
                  borderColor: colors.borderStrong,
                  color: colors.textPrimary,
                },
              ]}
            />

            {allowTransparent ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIsTransparent(true);
                  setHexDraft('TRANSPARENTE');
                }}
                style={[
                  styles.transparentBtn,
                  {
                    backgroundColor: isTransparent
                      ? colors.accentSoft
                      : colors.bgInput,
                    borderColor: isTransparent
                      ? colors.accentBorder
                      : colors.borderStrong,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.transparentBtnText,
                    {
                      color: isTransparent
                        ? colors.accentText
                        : colors.textSecondary,
                    },
                  ]}
                >
                  Sem fundo
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Amostras rápidas */}
          <View style={styles.swatchesRow}>
            {QUICK_COLOR_SWATCHES.map((hex) => (
              <Pressable
                key={hex}
                accessibilityRole="button"
                accessibilityLabel={`Amostra ${hex}`}
                onPress={() => applySwatch(hex)}
                style={[
                  styles.quickSwatch,
                  {
                    backgroundColor: hex,
                    borderColor: colors.borderStrong,
                  },
                  !isTransparent &&
                  currentHex.toUpperCase() === hex.toUpperCase()
                    ? [
                        styles.quickSwatchActive,
                        { borderColor: colors.accent },
                      ]
                    : null,
                ]}
              />
            ))}
          </View>

          <View style={styles.actionsRow}>
            <View style={styles.actionCol}>
              <PrimaryButton
                title="Cancelar"
                variant="secondary"
                onPress={onClose}
              />
            </View>
            <View style={styles.actionCol}>
              <PrimaryButton
                title="Aplicar cor"
                onPress={() => {
                  onSelectColor(isTransparent ? 'transparent' : currentHex);
                  onClose();
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.14)',
    padding: 16,
  },
  anchorBottom: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 80,
  },
  anchorTop: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 80,
  },
  anchorLeft: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingLeft: 80,
  },
  anchorRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 80,
  },
  sheet: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 22,
    padding: 16,
    gap: 11,
    borderWidth: 1,
    shadowColor: '#020617',
    shadowOpacity: 0.24,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  matrixBox: {
    width: '100%',
    height: 152,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  matrixRow: {
    flex: 1,
    flexDirection: 'row',
  },
  matrixCell: {
    flex: 1,
  },
  matrixCursor: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  hueSection: {
    gap: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  hueHitArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  hueBar: {
    height: 16,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    borderWidth: 1,
  },
  hueSegment: {
    flex: 1,
  },
  hueThumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: '#0F172A',
    top: 7,
  },
  previewAndHexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewBox: {
    width: 46,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transparentPreview: {
    borderStyle: 'dashed',
  },
  transparentTag: {
    fontSize: 9,
    fontWeight: '700',
    textAlign: 'center',
  },
  hexInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700',
  },
  transparentBtn: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transparentBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  swatchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  quickSwatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
  },
  quickSwatchActive: {
    borderWidth: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  actionCol: {
    flex: 1,
  },
});
