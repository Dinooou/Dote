import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  AnnotationFontFamily,
  AnnotationPostItItem,
  AnnotationTextItem,
  TextHeadingPreset,
} from '@/core/supabase/database.types';
import {
  FONT_FAMILY_OPTIONS,
  POST_IT_PAPER_COLORS,
  TEXT_PRESET_CONFIG,
  type ToolbarDockEdge,
} from '@/features/annotations/types';
import { HoldToDeleteButton } from '@/shared/ui/hold-to-delete-button';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';

export interface OverlayInspectorBarProps {
  dockEdge: ToolbarDockEdge;
  selectedText: AnnotationTextItem | null;
  selectedPostIt: AnnotationPostItItem | null;
  onUpdateText: (patch: Partial<Omit<AnnotationTextItem, 'id'>>) => void;
  onUpdatePostIt: (patch: Partial<Omit<AnnotationPostItItem, 'id'>>) => void;
  onOpenColorPicker: (params: {
    title: string;
    initialColor: string;
    allowTransparent?: boolean;
    onPick: (color: string) => void;
  }) => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onDelete: () => void;
  onCloseSelection: () => void;
}

const PRESET_SHORT_LABELS: { id: TextHeadingPreset; short: string }[] = [
  { id: 'title1', short: 'T1' },
  { id: 'title2', short: 'T2' },
  { id: 'title3', short: 'T3' },
  { id: 'body', short: 'Texto' },
];

/**
 * Barra flutuante isolada inspirada no Canva:
 * Posiciona-se discretamente na borda superior da área de estudo (ou na borda inferior
 * caso a barra principal de pincéis esteja no topo), deixando o centro da imagem 100% livre!
 */
