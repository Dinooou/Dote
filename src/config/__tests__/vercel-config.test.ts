import { describe, expect, it } from '@jest/globals';
import packageJson from '../../../package.json';
import vercelJson from '../../../vercel.json';

describe('Fase 7 — Configuração de Build Estático Web e Deploy na Vercel (RF10, RNF05)', () => {
  it('garante que build:web prepare public/canvaskit.wasm antes do expo export --platform web', () => {
    const buildScript = packageJson.scripts['build:web'];
    expect(typeof buildScript).toBe('string');
    expect(buildScript).toContain('setup-skia-web public');
    expect(buildScript).toContain('expo export --platform web');
    expect(buildScript.indexOf('setup-skia-web public')).toBeLessThan(
      buildScript.indexOf('expo export --platform web'),
    );
  });

  it('configura outputDirectory dist, MIME application/wasm para CanvasKit e fallback SPA para rotas dinâmicas', () => {
    expect(vercelJson.outputDirectory).toBe('dist');
    expect(vercelJson.buildCommand).toBe('npm run build:web');

    const wasmHeaderRule = vercelJson.headers.find(
      (h) => h.source === '/canvaskit.wasm',
    );
    expect(wasmHeaderRule).toBeDefined();
    expect(
      wasmHeaderRule?.headers.some(
        (kv) => kv.key === 'Content-Type' && kv.value === 'application/wasm',
      ),
    ).toBe(true);

    const securityRule = vercelJson.headers.find((h) => h.source === '/(.*)');
    expect(
      securityRule?.headers.some(
        (kv) => kv.key === 'X-Content-Type-Options' && kv.value === 'nosniff',
      ),
    ).toBe(true);

    expect(
      vercelJson.rewrites.some(
        (r) => r.source === '/:path*' && r.destination === '/index.html',
      ),
    ).toBe(true);
  });
});
