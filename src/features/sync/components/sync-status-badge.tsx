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
import { useSync } from '@/features/sync/sync-context';
import type { SyncVisualStatus } from '@/features/sync/types';
import { formatExactDateTime } from '@/shared/utils/relative-time';

export interface SyncStatusBadgeProps {
  compact?: boolean;
}

const STATUS_META: Record<
  SyncVisualStatus,
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    bg: string;
    border: string;
    fg: string;
  }
> = {
  synced: {
    label: 'Sincronizado',
    icon: 'cloud-done-outline',
    bg: '#ECFDF5',
    border: '#A7F3D0',
    fg: '#047857',
  },
  pending: {
    label: 'Pendente',
    icon: 'cloud-upload-outline',
    bg: '#EEF2FF',
    border: '#C7D2FE',
    fg: '#4F46E5',
  },
  offline: {
    label: 'Offline',
    icon: 'cloud-offline-outline',
    bg: '#F1F5F9',
    border: '#CBD5E1',
    fg: '#475569',
  },
  error: {
    label: 'Erro',
    icon: 'alert-circle-outline',
    bg: '#FEF2F2',
    border: '#FECACA',
    fg: '#B91C1C',
  },
};

/**
 * Indicador visível de estado de sincronização exigido pelo RF09:
 * exibe `Sincronizado`, `Pendente`, `Offline` ou `Erro`, e abre um popover
 * minimalista com detalhes e botão de retentativa manual ao ser tocado.
 */
export function SyncStatusBadge({ compact = false }: SyncStatusBadgeProps) {
  const {
    status,
    isSyncing,
    pendingCount,
    lastSyncedAt,
    lastError,
    triggerSyncNow,
  } = useSync();
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const meta = STATUS_META[status];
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

          <View style={styles.popoverCard}>
            <View style={styles.popoverHeader}>
              <View style={styles.titleRow}>
                <Ionicons name={meta.icon} size={18} color={meta.fg} />
                <Text style={styles.popoverTitle}>{meta.label}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setIsDetailsOpen(false)}
              >
                <Ionicons name="close" size={16} color="#64748B" />
              </Pressable>
            </View>

            <Text style={styles.popoverBody}>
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
              <Text style={styles.lastSyncCaption}>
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
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.14,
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
    color: '#0F172A',
  },
  popoverBody: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#475569',
  },
  lastSyncCaption: {
    fontSize: 11,
    color: '#94A3B8',
  },
  syncNowBtn: {
    height: 36,
    borderRadius: 11,
    backgroundColor: '#4F46E5',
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
