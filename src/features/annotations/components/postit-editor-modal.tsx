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
import type { AnnotationPostItItem } from '@/core/supabase/database.types';
import { ColorMatrixPickerModal } from '@/features/annotations/components/color-matrix-picker-modal';
import { POST_IT_PAPER_COLORS } from '@/features/annotations/types';
import { NumericSliderRow } from '@/shared/ui/numeric-slider-row';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface PostItDraft {
  title: string;
  content: string;
  paperColor: string;
  textColor: string;
  width: number;
  fontSize: number;
}

export interface PostItEditorModalProps {
  visible: boolean;
  existingItem: AnnotationPostItItem | null;
  onClose: () => void;
  onSave: (draft: PostItDraft) => void;
  onDelete?: (id: string) => void;
}

export function PostItEditorModal({
  visible,
  existingItem,
  onClose,
  onSave,
  onDelete,
}: PostItEditorModalProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [paperColor, setPaperColor] = useState<string>(
    POST_IT_PAPER_COLORS[0].paper,
  );
  const [textColor, setTextColor] = useState<string>(
    POST_IT_PAPER_COLORS[0].text,
  );
  const [width, setWidth] = useState<number>(300);
  const [fontSize, setFontSize] = useState<number>(20);
  const [colorTarget, setColorTarget] = useState<'paper' | 'text' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setErrorMessage(null);
      if (existingItem) {
        setTitle(existingItem.title);
        setContent(existingItem.content);
        setPaperColor(existingItem.paperColor);
        setTextColor(existingItem.textColor);
        setWidth(existingItem.width);
        setFontSize(existingItem.fontSize);
      } else {
        setTitle('Lembrete');
        setContent('');
        setPaperColor(POST_IT_PAPER_COLORS[0].paper);
        setTextColor(POST_IT_PAPER_COLORS[0].text);
        setWidth(300);
        setFontSize(20);
      }
    }
  }, [existingItem, visible]);

  const handleConfirm = () => {
    if (title.trim().length === 0 && content.trim().length === 0) {
      setErrorMessage('Escreva um título ou anotação no Post-it.');
      return;
    }
    onSave({
      title: title.trim(),
      content: content.trimEnd(),
      paperColor,
      textColor,
      width,
      fontSize,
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
            <Text style={styles.modalTitle}>
              {existingItem ? 'Editar Sticker Post-it' : 'Novo Sticker Post-it'}
            </Text>
            {existingItem && onDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Excluir Post-it"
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

            {/* Cores clássicas de Post-it + Matriz personalizada */}
            <View style={styles.group}>
              <Text style={styles.groupLabel}>Cor do Post-it</Text>
              <View style={styles.paperColorsRow}>
                {POST_IT_PAPER_COLORS.map((preset) => {
                  const selected =
                    paperColor.toUpperCase() === preset.paper.toUpperCase();
                  return (
                    <Pressable
                      key={preset.paper}
                      accessibilityRole="button"
                      accessibilityLabel={`Post-it ${preset.label}`}
                      onPress={() => {
                        setPaperColor(preset.paper);
                        setTextColor(preset.text);
                      }}
                      style={[
                        styles.paperSwatch,
                        { backgroundColor: preset.paper },
                        selected ? styles.paperSwatchSelected : null,
                      ]}
                    />
                  );
                })}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Escolher cor livre do papel na matriz"
                  onPress={() => setColorTarget('paper')}
                  style={styles.customColorBtn}
                >
                  <Ionicons
                    name="color-palette-outline"
                    size={18}
                    color="#1D4ED8"
                  />
                  <Text style={styles.customColorText}>Matriz</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Escolher cor da letra na matriz"
                  onPress={() => setColorTarget('text')}
                  style={styles.customColorBtn}
                >
                  <View
                    style={[styles.smallDot, { backgroundColor: textColor }]}
                  />
                  <Text style={styles.customColorText}>Letra</Text>
                </Pressable>
              </View>
            </View>

            {/* Cartão editável ao vivo estilo Post-it */}
            <View
              style={[styles.postItPreviewCard, { backgroundColor: paperColor }]}
            >
              <TextInput
                placeholder="Título do Post-it (ex.: Cai na Prova!)"
                placeholderTextColor="rgba(15, 23, 42, 0.45)"
                value={title}
                onChangeText={setTitle}
                maxLength={80}
                style={[styles.postItTitleInput, { color: textColor }]}
              />
              <View style={styles.postItDivider} />
              <TextInput
                placeholder="Escreva sua observação, fórmula ou lembrete..."
                placeholderTextColor="rgba(15, 23, 42, 0.45)"
                value={content}
                onChangeText={setContent}
                multiline
                autoFocus={!existingItem}
                style={[styles.postItBodyInput, { color: textColor }]}
              />
            </View>

            <NumericSliderRow
              label="Largura do Post-it na página"
              value={width}
              min={180}
              max={640}
              step={10}
              unit="px"
              onChange={setWidth}
            />

            <NumericSliderRow
              label="Tamanho da letra"
              value={fontSize}
              min={13}
              max={54}
              step={1}
              unit="px"
              onChange={setFontSize}
            />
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
              <PrimaryButton title="Salvar Post-it" onPress={handleConfirm} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <ColorMatrixPickerModal
        visible={colorTarget !== null}
        title={
          colorTarget === 'paper'
            ? 'Cor do papel do Post-it'
            : 'Cor da letra do Post-it'
        }
        initialColor={colorTarget === 'paper' ? paperColor : textColor}
        onClose={() => setColorTarget(null)}
        onSelectColor={(chosen) => {
          if (colorTarget === 'paper') {
            setPaperColor(chosen);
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
  modalTitle: {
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
    maxHeight: 440,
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
  group: {
    gap: 6,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  paperColorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  paperSwatch: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  paperSwatchSelected: {
    borderWidth: 3,
    borderColor: '#1D4ED8',
  },
  customColorBtn: {
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  customColorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  smallDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#64748B',
  },
  postItPreviewCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
    gap: 8,
  },
  postItTitleInput: {
    fontSize: 16,
    fontWeight: '800',
    paddingVertical: 2,
  },
  postItDivider: {
    height: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.12)',
  },
  postItBodyInput: {
    minHeight: 90,
    fontSize: 15,
    lineHeight: 21,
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
