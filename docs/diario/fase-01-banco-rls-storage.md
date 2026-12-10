# Diário de Bordo — Fase 1: Banco de Dados, RLS, Privilégios e Storage

- **Data:** 09 de dezembro de 2026
- **Branch:** `feat/fase-01-banco-rls-storage`
- **Issue relacionada:** `#3`

---

## 1. O que foi construído nesta fase

Na Fase 1 transformamos o modelo conceitual de dados em migrações SQL versionadas, auditáveis e prontas para produção no PostgreSQL/Supabase, além dos contratos TypeScript correspondentes no cliente:

1. **Migração 1 — Tabelas, Índices e Triggers (`20261209213000_create_schema_tables_and_triggers.sql`):**
   - Criação das tabelas `profiles`, `folders`, `images` e `annotations` com chaves UUID, `created_at`, `updated_at` e `deleted_at` (exclusão lógica);
   - Validação estrutural diretamente no Postgres para o envelope JSONB `annotations.strokes` (`{"version": 1, "strokes": [...]}`) e unicidade `1:1` por imagem no MVP;
   - Índices dedicados para navegação (`parent_id`, `folder_id`), filtragem RLS (`owner_id`) e busca incremental de sincronização (`updated_at` e compostos `(owner_id, updated_at)`);
   - Triggers `BEFORE INSERT OR UPDATE` que carimbam `updated_at` exclusivamente com o relógio do servidor (`pg_catalog.now()`) e impedem alteração de `owner_id` ou `created_at` após a criação;
   - Trigger recursiva `check_folder_hierarchy` (`WITH RECURSIVE`, com teto de segurança de 64 níveis) impedindo mover uma pasta para dentro de si mesma ou de uma descendente;
   - Trigger `handle_new_user` (`SECURITY DEFINER`) em `auth.users` para criar automaticamente a linha em `public.profiles` no instante do cadastro.
2. **Migração 2 — Privilégios Explícitos e RLS (`20261209213100_configure_grants_and_rls.sql`):**
   - Como o projeto Supabase está com concessão automática de privilégios à Data API desativada, revogamos explicitamente acessos de `PUBLIC` e `anon` e concedemos apenas `SELECT, INSERT, UPDATE` ao papel `authenticated`;
   - Criação das 12 políticas RLS (`SELECT`, `INSERT`, `UPDATE` nas 4 tabelas) com `USING` e `WITH CHECK` usando `(select auth.uid())`.
3. **Migração 3 — Storage Privado (`20261209213200_configure_private_storage_bucket.sql`):**
   - Provisionamento idempotente do bucket privado `images` (`public = false`, limite de 10 MB por arquivo e tipos MIME restritos a JPEG, PNG e WebP);
   - Políticas em `storage.objects` permitindo leitura, upload, atualização (`upsert`) e remoção apenas quando o primeiro segmento do caminho coincide com `(select auth.uid())::text`.
4. **Verificação SQL e Tipagem TypeScript no App:**
   - Script somente-leitura `supabase/verify_phase_01.sql` que testa em uma única consulta as 7 garantias da fase no SQL Editor;
   - Tipos estritos do banco e validador em tempo de execução do schema `strokes` v1 (`src/core/supabase/database.types.ts`), construtor seguro de caminhos de Storage contra *path traversal* (`src/core/supabase/storage-paths.ts`) e 7 novos testes unitários (`12/12` no total).

---

## 2. Problemas/Detalhes Técnicos Encontrados e Como Foram Resolvidos

- **Permissão de propriedade em `storage.objects` no SQL Editor:** No Supabase, a tabela `storage.objects` pertence ao papel interno `supabase_storage_admin` (e já vem com RLS ativo de fábrica). Incluir `ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY` em um script rodado no SQL Editor pode gerar erro `must be owner of table objects`. **Solução:** Criamos diretamente as políticas `CREATE POLICY ... ON storage.objects` (operação permitida ao papel administrativo do projeto) e verificamos o status no script de diagnóstico.
- **Prevenção de cascata bloqueada na futura exclusão de conta (Fase 9):** Se `folders.parent_id` usasse `ON DELETE RESTRICT`, um `DELETE FROM auth.users` na Fase 9 poderia falhar dependendo da ordem interna de remoção entre pasta pai e subpasta. **Solução:** Usamos `ON DELETE CASCADE` nas chaves estrangeiras ligadas ao usuário, enquanto no uso normal do aplicativo nenhum `DELETE` físico pode ser chamado pelo cliente porque o papel `authenticated` só recebeu `GRANT SELECT, INSERT, UPDATE`.
- **Boas práticas do Supabase Advisor (Segurança e Performance):**
  - Definimos `SET search_path = ''` e nomes totalmente qualificados (`public.`, `pg_catalog.`) em todas as funções PL/pgSQL para evitar alertas de *mutable search_path*;
  - Não criamos um `CREATE INDEX` redundante em `annotations(image_id)` porque a constraint `UNIQUE (image_id)` já cria automaticamente um índice B-tree único nessa coluna.

---

## 3. O que aprendi / Conceitos aplicados

- **Diferença entre `GRANT` (Privilégio de Tabela) e `RLS` (Política de Linha) no PostgreSQL:** O `GRANT` define *quais verbos SQL* um papel pode tentar executar na tabela inteira (ex.: bloquear completamente o papel `anon` na porta de entrada e proibir `DELETE` físico), enquanto o `RLS` filtra *quais linhas específicas* o usuário autenticado pode enxergar ou gravar (`owner_id = auth.uid()`). Usar os dois juntos é defesa em profundidade real.
- **Otimização `(select auth.uid())` em RLS:** Escrever `owner_id = (select auth.uid())` em vez de `owner_id = auth.uid()` faz o PostgreSQL transformar a chamada em um *initPlan* avaliado uma única vez por query, em vez de reexecutar a função a cada linha varrida.
- **CTEs Recursivas (`WITH RECURSIVE`) em Triggers:** Árvores auto-referenciadas (`parent_id -> id`) exigem validação no banco para evitar grafos cíclicos impossíveis de renderizar na interface.

---

## 4. Próximos Passos (Fase 2)

- Instalar `@supabase/supabase-js`, `react-native-url-polyfill`, `expo-secure-store`, `@react-native-async-storage/async-storage`, `aes-js` e `react-native-get-random-values`;
- Implementar o cliente Supabase tipado com `<Database>` usando o padrão `LargeSecureStore` no celular e armazenamento web no navegador;
- Construir as telas e fluxos de Cadastro, Login, Logout e proteção automática de rotas no Expo Router (RF01).
