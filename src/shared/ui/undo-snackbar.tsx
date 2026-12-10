import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

export interface UndoSnackbarProps {
  visible: boolean;
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
  isUndoing?: boolean;
  durationMs?: number;
}

/**
 * Barra flutuante inferior temporária para reverter exclusões acidentais
 * com um toque ("Desfazer" — ADR 0004).
 */
export function UndoSnackbar({
  visible,
  message,
  onUndo,
  onDismiss,
  isUndoing = false,
  durationMs = 6500,
}: UndoSnackbarProps) {
  useEffect(() => {
    if (!visible || isUndoing) {
      return;
    }

    const timerId = setTimeout(() => {
      onDismiss();
    }, durationMs);

    return () => {
      clearTimeout(timerId);
    };
  }, [durationMs, isUndoing, onDismiss, visible]);

  if (!visible) {
    return null;
  }

  return (
    <View accessibilityLiveRegion="polite" style={styles.wrapper}>
      <View style={styles.bar}>
        <Text numberOfLines={2} style={styles.message}>
          {message}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Desfazer exclusão"
          disabled={isUndoing}
          onPress={onUndo}
          style={({ pressed }) => [
            styles.undoButton,
            pressed ? styles.undoButtonPressed : null,
          ]}
        >
          {isUndoing ? (
            <ActivityIndicator size="small" color="#93C5FD" />
          ) : (
            <Text style={styles.undoText}>Desfazer</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 20,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 520,
    minHeight: 56,
    backgroundColor: '#0F172A',
    borderRadius: 14,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  message: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  undoButton: {
    minHeight: 48,
    minWidth: 92,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoButtonPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  undoText: {
    color: '#60A5FA',
    fontSize: 15,
    fontWeight: '800',
  },
});
