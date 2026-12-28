/**
 * Na versão Web (online-only), não há banco SQLite local nem arquivos persistidos
 * em sistema de arquivos nativo para remover além da própria sessão do Supabase Auth.
 */
export async function purgeLocalAccountData(_ownerId: string): Promise<void> {
  // No-op na Web
}
