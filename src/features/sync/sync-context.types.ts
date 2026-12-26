import type { SyncStateSnapshot } from '@/features/sync/types';

export interface SyncContextValue extends SyncStateSnapshot {
  triggerSyncNow: () => Promise<void>;
  subscribeToRemoteUpdates: (listener: () => void) => () => void;
}
