import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

/**
 * Rota dedicada de redefinição de senha (`/reset-password`).
 *
 * Fica fora dos grupos `(auth)` e `(app)` para poder ser acessada tanto ao clicar
 * no link de recuperação enviado por e-mail (que cria uma sessão temporária de
 * `PASSWORD_RECOVERY`) quanto a partir da tela de Configurações do usuário logado.
 */
export default function ResetPasswordScreen() {
  const router = useRouter();
  const {
    session,
    isInitializing,
    isPasswordRecoveryPending,
    completePasswordReset,
    cancelPasswordRecovery,
  } = useAuth();
  const { colors } = usePreferences();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSaveNewPassword = async () => {
    if (isSubmitting) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await completePasswordReset({
        password,
        confirmPassword,
      });

      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
        return;
      }

      setIsSuccess(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isInitializing) {
    return (
      <SafeAreaView
        style={[styles.centered, { backgroundColor: colors.bgScreen }]}
      >
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Validando link de recuperação...
        </Text>
      </SafeAreaView>
    );
  }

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
            {isSuccess ? (
              <View style={styles.stateBox}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={28}
                    color={colors.accentText}
                  />
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  Senha atualizada!
                </Text>

                <Text
                  style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                  Sua nova senha já está ativa. Você pode continuar direto para
                  os seus cadernos e pastas.
                </Text>

                <PrimaryButton
                  title="Continuar para o aplicativo"
                  onPress={() => {
                    router.replace('/');
                  }}
                />
              </View>
            ) : !session ? (
              <View style={styles.stateBox}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: colors.dangerBg },
                  ]}
                >
                  <Ionicons
                    name="time-outline"
                    size={26}
                    color={colors.dangerText}
                  />
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  Link inválido ou expirado
                </Text>

                <Text
                  style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                  Este link de recuperação de senha expirou ou já foi utilizado.
                  Solicite um novo link por e-mail para redefinir sua senha.
                </Text>

                <PrimaryButton
                  title="Solicitar novo link"
                  onPress={() => {
                    router.replace('/forgot-password');
                  }}
                />

                <PrimaryButton
                  title="Ir para o login"
                  variant="secondary"
                  onPress={() => {
                    router.replace('/login');
                  }}
                />
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <Text style={[styles.title, { color: colors.textPrimary }]}>
                    Definir nova senha
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                  >
                    Escolha uma nova senha com pelo menos 6 caracteres para a
                    sua conta.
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
                    label="Nova senha"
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
                    label="Confirmar nova senha"
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    isPassword
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="newPassword"
                    autoComplete="new-password"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void handleSaveNewPassword();
                    }}
                    editable={!isSubmitting}
                  />

                  <PrimaryButton
                    title="Salvar nova senha"
                    onPress={() => {
                      void handleSaveNewPassword();
                    }}
                    isLoading={isSubmitting}
                  />

                  {!isPasswordRecoveryPending ? (
                    <PrimaryButton
                      title="Cancelar"
                      variant="secondary"
                      disabled={isSubmitting}
                      onPress={() => {
                        cancelPasswordRecovery();
                        if (router.canGoBack()) {
                          router.back();
                        } else {
                          router.replace('/settings');
                        }
                      }}
                    />
                  ) : null}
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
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
  stateBox: {
    gap: 14,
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
});
