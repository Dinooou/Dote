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
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!isMoving) {
              onClose();
            }
          }}
        />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text numberOfLines={2} style={styles.title}>
              Mover &ldquo;{imageName}&rdquo;
            </Text>
            <Text style={styles.subtitle}>
              Selecione a pasta ou subpasta de destino para esta imagem.
            </Text>
          </View>

          {errorMessage ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {isLoadingOptions ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color="#1D4ED8" />
            </View>
          ) : options.length <= 1 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>
                Crie outra pasta ou subpasta primeiro para poder mover esta
                imagem.
              </Text>
            </View>
          ) : (
            <FlatList
              data={options}
              keyExtractor={(item) => item.id}
              style={styles.list}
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
                    { paddingLeft: 14 + Math.min(item.depth, 5) * 14 },
                    item.disabled ? styles.optionDisabled : null,
                    pressed && !item.disabled ? styles.optionPressed : null,
                  ]}
                >
                  <Ionicons
                    name="folder-outline"
                    size={22}
                    color={item.disabled ? '#94A3B8' : '#1D4ED8'}
                  />
                  <View style={styles.optionTexts}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.optionName,
                        item.disabled ? styles.optionNameDisabled : null,
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text numberOfLines={2} style={styles.optionMeta}>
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
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '82%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 22,
    gap: 14,
  },
  header: {
    gap: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
  },
  loadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyWrap: {
    padding: 18,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    textAlign: 'center',
  },
  list: {
    maxHeight: 340,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    borderBottomColor: '#F1F5F9',
  },
  optionPressed: {
    backgroundColor: '#EFF6FF',
  },
  optionDisabled: {
    backgroundColor: '#F8FAFC',
  },
  optionTexts: {
    flex: 1,
    gap: 2,
  },
  optionName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  optionNameDisabled: {
    color: '#94A3B8',
  },
  optionMeta: {
    fontSize: 12,
    color: '#64748B',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
  },
});
