import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { SyncContextValue } from '@/features/sync/sync-context.types';

const SyncContext = createContext<SyncContextValue | null>(null);

/**
 * Na versão Web (que opera conectada diretamente ao Supabase conforme decisão fixa do projeto),
 * monitora o estado de conexão do navegador (`online` / `offline`) para alimentar o indicador RF09.
 */
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const triggerSyncNow = useCallback(async () => {
    // Na Web as gravações já ocorrem diretamente no Supabase
  }, []);

  const subscribeToRemoteUpdates = useCallback(() => {
    return () => undefined;
  }, []);

  const value = useMemo<SyncContextValue>(
    () => ({
      status: isOnline ? 'synced' : 'offline',
      isOnline,
      isSyncing: false,
      pendingCount: 0,
      lastSyncedAt: null,
      lastError: null,
      triggerSyncNow,
      subscribeToRemoteUpdates,
    }),
    [isOnline, subscribeToRemoteUpdates, triggerSyncNow],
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
