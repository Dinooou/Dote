import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { PrimaryButton } from '@/shared/ui/primary-button';

export default function HomeScreen() {
  const { user, profile, displayName, signOut } = useAuth();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }
    setErrorMessage(null);
    setIsSigningOut(true);

    try {
      const result = await signOut();
      if (result.errorMessage) {
        setErrorMessage(result.errorMessage);
      }
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badge}>Sessão ativa · {APP_META.name}</Text>
        <Text style={styles.greeting}>Olá, {displayName}!</Text>
        <Text style={styles.emailText}>{user?.email}</Text>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>
            {profile
              ? 'Perfil sincronizado com o banco (RLS validado)'
              : 'Sessão local carregada'}
          </Text>
          <Text style={styles.infoBody}>
            Na Fase 3, esta tela exibirá suas pastas e subpastas de disciplinas
            com o indicador de última alteração.
          </Text>
        </View>

        {errorMessage ? (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryButton
          title="Sair da conta"
          variant="secondary"
          isLoading={isSigningOut}
          onPress={() => {
            void handleSignOut();
          }}
        />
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
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    color: '#166534',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  greeting: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
  },
  emailText: {
    fontSize: 14,
    color: '#64748B',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  infoBody: {
    fontSize: 13,
    lineHeight: 20,
    color: '#475569',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
  },
});
