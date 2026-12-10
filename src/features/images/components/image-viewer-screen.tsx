import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/auth-context';
import { ImageActionsModal } from '@/features/images/components/image-actions-modal';
import { ImageNameModal } from '@/features/images/components/image-name-modal';
import { MoveImageModal } from '@/features/images/components/move-image-modal';
import { getImagesRepository } from '@/features/images/repository';
import type {
  DeletedImageSnapshot,
  ImageFolderTargetOption,
  ImageListItem,
} from '@/features/images/types';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { formatLastModifiedLabel } from '@/shared/utils/relative-time';
import { useNowTicker } from '@/shared/utils/use-now-ticker';

export interface ImageViewerScreenProps {
  imageId: string;
}

export function ImageViewerScreen({ imageId }: ImageViewerScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const now = useNowTicker(30_000);
  const repository = useMemo(() => getImagesRepository(), []);

  const [image, setImage] = useState<ImageListItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [moveOptions, setMoveOptions] = useState<ImageFolderTargetOption[]>([]);
  const [isLoadingMoveOptions, setIsLoadingMoveOptions] = useState(false);

  const pendingPurgeRef = useRef<DeletedImageSnapshot | null>(null);
  const ownerId = user?.id ?? null;

  useEffect(() => {
    return () => {
      const pending = pendingPurgeRef.current;
      if (pending && ownerId) {
        pendingPurgeRef.current = null;
        void repository.purgeDeletedImageBinaries({
          ownerId,
          snapshot: pending,
        });
      }
    };
  }, [ownerId, repository]);

  const loadImage = useCallback(async () => {
    if (!ownerId) {
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const loaded = await repository.getImageById({
        ownerId,
        imageId,
      });
      setImage(loaded);
      if (loaded) {
        navigation.setOptions({ title: loaded.name });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar a imagem.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [imageId, navigation, ownerId, repository]);

  useFocusEffect(
    useCallback(() => {
      void loadImage();
    }, [loadImage]),
  );

  const handleOpenMove = async (target: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    setIsMoveOpen(true);
    setIsLoadingMoveOptions(true);
    try {
      const opts = await repository.listTargetFoldersForMove({
        ownerId,
        currentFolderId: target.folderId,
      });
      setMoveOptions(opts);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar as pastas.',
      );
      setIsMoveOpen(false);
    } finally {
      setIsLoadingMoveOptions(false);
    }
  };

  const handleDelete = async (target: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    try {
      const snapshot = await repository.softDeleteImage({
        ownerId,
        imageId: target.id,
      });
      pendingPurgeRef.current = snapshot;
      router.replace({
        pathname: '/folder/[folderId]',
        params: { folderId: target.folderId },
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a imagem.',
      );
    }
  };

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.loadingText}>Carregando imagem...</Text>
      </View>
    );
  }

  if (!image) {
    return (
      <View style={styles.centered}>
        <Ionicons name="image-outline" size={44} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Imagem não encontrada</Text>
        <PrimaryButton
          title="Voltar"
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/');
            }
          }}
        />
      </View>
    );
  }

  const displayUri = image.fullImageUrl ?? image.thumbnailUrl;

  return (
    <View style={styles.screen}>
      <View style={styles.topMetaBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsActionsOpen(true)}
          onLongPress={() => setIsActionsOpen(true)}
          style={styles.metaTextWrap}
        >
          <Ionicons name="time-outline" size={15} color="#CBD5E1" />
          <Text numberOfLines={1} style={styles.metaText}>
            {formatLastModifiedLabel(image.effectiveUpdatedAt, now)}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Detalhes e opções da imagem"
          onPress={() => setIsActionsOpen(true)}
          style={({ pressed }) => [
            styles.optionsButton,
            pressed ? styles.optionsPressed : null,
          ]}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color="#F8FAFC" />
          <Text style={styles.optionsText}>Opções</Text>
        </Pressable>
      </View>

      {errorMessage ? (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      <View style={styles.canvasArea}>
        {displayUri ? (
          <Image
            source={{ uri: displayUri }}
            contentFit="contain"
            transition={150}
            style={styles.fullImage}
          />
        ) : (
          <Text style={styles.loadingText}>
            Arquivo de imagem indisponível.
          </Text>
        )}
      </View>

      <View style={styles.footerHintBar}>
        <Text style={styles.footerHintText}>
          {image.width} × {image.height} px · Na Fase 5, esta tela receberá
          zoom/arraste com 2 dedos e desenho Skia.
        </Text>
      </View>

      <ImageActionsModal
        image={isActionsOpen ? image : null}
        onClose={() => setIsActionsOpen(false)}
        onRename={() => setIsRenameOpen(true)}
        onMove={(target) => {
          void handleOpenMove(target);
        }}
        onDelete={(target) => {
          void handleDelete(target);
        }}
      />

      <ImageNameModal
        visible={isRenameOpen}
        initialName={image.name}
        onClose={() => setIsRenameOpen(false)}
        onSubmit={async (validName) => {
          if (!ownerId) {
            return;
          }
          await repository.renameImage({
            ownerId,
            imageId: image.id,
            newName: validName,
          });
          await loadImage();
        }}
      />

      <MoveImageModal
        visible={isMoveOpen}
        imageName={image.name}
        options={moveOptions}
        isLoadingOptions={isLoadingMoveOptions}
        onClose={() => setIsMoveOpen(false)}
        onSelectFolder={async (targetFolderId) => {
          if (!ownerId) {
            return;
          }
          await repository.moveImage({
            ownerId,
            imageId: image.id,
            targetFolderId,
          });
          router.replace({
            pathname: '/folder/[folderId]',
            params: { folderId: targetFolderId },
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  centered: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  loadingText: {
    fontSize: 15,
    color: '#CBD5E1',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  topMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#1E293B',
    gap: 12,
  },
  metaTextWrap: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    color: '#E2E8F0',
    fontWeight: '500',
  },
  optionsButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#334155',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  optionsPressed: {
    backgroundColor: '#475569',
  },
  optionsText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  errorBox: {
    margin: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
  },
  canvasArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  footerHintBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
  },
  footerHintText: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
  },
});
