import React, { useEffect, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePreferences } from '@/features/settings/preferences-context';

export interface NumericSliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (nextValue: number) => void;
}

function clampAndStep(
  raw: number,
  min: number,
  max: number,
  step: number,
): number {
  const clamped = Math.min(max, Math.max(min, raw));
  const stepped = Math.round(clamped / step) * step;
  const decimals = step < 1 ? 1 : 0;
  return Number(stepped.toFixed(decimals));
}

/**
 * Barra deslizante contínua combinada com campo numérico digitável (estilo Sketchbook),
 * com alvos de toque amplos e suporte a tema claro/escuro.
 */
export function NumericSliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: NumericSliderRowProps) {
  const { colors } = usePreferences();
  const trackWidthRef = useRef<number>(1);
  const [trackWidth, setTrackWidth] = useState<number>(0);
  const [inputText, setInputText] = useState<string>(() => String(value));
  const [isEditingText, setIsEditingText] = useState(false);

  useEffect(() => {
    if (!isEditingText) {
      setInputText(String(value));
    }
  }, [isEditingText, value]);

  const ratio =
    max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  const updateFromTouch = (evt: GestureResponderEvent) => {
    const w = trackWidthRef.current;
    if (w <= 0) {
      return;
    }
    const localX = evt.nativeEvent.locationX;
    const nextRatio = Math.min(1, Math.max(0, localX / w));
    const rawValue = min + nextRatio * (max - min);
    const next = clampAndStep(rawValue, min, max, step);
    onChange(next);
  };

  const commitTypedValue = () => {
    setIsEditingText(false);
    const normalized = inputText.trim().replace(',', '.');
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed)) {
      setInputText(String(value));
      return;
    }
    const next = clampAndStep(parsed, min, max, step);
    setInputText(String(next));
    onChange(next);
  };

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      trackWidthRef.current = w;
      setTrackWidth(w);
    }
  };

  const thumbLeft = Math.max(0, ratio * Math.max(0, trackWidth - 24));

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>
        {label}
      </Text>

      <View style={styles.controlsRow}>
        <View
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          onLayout={handleTrackLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={updateFromTouch}
          onResponderMove={updateFromTouch}
          style={styles.trackHitArea}
        >
          <View
            pointerEvents="none"
            style={[
              styles.trackBackground,
              { backgroundColor: colors.bgSubtle },
            ]}
          >
            <View
              style={[
                styles.trackFill,
                {
                  width: `${Math.round(ratio * 100)}%`,
                  backgroundColor: colors.accent,
                },
              ]}
            />
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                left: thumbLeft,
                backgroundColor: colors.bgSurface,
                borderColor: colors.accent,
              },
            ]}
          />
        </View>

        <View
          style={[
            styles.numericBox,
            {
              backgroundColor: colors.bgInput,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <TextInput
            accessibilityLabel={`Valor numérico de ${label}`}
            value={inputText}
            onChangeText={setInputText}
            onFocus={() => setIsEditingText(true)}
            onBlur={commitTypedValue}
            onSubmitEditing={commitTypedValue}
            keyboardType="numeric"
            returnKeyType="done"
            selectTextOnFocus
            style={[styles.numericInput, { color: colors.textPrimary }]}
          />
          {unit ? (
            <Text style={[styles.unitText, { color: colors.textMuted }]}>
              {unit}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  trackHitArea: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBackground: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 999,
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
    top: 11,
    shadowColor: '#4F46E5',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  numericBox: {
    minWidth: 74,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  numericInput: {
    minWidth: 36,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
    paddingVertical: 4,
  },
  unitText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
