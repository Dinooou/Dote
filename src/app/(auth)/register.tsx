import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

export default function RegisterScreen() {
  const router = useRouter();
  const { signUp, isEnvConfigured } = useAuth();
  const { colors } = usePreferences();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPendingEmailConfirm, setIsPendingEmailConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRegister = async () => {
    if (isSubmitting) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await signUp({
        displayName,
        email,
        password,
        confirmPassword,
      });

      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
        return;
      }

      if (result.requiresEmailConfirmation) {
        setIsPendingEmailConfirm(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bgScreen }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.border,
              },
            ]}
          >
            {isPendingEmailConfirm ? (
              <View style={styles.confirmationBox}>
                <Text style={[styles.appName, { color: colors.textPrimary }]}>
                  Verifique seu e-mail
                </Text>
                <Text
                  style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                  Criamos sua conta no {APP_META.name}! Enviamos um link de
                  confirmação para{' '}
                  <Text style={[styles.bold, { color: colors.textPrimary }]}>
                    {email.trim()}
                  </Text>
                  . Após confirmar o e-mail, volte e faça login.
                </Text>
                <PrimaryButton
                  title="Ir para o login"
                  onPress={() => {
                    router.replace('/login');
                  }}
                />
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <Text style={[styles.appName, { color: colors.textPrimary }]}>
                    Criar conta
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                  >
                    Cadastre-se no {APP_META.name} para organizar suas pastas e
                    anotações de estudo.
                  </Text>
                </View>

                {errorMessage ? (
                  <View
                    accessibilityRole="alert"
                    style={[
                      styles.errorBox,
                      {
                        backgroundColor: colors.dangerBg,
                        borderColor: colors.dangerBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.errorText, { color: colors.dangerText }]}
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.form}>
                  <TextField
                    label="Seu nome"
                    placeholder="Ex.: Ana Clara"
                    value={displayName}
                    onChangeText={setDisplayName}
                    autoCapitalize="words"
                    textContentType="name"
                    autoComplete="name"
                    returnKeyType="next"
                    editable={!isSubmitting}
                  />

                  <TextField
                    label="E-mail"
                    placeholder="seu.email@universidade.edu.br"
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    autoComplete="email"
                    returnKeyType="next"
                    editable={!isSubmitting}
                  />

                  <TextField
                    label="Senha"
                    placeholder="Mínimo de 6 caracteres"
                    value={password}
                    onChangeText={setPassword}
                    isPassword
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="newPassword"
                    autoComplete="new-password"
                    returnKeyType="next"
                    editable={!isSubmitting}
                  />

                  <TextField
                    label="Confirmar senha"
                    placeholder="Repita a senha escolhida"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    isPassword
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="newPassword"
                    autoComplete="new-password"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void handleRegister();
                    }}
                    editable={!isSubmitting}
                  />

                  <View style={styles.submitWrapper}>
                    <PrimaryButton
                      title="Cadastrar"
                      onPress={() => {
                        void handleRegister();
                      }}
                      isLoading={isSubmitting}
                      disabled={!isEnvConfigured}
                    />
                  </View>
                </View>

                <View style={styles.footer}>
                  <Text
                    style={[styles.footerText, { color: colors.textSecondary }]}
                  >
                    Já possui uma conta?
                  </Text>
                  <Link href="/login" asChild>
                    <Pressable
                      accessibilityRole="link"
                      style={styles.footerLinkButton}
                    >
                      <Text
                        style={[
                          styles.footerLinkText,
                          { color: colors.accentText },
                        ]}
                      >
                        Fazer login
                      </Text>
                    </Pressable>
                  </Link>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    gap: 20,
  },
  confirmationBox: {
    gap: 16,
  },
  header: {
    gap: 6,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  bold: {
    fontWeight: '700',
  },
  form: {
    gap: 16,
  },
  submitWrapper: {
    marginTop: 4,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  footerText: {
    fontSize: 14,
  },
  footerLinkButton: {
    minHeight: 48,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLinkText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
