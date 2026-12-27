import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkiaAnnotationStageProps } from '@/features/annotations/components/skia-annotation-stage';
import { usePreferences } from '@/features/settings/preferences-context';

export function SkiaStageHost(props: SkiaAnnotationStageProps) {
  const { colors } = usePreferences();

  return (
    <WithSkiaWeb
      opts={{
        locateFile: (file: string) => `/${file}`,
      }}
      getComponent={() =>
        import('@/features/annotations/components/skia-annotation-stage')
      }
      componentProps={props}
      fallback={
        <View style={[styles.fallback, { backgroundColor: colors.bgStudio }]}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text
            style={[styles.fallbackText, { color: colors.textSecondary }]}
          >
            Inicializando motor gráfico Skia (CanvasKit)...
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  fallbackText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
