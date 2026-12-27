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
import type { ImageFolderTargetOption } from '@/features/images/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';

export interface MoveImageModalProps {
  visible: boolean;
  imageName: string;
  options: ImageFolderTargetOption[];
  isLoadingOptions: boolean;
  onClose: () => void;
  onSelectFolder: (targetFolderId: string) => Promise<void>;
}

export function MoveImageModal({
  visible,
  imageName,
  options,
  isLoadingOptions,
  onClose,
  onSelectFolder,
}: MoveImageModalProps) {
  const { colors } = usePreferences();
  const [isMoving, setIsMoving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChoose = async (targetFolderId: string) => {
    if (isMoving) {
      return;
    }
    setErrorMessage(null);
    setIsMoving(true);
    try {
      await onSelectFolder(targetFolderId);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível mover a imagem.',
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
            <Text
              numberOfLines={2}
              style={[styles.title, { color: colors.textPrimary }]}
            >
              Mover &ldquo;{imageName}&rdquo;
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Selecione a pasta ou subpasta de destino para esta imagem.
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

          {isLoadingOptions ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : options.length <= 1 ? (
            <View
              style={[
                styles.emptyWrap,
                {
                  backgroundColor: colors.bgInput,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[styles.emptyText, { color: colors.textSecondary }]}
              >
                Crie outra pasta ou subpasta primeiro para poder mover esta
                imagem.
              </Text>
            </View>
          ) : (
            <FlatList
              data={options}
              keyExtractor={(item) => item.id}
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
                    styles.optionRow,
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
                    name="folder-outline"
                    size={22}
                    color={
                      item.disabled ? colors.textMuted : colors.accentText
                    }
                  />
                  <View style={styles.optionTexts}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.optionName,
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
                      style={[styles.optionMeta, { color: colors.textMuted }]}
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
  emptyWrap: {
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  list: {
    maxHeight: 340,
    borderWidth: 1,
    borderRadius: 12,
  },
  optionRow: {
    minHeight: 56,
    paddingVertical: 10,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
  },
  optionTexts: {
    flex: 1,
    gap: 2,
  },
  optionName: {
    fontSize: 15,
    fontWeight: '700',
  },
  optionMeta: {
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
