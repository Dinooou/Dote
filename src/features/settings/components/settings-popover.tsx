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
import { APP_META } from '@/config/app-meta';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';

export interface SettingsPopoverProps {
  visible: boolean;
  showAccountSection?: boolean;
  topOffset?: number;
  onClose: () => void;
}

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
  const { user, displayName, signOut } = useAuth();
  const { smoothStrokeEnabled, setSmoothStrokeEnabled } = usePreferences();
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

        <View style={styles.dropdownBox}>
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Configurações</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              hitSlop={8}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={16} color="#64748B" />
            </Pressable>
          </View>

          {/* Opção minimalista: Traço suave (RF12 / RNF09) — sem botões aninhados */}
          <View style={styles.settingRow}>
            <View style={styles.settingTexts}>
              <Text style={styles.settingLabel}>Traço suave</Text>
              <Text style={styles.settingHint}>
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
              trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
              thumbColor={smoothStrokeEnabled ? '#4F46E5' : '#FFFFFF'}
            />
          </View>

          {showAccountSection ? (
            <>
              <View style={styles.divider} />
              <View style={styles.accountRow}>
                <View style={styles.accountInfo}>
                  <Text numberOfLines={1} style={styles.accountName}>
                    {displayName}
                  </Text>
                  {user?.email ? (
                    <Text numberOfLines={1} style={styles.accountEmail}>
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
                    pressed ? styles.signOutMiniBtnPressed : null,
                  ]}
                >
                  <Ionicons name="log-out-outline" size={15} color="#475569" />
                  <Text style={styles.signOutMiniText}>Sair</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          <Text style={styles.versionCaption}>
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
    maxWidth: 296,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#1E1B4B',
    shadowOpacity: 0.14,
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
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  settingTexts: {
    flex: 1,
    gap: 2,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  settingHint: {
    fontSize: 11.5,
    lineHeight: 16,
    color: '#64748B',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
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
    color: '#1E293B',
  },
  accountEmail: {
    fontSize: 11,
    color: '#64748B',
  },
  signOutMiniBtn: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  signOutMiniBtnPressed: {
    backgroundColor: '#F1F5F9',
  },
  signOutMiniText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  versionCaption: {
    fontSize: 10.5,
    color: '#94A3B8',
    textAlign: 'right',
  },
});
