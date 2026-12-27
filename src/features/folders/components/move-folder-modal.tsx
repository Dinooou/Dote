import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FolderMoveCandidate } from '@/features/folders/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface MoveFolderModalProps {
  visible: boolean;
  folderName: string;
  candidates: FolderMoveCandidate[];
  isLoadingCandidates: boolean;
  onClose: () => void;
  onSelectTarget: (targetParentId: string | null) => Promise<void>;
}

export function MoveFolderModal({
  visible,
  folderName,
  candidates,
  isLoadingCandidates,
  onClose,
  onSelectTarget,
}: MoveFolderModalProps) {
  const { colors } = usePreferences();
  const [isMoving, setIsMoving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChoose = async (targetParentId: string | null) => {
    if (isMoving) {
      return;
    }
    setErrorMessage(null);
    setIsMoving(true);
    try {
      await onSelectTarget(targetParentId);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível mover a pasta.',
      );
    } finally {
      setIsMoving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isMoving) {
          onClose();
        }
      }}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!isMoving) {
              onClose();
            }
          }}
        />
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
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Mover &ldquo;{folderName}&rdquo;
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Escolha a pasta de destino. A própria pasta e suas subpastas ficam
              bloqueadas para evitar ciclos.
            </Text>
          </View>

          {errorMessage ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.errorBox,
                {
                  backgroundColor: colors.dangerBg,
                  borderColor: colors.dangerBorder,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: colors.dangerText }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {isLoadingCandidates ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : (
            <FlatList
              data={candidates}
              keyExtractor={(item) => item.id ?? '__root__'}
              style={[styles.list, { borderColor: colors.border }]}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: item.disabled || isMoving }}
                  disabled={item.disabled || isMoving}
                  onPress={() => {
                    void handleChoose(item.id);
                  }}
                  style={({ pressed }) => [
                    styles.candidateRow,
                    {
                      paddingLeft: 14 + Math.min(item.depth, 5) * 14,
                      borderBottomColor: colors.border,
                      backgroundColor: item.disabled
                        ? colors.bgInput
                        : pressed
                          ? colors.accentSoft
                          : 'transparent',
                    },
                  ]}
                >
                  <Ionicons
                    name={item.id === null ? 'home-outline' : 'folder-outline'}
                    size={22}
                    color={
                      item.disabled ? colors.textMuted : colors.accentText
                    }
                  />
                  <View style={styles.candidateTexts}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.candidateName,
                        {
                          color: item.disabled
                            ? colors.textMuted
                            : colors.textPrimary,
                        },
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[styles.candidateMeta, { color: colors.textMuted }]}
                    >
                      {item.disabled && item.disabledReason
                        ? item.disabledReason
                        : item.pathLabel}
                    </Text>
                  </View>
                </Pressable>
              )}
            />
          )}

          <PrimaryButton
            title="Cancelar"
            variant="secondary"
            disabled={isMoving}
            onPress={onClose}
          />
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
    maxWidth: 480,
    maxHeight: '82%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 22,
    gap: 14,
  },
  header: {
    gap: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  loadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  list: {
    maxHeight: 340,
    borderWidth: 1,
    borderRadius: 12,
  },
  candidateRow: {
    minHeight: 56,
    paddingVertical: 10,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
  },
  candidateTexts: {
    flex: 1,
    gap: 2,
  },
  candidateName: {
    fontSize: 15,
    fontWeight: '700',
  },
  candidateMeta: {
    fontSize: 12,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
  },
});
