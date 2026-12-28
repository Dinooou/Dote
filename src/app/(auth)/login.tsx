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
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

export default function LoginScreen() {
  const { signIn, isEnvConfigured, missingEnvVars } = useAuth();
  const { colors } = usePreferences();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLogin = async () => {
    if (isSubmitting) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await signIn({ email, password });
      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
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
            <View style={styles.header}>
              <Text style={[styles.appName, { color: colors.textPrimary }]}>
                {APP_META.name}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Entre na sua conta para acessar seus cadernos e marcações.
              </Text>
            </View>

            {!isEnvConfigured ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>
                  Configure o arquivo .env antes de entrar (faltando:{' '}
                  {missingEnvVars.join(', ')}).
                </Text>
              </View>
            ) : null}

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
                <Text style={[styles.errorText, { color: colors.dangerText }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            <View style={styles.form}>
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
                placeholder="Digite sua senha"
                value={password}
                onChangeText={setPassword}
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                autoComplete="password"
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleLogin();
                }}
                editable={!isSubmitting}
              />

              <View style={styles.forgotPasswordRow}>
                <Link href="/forgot-password" asChild>
                  <Pressable
                    accessibilityRole="link"
                    style={styles.forgotPasswordButton}
                  >
                    <Text
                      style={[
                        styles.forgotPasswordText,
                        { color: colors.accentText },
                      ]}
                    >
                      Esqueceu sua senha?
                    </Text>
                  </Pressable>
                </Link>
              </View>

              <View style={styles.submitWrapper}>
                <PrimaryButton
                  title="Entrar"
                  onPress={() => {
                    void handleLogin();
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
                Ainda não tem uma conta?
              </Text>
              <Link href="/register" asChild>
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
                    Criar conta
                  </Text>
                </Pressable>
              </Link>
            </View>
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
  header: {
    gap: 6,
  },
  appName: {
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  form: {
    gap: 16,
  },
  submitWrapper: {
    marginTop: 4,
  },
  forgotPasswordRow: {
    alignItems: 'flex-end',
    marginTop: -6,
  },
  forgotPasswordButton: {
    minHeight: 44,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  forgotPasswordText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  warningBox: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  warningText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#92400E',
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
