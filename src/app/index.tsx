import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_META } from '@/config/app-meta';
import { readPublicEnv } from '@/config/env';

export default function WelcomeScreen() {
  const envStatus = readPublicEnv();

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badge}>Fase 0 · Setup Inicial</Text>
        <Text style={styles.title}>{APP_META.name}</Text>
        <Text style={styles.tagline}>{APP_META.tagline}</Text>

        <View
          style={[
            styles.envBox,
            envStatus.isValid ? styles.envBoxOk : styles.envBoxPending,
          ]}
        >
          <Text style={styles.envTitle}>
            {envStatus.isValid
              ? 'Variáveis do Supabase detectadas (.env configurado)'
              : 'Ambiente local pendente (.env ainda não preenchido)'}
          </Text>
          {!envStatus.isValid ? (
            <Text style={styles.envHint}>
              Copie .env.example para .env antes da Fase 2 (Autenticação).
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DBEAFE',
    color: '#1E40AF',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#0F172A',
  },
  tagline: {
    fontSize: 16,
    lineHeight: 24,
    color: '#475569',
  },
  envBox: {
    marginTop: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  envBoxOk: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  envBoxPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  envTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  envHint: {
    fontSize: 13,
    color: '#64748B',
  },
});
