import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/features/auth/auth-context';
import {
  PreferencesProvider,
  usePreferences,
} from '@/features/settings/preferences-context';
import { SyncProvider } from '@/features/sync/sync-context';

function ThemedRootShell() {
  const { isDark, colors } = usePreferences();

  return (
    <View style={[styles.root, { backgroundColor: colors.bgScreen }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Slot />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AuthProvider>
          <PreferencesProvider>
            <SyncProvider>
              <ThemedRootShell />
            </SyncProvider>
          </PreferencesProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
