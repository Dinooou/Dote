/**
 * Traduz códigos e mensagens de erro do Supabase Auth / rede para
 * mensagens claras e seguras em português do Brasil.
 */

export interface AuthErrorLike {
  code?: string;
  message?: string;
  status?: number;
}

export function mapAuthErrorToMessage(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'Não foi possível concluir a operação. Tente novamente.';
  }

  const authErr = error as AuthErrorLike;
  const code = authErr.code?.toLowerCase() ?? '';
  const message = authErr.message?.toLowerCase() ?? '';

  if (
    code === 'invalid_credentials' ||
    message.includes('invalid login credentials')
  ) {
    return 'E-mail ou senha incorretos.';
  }

  if (
    code === 'email_not_confirmed' ||
    message.includes('email not confirmed')
  ) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.';
  }

  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    message.includes('user already registered')
  ) {
    return 'Já existe uma conta cadastrada com este e-mail.';
  }

  if (code === 'weak_password' || message.includes('password should be at least')) {
    return 'A senha escolhida é muito fraca. Use pelo menos 6 caracteres.';
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    authErr.status === 429 ||
    message.includes('rate limit')
  ) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar novamente.';
  }

  if (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('networkerror')
  ) {
    return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  }

  if (code === 'signup_disabled' || message.includes('signups not allowed')) {
    return 'O cadastro de novas contas está temporariamente desativado.';
  }

  return 'Ocorreu um erro inesperado na autenticação. Tente novamente.';
}
