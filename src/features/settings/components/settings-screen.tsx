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
import type { ThemeMode } from '@/shared/theme/app-theme';
import { PrimaryButton } from '@/shared/ui/primary-button';

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    mode: 'light',
    label: 'Claro',
    description: 'Interface clara fixa',
    icon: 'sunny-outline',
  },
  {
    mode: 'dark',
    label: 'Escuro',
    description: 'Interface escura fixa',
    icon: 'moon-outline',
  },
  {
    mode: 'system',
    label: 'Sistema',
    description: 'Segue o tema do celular',
    icon: 'phone-portrait-outline',
  },
];

export function SettingsScreen() {
  const { user, displayName, signOut } = useAuth();
  const {
    smoothStrokeEnabled,
    setSmoothStrokeEnabled,
    themeMode,
    resolvedTheme,
    setThemeMode,
    colors,
    isDark,
  } = usePreferences();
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
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        { backgroundColor: colors.bgScreen },
      ]}
    >
      <View style={styles.column}>
        {/* Seção: Aparência (Claro / Escuro / Sistema) */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>
            Aparência
          </Text>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.settingTitleWrap}>
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons
                  name={isDark ? 'moon-outline' : 'sunny-outline'}
                  size={22}
                  color={colors.accentText}
                />
              </View>
              <View style={styles.titleAndBadge}>
                <Text
                  style={[styles.settingTitle, { color: colors.textPrimary }]}
                >
                  Tema do aplicativo
                </Text>
                <Text
                  style={[styles.statusChip, { color: colors.accentText }]}
                >
                  {themeMode === 'system'
                    ? `Automático pelo aparelho (${resolvedTheme === 'dark' ? 'escuro' : 'claro'})`
                    : themeMode === 'dark'
                      ? 'Escuro ativado'
                      : 'Claro ativado'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.themeOptionsRow,
                { backgroundColor: colors.bgSubtle },
              ]}
            >
              {THEME_OPTIONS.map((opt) => {
                const active = themeMode === opt.mode;
                return (
                  <Pressable
                    key={opt.mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Tema ${opt.label}: ${opt.description}`}
                    onPress={() => {
                      void setThemeMode(opt.mode);
                    }}
                    style={[
                      styles.themeOptionBtn,
                      active
                        ? {
                            backgroundColor: colors.bgSurface,
                            borderColor: colors.accentBorder,
                          }
                        : styles.themeOptionBtnInactive,
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={18}
                      color={active ? colors.accentText : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.themeOptionLabel,
                        {
                          color: active
                            ? colors.accentText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.settingDescription,
                { color: colors.textSecondary },
              ]}
            >
              Por padrão, o aplicativo acompanha automaticamente o modo claro ou
              escuro configurado no seu celular ou navegador. Suas imagens e o
              papel de desenho continuam fiéis às cores originais.
            </Text>
          </View>
        </View>

        {/* Seção: Desenho e Exibição (RF12 e RNF09) */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>
            Desenho e exibição
          </Text>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.settingTopRow}>
              <View style={styles.settingTitleWrap}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="brush-outline"
                    size={22}
                    color={colors.accentText}
                  />
                </View>
                <View style={styles.titleAndBadge}>
                  <Text
                    style={[styles.settingTitle, { color: colors.textPrimary }]}
                  >
                    Traço suave
                  </Text>
                  <Text
                    style={[styles.statusChip, { color: colors.accentText }]}
                  >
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
                trackColor={{
                  false: isDark ? '#475569' : '#CBD5E1',
                  true: isDark ? '#6366F1' : '#A5B4FC',
                }}
                thumbColor={
                  smoothStrokeEnabled
                    ? isDark
                      ? '#E0E7FF'
                      : '#4F46E5'
                    : '#F8FAFC'
                }
              />
            </View>

            <Text
              style={[
                styles.settingDescription,
                { color: colors.textSecondary },
              ]}
            >
              Quando ativado, renderiza seus traços com contorno caligráfico
              suave sensível à pressão e velocidade. Esta opção é salva apenas
              neste dispositivo e afeta somente a visualização — os pontos
              originais dos seus desenhos nunca são alterados, inclusive em
              anotações antigas.
            </Text>
          </View>
        </View>

        {/* Seção: Conta */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>
            Sua conta
          </Text>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.accountRow}>
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: colors.bgSubtle },
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={22}
                  color={colors.textPrimary}
                />
              </View>
              <View style={styles.accountTexts}>
                <Text
                  numberOfLines={1}
                  style={[styles.accountName, { color: colors.textPrimary }]}
                >
                  {displayName}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.accountEmail, { color: colors.textMuted }]}
                >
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

        <Text style={[styles.versionFooter, { color: colors.textMuted }]}>
          {APP_META.name} · v{APP_META.version}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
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
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 14,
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
  },
  statusChip: {
    fontSize: 12,
    fontWeight: '600',
  },
  themeOptionsRow: {
    flexDirection: 'row',
    borderRadius: 13,
    padding: 4,
    gap: 6,
  },
  themeOptionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  themeOptionBtnInactive: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  themeOptionLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingDescription: {
    fontSize: 14,
    lineHeight: 21,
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
  },
  accountEmail: {
    fontSize: 13,
  },
  versionFooter: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 8,
  },
});
