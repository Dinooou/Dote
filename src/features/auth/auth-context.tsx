import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { readPublicEnv } from '@/config/env';
import { getSupabaseClient } from '@/core/supabase/client';
import type { ProfileRow } from '@/core/supabase/database.types';
import {
  DELETE_ACCOUNT_EDGE_FUNCTION_NAME,
  executeAccountDeletionFlow,
} from '@/features/auth/account-deletion';
import { mapAuthErrorToMessage } from '@/features/auth/auth-errors';
import { purgeLocalAccountData } from '@/features/auth/local-account-cleanup';
import {
  type ForgotPasswordFormInput,
  type LoginFormInput,
  type RegisterFormInput,
  type ResetPasswordFormInput,
  resolveEmailConfirmationRedirectUrl,
  resolvePasswordResetRedirectUrl,
  validateForgotPasswordInput,
  validateLoginInput,
  validateRegisterInput,
  validateResetPasswordInput,
} from '@/features/auth/validation';

export interface SignInResult {
  errorMessage: string | null;
}

export interface SignUpResult {
  errorMessage: string | null;
  requiresEmailConfirmation: boolean;
}

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  displayName: string;
  isInitializing: boolean;
  isPasswordRecoveryPending: boolean;
  isEnvConfigured: boolean;
  missingEnvVars: string[];
  signIn: (input: LoginFormInput) => Promise<SignInResult>;
  signUp: (input: RegisterFormInput) => Promise<SignUpResult>;
  signOut: () => Promise<SignInResult>;
  requestPasswordReset: (
    input: ForgotPasswordFormInput,
  ) => Promise<SignInResult>;
  completePasswordReset: (
    input: ResetPasswordFormInput,
  ) => Promise<SignInResult>;
  cancelPasswordRecovery: () => void;
  deleteAccount: (rawConfirmation: string) => Promise<SignInResult>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveFallbackDisplayName(
  user: User | null,
  profile: ProfileRow | null,
): string {
  if (profile?.display_name && profile.display_name.trim().length > 0) {
    return profile.display_name.trim();
  }

  const metaName = user?.user_metadata?.display_name;
  if (typeof metaName === 'string' && metaName.trim().length > 0) {
    return metaName.trim();
  }

  const emailPrefix = user?.email?.split('@')[0]?.trim();
  if (emailPrefix && emailPrefix.length > 0) {
    return emailPrefix;
  }

  return 'Estudante';
}

function detectInitialRecoveryTokenInBrowserUrl(): boolean {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    !window.location
  ) {
    return false;
  }
  const hash = window.location.hash ?? '';
  const search = window.location.search ?? '';
  return hash.includes('type=recovery') || search.includes('type=recovery');
}

