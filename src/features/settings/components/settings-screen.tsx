import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';

export function SettingsScreen() {
  const { user, displayName, signOut } = useAuth();
  const { smoothStrokeEnabled, setSmoothStrokeEnabled } = usePreferences();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.column}>
        {/* Seção: Desenho e Exibição (RF12 e RNF09) */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Desenho e exibição</Text>

          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: smoothStrokeEnabled }}
            onPress={() => {
              void setSmoothStrokeEnabled(!smoothStrokeEnabled);
            }}
            style={({ pressed }) => [
              styles.card,
              pressed ? styles.cardPressed : null,
            ]}
          >
            <View style={styles.settingTopRow}>
              <View style={styles.settingTitleWrap}>
                <View style={styles.iconBadge}>
                  <Ionicons name="brush-outline" size={22} color="#1D4ED8" />
                </View>
                <View style={styles.titleAndBadge}>
                  <Text style={styles.settingTitle}>Traço suave</Text>
                  <Text style={styles.statusChip}>
                    {smoothStrokeEnabled
                      ? 'Ativado (perfect-freehand)'
                      : 'Desativado (padrão)'}
                  </Text>
                </View>
              </View>

              <Switch
                value={smoothStrokeEnabled}
                onValueChange={(nextVal) => {
                  void setSmoothStrokeEnabled(nextVal);
                }}
                trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                thumbColor={smoothStrokeEnabled ? '#1D4ED8' : '#F8FAFC'}
              />
            </View>

            <Text style={styles.settingDescription}>
              Quando ativado, renderiza seus traços com contorno caligráfico
              suave sensível à pressão e velocidade. Esta opção é salva apenas
              neste dispositivo e afeta somente a visualização — os pontos
              originais dos seus desenhos nunca são alterados, inclusive em
              anotações antigas.
            </Text>
          </Pressable>
        </View>

        {/* Seção: Conta */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Sua conta</Text>

          <View style={styles.card}>
            <View style={styles.accountRow}>
              <View style={styles.avatarCircle}>
                <Ionicons name="person-outline" size={22} color="#1E293B" />
              </View>
              <View style={styles.accountTexts}>
                <Text numberOfLines={1} style={styles.accountName}>
                  {displayName}
                </Text>
                <Text numberOfLines={1} style={styles.accountEmail}>
                  {user?.email}
                </Text>
              </View>
            </View>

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

        <Text style={styles.versionFooter}>
          {APP_META.name} · v{APP_META.version}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    padding: 16,
  },
  column: {
    width: '100%',
    maxWidth: 600,
    gap: 22,
    paddingTop: 6,
    paddingBottom: 32,
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 18,
    gap: 14,
  },
  cardPressed: {
    backgroundColor: '#F8FAFC',
  },
  settingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleAndBadge: {
    flex: 1,
    gap: 2,
  },
  settingTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  statusChip: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  settingDescription: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountTexts: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  accountEmail: {
    fontSize: 13,
    color: '#64748B',
  },
  versionFooter: {
    textAlign: 'center',
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 8,
  },
});
