import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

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
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          isFocused ? styles.inputRowFocused : null,
          inputProps.editable === false ? styles.inputRowDisabled : null,
        ]}
      >
        <TextInput
          {...inputProps}
          secureTextEntry={isPassword && !isPasswordVisible}
          placeholderTextColor="#94A3B8"
          onFocus={(e) => {
            setIsFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={styles.input}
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
            <Text style={styles.toggleText}>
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
    color: '#1E293B',
  },
  inputRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    paddingLeft: 14,
  },
  inputRowFocused: {
    borderColor: '#1D4ED8',
  },
  inputRowDisabled: {
    backgroundColor: '#F1F5F9',
  },
  input: {
    flex: 1,
    minHeight: 50,
    fontSize: 16,
    color: '#0F172A',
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
    color: '#1D4ED8',
  },
});
