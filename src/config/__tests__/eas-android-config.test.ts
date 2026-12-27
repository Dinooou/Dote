import { describe, expect, it } from '@jest/globals';
import buildExpoConfig from '../../../app.config';
import easJson from '../../../eas.json';
import packageJson from '../../../package.json';
import { APP_META } from '../app-meta';

describe('Fase 8 — Configuração de Geração de APK Android via EAS Build (RF10, RNF01, RNF05)', () => {
  it('configura perfis preview e production para gerar .apk direto (e nunca expõe chaves em eas.json)', () => {
    expect(easJson.build.preview.distribution).toBe('internal');
    expect(easJson.build.preview.environment).toBe('preview');
    expect(easJson.build.preview.android.buildType).toBe('apk');

    expect(easJson.build.production.environment).toBe('production');
    expect(easJson.build.production.android.buildType).toBe('apk');
    expect(easJson.build.production.autoIncrement).toBe(true);

    // Garantia RNF01: nenhum valor de chave ou URL embutido diretamente em eas.json
    expect('env' in easJson.build.preview).toBe(false);
    expect('env' in easJson.build.production).toBe(false);
  });

  it('propaga extra.eas.projectId de app.json para app.config.ts e bloqueia permissão intrusiva de áudio', () => {
    const simulatedProjectId = '11111111-2222-4333-8444-555555555555';
    const resolved = buildExpoConfig({
      projectRoot: '.',
      staticConfigPath: null,
      packageJsonPath: null,
      config: {
        name: 'Placeholder',
        slug: 'placeholder',
        extra: {
          eas: {
            projectId: simulatedProjectId,
          },
        },
      },
    });

    expect(resolved.name).toBe(APP_META.name);
    expect(resolved.android?.package).toBe(APP_META.androidPackage);
    expect(resolved.userInterfaceStyle).toBe('automatic');
    expect(resolved.android?.blockedPermissions).toContain(
      'android.permission.RECORD_AUDIO',
    );
    expect(
      (resolved.extra as { eas?: { projectId?: string } } | undefined)?.eas
        ?.projectId,
    ).toBe(simulatedProjectId);
  });

  it('expõe scripts npm prontos para login, inicialização, push seguro do .env e build do APK', () => {
    expect(packageJson.scripts['eas:init']).toContain('eas-cli init');
    expect(packageJson.scripts['eas:env:preview']).toContain(
      'eas-cli env:push preview',
    );
    expect(packageJson.scripts['build:apk:preview']).toContain(
      'eas-cli build --platform android --profile preview',
    );
  });
});
