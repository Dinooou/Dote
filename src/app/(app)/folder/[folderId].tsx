import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { FolderBrowser } from '@/features/folders/components/folder-browser';

export default function SubfolderScreen() {
  const { folderId } = useLocalSearchParams<{ folderId?: string }>();

  if (!folderId || typeof folderId !== 'string') {
    return <Redirect href="/" />;
  }

  return <FolderBrowser parentId={folderId} />;
}
