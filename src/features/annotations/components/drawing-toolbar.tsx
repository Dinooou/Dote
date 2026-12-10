import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DRAWING_PALETTE,
  type EditorTool,
  HIGHLIGHTER_WIDTH_PRESETS,
  PEN_WIDTH_PRESETS,
} from '@/features/annotations/types';

export interface DrawingToolbarProps {
  activeTool: EditorTool;
  activeColor: string;
  activeWidth: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: EditorTool) => void;
  onSelectColor: (hex: string) => void;
  onSelectWidth: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function DrawingToolbar({
  activeTool,
  activeColor,
  activeWidth,
  canUndo,
  canRedo,
  onSelectTool,
  onSelectColor,
  onSelectWidth,
  onUndo,
  onRedo,
}: DrawingToolbarProps) {
  const widthPresets =
    activeTool === 'highlighter'
      ? HIGHLIGHTER_WIDTH_PRESETS
      : PEN_WIDTH_PRESETS;

  return (
    <View style={styles.container}>
      {/* Linha 1: Ferramentas + Desfazer / Refazer (todos os alvos >= 48 dp — RNF04) */}
      <View style={styles.topRow}>
        <View style={styles.toolsGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Caneta"
            accessibilityState={{ selected: activeTool === 'pen' }}
            onPress={() => onSelectTool('pen')}
            style={[
              styles.toolButton,
              activeTool === 'pen' ? styles.toolButtonActive : null,
            ]}
          >
            <Ionicons
              name="pencil"
              size={19}
              color={activeTool === 'pen' ? '#FFFFFF' : '#CBD5E1'}
            />
            <Text
              style={[
                styles.toolLabel,
                activeTool === 'pen' ? styles.toolLabelActive : null,
              ]}
            >
              Caneta
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Marca-texto"
            accessibilityState={{ selected: activeTool === 'highlighter' }}
            onPress={() => onSelectTool('highlighter')}
            style={[
              styles.toolButton,
              activeTool === 'highlighter' ? styles.toolButtonActive : null,
            ]}
          >
            <Ionicons
              name="color-wand"
              size={19}
              color={activeTool === 'highlighter' ? '#FFFFFF' : '#CBD5E1'}
            />
            <Text
              style={[
                styles.toolLabel,
                activeTool === 'highlighter' ? styles.toolLabelActive : null,
              ]}
            >
              Marca-texto
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Borracha"
            accessibilityState={{ selected: activeTool === 'eraser' }}
            onPress={() => onSelectTool('eraser')}
            style={[
              styles.toolButton,
              activeTool === 'eraser' ? styles.toolButtonEraserActive : null,
            ]}
          >
            <Ionicons
              name="backspace-outline"
              size={20}
              color={activeTool === 'eraser' ? '#FFFFFF' : '#CBD5E1'}
            />
            <Text
              style={[
                styles.toolLabel,
                activeTool === 'eraser' ? styles.toolLabelActive : null,
              ]}
            >
              Borracha
            </Text>
          </Pressable>
        </View>

        <View style={styles.historyGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Desfazer traço"
            disabled={!canUndo}
            onPress={onUndo}
            style={[
              styles.iconActionButton,
              !canUndo ? styles.iconButtonDisabled : null,
            ]}
          >
            <Ionicons
              name="arrow-undo"
              size={21}
              color={canUndo ? '#F8FAFC' : '#475569'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refazer traço"
            disabled={!canRedo}
            onPress={onRedo}
            style={[
              styles.iconActionButton,
              !canRedo ? styles.iconButtonDisabled : null,
            ]}
          >
            <Ionicons
              name="arrow-redo"
              size={21}
              color={canRedo ? '#F8FAFC' : '#475569'}
            />
          </Pressable>
        </View>
      </View>

      {/* Linha 2: Paleta de Cores e Espessuras (ou dica da Borracha) */}
      {activeTool === 'eraser' ? (
        <View style={styles.eraserHintRow}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color="#94A3B8"
          />
          <Text style={styles.eraserHintText}>
            Toque ou arraste sobre qualquer traço para apagá-lo inteiro (2 dedos
            fazem zoom/arraste).
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.styleControlsRow}
        >
          {/* Espessuras */}
          <View style={styles.widthsGroup}>
            {widthPresets.map((preset) => {
              const isSelected = activeWidth === preset.width;
              const dotSize =
                preset.label.startsWith('Fin')
                  ? 7
                  : preset.label.startsWith('Méd')
                    ? 12
                    : 17;

              return (
                <Pressable
                  key={preset.width}
                  accessibilityRole="button"
                  accessibilityLabel={`Espessura ${preset.label}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelectWidth(preset.width)}
                  style={[
                    styles.widthButton,
                    isSelected ? styles.widthButtonActive : null,
                  ]}
                >
                  <View
                    style={{
                      width: dotSize,
                      height: dotSize,
                      borderRadius: dotSize / 2,
                      backgroundColor: isSelected ? '#FFFFFF' : '#CBD5E1',
                    }}
                  />
                </Pressable>
              );
            })}
          </View>

          <View style={styles.divider} />

          {/* Paleta de cores */}
          <View style={styles.colorsGroup}>
            {DRAWING_PALETTE.map((swatch) => {
              const isSelected =
                activeColor.toLowerCase() === swatch.hex.toLowerCase();

              return (
                <Pressable
                  key={swatch.hex}
                  accessibilityRole="button"
                  accessibilityLabel={`Cor ${swatch.label}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => onSelectColor(swatch.hex)}
                  style={styles.colorTouchArea}
                >
                  <View
                    style={[
                      styles.colorCircle,
                      { backgroundColor: swatch.hex },
                      swatch.hex === '#0F172A'
                        ? styles.darkSwatchBorder
                        : null,
                      isSelected ? styles.colorCircleSelected : null,
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  toolsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  toolButton: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolButtonActive: {
    backgroundColor: '#1D4ED8',
  },
  toolButtonEraserActive: {
    backgroundColor: '#BE123C',
  },
  toolLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  toolLabelActive: {
    color: '#FFFFFF',
  },
  historyGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconActionButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonDisabled: {
    opacity: 0.45,
  },
  styleControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
  widthsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  widthButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  widthButtonActive: {
    borderColor: '#60A5FA',
    backgroundColor: '#1E3A8A',
  },
  divider: {
    width: 1,
    height: 30,
    backgroundColor: '#334155',
  },
  colorsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  colorTouchArea: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  darkSwatchBorder: {
    borderColor: '#64748B',
  },
  colorCircleSelected: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: '#F8FAFC',
  },
  eraserHintRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
  },
  eraserHintText: {
    flex: 1,
    fontSize: 13,
    color: '#CBD5E1',
  },
});
