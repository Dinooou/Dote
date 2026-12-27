import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import { usePreferences } from '@/features/settings/preferences-context';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  isLoading?: boolean;
  disabled?: boolean;
}

/**
 * Botão com alvo de toque amplo (altura mínima 52 dp — RNF04)
 * e suporte nativo/web a estados de carregamento e variantes semânticas.
 */
export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  isLoading = false,
  disabled = false,
}: PrimaryButtonProps) {
  const { colors } = usePreferences();
  const isDisabled = disabled || isLoading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary'
          ? [styles.primary, { backgroundColor: colors.accent }]
          : null,
        variant === 'secondary'
          ? [
              styles.secondary,
              {
                backgroundColor: colors.bgSubtle,
                borderColor: colors.border,
              },
            ]
          : null,
        variant === 'danger' ? styles.danger : null,
        pressed && !isDisabled ? styles.pressed : null,
        isDisabled ? styles.disabled : null,
      ]}
    >
      {isLoading ? (
        <ActivityIndicator
          color={variant === 'secondary' ? colors.textPrimary : '#FFFFFF'}
        />
      ) : (
        <Text
          style={[
            styles.textBase,
            variant === 'secondary'
              ? { color: colors.textPrimary }
              : styles.textSolid,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  primary: {
    shadowColor: '#4F46E5',
    shadowOpacity: 0.24,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  secondary: {
    borderWidth: 1,
  },
  danger: {
    backgroundColor: '#E11D48',
  },
  pressed: {
    opacity: 0.88,
  },
  disabled: {
    opacity: 0.6,
  },
  textBase: {
    fontSize: 16,
    fontWeight: '700',
  },
  textSolid: {
    color: '#FFFFFF',
  },
});
