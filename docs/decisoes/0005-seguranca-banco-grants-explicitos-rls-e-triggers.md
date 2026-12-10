# ADR 0005: Defesa em Profundidade no Banco (GRANT Explícito, RLS Otimizado e Triggers)

- **Data:** 2026-12-09
- **Status:** Aceita

## Contexto

O projeto Supabase do aplicativo foi provisionado com **concessão automática de acesso à Data API desativada** e **RLS habilitado por padrão**. Além disso, por ser um aplicativo *offline-first* onde o cliente gera UUIDs e envia payloads de sincronização (`UPSERT`), não podemos confiar no relógio do dispositivo para o campo `updated_at`, nem apenas na validação visual da interface para evitar ciclos de pastas ou associação cruzada de IDs entre contas diferentes.

## Alternativas Consideradas

1. **Confiar apenas nas políticas RLS padrão e validações no cliente TypeScript:** Mais simples no SQL, porém vulnerável a relógios desajustados no celular (quebrando o cursor `updated_at` da sincronização), sujeito a ciclos de pastas se dois dispositivos moverem pastas offline em direções opostas e menos eficiente se `auth.uid()` for chamado diretamente linha a linha sem subconsulta.
2. **Defesa em profundidade em três camadas no PostgreSQL:**
   - **Camada 1 — Privilégios SQL mínimos (`REVOKE` / `GRANT`):** Revogar tudo de `PUBLIC` e `anon`, concedendo somente `SELECT, INSERT, UPDATE` ao papel `authenticated` (sem `DELETE` físico direto, já que exclusões no MVP são lógicas via `deleted_at`).
   - **Camada 2 — RLS otimizado com *initPlan* (`(select auth.uid())`):** Políticas separadas por comando com `TO authenticated`, `USING` e `WITH CHECK`, envolvendo `auth.uid()` em `(select auth.uid())` para que o planejador do Postgres calcule o ID uma única vez por query.
   - **Camada 3 — Triggers de integridade no servidor (`SET search_path = ''`):** Carimbo forçado de `updated_at = now()` no servidor, imutabilidade de `owner_id` e `created_at` em updates, verificação recursiva anti-ciclo (`WITH RECURSIVE`) em `folders` e validação de consistência de `owner_id` e prefixo `{owner_id}/` nos caminhos do Storage em `images`.

## Decisão

Adotar a **Alternativa 2 (Defesa em profundidade em três camadas)** nas migrações SQL da Fase 1.

## Motivo

- **Zero superfície para requisições não autenticadas:** Mesmo que alguém descubra a URL e a chave pública do projeto, o papel `anon` não possui privilégio algum nas tabelas nem políticas no bucket privado `images`.
- **Confiabilidade da sincronização:** O cursor incremental da Fase 6 pode confiar 100% na monotonicidade do `updated_at` carimbado pelo servidor.
- **Integridade garantida contra concorrência offline:** Ciclos de pastas e referências cruzadas são impossíveis no banco, independentemente do estado offline dos clientes.
- **Conformidade com o Supabase Security & Performance Advisor:** Todas as funções definem `SET search_path = ''` (prevenindo *search_path hijacking*), políticas usam `(select auth.uid())` e evitamos índices duplicados na coluna `annotations.image_id` (já coberta por `UNIQUE`).
