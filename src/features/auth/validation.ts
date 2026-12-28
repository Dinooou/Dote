/**
 * Validações puras de formulários de autenticação (Login, Cadastro,
 * Recuperação de Senha e Redefinição de Senha).
 *
 * Separadas da camada visual React para permitir testes unitários rápidos
 * e mensagens consistentes em português do Brasil.
 */

import { APP_META } from '@/config/app-meta';

export interface LoginFormInput {
  email: string;
  password: string;
}

export interface RegisterFormInput {
  displayName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface ForgotPasswordFormInput {
  email: string;
}

export interface ResetPasswordFormInput {
  password: string;
  confirmPassword: string;
}

export interface ValidationResult<TNormalized> {
  isValid: boolean;
  errorMessage: string | null;
  data: TNormalized | null;
}

export interface NormalizedLoginData {
  email: string;
  password: string;
}

export interface NormalizedRegisterData {
  displayName: string;
  email: string;
  password: string;
}

export interface NormalizedForgotPasswordData {
  email: string;
}

export interface NormalizedResetPasswordData {
  password: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;
const MIN_DISPLAY_NAME_LENGTH = 2;
const MAX_DISPLAY_NAME_LENGTH = 120;

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

/**
 * Determina a URL HTTPS pública para onde o link de confirmação de e-mail do Supabase
 * deve redirecionar o usuário (nunca enviando para `http://localhost` inacessível).
 */
export function resolveEmailConfirmationRedirectUrl(
  browserOrigin?: string | null,
): string {
  if (browserOrigin && browserOrigin.startsWith('https://')) {
    return browserOrigin.replace(/\/+$/, '');
  }
  return APP_META.webUrl.replace(/\/+$/, '');
}

/**
 * Determina a URL HTTPS pública da rota `/reset-password` para o e-mail de
 * recuperação de senha (funcionando tanto na Web quanto ao abrir o e-mail pelo celular).
 */
export function resolvePasswordResetRedirectUrl(
  browserOrigin?: string | null,
): string {
  const baseUrl = resolveEmailConfirmationRedirectUrl(browserOrigin);
  return `${baseUrl}/reset-password`;
}

export function validateLoginInput(
  input: LoginFormInput,
): ValidationResult<NormalizedLoginData> {
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (!email) {
    return {
      isValid: false,
      errorMessage: 'Informe o seu e-mail.',
      data: null,
    };
  }

  if (!SIMPLE_EMAIL_REGEX.test(email)) {
    return {
      isValid: false,
      errorMessage: 'Informe um endereço de e-mail válido.',
      data: null,
    };
  }

  if (!password) {
    return {
      isValid: false,
      errorMessage: 'Informe a sua senha.',
      data: null,
    };
  }

  return {
    isValid: true,
    errorMessage: null,
    data: { email, password },
  };
}

export function validateRegisterInput(
  input: RegisterFormInput,
): ValidationResult<NormalizedRegisterData> {
  const displayName = input.displayName.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;
  const confirmPassword = input.confirmPassword;

  if (displayName.length < MIN_DISPLAY_NAME_LENGTH) {
    return {
      isValid: false,
      errorMessage: `Informe seu nome (mínimo de ${MIN_DISPLAY_NAME_LENGTH} caracteres).`,
      data: null,
    };
  }

  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      isValid: false,
      errorMessage: `O nome deve ter no máximo ${MAX_DISPLAY_NAME_LENGTH} caracteres.`,
      data: null,
    };
  }

  if (!email) {
    return {
      isValid: false,
      errorMessage: 'Informe o seu e-mail.',
      data: null,
    };
  }

  if (!SIMPLE_EMAIL_REGEX.test(email)) {
    return {
      isValid: false,
      errorMessage: 'Informe um endereço de e-mail válido.',
      data: null,
    };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      isValid: false,
      errorMessage: `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      data: null,
    };
  }

  if (password !== confirmPassword) {
    return {
      isValid: false,
      errorMessage: 'A confirmação de senha não confere com a senha digitada.',
      data: null,
    };
  }

  return {
    isValid: true,
    errorMessage: null,
    data: {
      displayName,
      email,
      password,
    },
  };
}

export function validateForgotPasswordInput(
  input: ForgotPasswordFormInput,
): ValidationResult<NormalizedForgotPasswordData> {
  const email = normalizeEmail(input.email);

  if (!email) {
    return {
      isValid: false,
      errorMessage: 'Informe o e-mail da sua conta.',
      data: null,
    };
  }

  if (!SIMPLE_EMAIL_REGEX.test(email)) {
    return {
      isValid: false,
      errorMessage: 'Informe um endereço de e-mail válido.',
      data: null,
    };
  }

  return {
    isValid: true,
    errorMessage: null,
    data: { email },
  };
}

export function validateResetPasswordInput(
  input: ResetPasswordFormInput,
): ValidationResult<NormalizedResetPasswordData> {
  const password = input.password;
  const confirmPassword = input.confirmPassword;

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      isValid: false,
      errorMessage: `A nova senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      data: null,
    };
  }

  if (password !== confirmPassword) {
    return {
      isValid: false,
      errorMessage: 'A confirmação de senha não confere com a nova senha.',
      data: null,
    };
  }

  return {
    isValid: true,
    errorMessage: null,
    data: { password },
  };
}
