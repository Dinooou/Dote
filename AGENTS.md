# AGENTS.md — Guia de Contexto e Regras do Projeto

Este arquivo orienta assistentes de IA e colaboradores humanos em sessões futuras sobre o contexto, as decisões imutáveis e o fluxo de trabalho deste repositório.

## 1. Visão Geral do Projeto

- **Objetivo:** Aplicativo de organização de anotações de estudo para estudantes universitários (escala inicial: ~10 usuários), servindo também como projeto prático de Engenharia de Software e portfólio no GitHub.
- **Funcionalidade central:** O usuário autenticado cria pastas e subpastas em qualquer nível (ex.: `"Faculdade" > "Cálculo II"`), importa fotos/prints de cadernos e desenha/rabisca marcações por cima das imagens sem jamais alterar a imagem original.
- **Isolamento:** Cada usuário possui conta própria e enxerga exclusivamente os próprios dados (RLS no Postgres + bucket privado no Storage).
- **Nome provisório:** `Dote`, definido em **um único lugar**: `src/config/app-meta.json` (reexportado com tipagem estrita em `src/config/app-meta.ts` e consumido por `app.config.ts` e pela UI).

## 2. Decisões Técnicas Fixas (Não Reabrir sem Consultar o Autor)

- **Frontend / Mobile / Web:** Expo (SDK 58) + React Native (0.88, New Architecture) + TypeScript (`"strict": true`) + Expo Router (`src/app/`).
  - **Alvo nativo principal:** Android, distribuído via APK direto (EAS Build com `buildType: "apk"`).
  - **iOS:** Fora do escopo inicial, mas **proibido tomar decisões que bloqueiem iOS no futuro** (ex.: respeitar limite de 2 KB do Keychain com `LargeSecureStore`).
  - **Web:** Export estático SPA do Expo hospedado na Vercel. A versão Web exige conexão com a internet (não opera offline).
- **Persistência e Offline-First:**
  - **Offline completo somente no celular:** banco local `expo-sqlite` + arquivos locais via `expo-file-system`, sincronizados em segundo plano com o Supabase.
  - **Padrão Repository (Opção A acordada na Fase 0):** Desde a Fase 3, as telas consomem interfaces de repositório; no Android os dados já leem/gravam no `expo-sqlite` local, enquanto na Web leem/gravam via cliente Supabase. O motor completo de sincronização bidirecional (`outbox` + cursor incremental + fila de arquivos) é entregue na Fase 6.
- **Backend (Supabase — região São Paulo, plano gratuito):**
  - **Auth & Privacidade:** E-mail e senha com recuperação de senha (`/forgot-password` e `/reset-password`); sessão persistida com `expo-secure-store` (padrão `LargeSecureStore` no mobile; `localStorage` na Web); exclusão completa da conta e arquivos do Storage executada pela Edge Function `supabase/functions/delete-account/index.ts` (sem jamais expor `service_role` ao cliente).
  - **Postgres:** Data API habilitada, RLS automático em novas tabelas e **concessão automática de privilégios DESATIVADA**. Toda migração em `supabase/migrations/` DEVE conceder explicitamente os privilégios (`GRANT`) apenas ao papel `authenticated` (**nunca** ao papel `anon`).
  - **Storage:** Bucket privado `images`, caminhos `{owner_id}/{image_id}.ext` e `{owner_id}/{image_id}_thumb.ext`, acesso via URLs assinadas restrito ao `auth.uid()`.
- **Desenho e Gestos (Editor Sketchbook em Tema Claro):**
  - `@shopify/react-native-skia` (com CanvasKit WASM sob demanda na Web): sistema de **camadas (`layers`)** isoladas por `<Group layer={<Paint opacity={...} />}>`, 5 instrumentos (`pen`, `pencil`, `brush`, `highlighter` e `eraser` real localizada com `blendMode="dstOut"`), parâmetros contínuos + numéricos por instrumento (`width`, `hardness` via `<BlurMask>` e `opacity`), seletor de cores com matriz 2D HSV + escala de matiz, além de **textos editáveis** (`textItems`) e **Post-its/stickers** (`postItItems`) sincronizados às coordenadas da imagem.
  - `react-native-gesture-handler` v3 (`disableReanimated: true` + `Skia.PathBuilder` incremental para traço em tempo real sem atraso) + `react-native-reanimated` (1 dedo/caneta/mouse desenha; 2 dedos fazem zoom e arraste).
  - `"Traço suave"` opcional via `perfect-freehand`, **desativado por padrão** (`false`), salvo localmente no aparelho (`AsyncStorage`) e aplicado **apenas na renderização** — os pontos salvos no banco são sempre crus, em pixels da imagem base (`width` × `height`), formato JSONB versionado (`"version": 1`).
