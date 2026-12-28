import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { APP_META } from '@/config/app-meta';
import {
  ACCOUNT_DELETION_CONFIRMATION_WORD,
  validateAccountDeletionConfirmation,
} from '@/features/auth/account-deletion';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import type { ThemeMode } from '@/shared/theme/app-theme';
import { HoldToDeleteButton } from '@/shared/ui/hold-to-delete-button';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { TextField } from '@/shared/ui/text-field';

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
  const router = useRouter();
  const { user, displayName, signOut, deleteAccount } = useAuth();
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
  const [isDeleteZoneExpanded, setIsDeleteZoneExpanded] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(
    null,
  );
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const isConfirmationReady = validateAccountDeletionConfirmation(
    deleteConfirmationText,
  ).isValid;

  const handleSignOut = async () => {
    if (isSigningOut || isDeletingAccount) {
      return;
    }
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleConfirmAccountDeletion = async () => {
    if (isDeletingAccount) {
      return;
    }
    setDeleteErrorMessage(null);
    setIsDeletingAccount(true);
    try {
      const result = await deleteAccount(deleteConfirmationText);
      if (result.errorMessage) {
        setDeleteErrorMessage(result.errorMessage);
      }
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        { backgroundColor: colors.bgScreen },
      ]}
      keyboardShouldPersistTaps="handled"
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

        {/* Seção: Conta e Senha */}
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

            <View style={styles.accountButtonsGroup}>
              <PrimaryButton
                title="Alterar minha senha"
                variant="secondary"
                disabled={isSigningOut || isDeletingAccount}
                onPress={() => {
                  router.push('/reset-password');
                }}
              />

              <PrimaryButton
                title="Sair da conta"
                variant="secondary"
                isLoading={isSigningOut}
                disabled={isDeletingAccount}
                onPress={() => {
                  void handleSignOut();
                }}
              />
            </View>
          </View>
        </View>

        {/* Seção: Privacidade e Exclusão Completa da Conta e Dados (RNF06) */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeader, { color: colors.dangerText }]}>
            Privacidade e zona de perigo
          </Text>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.dangerBorder,
              },
            ]}
          >
            <View style={styles.settingTitleWrap}>
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: colors.dangerBg },
                ]}
              >
                <Ionicons
                  name="warning-outline"
                  size={22}
                  color={colors.dangerText}
                />
              </View>
              <View style={styles.titleAndBadge}>
                <Text
                  style={[styles.settingTitle, { color: colors.textPrimary }]}
                >
                  Excluir conta e dados
                </Text>
                <Text
                  style={[styles.statusChip, { color: colors.dangerText }]}
                >
                  Ação permanente e irreversível
                </Text>
              </View>
            </View>

            <Text
              style={[
                styles.settingDescription,
                { color: colors.textSecondary },
              ]}
            >
              Remove definitivamente sua conta de acesso, seu perfil, todas as
              pastas, subpastas, fotos do armazenamento em nuvem, marcações de
              estudo e o banco local deste aparelho.
            </Text>

            {!isDeleteZoneExpanded ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIsDeleteZoneExpanded(true);
                  setDeleteErrorMessage(null);
                }}
                style={({ pressed }) => [
                  styles.expandDangerBtn,
                  {
                    backgroundColor: pressed
                      ? colors.dangerBg
                      : colors.bgInput,
                    borderColor: colors.dangerBorder,
                  },
                ]}
              >
                <Ionicons
                  name="trash-outline"
                  size={18}
                  color={colors.dangerText}
                />
                <Text
                  style={[
                    styles.expandDangerBtnText,
                    { color: colors.dangerText },
                  ]}
                >
                  Quero excluir minha conta permanentemente
                </Text>
              </Pressable>
            ) : (
              <View
                style={[
                  styles.deleteConfirmBox,
                  {
                    backgroundColor: colors.bgInput,
                    borderColor: colors.dangerBorder,
                  },
                ]}
              >
                {deleteErrorMessage ? (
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
                      {deleteErrorMessage}
                    </Text>
                  </View>
                ) : null}

                <TextField
                  label={`Para confirmar, digite ${ACCOUNT_DELETION_CONFIRMATION_WORD} abaixo`}
                  placeholder={ACCOUNT_DELETION_CONFIRMATION_WORD}
                  value={deleteConfirmationText}
                  onChangeText={(val) => {
                    setDeleteConfirmationText(val);
                    if (deleteErrorMessage) {
                      setDeleteErrorMessage(null);
                    }
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isDeletingAccount}
                />

                {isDeletingAccount ? (
                  <View
                    style={[
                      styles.deletingProgressRow,
                      {
                        backgroundColor: colors.dangerBg,
                        borderColor: colors.dangerBorder,
                      },
                    ]}
                  >
                    <ActivityIndicator size="small" color={colors.dangerText} />
                    <Text
                      style={[
                        styles.deletingProgressText,
                        { color: colors.dangerText },
                      ]}
                    >
                      Apagando arquivos, dados e conta no servidor...
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.holdButtonFrame,
                      { borderColor: colors.dangerBorder },
                    ]}
                  >
                    <HoldToDeleteButton
                      label="Excluir minha conta e todos os dados"
                      disabled={!isConfirmationReady}
                      onConfirmDelete={() => {
                        void handleConfirmAccountDeletion();
                      }}
                    />
                  </View>
                )}

                <PrimaryButton
                  title="Cancelar exclusão"
                  variant="secondary"
                  disabled={isDeletingAccount}
                  onPress={() => {
                    setIsDeleteZoneExpanded(false);
                    setDeleteConfirmationText('');
                    setDeleteErrorMessage(null);
                  }}
                />
              </View>
            )}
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
  accountButtonsGroup: {
    gap: 10,
  },
  expandDangerBtn: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  expandDangerBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  deleteConfirmBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  holdButtonFrame: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  deletingProgressRow: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  deletingProgressText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
  },
  versionFooter: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 8,
  },
});
