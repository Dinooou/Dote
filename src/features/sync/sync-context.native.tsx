import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { subscribeToLocalMutations } from '@/core/db/mutation-events';
import { useAuth } from '@/features/auth/auth-context';
import { SqliteSyncStore } from '@/features/sync/sqlite-sync-store.native';
import { SupabaseSyncTransport } from '@/features/sync/supabase-sync-transport.native';
import {
  computeBackoffDelayMs,
  deriveSyncVisualStatus,
  runSyncCycle,
} from '@/features/sync/sync-algorithms';
import type { SyncContextValue } from '@/features/sync/sync-context.types';

const MUTATION_DEBOUNCE_MS = 1_200;

const SyncContext = createContext<SyncContextValue | null>(null);

function isNetworkOnline(state: Network.NetworkState): boolean {
  if (state.isConnected === false) {
    return false;
  }
  if (state.isInternetReachable === false) {
    return false;
  }
  return Boolean(state.isConnected);
}

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const ownerId = user?.id ?? null;

  const store = useMemo(() => new SqliteSyncStore(), []);
  const transport = useMemo(() => new SupabaseSyncTransport(), []);

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const isOnlineRef = useRef<boolean>(true);
  const isWifiRef = useRef<boolean>(false);
  const mutexRunningRef = useRef<boolean>(false);
  const rerunRequestedRef = useRef<boolean>(false);
  const consecutiveFailuresRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteListenersRef = useRef<Set<() => void>>(new Set());

  const subscribeToRemoteUpdates = useCallback(
    (listener: () => void): (() => void) => {
      remoteListenersRef.current.add(listener);
      return () => {
        remoteListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const notifyRemoteUpdates = useCallback(() => {
    for (const fn of remoteListenersRef.current) {
      try {
        fn();
      } catch {
        // Isola ouvintes
      }
    }
  }, []);

  const refreshCountsAndMeta = useCallback(
    async (uid: string) => {
      const [count, syncedTs] = await Promise.all([
        store.countOutbox(uid),
        store.getMeta(uid, 'last_synced_at'),
      ]);
      setPendingCount(count);
      setLastSyncedAt(syncedTs);
    },
    [store],
  );

  const executeSync = useCallback(async () => {
    if (!ownerId) {
      return;
    }

    await refreshCountsAndMeta(ownerId);

    if (!isOnlineRef.current) {
      return;
    }

    if (mutexRunningRef.current) {
      rerunRequestedRef.current = true;
      return;
    }

    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    mutexRunningRef.current = true;
    setIsSyncing(true);

    try {
      const result = await runSyncCycle({
        ownerId,
        isWifi: isWifiRef.current,
        store,
        transport,
      });

      consecutiveFailuresRef.current = 0;
      setLastError(null);
      await refreshCountsAndMeta(ownerId);

      if (result.didApplyRemoteChanges || result.healedFolderCyclesCount > 0) {
        notifyRemoteUpdates();
      }
    } catch (err) {
      consecutiveFailuresRef.current += 1;
      const friendly =
        err instanceof Error
          ? err.message
          : 'Não foi possível sincronizar com a nuvem no momento.';
      setLastError(friendly);
      await refreshCountsAndMeta(ownerId);

      if (isOnlineRef.current) {
        const delayMs = computeBackoffDelayMs(consecutiveFailuresRef.current);
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          void executeSync();
        }, delayMs);
      }
    } finally {
      mutexRunningRef.current = false;
      setIsSyncing(false);

      if (rerunRequestedRef.current && isOnlineRef.current) {
        rerunRequestedRef.current = false;
        void executeSync();
      } else {
        rerunRequestedRef.current = false;
      }
    }
  }, [notifyRemoteUpdates, ownerId, refreshCountsAndMeta, store, transport]);

  const scheduleDebouncedSync = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void executeSync();
    }, MUTATION_DEBOUNCE_MS);
  }, [executeSync]);

  // 1. Monitora conectividade via expo-network (RF08 e RF09)
  useEffect(() => {
    let mounted = true;

    const applyNetworkState = (netState: Network.NetworkState) => {
      if (!mounted) {
        return;
      }
      const nextOnline = isNetworkOnline(netState);
      const nextWifi = netState.type === Network.NetworkStateType.WIFI;
      const wasOffline = !isOnlineRef.current;

      isOnlineRef.current = nextOnline;
      isWifiRef.current = nextWifi;
      setIsOnline(nextOnline);

      if (nextOnline && wasOffline) {
        consecutiveFailuresRef.current = 0;
        void executeSync();
      }
    };

    void Network.getNetworkStateAsync().then(applyNetworkState);
    const sub = Network.addNetworkStateListener(applyNetworkState);

    return () => {
      mounted = false;
      sub.remove();
    };
  }, [executeSync]);

  // 2. Sincroniza ao abrir sessão autenticada e ao voltar o app para primeiro plano
  useEffect(() => {
    if (!ownerId) {
      setPendingCount(0);
      setLastError(null);
      return;
    }

    void executeSync();

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void executeSync();
      }
    });

    const unsubMutations = subscribeToLocalMutations((mutatedOwnerId) => {
      if (mutatedOwnerId === ownerId) {
        void refreshCountsAndMeta(ownerId);
        scheduleDebouncedSync();
      }
    });

    return () => {
      appSub.remove();
      unsubMutations();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [executeSync, ownerId, refreshCountsAndMeta, scheduleDebouncedSync]);

  const status = deriveSyncVisualStatus({
    isOnline,
    isSyncing,
    pendingCount,
    lastError,
  });

  const value = useMemo<SyncContextValue>(
    () => ({
      status,
      isOnline,
      isSyncing,
      pendingCount,
      lastSyncedAt,
      lastError,
      triggerSyncNow: executeSync,
      subscribeToRemoteUpdates,
    }),
    [
      executeSync,
      isOnline,
      isSyncing,
      lastError,
      lastSyncedAt,
      pendingCount,
      status,
      subscribeToRemoteUpdates,
    ],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync deve ser utilizado dentro de um <SyncProvider>.');
  }
  return ctx;
}
