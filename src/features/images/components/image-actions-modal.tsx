import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatFileSize } from '@/features/images/image-domain';
import type { ImageListItem } from '@/features/images/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { HoldToDeleteButton } from '@/shared/ui/hold-to-delete-button';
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
  const { colors } = usePreferences();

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
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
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
          <View style={styles.header}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Ionicons name="image" size={24} color={colors.accentText} />
            </View>
            <View style={styles.headerTexts}>
              <Text
                numberOfLines={2}
                style={[styles.imageName, { color: colors.textPrimary }]}
              >
                {image.name}
              </Text>
              <Text
                style={[styles.dimensionsText, { color: colors.textMuted }]}
              >
                {image.width} × {image.height} px ·{' '}
                {formatFileSize(image.sizeBytes)}
              </Text>
            </View>
          </View>

          {!hideTimestamps ? (
            <View
              style={[
                styles.timestampsBox,
                {
                  backgroundColor: colors.bgInput,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.timestampRow}>
                <Text
                  style={[styles.timestampLabel, { color: colors.textMuted }]}
                >
                  Última alteração (imagem ou desenho):
                </Text>
                <Text
                  style={[
                    styles.timestampValue,
                    { color: colors.textPrimary },
                  ]}
                >
                  {formatExactDateTime(image.effectiveUpdatedAt)}
                </Text>
              </View>
              <View style={styles.timestampRow}>
                <Text
                  style={[styles.timestampLabel, { color: colors.textMuted }]}
                >
                  Importada em:
                </Text>
                <Text
                  style={[
                    styles.timestampValue,
                    { color: colors.textPrimary },
                  ]}
                >
                  {formatExactDateTime(image.createdAt)}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={[styles.actionList, { borderColor: colors.border }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onRename(image);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                {
                  borderBottomColor: colors.border,
                  backgroundColor: pressed ? colors.bgSubtle : 'transparent',
                },
              ]}
            >
              <Ionicons
                name="pencil-outline"
                size={22}
                color={colors.textPrimary}
              />
              <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                Renomear imagem
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onMove(image);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                {
                  borderBottomColor: colors.border,
                  backgroundColor: pressed ? colors.bgSubtle : 'transparent',
                },
              ]}
            >
              <Ionicons
                name="folder-open-outline"
                size={22}
                color={colors.textPrimary}
              />
              <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                Mover para outra pasta
              </Text>
            </Pressable>

            <HoldToDeleteButton
              label="Excluir imagem"
              onConfirmDelete={() => {
                onClose();
                onDelete(image);
              }}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: pressed ? colors.bgSubtle : colors.bgInput,
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <Text style={[styles.closeText, { color: colors.textSecondary }]}>
              Fechar
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: 1,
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
  },
  dimensionsText: {
    fontSize: 13,
  },
  timestampsBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  timestampRow: {
    gap: 2,
  },
  timestampLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  timestampValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  actionList: {
    borderWidth: 1,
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
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  closeButton: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
