import { describe, expect, it } from '@jest/globals';
import { APP_META } from '@/config/app-meta';
import { mapAuthErrorToMessage } from '../auth-errors';
import {
  resolveEmailConfirmationRedirectUrl,
  resolvePasswordResetRedirectUrl,
  validateForgotPasswordInput,
  validateLoginInput,
  validateRegisterInput,
  validateResetPasswordInput,
} from '../validation';

describe('Validação de formulários de autenticação (validation.ts)', () => {
  it('normaliza e-mail e aceita credenciais válidas no login', () => {
    const res = validateLoginInput({
      email: '  Estudante@UFAM.edu.br ',
      password: '123',
    });

    expect(res.isValid).toBe(true);
    expect(res.data).toEqual({
      email: 'estudante@ufam.edu.br',
      password: '123',
    });
  });

  it('rejeita e-mail inválido ou senha vazia no login', () => {
    expect(
      validateLoginInput({ email: 'invalido', password: '123' }).isValid,
    ).toBe(false);
    expect(
      validateLoginInput({ email: 'a@b.com', password: '' }).isValid,
    ).toBe(false);
  });

  it('valida nome, senha mínima de 6 caracteres e confirmação no cadastro', () => {
    expect(
      validateRegisterInput({
        displayName: 'A',
        email: 'ana@ufam.edu.br',
        password: '123456',
        confirmPassword: '123456',
      }).errorMessage,
    ).toMatch(/mínimo de 2 caracteres/);

    expect(
      validateRegisterInput({
        displayName: 'Ana Clara',
        email: 'ana@ufam.edu.br',
        password: '12345',
        confirmPassword: '12345',
      }).errorMessage,
    ).toMatch(/pelo menos 6 caracteres/);

    expect(
      validateRegisterInput({
        displayName: 'Ana Clara',
        email: 'ana@ufam.edu.br',
        password: '123456',
        confirmPassword: '654321',
      }).errorMessage,
    ).toMatch(/não confere/);

    const valid = validateRegisterInput({
      displayName: '  Ana Clara  ',
      email: '  ANA@ufam.edu.br ',
      password: '123456',
      confirmPassword: '123456',
    });

    expect(valid.isValid).toBe(true);
    expect(valid.data).toEqual({
      displayName: 'Ana Clara',
      email: 'ana@ufam.edu.br',
      password: '123456',
    });
  });

  it('valida solicitação de recuperação de senha e formulário de nova senha (Fase 9)', () => {
    expect(validateForgotPasswordInput({ email: '   ' }).isValid).toBe(false);
    expect(validateForgotPasswordInput({ email: 'invalido' }).isValid).toBe(
      false,
    );
    expect(
      validateForgotPasswordInput({ email: '  ALUNO@UFAM.EDU.BR ' }),
    ).toEqual({
      isValid: true,
      errorMessage: null,
      data: { email: 'aluno@ufam.edu.br' },
    });

    expect(
      validateResetPasswordInput({
        password: '12345',
        confirmPassword: '12345',
      }).errorMessage,
    ).toMatch(/pelo menos 6 caracteres/);

    expect(
      validateResetPasswordInput({
        password: 'novaSenha123',
        confirmPassword: 'outraSenha123',
      }).errorMessage,
    ).toMatch(/não confere/);

    expect(
      validateResetPasswordInput({
        password: 'novaSenha123',
        confirmPassword: 'novaSenha123',
      }),
    ).toEqual({
      isValid: true,
      errorMessage: null,
      data: { password: 'novaSenha123' },
    });
  });

  it('redireciona confirmação de e-mail e recuperação de senha sempre para URL HTTPS pública', () => {
    expect(resolveEmailConfirmationRedirectUrl('http://localhost:8081')).toBe(
      APP_META.webUrl,
    );
    expect(resolveEmailConfirmationRedirectUrl(null)).toBe(APP_META.webUrl);
    expect(
      resolveEmailConfirmationRedirectUrl('https://dote-psi.vercel.app/'),
    ).toBe('https://dote-psi.vercel.app');

    expect(resolvePasswordResetRedirectUrl('http://localhost:8081')).toBe(
      `${APP_META.webUrl}/reset-password`,
    );
    expect(resolvePasswordResetRedirectUrl(null)).toBe(
      `${APP_META.webUrl}/reset-password`,
    );
    expect(
      resolvePasswordResetRedirectUrl('https://dote-psi.vercel.app/'),
    ).toBe('https://dote-psi.vercel.app/reset-password');
  });
});

describe('Mapeamento de erros do Supabase Auth (auth-errors.ts)', () => {
  it('traduz credenciais inválidas, e-mail não confirmado, conta duplicada, falta de rede e recuperação de senha', () => {
    expect(mapAuthErrorToMessage({ code: 'invalid_credentials' })).toBe(
      'E-mail ou senha incorretos.',
    );
    expect(
      mapAuthErrorToMessage({ message: 'Email not confirmed' }),
    ).toMatch(/ainda não foi confirmado/);
    expect(
      mapAuthErrorToMessage({ message: 'User already registered' }),
    ).toMatch(/Já existe uma conta/);
    expect(
      mapAuthErrorToMessage({ message: 'Network request failed' }),
    ).toMatch(/Sem conexão/);
    expect(mapAuthErrorToMessage({ status: 429 })).toMatch(/Muitas tentativas/);
    expect(mapAuthErrorToMessage({ code: 'same_password' })).toMatch(
      /diferente da senha anterior/,
    );
    expect(mapAuthErrorToMessage({ code: 'otp_expired' })).toMatch(
      /link de recuperação expirou/,
    );
    expect(
      mapAuthErrorToMessage({ message: 'Auth session missing!' }),
    ).toMatch(/Sessão de recuperação não encontrada/);
  });
});
