import React from 'react';
import SkiaAnnotationStage, {
  type SkiaAnnotationStageProps,
} from '@/features/annotations/components/skia-annotation-stage';

export function SkiaStageHost(props: SkiaAnnotationStageProps) {
  return <SkiaAnnotationStage {...props} />;
}
