import * as FileSystem from 'expo-file-system/legacy';
import { getLocalDatabase } from '@/core/db/sqlite.native';
import { getOwnerImagesDirUri } from '@/features/images/sqlite-images-repository.native';

/**
 * Remove permanentemente do aparelho Android todos os registros SQLite
 * (`annotations`, `images`, `folders`, `sync_outbox`, `sync_meta`) e todos os
 * arquivos de imagem em cache pertencentes ao usuário que excluiu sua conta (RNF06).
 */
export async function purgeLocalAccountData(ownerId: string): Promise<void> {
  if (!ownerId) {
    return;
  }

  try {
    const db = await getLocalDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(`DELETE FROM sync_outbox WHERE owner_id = ?`, [
        ownerId,
      ]);
      await db.runAsync(`DELETE FROM sync_meta WHERE owner_id = ?`, [ownerId]);
      await db.runAsync(`DELETE FROM annotations WHERE owner_id = ?`, [
        ownerId,
      ]);
      await db.runAsync(`DELETE FROM images WHERE owner_id = ?`, [ownerId]);
      await db.runAsync(`DELETE FROM folders WHERE owner_id = ?`, [ownerId]);
    });
  } catch {
    // Segue para limpar os arquivos locais mesmo se o banco ainda não tiver sido aberto
  }

  try {
    const ownerDirUri = getOwnerImagesDirUri(ownerId);
    await FileSystem.deleteAsync(ownerDirUri, { idempotent: true });
  } catch {
    // Ignora caso o diretório de imagens ainda não exista no aparelho
  }
}
