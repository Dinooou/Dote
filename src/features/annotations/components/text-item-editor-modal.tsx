import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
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
  AnnotationTextItem,
  TextHeadingPreset,
} from '@/core/supabase/database.types';
import { ColorMatrixPickerModal } from '@/features/annotations/components/color-matrix-picker-modal';
import {
  FONT_FAMILY_OPTIONS,
  TEXT_PRESET_CONFIG,
} from '@/features/annotations/types';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface TextItemDraft {
  content: string;
  preset: TextHeadingPreset;
  fontFamily: AnnotationFontFamily;
  fontSize: number;
  textColor: string;
  backgroundColor: string;
}

export interface TextItemEditorModalProps {
  visible: boolean;
  existingItem: AnnotationTextItem | null;
  onClose: () => void;
  onSave: (draft: TextItemDraft) => void;
  onDelete?: (id: string) => void;
}

export function TextItemEditorModal({
  visible,
  existingItem,
  onClose,
  onSave,
  onDelete,
}: TextItemEditorModalProps) {
  const [content, setContent] = useState('');
  const [preset, setPreset] = useState<TextHeadingPreset>('title2');
  const [fontFamily, setFontFamily] = useState<AnnotationFontFamily>('sans');
  const [fontSize, setFontSize] = useState<number>(
    TEXT_PRESET_CONFIG.title2.defaultSize,
  );
  const [textColor, setTextColor] = useState<string>('#0F172A');
  const [backgroundColor, setBackgroundColor] = useState<string>('transparent');
  const [colorTarget, setColorTarget] = useState<'text' | 'bg' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setErrorMessage(null);
      if (existingItem) {
        setContent(existingItem.content);
        setPreset(existingItem.preset);
        setFontFamily(existingItem.fontFamily);
        setFontSize(existingItem.fontSize);
        setTextColor(existingItem.textColor);
        setBackgroundColor(existingItem.backgroundColor);
      } else {
        setContent('');
        setPreset('title2');
        setFontFamily('sans');
        setFontSize(TEXT_PRESET_CONFIG.title2.defaultSize);
        setTextColor('#0F172A');
        setBackgroundColor('transparent');
      }
    }
  }, [existingItem, visible]);

  const selectedFontPlatform =
    FONT_FAMILY_OPTIONS.find((f) => f.id === fontFamily)?.platformFont;

  const handleSelectPreset = (nextPreset: TextHeadingPreset) => {
    setPreset(nextPreset);
    setFontSize(TEXT_PRESET_CONFIG[nextPreset].defaultSize);
  };

  const handleConfirm = () => {
    if (content.trim().length === 0) {
      setErrorMessage('Digite algum texto antes de salvar.');
      return;
    }
    onSave({
      content: content.trimEnd(),
      preset,
      fontFamily,
      fontSize,
      textColor,
      backgroundColor,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>
              {existingItem ? 'Editar texto' : 'Adicionar texto'}
            </Text>
            {existingItem && onDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Excluir texto"
                onPress={() => {
                  onDelete(existingItem.id);
                  onClose();
                }}
                style={styles.deleteBtn}
              >
                <Ionicons name="trash-outline" size={19} color="#DC2626" />
                <Text style={styles.deleteText}>Excluir</Text>
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollInner}
            keyboardShouldPersistTaps="handled"
          >
            {errorMessage ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {/* Tipo de texto: Título 1, Título 2, Título 3, Texto */}
            <View style={styles.fieldGroup}>
              <Text style={styles.groupLabel}>Tipo de texto</Text>
              <View style={styles.chipsRow}>
                {(
                  Object.keys(TEXT_PRESET_CONFIG) as TextHeadingPreset[]
                ).map((key) => {
                  const cfg = TEXT_PRESET_CONFIG[key];
                  const active = preset === key;
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      onPress={() => handleSelectPreset(key)}
                      style={[styles.chip, active ? styles.chipActive : null]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active ? styles.chipTextActive : null,
                        ]}
                      >
                        {cfg.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Fonte */}
            <View style={styles.fieldGroup}>
              <Text style={styles.groupLabel}>Fonte</Text>
              <View style={styles.chipsRow}>
                {FONT_FAMILY_OPTIONS.map((opt) => {
                  const active = fontFamily === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      accessibilityRole="button"
                      onPress={() => setFontFamily(opt.id)}
                      style={[styles.chip, active ? styles.chipActive : null]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { fontFamily: opt.platformFont },
                          active ? styles.chipTextActive : null,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Tamanho (slider + input numérico) */}
            <NumericSliderRow
              label="Tamanho da letra"
              value={fontSize}
              min={12}
              max={140}
              step={1}
              unit="px"
              onChange={setFontSize}
            />

            {/* Cor do texto e Cor de fundo */}
            <View style={styles.colorsRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setColorTarget('text')}
                style={styles.colorSelectorBtn}
              >
                <View
                  style={[styles.colorDot, { backgroundColor: textColor }]}
                />
                <View>
                  <Text style={styles.colorBtnLabel}>Cor do texto</Text>
                  <Text style={styles.colorBtnValue}>{textColor}</Text>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => setColorTarget('bg')}
                style={styles.colorSelectorBtn}
              >
                <View
                  style={[
                    styles.colorDot,
                    backgroundColor === 'transparent'
                      ? styles.transparentDot
                      : { backgroundColor },
                  ]}
                />
                <View>
                  <Text style={styles.colorBtnLabel}>Cor de fundo</Text>
                  <Text style={styles.colorBtnValue}>
                    {backgroundColor === 'transparent'
                      ? 'Sem fundo'
                      : backgroundColor}
                  </Text>
                </View>
              </Pressable>
            </View>

            {/* Campo de conteúdo com prévia visual */}
            <View style={styles.fieldGroup}>
              <Text style={styles.groupLabel}>Conteúdo</Text>
              <TextInput
                placeholder="Digite seu título ou anotação..."
                placeholderTextColor="#94A3B8"
                value={content}
                onChangeText={setContent}
                multiline
                autoFocus={!existingItem}
                style={[
                  styles.textArea,
                  {
                    color: textColor,
                    backgroundColor:
                      backgroundColor === 'transparent'
                        ? '#F8FAFC'
                        : backgroundColor,
                    fontFamily: selectedFontPlatform,
                    fontWeight: TEXT_PRESET_CONFIG[preset].fontWeight,
                  },
                ]}
              />
            </View>
          </ScrollView>

          <View style={styles.footerActions}>
            <View style={styles.col}>
              <PrimaryButton
                title="Cancelar"
                variant="secondary"
                onPress={onClose}
              />
            </View>
            <View style={styles.col}>
              <PrimaryButton title="Salvar texto" onPress={handleConfirm} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <ColorMatrixPickerModal
        visible={colorTarget !== null}
        title={
          colorTarget === 'bg'
            ? 'Cor de fundo do texto'
            : 'Cor da letra'
        }
        initialColor={colorTarget === 'bg' ? backgroundColor : textColor}
        allowTransparent={colorTarget === 'bg'}
        onClose={() => setColorTarget(null)}
        onSelectColor={(chosen) => {
          if (colorTarget === 'bg') {
            setBackgroundColor(chosen);
          } else if (colorTarget === 'text') {
            setTextColor(chosen);
          }
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
  },
  deleteBtn: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  scroll: {
    maxHeight: 430,
  },
  scrollInner: {
    gap: 14,
    paddingBottom: 6,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  fieldGroup: {
    gap: 6,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  chipTextActive: {
    color: '#1D4ED8',
  },
  colorsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  colorSelectorBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
  },
  transparentDot: {
    backgroundColor: '#FFFFFF',
    borderStyle: 'dashed',
  },
  colorBtnLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  colorBtnValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  textArea: {
    minHeight: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 12,
    fontSize: 17,
    textAlignVertical: 'top',
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
  },
});
