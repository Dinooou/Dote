import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FolderListItem } from '@/features/folders/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { HoldToDeleteButton } from '@/shared/ui/hold-to-delete-button';
import { formatExactDateTime } from '@/shared/utils/relative-time';

export interface FolderActionsModalProps {
  folder: FolderListItem | null;
  onClose: () => void;
  onRename: (folder: FolderListItem) => void;
  onMove: (folder: FolderListItem) => void;
  onDelete: (folder: FolderListItem) => void;
}

/**
 * Painel de detalhes e ações da pasta aberto por toque longo ou pelo botão de menu.
 * Exibe a data e a hora exatas da última alteração (RF11) e alvos de toque >= 52 dp.
 */
export function FolderActionsModal({
  folder,
  onClose,
  onRename,
  onMove,
  onDelete,
}: FolderActionsModalProps) {
  const { colors } = usePreferences();

  if (!folder) {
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
              <Ionicons name="folder" size={24} color={colors.accentText} />
            </View>
            <View style={styles.headerTexts}>
              <Text
                numberOfLines={2}
                style={[styles.folderName, { color: colors.textPrimary }]}
              >
                {folder.name}
              </Text>
              <Text
                style={[styles.subfolderCount, { color: colors.textMuted }]}
              >
                {folder.directSubfolderCount === 1
                  ? '1 subpasta direta'
                  : `${folder.directSubfolderCount} subpastas diretas`}
              </Text>
            </View>
          </View>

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
                Última alteração (pasta e conteúdo):
              </Text>
              <Text
                style={[styles.timestampValue, { color: colors.textPrimary }]}
              >
                {formatExactDateTime(folder.effectiveUpdatedAt)}
              </Text>
            </View>
            <View style={styles.timestampRow}>
              <Text
                style={[styles.timestampLabel, { color: colors.textMuted }]}
              >
                Criada em:
              </Text>
              <Text
                style={[styles.timestampValue, { color: colors.textPrimary }]}
              >
                {formatExactDateTime(folder.createdAt)}
              </Text>
            </View>
          </View>

          <View style={[styles.actionList, { borderColor: colors.border }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onRename(folder);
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
                Renomear pasta
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onMove(folder);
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
                Mover para outro local
              </Text>
            </Pressable>

            <HoldToDeleteButton
              label="Excluir pasta"
              onConfirmDelete={() => {
                onClose();
                onDelete(folder);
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
  folderName: {
    fontSize: 18,
    fontWeight: '800',
  },
  subfolderCount: {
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
