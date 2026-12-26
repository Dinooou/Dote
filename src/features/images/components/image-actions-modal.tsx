import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize } from '@/features/images/image-domain';
import type { ImageListItem } from '@/features/images/types';
import { formatExactDateTime } from '@/shared/utils/relative-time';

export interface ImageActionsModalProps {
  image: ImageListItem | null;
  hideTimestamps?: boolean;
  onClose: () => void;
  onRename: (image: ImageListItem) => void;
  onMove: (image: ImageListItem) => void;
  onDelete: (image: ImageListItem) => void;
}

/**
 * Painel de detalhes e ações da imagem aberto por toque longo ou botão de opções.
 * Exibe a data e a hora exatas da última alteração (RF11), dimensões em pixels e
 * tamanho comprimido (RNF03), além de ações com alvos >= 54 dp.
 */
export function ImageActionsModal({
  image,
  hideTimestamps = false,
  onClose,
  onRename,
  onMove,
  onDelete,
}: ImageActionsModalProps) {
  if (!image) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <Ionicons name="image" size={24} color="#1D4ED8" />
            </View>
            <View style={styles.headerTexts}>
              <Text numberOfLines={2} style={styles.imageName}>
                {image.name}
              </Text>
              <Text style={styles.dimensionsText}>
                {image.width} × {image.height} px ·{' '}
                {formatFileSize(image.sizeBytes)}
              </Text>
            </View>
          </View>

          {!hideTimestamps ? (
            <View style={styles.timestampsBox}>
              <View style={styles.timestampRow}>
                <Text style={styles.timestampLabel}>
                  Última alteração (imagem ou desenho):
                </Text>
                <Text style={styles.timestampValue}>
                  {formatExactDateTime(image.effectiveUpdatedAt)}
                </Text>
              </View>
              <View style={styles.timestampRow}>
                <Text style={styles.timestampLabel}>Importada em:</Text>
                <Text style={styles.timestampValue}>
                  {formatExactDateTime(image.createdAt)}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.actionList}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onRename(image);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                pressed ? styles.actionPressed : null,
              ]}
            >
              <Ionicons name="pencil-outline" size={22} color="#0F172A" />
              <Text style={styles.actionText}>Renomear imagem</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onMove(image);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                pressed ? styles.actionPressed : null,
              ]}
            >
              <Ionicons
                name="folder-open-outline"
                size={22}
                color="#0F172A"
              />
              <Text style={styles.actionText}>Mover para outra pasta</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onDelete(image);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                pressed ? styles.actionDangerPressed : null,
              ]}
            >
              <Ionicons name="trash-outline" size={22} color="#DC2626" />
              <Text style={styles.actionDangerText}>Excluir imagem</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              pressed ? styles.actionPressed : null,
            ]}
          >
            <Text style={styles.closeText}>Fechar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTexts: {
    flex: 1,
    gap: 2,
  },
  imageName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  dimensionsText: {
    fontSize: 13,
    color: '#64748B',
  },
  timestampsBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  timestampRow: {
    gap: 2,
  },
  timestampLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  timestampValue: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '700',
  },
  actionList: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
  },
  actionRow: {
    minHeight: 54,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  actionPressed: {
    backgroundColor: '#F1F5F9',
  },
  actionDangerPressed: {
    backgroundColor: '#FEF2F2',
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  actionDangerText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  closeButton: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
});
