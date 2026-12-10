import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkiaAnnotationStageProps } from '@/features/annotations/components/skia-annotation-stage';

export function SkiaStageHost(props: SkiaAnnotationStageProps) {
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
        <View style={styles.fallback}>
          <ActivityIndicator size="large" color="#60A5FA" />
          <Text style={styles.fallbackText}>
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
    backgroundColor: '#0B1120',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  fallbackText: {
    fontSize: 14,
    color: '#CBD5E1',
    textAlign: 'center',
  },
});
