import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { ImageViewerScreen } from '@/features/images/components/image-viewer-screen';

export default function ImageRouteScreen() {
  const { imageId } = useLocalSearchParams<{ imageId?: string }>();

  if (!imageId || typeof imageId !== 'string') {
    return <Redirect href="/" />;
  }

  return <ImageViewerScreen imageId={imageId} />;
}