export function OverlayInspectorBar({
  dockEdge,
  selectedText,
  selectedPostIt,
  onUpdateText,
  onUpdatePostIt,
  onOpenColorPicker,
  onBringForward,
  onSendBackward,
  onDelete,
  onCloseSelection,
}: OverlayInspectorBarProps) {
  const [openSubMenu, setOpenSubMenu] = useState<'font' | 'opacity' | null>(
    null,
  );

  if (!selectedText && !selectedPostIt) {
    return null;
  }

  // Se o dock de ferramentas estiver no topo, ancoramos o inspetor na base para não colidirem
  const placeAtBottom = dockEdge === 'top';

  const currentFontSize = selectedText
    ? selectedText.fontSize
    : (selectedPostIt?.fontSize ?? 18);

  const changeFontSize = (nextRaw: number) => {
    const clamped = Math.min(240, Math.max(10, Math.round(nextRaw)));
    if (selectedText) {
      onUpdateText({ fontSize: clamped });
    } else if (selectedPostIt) {
      onUpdatePostIt({ fontSize: clamped });
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.anchorContainer,
        placeAtBottom ? styles.anchorBottom : styles.anchorTop,
      ]}
    >
      {/* Sub-popover compacto de Fonte ou Opacidade do Post-it (ancorado junto à pílula) */}
      {openSubMenu === 'font' && selectedText ? (
        <View
          style={[
            styles.subPopoverCard,
            placeAtBottom ? styles.subPopoverAbove : styles.subPopoverBelow,
          ]}
        >
          {FONT_FAMILY_OPTIONS.map((font) => {
            const active = selectedText.fontFamily === font.id;
            return (
              <Pressable
                key={font.id}
                accessibilityRole="button"
                onPress={() => {
                  onUpdateText({ fontFamily: font.id as AnnotationFontFamily });
                  setOpenSubMenu(null);
                }}
                style={[
                  styles.fontChoiceBtn,
                  active ? styles.fontChoiceBtnActive : null,
                ]}
              >
                <Text
                  style={[
                    styles.fontChoiceText,
                    { fontFamily: font.platformFont },
                    active ? styles.fontChoiceTextActive : null,
                  ]}
                >
                  {font.label}
                </Text>
                {active ? (
                  <Ionicons name="checkmark" size={15} color="#4F46E5" />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {openSubMenu === 'opacity' && selectedPostIt ? (
        <View
          style={[
            styles.subPopoverCard,
            styles.opacityPopoverWidth,
            placeAtBottom ? styles.subPopoverAbove : styles.subPopoverBelow,
          ]}
        >
          <NumericSliderRow
            label="Opacidade do Post-it"
            value={Math.round((selectedPostIt.opacity ?? 0.96) * 100)}
            min={10}
            max={100}
            step={1}
            unit="%"
            onChange={(pct) => {
              onUpdatePostIt({
                opacity: Math.min(1, Math.max(0.1, pct / 100)),
              });
            }}
          />
        </View>
      ) : null}

      {/* Pílula Principal Isolada (Estilo Canva) */}
      <View style={styles.pillShell}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillScrollContent}
        >
          {selectedText ? (
            <>
              {/* Seletor de Fonte */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Escolher fonte"
                onPress={() =>
                  setOpenSubMenu((prev) => (prev === 'font' ? null : 'font'))
                }
                style={[
                  styles.dropdownPill,
                  openSubMenu === 'font' ? styles.dropdownPillActive : null,
                ]}
              >
                <Text style={styles.dropdownPillText}>
                  {FONT_FAMILY_OPTIONS.find(
                    (f) => f.id === selectedText.fontFamily,
                  )?.label ?? 'Padrão'}
                </Text>
                <Ionicons name="chevron-down" size={14} color="#475569" />
              </Pressable>

              {/* Stepper de Tamanho da Fonte [- 54 +] com entrada numérica */}
              <View style={styles.sizeStepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir fonte"
                  onPress={() => changeFontSize(currentFontSize - 2)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="remove" size={15} color="#334155" />
                </Pressable>
                <TextInput
                  value={String(Math.round(currentFontSize))}
                  onChangeText={(txt) => {
                    const parsed = Number(txt.replace(/[^0-9]/g, ''));
                    if (Number.isFinite(parsed) && parsed >= 8) {
                      changeFontSize(parsed);
                    }
                  }}
                  keyboardType="numeric"
                  maxLength={3}
                  selectTextOnFocus
                  style={styles.stepperInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar fonte"
                  onPress={() => changeFontSize(currentFontSize + 2)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="add" size={15} color="#334155" />
                </Pressable>
              </View>

              <View style={styles.divider} />

              {/* Cor da Letra (A com barra colorida) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cor do texto"
                onPress={() =>
                  onOpenColorPicker({
                    title: 'Cor do texto',
                    initialColor: selectedText.textColor,
                    onPick: (color) => onUpdateText({ textColor: color }),
                  })
                }
                style={styles.iconChip}
              >
                <Text style={styles.letterAIcon}>A</Text>
                <View
                  style={[
                    styles.colorUnderline,
                    { backgroundColor: selectedText.textColor },
                  ]}
                />
              </Pressable>

              {/* Cor de Fundo da Caixa */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cor de fundo do texto"
                onPress={() =>
                  onOpenColorPicker({
                    title: 'Fundo da caixa de texto',
                    initialColor: selectedText.backgroundColor,
                    allowTransparent: true,
                    onPick: (color) => onUpdateText({ backgroundColor: color }),
                  })
                }
                style={styles.colorFillChip}
              >
                <View
                  style={[
                    styles.fillSwatchDot,
                    selectedText.backgroundColor === 'transparent'
                      ? styles.fillSwatchTransparent
                      : { backgroundColor: selectedText.backgroundColor },
                  ]}
                />
                <Text style={styles.chipLabelText}>Fundo</Text>
              </Pressable>

              <View style={styles.divider} />

              {/* Presets T1 / T2 / T3 / Texto */}
              <View style={styles.presetGroup}>
                {PRESET_SHORT_LABELS.map((p) => {
                  const active = selectedText.preset === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      onPress={() =>
                        onUpdateText({
                          preset: p.id,
                          fontSize: TEXT_PRESET_CONFIG[p.id].defaultSize,
                        })
                      }
                      style={[
                        styles.presetMiniBtn,
                        active ? styles.presetMiniBtnActive : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetMiniText,
                          active ? styles.presetMiniTextActive : null,
                        ]}
                      >
                        {p.short}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {selectedPostIt ? (
            <>
              {/* Cores rápidas do papel Post-it + Matriz */}
              <View style={styles.paperRow}>
                {POST_IT_PAPER_COLORS.map((preset) => {
                  const active =
                    selectedPostIt.paperColor.toUpperCase() ===
                    preset.paper.toUpperCase();
                  return (
                    <Pressable
                      key={preset.paper}
                      accessibilityRole="button"
                      accessibilityLabel={`Papel ${preset.label}`}
                      onPress={() =>
                        onUpdatePostIt({
                          paperColor: preset.paper,
                          textColor: preset.text,
                        })
                      }
                      style={[
                        styles.paperDot,
                        { backgroundColor: preset.paper },
                        active ? styles.paperDotSelected : null,
                      ]}
                    />
                  );
                })}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Matriz de cor do papel"
                  onPress={() =>
                    onOpenColorPicker({
                      title: 'Cor do papel Post-it',
                      initialColor: selectedPostIt.paperColor,
                      onPick: (color) => onUpdatePostIt({ paperColor: color }),
                    })
                  }
                  style={styles.colorFillChip}
                >
                  <Ionicons
                    name="color-palette-outline"
                    size={16}
                    color="#4F46E5"
                  />
                </Pressable>
              </View>

              <View style={styles.divider} />

              {/* Cor do texto do Post-it */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cor da letra do Post-it"
                onPress={() =>
                  onOpenColorPicker({
                    title: 'Cor da letra do Post-it',
                    initialColor: selectedPostIt.textColor,
                    onPick: (color) => onUpdatePostIt({ textColor: color }),
                  })
                }
                style={styles.iconChip}
              >
                <Text style={styles.letterAIcon}>A</Text>
                <View
                  style={[
                    styles.colorUnderline,
                    { backgroundColor: selectedPostIt.textColor },
                  ]}
                />
              </Pressable>

              {/* Stepper de Fonte do Post-it */}
              <View style={styles.sizeStepper}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => changeFontSize(currentFontSize - 1)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="remove" size={15} color="#334155" />
                </Pressable>
                <Text style={styles.stepperStaticValue}>
                  {Math.round(currentFontSize)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => changeFontSize(currentFontSize + 1)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="add" size={15} color="#334155" />
                </Pressable>
              </View>

              {/* Opacidade do Post-it (Item 1) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ajustar opacidade do Post-it"
                onPress={() =>
                  setOpenSubMenu((prev) =>
                    prev === 'opacity' ? null : 'opacity',
                  )
                }
                style={[
                  styles.dropdownPill,
                  openSubMenu === 'opacity' ? styles.dropdownPillActive : null,
                ]}
              >
                <Ionicons name="contrast-outline" size={15} color="#4F46E5" />
                <Text style={styles.dropdownPillText}>
                  {Math.round((selectedPostIt.opacity ?? 0.96) * 100)}%
                </Text>
              </Pressable>
            </>
          ) : null}

          <View style={styles.divider} />

          {/* Ordem Frente / Trás + Excluir + Fechar */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Trazer para frente"
            onPress={onBringForward}
            style={styles.roundActionBtn}
          >
            <Ionicons name="arrow-up-outline" size={16} color="#334155" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Enviar para trás"
            onPress={onSendBackward}
            style={styles.roundActionBtn}
          >
            <Ionicons name="arrow-down-outline" size={16} color="#334155" />
          </Pressable>

          <HoldToDeleteButton
            variant="icon"
            iconSize={16}
            accessibilityLabel="Segure por 2 segundos para excluir item selecionado"
            onConfirmDelete={onDelete}
            style={styles.roundActionBtn}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Concluir seleção"
            onPress={onCloseSelection}
            style={styles.doneMiniPill}
          >
            <Ionicons name="checkmark" size={16} color="#FFFFFF" />
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchorContainer: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 50,
  },
  anchorTop: {
    top: 12,
  },
  anchorBottom: {
    bottom: 14,
  },
  pillShell: {
    maxWidth: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.98)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  pillScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subPopoverCard: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    gap: 4,
    minWidth: 170,
    zIndex: 60,
  },
  opacityPopoverWidth: {
    width: 280,
    padding: 14,
  },
  subPopoverBelow: {
    top: 56,
  },
  subPopoverAbove: {
    bottom: 56,
  },
  fontChoiceBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fontChoiceBtnActive: {
    backgroundColor: '#EEF2FF',
  },
  fontChoiceText: {
    fontSize: 14,
    color: '#1E293B',
    fontWeight: '600',
  },
  fontChoiceTextActive: {
    color: '#4F46E5',
    fontWeight: '700',
  },
  dropdownPill: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dropdownPillActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#818CF8',
  },
  dropdownPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  sizeStepper: {
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 28,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperInput: {
    width: 34,
    height: 34,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
    padding: 0,
  },
  stepperStaticValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 2,
  },
  iconChip: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  letterAIcon: {
    fontSize: 14,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 16,
  },
  colorUnderline: {
    width: 16,
    height: 3.5,
    borderRadius: 2,
    marginTop: 1,
    borderWidth: 0.5,
    borderColor: 'rgba(15, 23, 42, 0.2)',
  },
  colorFillChip: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fillSwatchDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  fillSwatchTransparent: {
    backgroundColor: '#FFFFFF',
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
  },
  chipLabelText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  presetGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 2,
    gap: 2,
  },
  presetMiniBtn: {
    paddingHorizontal: 9,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetMiniBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  presetMiniText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  presetMiniTextActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  paperDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(15, 23, 42, 0.16)',
  },
  paperDotSelected: {
    borderWidth: 2.5,
    borderColor: '#4F46E5',
    transform: [{ scale: 1.08 }],
  },
  roundActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneMiniPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
