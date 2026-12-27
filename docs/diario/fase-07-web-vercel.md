# Diário de Bordo — Fase 7: Versão Web Estática (SPA + CanvasKit WASM) e Deploy na Vercel

- **Data:** 26 de dezembro de 2026
- **Branch:** `feat/fase-07-web-vercel`
- **Issue relacionada:** `#15`

---

## 1. O que foi construído nesta fase

Na Fase 7 preparamos e validamos o empacotamento de produção da versão Web do **Dote** e toda a configuração de infraestrutura para hospedagem gratuita na **Vercel** (**RF10**, **RNF05** e **RNF08**):

1. **Pipeline Determinístico de Build Web (`npm run build:web` em `package.json`):**
   - Encadeia `setup-skia-web public && expo export --platform web`, garantindo que o motor WebAssembly do Skia (`canvaskit.wasm`) seja copiado para `public/` e exportado para `dist/canvaskit.wasm` em todo build — inclusive quando a Vercel restaura `node_modules` a partir de cache;
   - Auditoria automatizada confirmando a geração de `dist/index.html` e `dist/canvaskit.wasm` e verificando que **nenhum** binário `wa-sqlite.wasm` vaza para o pacote Web (graças à separação arquitetural `.native.ts` vs `.web.ts` estabelecida desde a Fase 3).
2. **Configuração Declarativa da Vercel (`vercel.json` e `.gitignore`):**
   - Roteamento **SPA (*Single-Page Application*)** com `rewrites` (`"/:path*" -> "/index.html"`), permitindo atualizar a página (`F5`) ou acessar links diretos como `/folder/<uuid>` e `/image/<uuid>` sem erro `404`;
   - Cabeçalhos HTTP otimizados: `Content-Type: application/wasm` + `Cache-Control: public, max-age=31536000, immutable` para `/canvaskit.wasm` e bundles com hash em `/_expo/static/*`, reduzindo drasticamente o tempo de abertura do editor após o primeiro acesso;
   - Cabeçalhos de segurança no navegador (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: strict-origin-when-cross-origin`);
   - Inclusão de `.vercel/` no `.gitignore` para evitar versionamento acidental de metadados locais da CLI.
3. **Testes e Documentação de Deploy:**
   - Nova suíte `src/config/__tests__/vercel-config.test.ts` garantindo em CI a integridade do `vercel.json` e da ordem de build do `canvaskit.wasm`;
   - Guia passo a passo no `README.md` explicando como conectar o repositório GitHub à Vercel e configurar as variáveis públicas `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

---

## 2. Problemas Técnicos Previstos e Como Foram Evitados

- **Erro `404` ao dar `F5` em rotas dinâmicas de SPAs estáticas:** Em hospedagens estáticas puras, acessar `/image/123` faz o servidor procurar um arquivo físico `dist/image/123.html`. Configurar `rewrites` no `vercel.json` resolve o problema preservando a prioridade nativa do filesystem da Vercel para arquivos reais (`/canvaskit.wasm`, fontes e scripts).
- **Cache de `node_modules` em CI pulando `postinstall`:** Como `public/canvaskit.wasm` não fica no Git, se um segundo deploy na Vercel reaproveitasse `node_modules` em cache sem rodar `postinstall`, o Skia falharia ao abrir uma imagem. Incluir `setup-skia-web public` explicitamente no início de `build:web` eliminou esse risco de raiz.
- **Substituição estática na AST de `process.env.EXPO_PUBLIC_*` no primeiro deploy da Vercel:** Ao abrir `dote-psi.vercel.app` no primeiro deploy, a tela de diagnóstico acusou ausência das variáveis `.env`, mesmo com elas cadastradas na Vercel. Investigando o bundle minificado em `dist/_expo/static/js/web/`, descobrimos a causa exata: em `env.ts`, a função `readPublicEnv(rawEnv = process.env)` acessava `rawEnv.EXPO_PUBLIC_SUPABASE_URL`. O plugin Babel do Expo só embute em builds de produção expressões literais `process.env.EXPO_PUBLIC_*` (nunca via variável intermediária `rawEnv`). **Solução:** Refatoramos `env.ts` para ler `process.env.EXPO_PUBLIC_SUPABASE_URL` e `process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY` diretamente quando `rawEnv` não é injetado por testes, e adicionamos um teste automatizado contra regressão — corrigindo de uma só vez tanto a produção na Vercel quanto o futuro APK Android da Fase 8!

---

## 3. O que aprendi / Conceitos aplicados

- **Diferença entre Rotas Estáticas Físicas e Roteamento Client-Side (History API):** Entender como o navegador e a CDN cooperam em uma SPA (`index.html` único + `window.history.pushState` do Expo Router).
- **Compilação Streaming de WebAssembly (`application/wasm`) e Cache Imutável:** Servir arquivos `.wasm` com o MIME type correto permite que o navegador compile o código binário enquanto os bytes ainda estão baixando pela rede, e o `Cache-Control: immutable` evita re-downloads de 8 MB nas visitas seguintes.

---

## 4. Próximos Passos (Fase 8)

- Configurar, validar e documentar a **geração do instalador Android direto (`.apk`) via EAS Build** (`eas.json` com perfil `preview`/`production` configurado para `"buildType": "apk"`), testando a instalação real no aparelho Android.
