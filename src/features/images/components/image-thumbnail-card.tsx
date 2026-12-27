import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ImageListItem } from '@/features/images/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { formatLastModifiedLabel } from '@/shared/utils/relative-time';

export interface ImageThumbnailCardProps {
  item: ImageListItem;
  now: Date;
  onOpen: (item: ImageListItem) => void;
  onOpenActions: (item: ImageListItem) => void;
}

export function ImageThumbnailCard({
  item,
  now,
  onOpen,
  onOpenActions,
}: ImageThumbnailCardProps) {
  const { colors } = usePreferences();
  const updatedLabel = formatLastModifiedLabel(item.effectiveUpdatedAt, now);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bgSurface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Área clicável principal (irmã do botão de menu, evitando <button> aninhado na Web) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Imagem ${item.name}. ${updatedLabel}`}
        accessibilityHint="Toque para abrir a imagem. Toque longo para ver data exata e ações."
        delayLongPress={380}
        onPress={() => onOpen(item)}
        onLongPress={() => onOpenActions(item)}
        style={({ pressed }) => [
          styles.mainTouchArea,
          pressed ? styles.cardPressed : null,
        ]}
      >
        <View
          style={[styles.thumbFrame, { backgroundColor: colors.bgSubtle }]}
        >
          {item.thumbnailUrl ? (
            <Image
              source={{ uri: item.thumbnailUrl }}
              contentFit="cover"
              transition={150}
              style={styles.thumbImage}
            />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Ionicons
                name="image-outline"
                size={32}
                color={colors.textMuted}
              />
            </View>
          )}
        </View>

        <View style={styles.metaBox}>
          <Text
            numberOfLines={1}
            style={[styles.nameText, { color: colors.textPrimary }]}
          >
            {item.name}
          </Text>
          <Text
            numberOfLines={2}
            style={[styles.updatedText, { color: colors.textMuted }]}
          >
            {updatedLabel}
          </Text>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Opções e data exata da imagem ${item.name}`}
        hitSlop={8}
        onPress={() => onOpenActions(item)}
        style={({ pressed }) => [
          styles.menuOverlayButton,
          pressed ? styles.menuOverlayPressed : null,
        ]}
      >
        <Ionicons name="ellipsis-vertical" size={18} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  mainTouchArea: {
    flex: 1,
  },
  cardPressed: {
    opacity: 0.9,
  },
  thumbFrame: {
    width: '100%',
    aspectRatio: 4 / 3,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuOverlayButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  menuOverlayPressed: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
  },
  metaBox: {
    padding: 12,
    gap: 4,
  },
  nameText: {
    fontSize: 14,
    fontWeight: '700',
  },
  updatedText: {
    fontSize: 12,
    lineHeight: 16,
  },
});
