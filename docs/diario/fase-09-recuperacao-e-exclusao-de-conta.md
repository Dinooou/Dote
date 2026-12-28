# Diário de Bordo — Fase 9: Recuperação de Senha e Exclusão Completa de Conta e Dados (`RNF06`)

- **Data:** 27 de dezembro de 2026
- **Branch:** `feat/fase-09-recuperacao-e-exclusao-de-conta`
- **Issue relacionada:** `#21`

---

## 1. O que foi construído nesta fase (Encerramento 100% do Roadmap)

Na Fase 9 concluímos a última etapa planejada para o **Dote**, adicionando os fluxos completos de **Recuperação / Redefinição de Senha** e **Exclusão Definitiva de Conta, Dados e Arquivos (`RNF06`)**:

1. **Supabase Edge Function `delete-account` (`supabase/functions/delete-account/index.ts`):**
   - Função serverless em Deno versionada no repositório **sem nenhuma chave secreta no código** (consome apenas `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` injetadas automaticamente no runtime interno do Supabase);
   - Verifica criptograficamente o JWT do próprio usuário autenticado via `callerClient.auth.getUser()` e exige `{ "confirmation": "EXCLUIR" }` no corpo `POST`;
   - Apaga em lotes de 100 objetos todos os arquivos `{uid}/*` (originais comprimidas e miniaturas) do bucket privado `images` através da API de Storage — evitando arquivos órfãos no S3 — e em seguida executa `adminClient.auth.admin.deleteUser(uid)`, acionando `ON DELETE CASCADE` em `profiles`, `folders`, `images` e `annotations`.
2. **Limpeza Local Completa no Android + Proteção Dupla na UI (`src/features/auth/` e `settings-screen.tsx`):**
   - Criado o módulo multiplataforma `local-account-cleanup` (`.native.ts` / `.web.ts`), que no Android apaga em transação todos os dados do usuário nas tabelas locais do `expo-sqlite` (`annotations`, `images`, `folders`, `sync_outbox`, `sync_meta`) e remove o diretório de imagens em cache `dote-images/{uid}/` antes de limpar a sessão local;
   - Adicionada na tela de Configurações a seção **Privacidade e zona de perigo**, protegida por dupla confirmação intencional: digitação da palavra `EXCLUIR` + gesto de segurar por 2 segundos com preenchimento progressivo escuro (`HoldToDeleteButton`), além de atalho direto `"Conta, senha e privacidade"` no popover rápido de Configurações.
3. **Fluxo Completo de Recuperação e Redefinição de Senha (`forgot-password.tsx` e `reset-password.tsx`):**
   - Adicionado link `"Esqueceu sua senha?"` na tela de login levando a `/forgot-password` (`resetPasswordForEmail` com mensagem neutra anti-enumeração de contas);
   - Criada a rota dedicada `/reset-password` (acessível tanto via link de recuperação enviado por e-mail quanto pelo botão `"Alterar minha senha"` nas Configurações), integrada à detecção automática do evento `PASSWORD_RECOVERY` e de `type=recovery` no `AuthProvider`.
4. **Testes Unitários e Documentação Completa de Portfólio:**
   - Nova suíte `src/features/auth/__tests__/account-deletion.test.ts` e ampliação de `src/features/auth/__tests__/validation-and-errors.test.ts`;
   - Registrado o [ADR 0012](../decisoes/0012-recuperacao-de-senha-e-exclusao-de-conta-edge-function.md) e atualizados `README.md` (10/10 fases concluídas!), `docs/requisitos.md`, `docs/arquitetura.md` e `AGENTS.md`.

---

## 2. Problemas Técnicos Encontrados e Como Foram Resolvidos

- **Por que não apagar `storage.objects` via SQL `DELETE` direto?** No Supabase, executar `DELETE FROM storage.objects` em uma função SQL apaga apenas o registro relacional no Postgres, deixando os bytes físicos órfãos no bucket S3 subjacente. Ao utilizar uma **Edge Function** chamando `storage.from('images').remove(paths)`, o serviço de Storage remove tanto os binários físicos quanto os metadados antes da exclusão em cascata de `auth.users`.
- **Isolamento entre tipagem Deno (`supabase/functions/**`) e TypeScript do cliente React Native (`tsconfig.json`):** A função Deno importa `npm:@supabase/supabase-js@2` e usa `Deno.serve`. Adicionamos `"supabase/functions/**"` ao `exclude` do `tsconfig.json` do app Expo e extraímos toda a regra e orquestração cliente para `src/features/auth/account-deletion.ts` com injeção de dependências, mantendo `tsc --noEmit` estrito com zero erros e 100% testável no Jest.
- **Rotas tipadas do Expo Router (`typedRoutes: true`):** Ao criar novas rotas (`/forgot-password` e `/reset-password`), o arquivo `.expo/types/router.d.ts` precisa ser regenerado pelo bundler do Expo (`npm run build:web`) antes da checagem estática do `tsc --noEmit`.

---

## 3. O que aprendi / Conceitos de Engenharia de Software aplicados

- **Direito ao Esquecimento (*Privacy by Design* — LGPD / `RNF06`):** Excluir uma conta em um sistema *offline-first* distribuído exige coordenar três camadas: armazenamento de objetos em nuvem (Storage), banco relacional (Postgres com integridade referencial `ON DELETE CASCADE`) e armazenamento local do dispositivo (SQLite + cache de arquivos + SecureStore).
- **Fronteira de Confiança e Segredos de Servidor:** Operações privilegiadas (`service_role`) pertencem exclusivamente a funções de backend que validam o token JWT do próprio usuário chamador, garantindo que nenhum segredo administrativo jamais seja distribuído dentro de um `.apk` ou bundle JavaScript Web.
- **Prevenção de Enumeração de Usuários (OWASP):** Na tela *"Esqueceu sua senha?"*, exibir uma mensagem uniforme (*"Se houver uma conta associada a este e-mail..."*) impede que terceiros descubram quais e-mails estão cadastrados no sistema.

---

## 4. Conclusão do Roadmap

Com a entrega da Fase 9, **todas as 10 fases (Fases 0 a 9)** do **Dote** encontram-se concluídas, testadas, documentadas e publicadas!
