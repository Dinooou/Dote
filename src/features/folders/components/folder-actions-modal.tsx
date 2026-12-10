import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FolderListItem } from '@/features/folders/types';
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
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <Ionicons name="folder" size={24} color="#1D4ED8" />
            </View>
            <View style={styles.headerTexts}>
              <Text numberOfLines={2} style={styles.folderName}>
                {folder.name}
              </Text>
              <Text style={styles.subfolderCount}>
                {folder.directSubfolderCount === 1
                  ? '1 subpasta direta'
                  : `${folder.directSubfolderCount} subpastas diretas`}
              </Text>
            </View>
          </View>

          <View style={styles.timestampsBox}>
            <View style={styles.timestampRow}>
              <Text style={styles.timestampLabel}>
                Última alteração (pasta e conteúdo):
              </Text>
              <Text style={styles.timestampValue}>
                {formatExactDateTime(folder.effectiveUpdatedAt)}
              </Text>
            </View>
            <View style={styles.timestampRow}>
              <Text style={styles.timestampLabel}>Criada em:</Text>
              <Text style={styles.timestampValue}>
                {formatExactDateTime(folder.createdAt)}
              </Text>
            </View>
          </View>

          <View style={styles.actionList}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onRename(folder);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                pressed ? styles.actionPressed : null,
              ]}
            >
              <Ionicons name="pencil-outline" size={22} color="#0F172A" />
              <Text style={styles.actionText}>Renomear pasta</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onMove(folder);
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
              <Text style={styles.actionText}>Mover para outro local</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onDelete(folder);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                pressed ? styles.actionDangerPressed : null,
              ]}
            >
              <Ionicons name="trash-outline" size={22} color="#DC2626" />
              <Text style={styles.actionDangerText}>Excluir pasta</Text>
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
  folderName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  subfolderCount: {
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
