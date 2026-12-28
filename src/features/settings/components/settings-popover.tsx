import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import type { ThemeMode } from '@/shared/theme/app-theme';

export interface SettingsPopoverProps {
  visible: boolean;
  showAccountSection?: boolean;
  topOffset?: number;
  onClose: () => void;
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { mode: 'light', label: 'Claro', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Escuro', icon: 'moon-outline' },
  { mode: 'system', label: 'Sistema', icon: 'phone-portrait-outline' },
];

/**
 * Caixa suspensa (dropdown popover) simples e minimalista posicionada logo abaixo
 * do botão de Configurações no canto superior direito, substituindo a troca brusca
 * de tela inteira (RF12 e RNF09).
 */
export function SettingsPopover({
  visible,
  showAccountSection = false,
  topOffset = 56,
  onClose,
}: SettingsPopoverProps) {
  const router = useRouter();
  const { user, displayName, signOut } = useAuth();
  const {
    smoothStrokeEnabled,
    setSmoothStrokeEnabled,
    themeMode,
    setThemeMode,
    colors,
    isDark,
  } = usePreferences();
  const [isSigningOut, setIsSigningOut] = useState(false);

  if (!visible) {
    return null;
  }

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      onClose();
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.overlayArea, { paddingTop: topOffset }]}>
        <Pressable
          accessibilityLabel="Fechar configurações"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.dropdownBox,
            {
              backgroundColor: colors.bgSurface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: colors.textMuted }]}>
              Configurações
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              hitSlop={8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.bgSubtle }]}
            >
              <Ionicons name="close" size={16} color={colors.textMuted} />
            </Pressable>
          </View>

          {/* Seletor de Tema: Claro / Escuro / Sistema */}
          <View
            style={[
              styles.themeBlock,
              {
                backgroundColor: colors.bgInput,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.themeHeaderRow}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Aparência
              </Text>
              <Text style={[styles.themeStatusHint, { color: colors.textMuted }]}>
                {themeMode === 'system'
                  ? 'Segue o aparelho'
                  : themeMode === 'dark'
                    ? 'Escuro fixo'
                    : 'Claro fixo'}
              </Text>
            </View>

            <View
              style={[
                styles.segmentedRow,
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
                    accessibilityLabel={`Tema ${opt.label}`}
                    onPress={() => {
                      void setThemeMode(opt.mode);
                    }}
                    style={[
                      styles.segmentPill,
                      active
                        ? {
                            backgroundColor: colors.bgSurface,
                            borderColor: colors.accentBorder,
                          }
                        : styles.segmentPillInactive,
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={13}
                      color={active ? colors.accentText : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.segmentLabel,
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
          </View>

          {/* Opção minimalista: Traço suave (RF12 / RNF09) — sem botões aninhados */}
          <View
            style={[
              styles.settingRow,
              {
                backgroundColor: colors.bgInput,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.settingTexts}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Traço suave
              </Text>
              <Text style={[styles.settingHint, { color: colors.textMuted }]}>
                Suaviza as curvas apenas na exibição, sem alterar o desenho
                original.
              </Text>
            </View>

            <Switch
              accessibilityLabel="Alternar Traço suave"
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
                  : '#FFFFFF'
              }
            />
          </View>

          {showAccountSection ? (
            <>
              <View
                style={[styles.divider, { backgroundColor: colors.border }]}
              />
              <View style={styles.accountRow}>
                <View style={styles.accountInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.accountName, { color: colors.textPrimary }]}
                  >
                    {displayName}
                  </Text>
                  {user?.email ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.accountEmail, { color: colors.textMuted }]}
                    >
                      {user.email}
                    </Text>
                  ) : null}
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={isSigningOut}
                  onPress={() => {
                    void handleSignOut();
                  }}
                  style={({ pressed }) => [
                    styles.signOutMiniBtn,
                    {
                      backgroundColor: pressed
                        ? colors.bgSubtle
                        : colors.bgInput,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="log-out-outline"
                    size={15}
                    color={colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.signOutMiniText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Sair
                  </Text>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Abrir Conta e Privacidade"
                onPress={() => {
                  onClose();
                  router.push('/settings');
                }}
                style={({ pressed }) => [
                  styles.manageAccountRow,
                  {
                    backgroundColor: pressed
                      ? colors.bgSubtle
                      : colors.bgInput,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.manageAccountLeft}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={15}
                    color={colors.accentText}
                  />
                  <Text
                    style={[
                      styles.manageAccountText,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Conta, senha e privacidade
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={colors.textMuted}
                />
              </Pressable>
            </>
          ) : null}

          <Text style={[styles.versionCaption, { color: colors.textMuted }]}>
            {APP_META.name} · v{APP_META.version}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayArea: {
    flex: 1,
    backgroundColor: 'transparent',
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 58,
    paddingRight: 16,
    paddingLeft: 16,
  },
  dropdownBox: {
    width: '100%',
    maxWidth: 312,
    borderRadius: 18,
    padding: 14,
    gap: 11,
    borderWidth: 1,
    shadowColor: '#020617',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeBlock: {
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderWidth: 1,
    gap: 8,
  },
  themeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  themeStatusHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  segmentedRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  segmentPill: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  segmentPillInactive: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  segmentLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  settingTexts: {
    flex: 1,
    gap: 2,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingHint: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  divider: {
    height: 1,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  accountInfo: {
    flex: 1,
  },
  accountName: {
    fontSize: 13,
    fontWeight: '700',
  },
  accountEmail: {
    fontSize: 11,
  },
  signOutMiniBtn: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  signOutMiniText: {
    fontSize: 12,
    fontWeight: '700',
  },
  manageAccountRow: {
    minHeight: 38,
    paddingHorizontal: 11,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  manageAccountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  manageAccountText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  versionCaption: {
    fontSize: 10.5,
    textAlign: 'right',
  },
});
