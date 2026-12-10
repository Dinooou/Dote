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
            <Text style={styles.title}>Mover &ldquo;{folderName}&rdquo;</Text>
            <Text style={styles.subtitle}>
              Escolha a pasta de destino. A própria pasta e suas subpastas ficam
              bloqueadas para evitar ciclos.
            </Text>
          </View>

          {errorMessage ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {isLoadingCandidates ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color="#1D4ED8" />
            </View>
          ) : (
            <FlatList
              data={candidates}
              keyExtractor={(item) => item.id ?? '__root__'}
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
                    styles.candidateRow,
                    { paddingLeft: 14 + Math.min(item.depth, 5) * 14 },
                    item.disabled ? styles.candidateDisabled : null,
                    pressed && !item.disabled ? styles.candidatePressed : null,
                  ]}
                >
                  <Ionicons
                    name={item.id === null ? 'home-outline' : 'folder-outline'}
                    size={22}
                    color={item.disabled ? '#94A3B8' : '#1D4ED8'}
                  />
                  <View style={styles.candidateTexts}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.candidateName,
                        item.disabled ? styles.candidateNameDisabled : null,
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text numberOfLines={2} style={styles.candidateMeta}>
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
  list: {
    maxHeight: 340,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    borderBottomColor: '#F1F5F9',
  },
  candidatePressed: {
    backgroundColor: '#EFF6FF',
  },
  candidateDisabled: {
    backgroundColor: '#F8FAFC',
  },
  candidateTexts: {
    flex: 1,
    gap: 2,
  },
  candidateName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  candidateNameDisabled: {
    color: '#94A3B8',
  },
  candidateMeta: {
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
