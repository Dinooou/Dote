import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';

export default function AuthenticatedAppLayout() {
  const {
    session,
    isInitializing,
    isPasswordRecoveryPending,
    isEnvConfigured,
    missingEnvVars,
  } = useAuth();
  const { colors } = usePreferences();

  if (!isEnvConfigured) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bgScreen }]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.bgSurface,
              borderColor: '#FDE68A',
            },
          ]}
        >
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {APP_META.name}
          </Text>
          <Text style={styles.errorTitle}>
            Configuração de ambiente pendente (.env)
          </Text>
          <Text style={[styles.errorBody, { color: colors.textSecondary }]}>
            Copie o arquivo .env.example para .env e preencha:{' '}
            {missingEnvVars.join(', ')}.
          </Text>
        </View>
      </View>
    );
  }

  if (isInitializing) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bgScreen }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Carregando sua sessão...
        </Text>
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  if (isPasswordRecoveryPending) {
    return <Redirect href="/reset-password" />;
  }

  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontWeight: '700', color: colors.textPrimary },
        headerTintColor: colors.textPrimary,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bgSurface },
        contentStyle: { backgroundColor: colors.bgScreen },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: APP_META.name,
        }}
      />
      <Stack.Screen
        name="folder/[folderId]"
        options={{
          title: 'Pasta',
        }}
      />
      <Stack.Screen
        name="image/[imageId]"
        options={{
          title: 'Anotação',
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          title: 'Configurações',
        }}
      />
    </Stack>
  );
}

const styles = StyleSheet.create({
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
  card: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    gap: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#D97706',
  },
  errorBody: {
    fontSize: 14,
    lineHeight: 21,
  },
});
