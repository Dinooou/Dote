import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { usePreferences } from '@/features/settings/preferences-context';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  isPassword?: boolean;
}

/**
 * Campo de texto reutilizável com alvo de toque mínimo >= 52 dp (RNF04)
 * e botão acessível de mostrar/ocultar para campos de senha.
 */
export function TextField({
  label,
  isPassword = false,
  ...inputProps
}: TextFieldProps) {
  const { colors } = usePreferences();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>
        {label}
      </Text>
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor:
              inputProps.editable === false
                ? colors.bgSubtle
                : colors.bgInput,
            borderColor: isFocused ? colors.accent : colors.borderStrong,
          },
        ]}
      >
        <TextInput
          {...inputProps}
          secureTextEntry={isPassword && !isPasswordVisible}
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setIsFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={[styles.input, { color: colors.textPrimary }]}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isPasswordVisible ? 'Ocultar senha' : 'Mostrar senha'
            }
            onPress={() => setIsPasswordVisible((prev) => !prev)}
            style={styles.toggleButton}
          >
            <Text style={[styles.toggleText, { color: colors.accentText }]}>
              {isPasswordVisible ? 'Ocultar' : 'Mostrar'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  inputRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingLeft: 14,
  },
  input: {
    flex: 1,
    minHeight: 50,
    fontSize: 16,
    paddingVertical: 10,
    paddingRight: 12,
  },
  toggleButton: {
    minHeight: 48,
    minWidth: 76,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
