import { describe, expect, it } from '@jest/globals';
import { APP_META } from '../app-meta';

describe('APP_META (identidade centralizada do aplicativo)', () => {
  it('define nome, slug e scheme não vazios e consistentes', () => {
    expect(APP_META.name.trim().length).toBeGreaterThan(0);
    expect(APP_META.slug).toMatch(/^[a-z0-9-]+$/);
    expect(APP_META.scheme).toMatch(/^[a-z][a-z0-9+.-]*$/);
  });

  it('usa identificadores de pacote e URL pública Web válidos', () => {
    expect(APP_META.androidPackage).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    expect(APP_META.iosBundleIdentifier).toMatch(/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/);
    expect(APP_META.webUrl).toMatch(/^https:\/\/[a-z0-9.-]+$/);
  });
});
