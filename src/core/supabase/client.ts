import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { requirePublicEnv } from '@/config/env';
import type { Database } from '@/core/supabase/database.types';
import { createPlatformAuthStorage } from '@/features/auth/session-storage';

let cachedClient: SupabaseClient<Database> | null = null;
let appStateListenerRegistered = false;

/**
 * Retorna a instância única (singleton) do cliente Supabase tipado com `<Database>`.
 *
 * A inicialização é preguiçosa (*lazy*) para que testes unitários e telas de
 * diagnóstico possam importar módulos sem falhar caso o `.env` não esteja presente.
 */
export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) {
    return cachedClient;
  }

  const { supabaseUrl, supabaseAnonKey } = requirePublicEnv();

  const client = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: createPlatformAuthStorage(),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });

  if (Platform.OS !== 'web' && !appStateListenerRegistered) {
    appStateListenerRegistered = true;
    AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void client.auth.startAutoRefresh();
      } else {
        void client.auth.stopAutoRefresh();
      }
    });
  }

  cachedClient = client;
  return client;
}
