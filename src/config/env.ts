/**
 * Leitura e validação centralizada das variáveis de ambiente públicas do Expo.
 *
 * Apenas variáveis com prefixo `EXPO_PUBLIC_` são embutidas no bundle do cliente.
 * Chaves secretas (como `service_role` do Supabase) NUNCA devem existir no cliente.
 */
export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface EnvValidationResult {
  isValid: boolean;
  env: PublicEnv | null;
  missingVars: string[];
}

/**
 * Valida um dicionário de variáveis de ambiente (por padrão `process.env`)
 * sem lançar exceção fatal na inicialização da Fase 0/1, permitindo exibir
 * mensagens claras de diagnóstico caso o desenvolvedor esqueça de criar o `.env`.
 */
export function readPublicEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): EnvValidationResult {
  const supabaseUrl = rawEnv.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const supabaseAnonKey = rawEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

  const missingVars: string[] = [];

  if (!supabaseUrl) {
    missingVars.push('EXPO_PUBLIC_SUPABASE_URL');
  }
  if (!supabaseAnonKey) {
    missingVars.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
  }

  if (missingVars.length > 0) {
    return {
      isValid: false,
      env: null,
      missingVars,
    };
  }

  return {
    isValid: true,
    env: {
      supabaseUrl,
      supabaseAnonKey,
    },
    missingVars: [],
  };
}

/**
 * Obtém as variáveis públicas exigindo que estejam configuradas.
 * Lança um erro explicativo em português caso alguma esteja ausente.
 */
export function requirePublicEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): PublicEnv {
  const result = readPublicEnv(rawEnv);

  if (!result.isValid || !result.env) {
    throw new Error(
      `Variáveis de ambiente obrigatórias ausentes: ${result.missingVars.join(', ')}. ` +
        'Copie o arquivo .env.example para .env e preencha os valores do projeto Supabase.',
    );
  }

  return result.env;
}
