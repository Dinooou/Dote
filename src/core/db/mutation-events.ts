export type LocalMutationListener = (ownerId: string) => void;

const mutationListeners = new Set<LocalMutationListener>();

export function subscribeToLocalMutations(
  listener: LocalMutationListener,
): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

export function notifyLocalMutation(ownerId: string): void {
  for (const listener of mutationListeners) {
    try {
      listener(ownerId);
    } catch {
      // Isola falhas de ouvintes para nunca interromper transações SQLite
    }
  }
}
