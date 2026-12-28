# ADR 0012: Recuperação de Senha Resiliente e Exclusão Completa de Conta via Supabase Edge Function (`RNF06`)

- **Data:** 2026-12-27
- **Status:** Aceita

## Contexto

Na Fase 9 (fase final do roadmap do **Dote**) precisamos entregar dois fluxos críticos de ciclo de vida de conta e privacidade (**RNF01**, **RNF06** e **RNF08**):

1. **Recuperação e redefinição de senha por e-mail:** O estudante precisa solicitar um link de recuperação quando esquecer a senha e definir uma nova senha com segurança tanto acessando pelo computador quanto clicando no e-mail pelo celular.
2. **Exclusão completa da conta e de todos os dados do usuário (`RNF06`):** No Supabase, um cliente autenticado com a chave pública `anon` + JWT próprio **não possui permissão** para executar `DELETE` em `auth.users` (`auth.admin.deleteUser`), operação que exige privilégio administrativo (`service_role`). Ao mesmo tempo, uma regra inegociável de segurança do projeto determina que **a chave `service_role` jamais entre no código do aplicativo, no `.env` cliente, no repositório Git ou no chat**. Além disso, o Supabase Storage exige a remoção explícita dos objetos do bucket antes ou junto à remoção do dono, e o aplicativo Android offline-first armazena cópias locais no SQLite e no sistema de arquivos do aparelho.

## Alternativas Consideradas

1. **Função SQL `SECURITY DEFINER` (`rpc('delete_my_account')`) vs. Supabase Edge Function (`delete-account`):**
   - *Função SQL pura:* Embora uma função PL/pgSQL `SECURITY DEFINER` consiga remover linhas em `public.*` e `auth.users`, o Supabase bloqueia/desencoraja `DELETE` direto na tabela interna `storage.objects` via SQL porque isso apaga apenas o metadado no Postgres e **deixa os arquivos binários órfãos no S3 subjacente**, consumindo permanentemente a cota gratuita de 1 GB (**RNF03/RNF08**).
   - *Supabase Edge Function (`supabase/functions/delete-account/index.ts`):* Executa no servidor Deno da própria plataforma Supabase (plano gratuito), onde `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já são **injetadas automaticamente pelo runtime** sem que o desenvolvedor precise copiar ou manusear a `service_role`. A função chama a API oficial `adminClient.storage.from('images').remove(...)` (apagando de verdade os binários no S3) e em seguida `adminClient.auth.admin.deleteUser(user.id)`.
2. **Rota única `/reset-password` vs. Redirecionamento duplo (`/reset-password` + interceptação de `PASSWORD_RECOVERY` na raiz):**
   - Caso a URL `https://<dominio>/reset-password` ainda não esteja cadastrada na lista *Redirect URLs* do painel Supabase, o GoTrue faz fallback para a *Site URL* raiz (`https://<dominio>/#access_token=...&type=recovery`). Interceptar o evento `PASSWORD_RECOVERY` (e o parâmetro `type=recovery` no boot Web) no `AuthProvider` redirecionando imediatamente para `/reset-password` garante que a redefinição funcione nos dois cenários sem deixar o usuário perdido.

## Decisão

1. **Supabase Edge Function `delete-account` autocontida e sem segredos no código:**
   - Valida criptograficamente o cabeçalho `Authorization: Bearer <jwt>` via `callerClient.auth.getUser()` (nunca aceita `userId` vindo do corpo JSON);
   - Exige confirmação explícita `{ "confirmation": "EXCLUIR" }`;
   - Remove em lotes de 100 todos os arquivos `{uid}/*` registrados em `public.images` (ativos e com `deleted_at` preenchido) e faz varredura residual em `storage.from('images').list(uid)` até zerar a pasta privada do usuário;
   - Executa `adminClient.auth.admin.deleteUser(uid)`, disparando `ON DELETE CASCADE` atômico em `public.profiles`, `public.folders`, `public.images` e `public.annotations`.
2. **Dupla barreira contra exclusão acidental na UI + Limpeza local no Android:**
   - Na tela de Configurações, o usuário precisa digitar `EXCLUIR` **e** pressionar e segurar por 2 segundos o `<HoldToDeleteButton>` com preenchimento visual progressivo;
   - Confirmada a exclusão no servidor, o app executa `purgeLocalAccountData(uid)` (transação `DELETE` no SQLite local + remoção do diretório `dote-images/{uid}/` no Android) e `signOut({ scope: 'local' })`.
3. **Recuperação de senha resiliente (`/forgot-password` + `/reset-password`):**
   - `resetPasswordForEmail` aponta para `https://dote-psi.vercel.app/reset-password` (ou origem HTTPS atual), aliado à detecção automática de `PASSWORD_RECOVERY` no `AuthProvider`.

## Motivo

Atende integralmente ao requisito de privacidade **RNF06** (direito ao esquecimento completo em banco, Storage S3 e dispositivo local), preserva a cota gratuita de armazenamento sem arquivos órfãos e mantém isolamento absoluto da chave `service_role`.
