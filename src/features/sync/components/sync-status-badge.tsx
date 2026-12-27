import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreferences } from '@/features/settings/preferences-context';
import { useSync } from '@/features/sync/sync-context';
import type { SyncVisualStatus } from '@/features/sync/types';
import { formatExactDateTime } from '@/shared/utils/relative-time';

export interface SyncStatusBadgeProps {
  compact?: boolean;
}

interface StatusPalette {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  bg: string;
  border: string;
  fg: string;
}

function getStatusMeta(
  status: SyncVisualStatus,
  isDark: boolean,
): StatusPalette {
  if (isDark) {
    switch (status) {
      case 'synced':
        return {
          label: 'Sincronizado',
          icon: 'cloud-done-outline',
          bg: 'rgba(16, 185, 129, 0.16)',
          border: 'rgba(52, 211, 153, 0.35)',
          fg: '#6EE7B7',
        };
      case 'pending':
        return {
          label: 'Pendente',
          icon: 'cloud-upload-outline',
          bg: 'rgba(99, 102, 241, 0.2)',
          border: 'rgba(129, 140, 248, 0.42)',
          fg: '#A5B4FC',
        };
      case 'offline':
        return {
          label: 'Offline',
          icon: 'cloud-offline-outline',
          bg: '#273549',
          border: '#475569',
          fg: '#CBD5E1',
        };
      case 'error':
        return {
          label: 'Erro',
          icon: 'alert-circle-outline',
          bg: 'rgba(225, 29, 72, 0.18)',
          border: 'rgba(251, 113, 133, 0.38)',
          fg: '#FDA4AF',
        };
    }
  }

  switch (status) {
    case 'synced':
      return {
        label: 'Sincronizado',
        icon: 'cloud-done-outline',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        fg: '#047857',
      };
    case 'pending':
      return {
        label: 'Pendente',
        icon: 'cloud-upload-outline',
        bg: '#EEF2FF',
        border: '#C7D2FE',
        fg: '#4F46E5',
      };
    case 'offline':
      return {
        label: 'Offline',
        icon: 'cloud-offline-outline',
        bg: '#F1F5F9',
        border: '#CBD5E1',
        fg: '#475569',
      };
    case 'error':
      return {
        label: 'Erro',
        icon: 'alert-circle-outline',
        bg: '#FEF2F2',
        border: '#FECACA',
        fg: '#B91C1C',
      };
  }
}

/**
 * Indicador visível de estado de sincronização exigido pelo RF09:
 * exibe `Sincronizado`, `Pendente`, `Offline` ou `Erro`, e abre um popover
 * minimalista com detalhes e botão de retentativa manual ao ser tocado.
 */
export function SyncStatusBadge({ compact = false }: SyncStatusBadgeProps) {
  const { colors, isDark } = usePreferences();
  const {
    status,
    isSyncing,
    pendingCount,
    lastSyncedAt,
    lastError,
    triggerSyncNow,
  } = useSync();
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const meta = getStatusMeta(status, isDark);
  const displayLabel =
    status === 'pending' && pendingCount > 0
      ? compact
        ? `${pendingCount}`
        : `Pendente (${pendingCount})`
      : compact && status === 'synced'
        ? 'Sync'
        : meta.label;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Estado de sincronização: ${meta.label}`}
        onPress={() => setIsDetailsOpen(true)}
        style={({ pressed }) => [
          styles.pill,
          compact ? styles.pillCompact : null,
          {
            backgroundColor: meta.bg,
            borderColor: meta.border,
          },
          pressed ? styles.pillPressed : null,
        ]}
      >
        {isSyncing ? (
          <ActivityIndicator size={12} color={meta.fg} />
        ) : (
          <Ionicons name={meta.icon} size={14} color={meta.fg} />
        )}
        <Text
          numberOfLines={1}
          style={[styles.pillText, { color: meta.fg }]}
        >
          {displayLabel}
        </Text>
      </Pressable>

      <Modal
        visible={isDetailsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDetailsOpen(false)}
      >
        <View style={styles.overlayArea}>
          <Pressable
            accessibilityLabel="Fechar detalhes de sincronização"
            onPress={() => setIsDetailsOpen(false)}
            style={StyleSheet.absoluteFill}
          />

          <View
            style={[
              styles.popoverCard,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.popoverHeader}>
              <View style={styles.titleRow}>
                <Ionicons name={meta.icon} size={18} color={meta.fg} />
                <Text
                  style={[styles.popoverTitle, { color: colors.textPrimary }]}
                >
                  {meta.label}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setIsDetailsOpen(false)}
              >
                <Ionicons name="close" size={16} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text
              style={[styles.popoverBody, { color: colors.textSecondary }]}
            >
              {status === 'synced'
                ? 'Suas pastas, imagens e marcações estão sincronizadas com a nuvem.'
                : status === 'offline'
                  ? Platform.OS === 'web'
                    ? 'Sem conexão com a internet. A versão Web requer conexão ativa para salvar alterações.'
                    : `Modo offline ativo no aparelho.${pendingCount > 0 ? ` Há ${pendingCount} alteração(ões) guardada(s) localmente que subirão sozinhas assim que a internet voltar.` : ' Você pode abrir conteúdos baixados, criar pastas, importar fotos e desenhar normalmente.'}`
                  : status === 'error'
                    ? `Falha na última tentativa: ${lastError ?? 'erro de rede'}. O aplicativo tentará novamente em segundo plano.`
                    : `Enviando ${pendingCount > 0 ? `${pendingCount} pendência(s)` : 'alterações'} em segundo plano...`}
            </Text>

            {lastSyncedAt ? (
              <Text
                style={[styles.lastSyncCaption, { color: colors.textMuted }]}
              >
                Última sincronização: {formatExactDateTime(lastSyncedAt)}
              </Text>
            ) : null}

            {Platform.OS !== 'web' ? (
              <Pressable
                accessibilityRole="button"
                disabled={isSyncing || status === 'offline'}
                onPress={() => {
                  void triggerSyncNow();
                }}
                style={({ pressed }) => [
                  styles.syncNowBtn,
                  { backgroundColor: colors.accent },
                  isSyncing || status === 'offline'
                    ? styles.syncNowBtnDisabled
                    : null,
                  pressed ? styles.pillPressed : null,
                ]}
              >
                <Ionicons name="sync-outline" size={15} color="#FFFFFF" />
                <Text style={styles.syncNowBtnText}>
                  {isSyncing ? 'Sincronizando...' : 'Sincronizar agora'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillCompact: {
    height: 30,
    paddingHorizontal: 8,
  },
  pillPressed: {
    opacity: 0.8,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  overlayArea: {
    flex: 1,
    backgroundColor: 'transparent',
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 64,
    paddingHorizontal: 16,
  },
  popoverCard: {
    width: '100%',
    maxWidth: 304,
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    shadowColor: '#020617',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  popoverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  popoverTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  popoverBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  lastSyncCaption: {
    fontSize: 11,
  },
  syncNowBtn: {
    height: 36,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  syncNowBtnDisabled: {
    opacity: 0.45,
  },
  syncNowBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
