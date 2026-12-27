import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreferences } from '@/features/settings/preferences-context';

export interface HoldToDeleteButtonProps {
  /** Texto exibido na variante 'row' (ex.: 'Excluir pasta') */
  label?: string;
  accessibilityLabel?: string;
  /** Duração necessária segurando o botão em milissegundos (padrão: 2000 ms = 2s) */
  holdDurationMs?: number;
  variant?: 'row' | 'icon';
  iconSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  onConfirmDelete: () => void;
}

/**
 * Botão de exclusão protegida: exige que o usuário pressione e segure por ~2 segundos,
 * preenchendo progressivamente o fundo com um indicador visual em tom mais escuro
 * da esquerda para a direita até concluir a exclusão.
 */
export function HoldToDeleteButton({
  label = 'Excluir',
  accessibilityLabel,
  holdDurationMs = 2_000,
  variant = 'row',
  iconSize,
  disabled = false,
  style,
  onConfirmDelete,
}: HoldToDeleteButtonProps) {
  const { isDark, colors } = usePreferences();
  const progressAnim = useRef(new Animated.Value(0)).current;
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoldingRef = useRef<boolean>(false);
  const didTriggerRef = useRef<boolean>(false);

  const [isHolding, setIsHolding] = useState(false);
  const [showShortTapHint, setShowShortTapHint] = useState(false);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
      }
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  const handlePressIn = () => {
    if (disabled) {
      return;
    }
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
    }
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
    }

    isHoldingRef.current = true;
    didTriggerRef.current = false;
    setIsHolding(true);
    setShowShortTapHint(false);

    progressAnim.stopAnimation();
    progressAnim.setValue(0);

    Animated.timing(progressAnim, {
      toValue: 1,
      duration: holdDurationMs,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();

    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      if (!isHoldingRef.current) {
        return;
      }
      isHoldingRef.current = false;
      didTriggerRef.current = true;
      setIsHolding(false);
      progressAnim.setValue(0);
      onConfirmDelete();
    }, holdDurationMs);
  };

  const handlePressOut = () => {
    const wasHoldingWithoutFinish =
      isHoldingRef.current && !didTriggerRef.current;

    isHoldingRef.current = false;
    setIsHolding(false);

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    progressAnim.stopAnimation();
    Animated.timing(progressAnim, {
      toValue: 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();

    if (wasHoldingWithoutFinish && variant === 'row') {
      setShowShortTapHint(true);
      hintTimerRef.current = setTimeout(() => {
        setShowShortTapHint(false);
      }, 2_200);
    }
  };

  const fillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  if (variant === 'icon') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel ?? `${label} (segure por 2 segundos para excluir)`
        }
        disabled={disabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.iconBtnBase,
          isHolding
            ? {
                backgroundColor: isDark
                  ? 'rgba(225, 29, 72, 0.25)'
                  : '#FFE4E6',
              }
            : null,
          disabled ? styles.disabled : null,
          style,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.darkerProgressFillIcon,
            {
              width: fillWidth,
              backgroundColor: isDark
                ? 'rgba(244, 63, 94, 0.44)'
                : 'rgba(159, 18, 57, 0.34)',
            },
          ]}
        />
        <Ionicons
          name="trash-outline"
          size={iconSize ?? 16}
          color={
            disabled
              ? colors.textMuted
              : isHolding
                ? isDark
                  ? '#FFE4E6'
                  : '#881337'
                : colors.dangerText
          }
        />
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? `${label} (segure por 2 segundos para confirmar)`
      }
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        styles.rowBase,
        {
          backgroundColor: isHolding
            ? isDark
              ? 'rgba(225, 29, 72, 0.24)'
              : '#FFE4E6'
            : colors.dangerBg,
        },
        disabled ? styles.disabled : null,
        style,
      ]}
    >
      {/* Camada de preenchimento em tom mais escuro durante os 2 segundos */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.darkerProgressFillRow,
          {
            width: fillWidth,
            backgroundColor: isDark
              ? 'rgba(136, 19, 55, 0.65)'
              : 'rgba(159, 18, 57, 0.24)',
          },
        ]}
      />

      <View style={styles.rowContent}>
        <Ionicons
          name="trash-outline"
          size={iconSize ?? 22}
          color={
            isHolding
              ? isDark
                ? '#FFE4E6'
                : '#881337'
              : colors.dangerText
          }
        />
        <View style={styles.rowTextCol}>
          <Text
            style={[
              styles.rowLabel,
              {
                color: isHolding
                  ? isDark
                    ? '#FFE4E6'
                    : '#881337'
                  : colors.dangerText,
              },
            ]}
          >
            {isHolding ? 'Segurando para excluir...' : label}
          </Text>
          <Text
            style={[
              styles.rowSubHint,
              { color: isDark ? '#FDA4AF' : '#BE123C' },
            ]}
          >
            {showShortTapHint
              ? 'Continue segurando por 2 segundos para confirmar'
              : 'Segure por 2s para excluir'}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rowBase: {
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 8,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  darkerProgressFillRow: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 2,
  },
  rowTextCol: {
    flex: 1,
    gap: 1,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowSubHint: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  iconBtnBase: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  darkerProgressFillIcon: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  disabled: {
    opacity: 0.45,
  },
});
