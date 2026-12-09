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
  "strokes": [
    {
      "id": "8f14e45f-ceea-467f-a8f7-1029384756ab",
      "tool": "pen",
      "color": "#EF4444",
      "width": 4,
      "points": [
        [120.5, 340.0, 0.5],
        [124.2, 343.8, 0.62],
        [130.0, 349.1, 0.58]
      ]
    },
    {
      "id": "c93a12b4-71d0-4e21-9b3c-abcdef123456",
      "tool": "highlighter",
      "color": "#FACC15",
      "width": 18,
      "points": [
        [80.0, 210.0, 0.5],
        [420.0, 212.5, 0.5]
      ]
    }
  ]
}
```

- `version`: inteiro (`1` no MVP) para permitir evolução futura do schema sem quebrar desenhos antigos.
- `tool`: `"pen"` (traço opaco) ou `"highlighter"` (marca-texto renderizado com opacidade reduzida/blend adequado). A borracha não cria traço: ela remove objetos inteiros do array `strokes`.
- `width`: espessura base do traço em pixels da imagem base.
- `points`: lista de tuplas `[x, y, pressure]`, onde `pressure` varia em `[0, 1]` (quando o hardware não informa pressão, como dedo comum ou mouse, utiliza-se `0.5`).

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
