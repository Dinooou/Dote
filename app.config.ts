import type { ConfigContext, ExpoConfig } from 'expo/config';
import appMeta from './src/config/app-meta.json';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appMeta.name,
  slug: appMeta.slug,
  version: appMeta.version,
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: appMeta.scheme,
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: appMeta.iosBundleIdentifier,
  },
  android: {
    package: appMeta.androidPackage,
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'single',
    bundler: 'metro',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-sqlite',
    [
      'expo-image-picker',
      {
        photosPermission:
          'Permita o acesso às suas fotos para importar imagens de cadernos e anotações.',
        cameraPermission:
          'Permita o acesso à câmera para fotografar páginas do seu caderno.',
        microphonePermission: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#1E3A8A',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
