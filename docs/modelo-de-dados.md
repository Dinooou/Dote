# Modelo de Dados, Segurança (RLS) e Storage

Este documento descreve a modelagem relacional no PostgreSQL (Supabase), a estrutura espelhada no SQLite local do aplicativo Android, o formato JSONB dos desenhos e as regras de segurança.

---

## 1. Diagrama Entidade-Relacionamento (ER)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 (trigger no cadastro)"
    AUTH_USERS ||--o{ FOLDERS : "possui (owner_id)"
    AUTH_USERS ||--o{ IMAGES : "possui (owner_id)"
    AUTH_USERS ||--o{ ANNOTATIONS : "possui (owner_id)"

    FOLDERS ||--o{ FOLDERS : "contem subpastas (parent_id)"
    FOLDERS ||--o{ IMAGES : "agrupa (folder_id)"
    IMAGES ||--o| ANNOTATIONS : "possui rabiscos (1:1 no MVP)"

    PROFILES {
        uuid id PK "FK -> auth.users.id"
        text display_name
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    FOLDERS {
        uuid id PK "Gerado no cliente (UUID v4)"
        uuid owner_id FK "-> auth.users.id"
        uuid parent_id FK "-> folders.id (NULL = raiz)"
        text name
        timestamptz created_at
        timestamptz updated_at "Carimbado por trigger no servidor"
        timestamptz deleted_at "NULL = ativo (exclusao logica)"
    }

    IMAGES {
        uuid id PK "Gerado no cliente (UUID v4)"
        uuid owner_id FK "-> auth.users.id"
        uuid folder_id FK "-> folders.id"
        text name
        text storage_path "{owner_id}/{image_id}.ext"
        text thumb_path "{owner_id}/{image_id}_thumb.ext"
        integer width "Largura em px da imagem base"
        integer height "Altura em px da imagem base"
        integer size_bytes "Tamanho do arquivo principal"
        timestamptz created_at
        timestamptz updated_at "Carimbado por trigger no servidor"
        timestamptz deleted_at "NULL = ativo (exclusao logica)"
    }

    ANNOTATIONS {
        uuid id PK "Gerado no cliente (UUID v4)"
        uuid owner_id FK "-> auth.users.id"
        uuid image_id UK "FK -> images.id (UNIQUE no MVP)"
        jsonb strokes "Payload versionado (version: 1)"
        timestamptz created_at
        timestamptz updated_at "Carimbado por trigger no servidor"
        timestamptz deleted_at "NULL = ativo (exclusao logica)"
    }
```

---

## 2. Convenções Gerais das Tabelas

1. **Chaves primárias geradas no cliente (`id uuid`):** Todas as entidades criadas pelo usuário (`folders`, `images`, `annotations`) têm seu UUID v4 gerado localmente no dispositivo (`expo-crypto`), permitindo criação imediata sem internet e inserção idempotente (`UPSERT`) na sincronização.
2. **Autoridade de tempo (`updated_at`):** No Postgres, uma *trigger* `BEFORE INSERT OR UPDATE` força `updated_at = now()` usando o relógio do servidor. Isso evita anomalias de sincronização caso o relógio do celular do usuário esteja adiantado ou atrasado. Localmente, o SQLite exibe o horário local até receber a confirmação do servidor.
3. **Exclusão lógica (`deleted_at`):** Registros removidos não sofrem `DELETE` físico imediato no Postgres; recebem um timestamp em `deleted_at` (*tombstone*) para que outros dispositivos conectados à mesma conta saibam, ao sincronizar, que o item foi excluído.
4. **Índices obrigatórios:**
   - `owner_id` e `updated_at` em todas as tabelas sincronizáveis (acelera consultas filtradas por RLS e busca incremental por cursor `updated_at > :cursor`);
   - `folders(parent_id)` para navegação hierárquica;
   - `images(folder_id)` para listagem da grade por pasta;
   - `annotations(image_id)` (coberto pela restrição `UNIQUE`).
5. **Integridade anti-ciclo em `folders`:** Além da validação preventiva no cliente, uma *trigger* em PL/pgSQL no servidor percorre a cadeia de `parent_id` com `WITH RECURSIVE` em updates para rejeitar qualquer ciclo (`A -> B -> A`), mesmo em edições offline concorrentes.

---

## 3. Formato JSONB de `annotations.strokes`

Os desenhos são armazenados na coluna `strokes` (`jsonb`) sempre com **pontos crus** (sem suavização prévia) e **coordenadas em pixels do espaço da imagem base** (`0..width` no eixo X e `0..height` no eixo Y, correspondentes às colunas `width` e `height` de `images`). A justificativa geométrica desta escolha está registrada no [ADR 0003](./decisoes/0003-coordenadas-tracos-pixels-imagem.md).

```json
{
  "version": 1,
  "activeLayerId": "layer-default-1",
  "layers": [
    {
      "id": "layer-default-1",
      "name": "Camada 1",
      "visible": true,
      "opacity": 1
    }
  ],
  "strokes": [
    {
      "id": "8f14e45f-ceea-467f-a8f7-1029384756ab",
      "layerId": "layer-default-1",
      "tool": "pen",
      "color": "#1D4ED8",
      "width": 6,
      "opacity": 1,
      "hardness": 1,
      "points": [
        [120.5, 340.0, 0.5],
        [124.2, 343.8, 0.62],
        [130.0, 349.1, 0.58]
      ]
    },
    {
      "id": "c93a12b4-71d0-4e21-9b3c-abcdef123456",
      "layerId": "layer-default-1",
      "tool": "eraser",
      "color": "#000000",
      "width": 24,
      "opacity": 1,
      "hardness": 0.6,
      "points": [
        [122.0, 341.0, 0.5],
        [128.0, 347.5, 0.5]
      ]
    }
  ],
  "textItems": [
    {
      "id": "a1b2c3d4-1111-4222-8333-444455556666",
      "layerId": "layer-default-1",
      "x": 160,
      "y": 90,
      "width": 420,
      "height": 84,
      "zIndex": 2,
      "content": "Teorema Fundamental do Cálculo",
      "preset": "title1",
      "fontFamily": "serif",
      "fontSize": 54,
      "textColor": "#0F172A",
      "backgroundColor": "transparent"
    }
  ],
  "postItItems": [
    {
      "id": "e5f6a7b8-1111-4222-8333-444455556666",
      "layerId": "layer-default-1",
      "x": 420,
      "y": 240,
      "width": 260,
      "height": 170,
      "opacity": 0.92,
      "zIndex": 1,
      "title": "Revisar para a prova",
      "content": "Conferir os limites de integração após a substituição.",
      "paperColor": "#FEF08A",
      "textColor": "#1E293B",
      "fontSize": 18,
      "collapsed": false
    }
  ]
}
```

- `version`: inteiro (`1` no MVP), validado pela constraint `annotations_strokes_envelope_check` no PostgreSQL e retrocompatível com registros legados que possuam apenas `{ "version": 1, "strokes": [...] }`.
- `layers` / `activeLayerId`: lista ordenada (do fundo para o topo) de camadas independentes, cada uma com `visible` e `opacity` (`0..1`), renderizadas em buffers offscreen (`<Group layer>`) no Skia.
- `strokes`: lista de traços vetoriais contendo:
  - `tool`: `"pen"` | `"pencil"` | `"brush"` | `"highlighter"` | `"eraser"` (a borracha é gravada como traço recortador `blendMode="dstOut"` dentro do buffer da sua `layerId`, apagando exatamente a região por onde passa sem afetar outras camadas nem a imagem de fundo);
  - `width`: espessura em pixels da imagem base (`1..120`);
  - `opacity`: opacidade individual do traço (`0.05..1`);
  - `hardness`: dureza da ponta (`0..1`, convertida em desfoque Gaussiano `<BlurMask>` na renderização);
  - `points`: lista de tuplas `[x, y, pressure]`, onde `pressure` varia em `[0, 1]` (`0.5` quando o hardware não reporta pressão).
- `textItems`: caixas de texto editáveis inline e redimensionáveis pelas bordas/cantos (`width`, `height`), com ordem de sobreposição (`zIndex`), hierarquia tipográfica (`title1 | title2 | title3 | body`), família de fonte (`sans | serif | mono | handwriting`), tamanho, cor de texto e cor de fundo (`#RRGGBB` ou `transparent`).
- `postItItems`: cartões estilo *Post-it* redimensionáveis pelas bordas/cantos (`width`, `height`) em coordenadas `(x, y)` da imagem base, com `opacity` individual (`0.1..1.0`), `zIndex`, título, nota, cor do papel, cor do texto, tamanho da fonte e estado `collapsed` (recolhido/expandido).

---

## 4. Segurança: Privilégios Explícitos e RLS

O projeto Supabase está configurado com **concessão automática de acesso à Data API desativada** e **RLS habilitado por padrão**. Portanto, as migrações SQL em `supabase/migrations/` seguem três camadas rígidas:

1. **Revogação/Ausência total para `anon`:** Nenhum privilégio de tabela é concedido ao papel anônimo (`anon`).
2. **Concessão mínima para `authenticated`:**
   - `GRANT USAGE ON SCHEMA public TO authenticated;`
   - `GRANT SELECT, INSERT, UPDATE ON public.profiles, public.folders, public.images, public.annotations TO authenticated;` *(não concedemos `DELETE` físico direto via cliente, pois o MVP utiliza exclusão lógica via `UPDATE ... SET deleted_at = now()`)*.
3. **Políticas RLS otimizadas:** Uso de `(select auth.uid())` para que o planejador do Postgres avalie o ID do usuário uma única vez por query (*initPlan*):
   - Em `profiles`: `id = (select auth.uid())` em `SELECT` e `UPDATE` (com `WITH CHECK`). A criação inicial ocorre via trigger `SECURITY DEFINER` no evento `AFTER INSERT ON auth.users`.
   - Em `folders`, `images` e `annotations`: `owner_id = (select auth.uid())` tanto em `USING` quanto em `WITH CHECK`.

---

## 5. Supabase Storage (Bucket `images`)

- **Visibilidade:** Bucket **privado** (`public = false`).
- **Padrão de caminhos:**
  - Imagem principal (~2000 px): `{owner_id}/{image_id}.{ext}` (ex.: `.jpg` ou `.webp`)
  - Miniatura (~400 px): `{owner_id}/{image_id}_thumb.{ext}`
- **Políticas em `storage.objects`:** Restritas ao papel `authenticated`, exigindo `bucket_id = 'images'` e `(storage.foldername(name))[1] = (select auth.uid())::text` para leitura, upload, atualização e remoção (limpeza de arquivos após exclusão confirmada).
- **Acesso na UI:** Na Web (e ao baixar para o cache local no celular), os arquivos são acessados por **URLs assinadas temporárias** (`createSignedUrl`).

---

## 6. Migrações Versionadas e Como Aplicar no Supabase

Os arquivos SQL vivem em [`supabase/migrations/`](../supabase/migrations/) na ordem exata de execução:

1. [`20261209213000_create_schema_tables_and_triggers.sql`](../supabase/migrations/20261209213000_create_schema_tables_and_triggers.sql) — Tabelas (`profiles`, `folders`, `images`, `annotations`), constraints, índices e triggers (`updated_at` no servidor, anti-ciclo recursivo, validação de mesmo `owner_id` e criação automática de `profiles` no cadastro).
2. [`20261209213100_configure_grants_and_rls.sql`](../supabase/migrations/20261209213100_configure_grants_and_rls.sql) — Revogação de `PUBLIC`/`anon`, `GRANT` explícito apenas a `authenticated` e políticas RLS otimizadas com `(select auth.uid())`.
3. [`20261209213200_configure_private_storage_bucket.sql`](../supabase/migrations/20261209213200_configure_private_storage_bucket.sql) — Criação idempotente do bucket privado `images` e políticas RLS em `storage.objects`.

Script auxiliar de auditoria pós-migração:
- [`supabase/verify_phase_01.sql`](../supabase/verify_phase_01.sql) — Consulta somente-leitura que verifica as 7 garantias de segurança e estrutura da Fase 1.

### Opção A — Pelo SQL Editor do Painel Supabase (Recomendado pela simplicidade)

1. Acesse o painel do projeto no [Supabase Dashboard](https://supabase.com/dashboard) e abra **SQL Editor** no menu lateral esquerdo.
2. Clique em **New query**.
3. Abra localmente o arquivo **`20261209213000_create_schema_tables_and_triggers.sql`**, copie todo o conteúdo, cole no editor e clique em **Run** (`Ctrl + Enter`). Aguarde a mensagem `Success. No rows returned`.
4. Repita o mesmo processo para o 2º arquivo (**`20261209213100_configure_grants_and_rls.sql`**) e depois para o 3º arquivo (**`20261209213200_configure_private_storage_bucket.sql`**).
5. Por fim, cole o conteúdo de **`supabase/verify_phase_01.sql`** e clique em **Run**: todas as **7 linhas** da tabela resultante devem exibir status **`OK`**.

### Opção B — Pelo Supabase CLI via Terminal

Caso prefira gerenciar migrações pela linha de comando oficial:

```bash
# 1. Autenticar a CLI na sua conta Supabase (abre o navegador)
npx supabase login

# 2. Vincular a pasta local ao seu projeto remoto (o Project ID são os caracteres antes de .supabase.co na sua URL)
npx supabase link --project-ref <SEU_PROJECT_REF>

# 3. Enviar todas as migrações pendentes de supabase/migrations/ em ordem
npx supabase db push
```

Após o `db push`, você também pode executar `supabase/verify_phase_01.sql` no SQL Editor para visualizar o relatório das 7 verificações.