function clearAuthTokenHashFromBrowserUrl(): void {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.location?.hash === 'string' &&
    (window.location.hash.includes('access_token=') ||
      window.location.hash.includes('error_description='))
  ) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const envCheck = useMemo(() => readPublicEnv(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [isPasswordRecoveryPending, setIsPasswordRecoveryPending] =
    useState<boolean>(() => detectInitialRecoveryTokenInBrowserUrl());
  const [isInitializing, setIsInitializing] = useState<boolean>(
    envCheck.isValid,
  );

  const loadProfile = useCallback(
    async (userId: string) => {
      if (!envCheck.isValid) {
        return;
      }

      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .is('deleted_at', null)
          .maybeSingle();

        if (!error && data) {
          setProfile(data);
        }
      } catch {
        // Offline ao abrir o app no celular: mantém a sessão local ativa e usa
        // o fallback de nome a partir dos metadados do JWT persistido.
      }
    },
    [envCheck.isValid],
  );

  useEffect(() => {
    if (!envCheck.isValid) {
      setIsInitializing(false);
      return;
    }

    let isMounted = true;
    const hadRecoveryUrlOnBoot = detectInitialRecoveryTokenInBrowserUrl();
    if (hadRecoveryUrlOnBoot) {
      setIsPasswordRecoveryPending(true);
    }

    const supabase = getSupabaseClient();

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!isMounted) {
          return;
        }
        const initialSession = data.session ?? null;
        setSession(initialSession);
        if (initialSession?.user) {
          clearAuthTokenHashFromBrowserUrl();
          void loadProfile(initialSession.user.id);
        }
      })
      .catch(() => {
        if (isMounted) {
          setSession(null);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsInitializing(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) {
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoveryPending(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecoveryPending(false);
      }

      setSession(nextSession);
      if (nextSession?.user) {
        clearAuthTokenHashFromBrowserUrl();
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [envCheck.isValid, loadProfile]);

  const signIn = useCallback(
    async (input: LoginFormInput): Promise<SignInResult> => {
      const validation = validateLoginInput(input);
      if (!validation.isValid || !validation.data) {
        return { errorMessage: validation.errorMessage };
      }

      if (!envCheck.isValid) {
        return {
          errorMessage:
            'Ambiente Supabase não configurado. Verifique o arquivo .env.',
        };
      }

      try {
        const supabase = getSupabaseClient();
        const { error } = await supabase.auth.signInWithPassword({
          email: validation.data.email,
          password: validation.data.password,
        });

        if (error) {
          return { errorMessage: mapAuthErrorToMessage(error) };
        }

        setIsPasswordRecoveryPending(false);
        return { errorMessage: null };
      } catch (err) {
        return { errorMessage: mapAuthErrorToMessage(err) };
      }
    },
    [envCheck.isValid],
  );

  const signUp = useCallback(
    async (input: RegisterFormInput): Promise<SignUpResult> => {
      const validation = validateRegisterInput(input);
      if (!validation.isValid || !validation.data) {
        return {
          errorMessage: validation.errorMessage,
          requiresEmailConfirmation: false,
        };
      }

      if (!envCheck.isValid) {
        return {
          errorMessage:
            'Ambiente Supabase não configurado. Verifique o arquivo .env.',
          requiresEmailConfirmation: false,
        };
      }

      try {
        const supabase = getSupabaseClient();
        const currentOrigin =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.origin
            : null;

        const { data, error } = await supabase.auth.signUp({
          email: validation.data.email,
          password: validation.data.password,
          options: {
            emailRedirectTo: resolveEmailConfirmationRedirectUrl(currentOrigin),
            data: {
              display_name: validation.data.displayName,
            },
          },
        });

        if (error) {
          return {
            errorMessage: mapAuthErrorToMessage(error),
            requiresEmailConfirmation: false,
          };
        }

        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          return {
            errorMessage: 'Já existe uma conta cadastrada com este e-mail.',
            requiresEmailConfirmation: false,
          };
        }

        const requiresEmailConfirmation = Boolean(data.user && !data.session);

        return {
          errorMessage: null,
          requiresEmailConfirmation,
        };
      } catch (err) {
        return {
          errorMessage: mapAuthErrorToMessage(err),
          requiresEmailConfirmation: false,
        };
      }
    },
    [envCheck.isValid],
  );

  const signOut = useCallback(async (): Promise<SignInResult> => {
    setIsPasswordRecoveryPending(false);
    if (!envCheck.isValid) {
      return { errorMessage: null };
    }

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        return { errorMessage: mapAuthErrorToMessage(error) };
      }
      return { errorMessage: null };
    } catch (err) {
      return { errorMessage: mapAuthErrorToMessage(err) };
    }
  }, [envCheck.isValid]);

  const requestPasswordReset = useCallback(
    async (input: ForgotPasswordFormInput): Promise<SignInResult> => {
      const validation = validateForgotPasswordInput(input);
      if (!validation.isValid || !validation.data) {
        return { errorMessage: validation.errorMessage };
      }

      if (!envCheck.isValid) {
        return {
          errorMessage:
            'Ambiente Supabase não configurado. Verifique o arquivo .env.',
        };
      }

      try {
        const supabase = getSupabaseClient();
        const currentOrigin =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.origin
            : null;

        const { error } = await supabase.auth.resetPasswordForEmail(
          validation.data.email,
          {
            redirectTo: resolvePasswordResetRedirectUrl(currentOrigin),
          },
        );

        if (error) {
          return { errorMessage: mapAuthErrorToMessage(error) };
        }

        return { errorMessage: null };
      } catch (err) {
        return { errorMessage: mapAuthErrorToMessage(err) };
      }
    },
    [envCheck.isValid],
  );

  const completePasswordReset = useCallback(
    async (input: ResetPasswordFormInput): Promise<SignInResult> => {
      const validation = validateResetPasswordInput(input);
      if (!validation.isValid || !validation.data) {
        return { errorMessage: validation.errorMessage };
      }

      if (!envCheck.isValid) {
        return {
          errorMessage:
            'Ambiente Supabase não configurado. Verifique o arquivo .env.',
        };
      }

      try {
        const supabase = getSupabaseClient();
        const { error } = await supabase.auth.updateUser({
          password: validation.data.password,
        });

        if (error) {
          return { errorMessage: mapAuthErrorToMessage(error) };
        }

        setIsPasswordRecoveryPending(false);
        return { errorMessage: null };
      } catch (err) {
        return { errorMessage: mapAuthErrorToMessage(err) };
      }
    },
    [envCheck.isValid],
  );

  const cancelPasswordRecovery = useCallback(() => {
    setIsPasswordRecoveryPending(false);
  }, []);

  const deleteAccount = useCallback(
    async (rawConfirmation: string): Promise<SignInResult> => {
      if (!envCheck.isValid) {
        return {
          errorMessage:
            'Ambiente Supabase não configurado. Verifique o arquivo .env.',
        };
      }

      const supabase = getSupabaseClient();
      const currentUserId = session?.user?.id ?? null;

      return executeAccountDeletionFlow(rawConfirmation, {
        userId: currentUserId,
        invokeDeleteAccountFunction: async (payload) => {
          const response = await supabase.functions.invoke<{
            deleted?: boolean;
            error?: string;
          }>(DELETE_ACCOUNT_EDGE_FUNCTION_NAME, {
            method: 'POST',
            body: payload,
          });
          return {
            data: response.data ?? null,
            error: response.error ?? null,
          };
        },
        purgeLocalData: async (uid) => {
          await purgeLocalAccountData(uid);
        },
        signOutLocally: async () => {
          setIsPasswordRecoveryPending(false);
          await supabase.auth.signOut({ scope: 'local' });
          setSession(null);
          setProfile(null);
        },
      });
    },
    [envCheck.isValid, session?.user?.id],
  );

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [loadProfile, session?.user]);

  const user = session?.user ?? null;
  const displayName = useMemo(
    () => resolveFallbackDisplayName(user, profile),
    [profile, user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      displayName,
      isInitializing,
      isPasswordRecoveryPending,
      isEnvConfigured: envCheck.isValid,
      missingEnvVars: envCheck.missingVars,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      completePasswordReset,
      cancelPasswordRecovery,
      deleteAccount,
      refreshProfile,
    }),
    [
      cancelPasswordRecovery,
      completePasswordReset,
      deleteAccount,
      displayName,
      envCheck.isValid,
      envCheck.missingVars,
      isInitializing,
      isPasswordRecoveryPending,
      profile,
      refreshProfile,
      requestPasswordReset,
      session,
      signIn,
      signOut,
      signUp,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de um <AuthProvider>.');
  }
  return ctx;
}