- **Exclusão Lógica e Storage:**
  - Exclusão usa `deleted_at` (*tombstone* para sincronização), propagada em cascata para subpastas, imagens e anotações filhas, acompanhada de um snackbar temporário de **"Desfazer"** na interface antes de consolidar a remoção dos arquivos binários no Storage.
- **Datas:** `date-fns` com locale `pt-BR`. `updated_at` oficial é sempre carimbado pelo servidor via trigger no Postgres.
- **Dependências:** Sempre consultar a documentação atual e instalar módulos nativos via `npx expo install` para garantir compatibilidade com o SDK do Expo.

## 3. Convenções de Idioma e Código

- **Português do Brasil (`pt-BR`):** Interface do usuário, mensagens de erro para o usuário, comentários explicativos, commits, Issues, Pull Requests e toda a documentação (`README.md`, `docs/`).
- **Inglês (`en`):** Identificadores de código (variáveis, funções, tipos, componentes, nomes de arquivos de código) e identificadores de banco de dados (tabelas, colunas, índices, funções SQL).
- **Organização:** Código estruturado por funcionalidade em `src/features/<dominio>/`, rotas finas em `src/app/`, infraestrutura em `src/core/` e utilitários/componentes compartilhados em `src/shared/`.
- **Testes:** `jest` + `jest-expo`. Nunca colocar arquivos `*.test.ts(x)` dentro de `src/app/`.

## 4. Segurança e Segredos (Regras Inegociáveis)

- Variáveis de ambiente ficam apenas em `.env` (ignorado pelo Git). O repositório versiona somente `.env.example` com as chaves vazias `EXPO_PUBLIC_SUPABASE_URL=` e `EXPO_PUBLIC_SUPABASE_ANON_KEY=`.
- A chave `service_role` do Supabase **JAMAIS** entra no código do app, no repositório ou no chat.
- Antes de qualquer `git commit`, inspecionar `git status` e `git diff --staged` para garantir que nenhum `.env`, token, credencial ou dado pessoal seja incluído.

## 5. Fluxo de Trabalho por Fases e GitHub

1. **Ordem das Fases:**
   - **Fase 0:** Plano, setup do projeto, documentação inicial e `AGENTS.md`
   - **Fase 1:** Banco, RLS, privilégios (`GRANT`) e Storage (migrações SQL)
   - **Fase 2:** Autenticação (cadastro, login, logout, sessão segura)
   - **Fase 3:** Pastas e subpastas (anti-ciclo) + `"Última alteração"`
   - **Fase 4:** Importação de imagens (compressão ~2000 px, miniatura ~400 px, upload) e grade
   - **Fase 5:** Visualizador e editor de desenho (traços crus + Configurações com `"Traço suave"`)
   - **Fase 6:** Modo offline completo e sincronização bidirecional (aprovar `docs/sincronizacao.md` antes de codificar)
   - **Fase 7:** Versão Web (CanvasKit WASM) e deploy na Vercel
   - **Fase 8:** Geração do APK Android (EAS Build)
   - **Fase 9:** Recuperação de senha e exclusão de conta (Edge Function no servidor)
2. **Git & GitHub em cada fase:**
   - Criar Issue com checklist da fase e vinculá-la ao GitHub Project (`Dote — Roadmap MVP`).
   - Trabalhar em branch dedicada (`feat/fase-XX-nome`).
   - Commits pequenos no padrão **Conventional Commits em português**, explicando o *porquê*.
   - Atualizar documentação (`README.md` incluindo tabela de status, `docs/`, `docs/decisoes/` quando aplicável e `docs/diario/fase-XX-*.md`) **no mesmo PR do código**.
   - Abrir Pull Request para `main` com `Closes #N`, resumo do que foi feito, motivação, roteiro de testes e passos manuais necessários.
   - **Nunca fazer merge automático do PR** e sempre aguardar o `"ok"` explícito do autor antes de avançar para a próxima fase.
