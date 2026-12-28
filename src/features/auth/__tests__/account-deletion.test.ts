import { describe, expect, it, jest } from '@jest/globals';
import {
  ACCOUNT_DELETION_CONFIRMATION_WORD,
  executeAccountDeletionFlow,
  validateAccountDeletionConfirmation,
} from '../account-deletion';

describe('Fase 9 — Exclusão completa de conta e dados (account-deletion.ts / RNF06)', () => {
  it('exige digitação explícita da palavra EXCLUIR para liberar o botão destrutivo', () => {
    expect(validateAccountDeletionConfirmation('').isValid).toBe(false);
    expect(validateAccountDeletionConfirmation('DELETAR').isValid).toBe(false);
    expect(validateAccountDeletionConfirmation('excluir conta').isValid).toBe(
      false,
    );

    const valid = validateAccountDeletionConfirmation('  excluir ');
    expect(valid).toEqual({
      isValid: true,
      normalizedConfirmation: ACCOUNT_DELETION_CONFIRMATION_WORD,
      errorMessage: null,
    });
  });

  it('bloqueia chamada de rede quando a confirmação não foi digitada ou não há sessão', async () => {
    const invokeSpy = jest.fn<
      (payload: { confirmation: string }) => Promise<{
        data: { deleted?: boolean; error?: string } | null;
        error: unknown;
      }>
    >();
    const purgeSpy = jest.fn<(uid: string) => Promise<void>>();
    const signOutSpy = jest.fn<() => Promise<void>>();

    const wrongWord = await executeAccountDeletionFlow('errado', {
      userId: 'user-123',
      invokeDeleteAccountFunction: invokeSpy,
      purgeLocalData: purgeSpy,
      signOutLocally: signOutSpy,
    });

    expect(wrongWord.errorMessage).toMatch(/EXCLUIR/);
    expect(invokeSpy).not.toHaveBeenCalled();

    const missingUser = await executeAccountDeletionFlow('EXCLUIR', {
      userId: null,
      invokeDeleteAccountFunction: invokeSpy,
      purgeLocalData: purgeSpy,
      signOutLocally: signOutSpy,
    });

    expect(missingUser.errorMessage).toMatch(/Nenhum usuário autenticado/);
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it('orienta claramente caso a Edge Function delete-account ainda não tenha sido publicada (404) ou esteja offline', async () => {
    const notDeployed = await executeAccountDeletionFlow('EXCLUIR', {
      userId: 'user-123',
      invokeDeleteAccountFunction: async () => ({
        data: null,
        error: { status: 404, message: 'Requested function was not found' },
      }),
      purgeLocalData: async () => undefined,
      signOutLocally: async () => undefined,
    });

    expect(notDeployed.errorMessage).toMatch(/ainda não foi publicada/);

    const offline = await executeAccountDeletionFlow('EXCLUIR', {
      userId: 'user-123',
      invokeDeleteAccountFunction: async () => ({
        data: null,
        error: new Error('Failed to send a request to the Edge Function'),
      }),
      purgeLocalData: async () => undefined,
      signOutLocally: async () => undefined,
    });

    expect(offline.errorMessage).toMatch(/Sem conexão com o servidor/);
  });

  it('invoca a Edge Function, limpa SQLite/arquivos locais do aparelho e encerra a sessão local quando o servidor confirma', async () => {
    const steps: string[] = [];

    const result = await executeAccountDeletionFlow('  excluir  ', {
      userId: 'user-abc-999',
      invokeDeleteAccountFunction: async (payload) => {
        steps.push(`edge:${payload.confirmation}`);
        return {
          data: { deleted: true },
          error: null,
        };
      },
      purgeLocalData: async (uid) => {
        steps.push(`purge:${uid}`);
      },
      signOutLocally: async () => {
        steps.push('signout:local');
      },
    });

    expect(result.errorMessage).toBeNull();
    expect(steps).toEqual([
      'edge:EXCLUIR',
      'purge:user-abc-999',
      'signout:local',
    ]);
  });
});
