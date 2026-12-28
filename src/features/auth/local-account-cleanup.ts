/**
 * Contrato multiplataforma para limpeza de dados locais (SQLite + cache de imagens)
 * após a exclusão definitiva da conta do usuário (RNF06).
 *
 * O Metro/Jest resolve automaticamente `.native.ts` no Android/iOS e `.web.ts` na Web.
 */
export async function purgeLocalAccountData(_ownerId: string): Promise<void> {
  // Fallback neutro para testes unitários sem resolução específica de plataforma
}
