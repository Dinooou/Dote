import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';

export default function AuthenticatedAppLayout() {
  const { session, isInitializing, isEnvConfigured, missingEnvVars } = useAuth();

  if (!isEnvConfigured) {
    return (
      <View style={styles.centered}>
        <View style={styles.card}>
          <Text style={styles.title}>{APP_META.name}</Text>
          <Text style={styles.errorTitle}>
            Configuração de ambiente pendente (.env)
          </Text>
          <Text style={styles.errorBody}>
            Copie o arquivo .env.example para .env e preencha:{' '}
            {missingEnvVars.join(', ')}.
          </Text>
        </View>
      </View>
    );
  }

  if (isInitializing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#1D4ED8" />
        <Text style={styles.loadingText}>Carregando sua sessão...</Text>
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: '#FFFFFF' },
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
          headerStyle: { backgroundColor: '#0F172A' },
          headerTintColor: '#F8FAFC',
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
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    color: '#475569',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#92400E',
  },
  errorBody: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
});
