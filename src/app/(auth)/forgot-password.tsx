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
import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { requestPasswordReset, isEnvConfigured } = useAuth();
  const { colors } = usePreferences();

  const [email, setEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isEmailSent, setIsEmailSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRequestReset = async () => {
    if (isSubmitting) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await requestPasswordReset({ email });
      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
        return;
      }
      setIsEmailSent(true);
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
            {isEmailSent ? (
              <View style={styles.sentBox}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="mail-open-outline"
                    size={26}
                    color={colors.accentText}
                  />
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  Verifique seu e-mail
                </Text>

                <Text
                  style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                  Se houver uma conta associada a{' '}
                  <Text style={[styles.bold, { color: colors.textPrimary }]}>
                    {email.trim().toLowerCase()}
                  </Text>
                  , enviamos um link seguro para você escolher uma nova senha.
                  Confira também a pasta de spam ou lixo eletrônico.
                </Text>

                <PrimaryButton
                  title="Voltar para o login"
                  onPress={() => {
                    router.replace('/login');
                  }}
                />
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <Text style={[styles.title, { color: colors.textPrimary }]}>
                    Recuperar senha
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                  >
                    Informe o e-mail da sua conta para receber um link seguro de
                    redefinição de senha.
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
                    label="E-mail da conta"
                    placeholder="seu.email@universidade.edu.br"
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    autoComplete="email"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void handleRequestReset();
                    }}
                    editable={!isSubmitting}
                  />

                  <PrimaryButton
                    title="Enviar link de recuperação"
                    onPress={() => {
                      void handleRequestReset();
                    }}
                    isLoading={isSubmitting}
                    disabled={!isEnvConfigured}
                  />
                </View>

                <View style={styles.footer}>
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
                        Voltar para o login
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
  sentBox: {
    gap: 16,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    gap: 6,
  },
  title: {
    fontSize: 26,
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
    alignItems: 'center',
  },
  footerLinkButton: {
    minHeight: 48,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLinkText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
