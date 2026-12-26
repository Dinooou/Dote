# ADR 0010: Export Estático SPA do Expo Web, Pipeline Determinístico do `canvaskit.wasm` e Deploy na Vercel

- **Data:** 2026-12-26
- **Status:** Aceita

## Contexto

Na Fase 7 preparamos a versão Web do **Dote** para hospedagem gratuita em produção na **Vercel** (**RF10**, **RNF05** e **RNF08**). Três requisitos técnicos precisavam ser garantidos no ambiente de build em nuvem da Vercel:
1. **Roteamento SPA com URLs dinâmicas (`/folder/[folderId]`, `/image/[imageId]`):** Como `app.config.ts` define `web.output: "single"`, o `expo export --platform web` gera um único `dist/index.html`. Sem regra de *rewrite*, acessar ou atualizar (`F5`) diretamente uma pasta ou imagem retornaria HTTP `404` na CDN.
2. **Disponibilidade garantida do `canvaskit.wasm` (~8 MB) mesmo com cache de `node_modules`:** Como `public/canvaskit.wasm` é ignorado pelo Git para não inflar o repositório, confiar apenas no hook `postinstall` pode falhar em provedores de CI/CD que restauram `node_modules` de cache sem reexecutar scripts de instalação.
3. **Compilação streaming de WebAssembly e isolamento do SQLite nativo:** Navegadores modernos (Chrome, Edge e Safari — **RNF05**) exigem `Content-Type: application/wasm` para `WebAssembly.instantiateStreaming`, e o bundle Web não deve carregar `wa-sqlite.wasm` (já que na Web os repositórios `.web.ts` consomem diretamente o Supabase).

## Alternativas Consideradas

1. **Versionar `public/canvaskit.wasm` no Git vs. Gerar explicitamente no comando `build:web`:** Versionar um binário compilado de ~8 MB no Git prejudica clones e atualizações futuras do `@shopify/react-native-skia`. Encadear `setup-skia-web public && expo export --platform web` diretamente no script `build:web` garante que `public/canvaskit.wasm` exista sempre antes de o Expo copiar `public/` para `dist/`, mesmo quando a Vercel reutiliza cache de dependências.
2. **Expo Web `output: "static"` (SSG por rota) vs. `output: "single"` (SPA pura):** Como todas as rotas internas (`/`, `/folder/[folderId]`, `/image/[imageId]`) dependem de sessão autenticada do usuário e de UUIDs criados dinamicamente em tempo de execução, `output: "single"` com `rewrites` para `/index.html` no `vercel.json` é o modelo exato e sem custo de computação serverless (**RNF08**).

## Decisão

1. **Script `npm run build:web` autocontido:** Executa `setup-skia-web public && expo export --platform web`, produzindo `dist/index.html`, `dist/canvaskit.wasm` e `dist/_expo/static/*` sem vazamento de módulos `.native.ts`.
2. **`vercel.json` declarativo na raiz:**
   - `buildCommand: "npm run build:web"` e `outputDirectory: "dist"`;
   - `rewrites` (`"/:path*" -> "/index.html"`), que na Vercel só atua após verificar arquivos estáticos reais do `outputDirectory`;
   - Cabeçalhos `Content-Type: application/wasm` e `Cache-Control: public, max-age=31536000, immutable` para `/canvaskit.wasm` e `/_expo/static/(.*)`, além de `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: strict-origin-when-cross-origin`.

## Motivo

Entrega deploy automático a cada merge na `main` (e URLs de Preview em cada Pull Request) dentro do plano Hobby gratuito da Vercel (R$ 0,00), com carregamento rápido do Skia via cache imutável na CDN e suporte completo a *deep links* e recarregamento de página.
