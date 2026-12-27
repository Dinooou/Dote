import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { validateFolderName } from '@/features/folders/folder-tree';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

export interface FolderNameModalProps {
  visible: boolean;
  title: string;
  submitLabel: string;
  initialName?: string;
  onClose: () => void;
  onSubmit: (validName: string) => Promise<void>;
}

export function FolderNameModal({
  visible,
  title,
  submitLabel,
  initialName = '',
  onClose,
  onSubmit,
}: FolderNameModalProps) {
  const { colors } = usePreferences();
  const [name, setName] = useState(initialName);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setErrorMessage(null);
      setIsSaving(false);
    }
  }, [initialName, visible]);

  const handleConfirm = async () => {
    if (isSaving) {
      return;
    }

    const check = validateFolderName(name);
    if (!check.isValid) {
      setErrorMessage(check.errorMessage);
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      await onSubmit(check.normalizedName);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar a pasta.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isSaving) {
          onClose();
        }
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: colors.backdrop }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!isSaving) {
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
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {title}
          </Text>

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

          <TextField
            label="Nome da pasta"
            placeholder="Ex.: Cálculo II"
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={120}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleConfirm();
            }}
            editable={!isSaving}
          />

          <View style={styles.actions}>
            <View style={styles.buttonCol}>
              <PrimaryButton
                title="Cancelar"
                variant="secondary"
                disabled={isSaving}
                onPress={onClose}
              />
            </View>
            <View style={styles.buttonCol}>
              <PrimaryButton
                title={submitLabel}
                isLoading={isSaving}
                onPress={() => {
                  void handleConfirm();
                }}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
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
    padding: 22,
    gap: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  buttonCol: {
    flex: 1,
  },
});
