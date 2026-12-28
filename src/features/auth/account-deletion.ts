/**
 * Regras de negócio e orquestração da exclusão completa de conta e dados (Fase 9 — RNF06).
 *
 * A exclusão física em `auth.users` e no bucket privado `images` é executada na
 * Supabase Edge Function `delete-account` (mantendo a chave `service_role` restrita
 * ao servidor). Em seguida, o cliente limpa o cache local do dispositivo e encerra a sessão.
 */

export const ACCOUNT_DELETION_CONFIRMATION_WORD = 'EXCLUIR' as const;
export const DELETE_ACCOUNT_EDGE_FUNCTION_NAME = 'delete-account' as const;

export interface AccountDeletionValidation {
  isValid: boolean;
  normalizedConfirmation: string | null;
  errorMessage: string | null;
}

export function validateAccountDeletionConfirmation(
  rawConfirmation: string,
): AccountDeletionValidation {
  const normalized = rawConfirmation.trim().toUpperCase();
  if (normalized !== ACCOUNT_DELETION_CONFIRMATION_WORD) {
    return {
      isValid: false,
      normalizedConfirmation: null,
      errorMessage: `Digite a palavra "${ACCOUNT_DELETION_CONFIRMATION_WORD}" no campo de confirmação para habilitar a exclusão.`,
    };
  }

  return {
    isValid: true,
    normalizedConfirmation: ACCOUNT_DELETION_CONFIRMATION_WORD,
    errorMessage: null,
  };
}

export interface EdgeFunctionInvokeResult {
  data: { deleted?: boolean; error?: string } | null;
  error: unknown;
}

export interface AccountDeletionDependencies {
  userId: string | null;
  invokeDeleteAccountFunction: (payload: {
    confirmation: string;
  }) => Promise<EdgeFunctionInvokeResult>;
  purgeLocalData: (userId: string) => Promise<void>;
  signOutLocally: () => Promise<void>;
}

function mapDeleteAccountFunctionError(error: unknown, dataError?: string): string {
  if (dataError && dataError.trim().length > 0) {
    return dataError.trim();
  }

  if (error && typeof error === 'object') {
    const errObj = error as {
      message?: string;
      status?: number;
      context?: { status?: number };
    };
    const msg = (errObj.message ?? '').toLowerCase();
    const status = errObj.status ?? errObj.context?.status;

    if (
      status === 404 ||
      msg.includes('requested function was not found') ||
      msg.includes('function not found')
    ) {
      return 'A função de servidor "delete-account" ainda não foi publicada no Supabase. Publique a Edge Function e tente novamente.';
    }

    if (
      msg.includes('network request failed') ||
      msg.includes('failed to fetch') ||
      msg.includes('failed to send a request to the edge function')
    ) {
      return 'Sem conexão com o servidor para excluir a conta. Conecte-se à internet e tente novamente.';
    }

    if (status === 401) {
      return 'Sua sessão expirou. Saia, entre novamente e repita a operação.';
    }
  }

  return 'Não foi possível excluir a conta no servidor neste momento. Tente novamente.';
}

export async function executeAccountDeletionFlow(
  rawConfirmation: string,
  deps: AccountDeletionDependencies,
): Promise<{ errorMessage: string | null }> {
  const check = validateAccountDeletionConfirmation(rawConfirmation);
  if (!check.isValid || !check.normalizedConfirmation) {
    return { errorMessage: check.errorMessage };
  }

  if (!deps.userId) {
    return {
      errorMessage: 'Nenhum usuário autenticado encontrado para exclusão.',
    };
  }

  try {
    const { data, error } = await deps.invokeDeleteAccountFunction({
      confirmation: check.normalizedConfirmation,
    });

    if (error || !data?.deleted) {
      return {
        errorMessage: mapDeleteAccountFunctionError(error, data?.error),
      };
    }
  } catch (err) {
    return {
      errorMessage: mapDeleteAccountFunctionError(err),
    };
  }

  // Após exclusão confirmada no servidor, limpa o SQLite/arquivos locais e a sessão local
  await deps.purgeLocalData(deps.userId).catch(() => undefined);
  await deps.signOutLocally().catch(() => undefined);

  return { errorMessage: null };
}
