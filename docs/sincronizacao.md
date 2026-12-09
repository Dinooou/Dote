# Desenho da Sincronização Offline-First

> **Nota de processo:** Este documento estabelece a arquitetura base de sincronização desde a Fase 0 e será revisado em detalhe — aguardando aprovação explícita do autor — **antes** do início da implementação do motor de sincronização na **Fase 6**.

---

## 1. Princípios Fundamentais

1. **Banco local como fonte imediata da UI no celular (RNF02):** Toda leitura e escrita no Android ocorre primeiro no `expo-sqlite` e no `expo-file-system`. O usuário nunca espera uma requisição HTTP para criar uma pasta, importar uma foto ou fazer um traço.
2. **UUIDs v4 gerados no cliente:** `folders.id`, `images.id` e `annotations.id` nascem no aparelho com `Crypto.randomUUID()`. Não há colisão de IDs nem necessidade de trocar "IDs provisórios" por IDs do servidor.
3. **Relógio autoritativo no servidor:** O Postgres carimba `updated_at = now()` via trigger em todo `INSERT` e `UPDATE`. O cursor de sincronização (`last_pulled_at`) usa **exclusivamente** timestamps gerados pelo servidor.
4. **Exclusão lógica (*Tombstones*):** Exclusões preenchem `deleted_at`. Isso permite que o Dispositivo B descubra, no próximo *pull*, que o Dispositivo A removeu uma pasta ou imagem.
5. **Idempotência e tolerância a falhas:** Toda operação da fila local (*outbox*) usa `UPSERT` por `id` (e por `image_id` em `annotations`). Se a internet cair no meio do envio de 10 itens, reexecutar a fila não duplica registros.

---

## 2. Estrutura Local de Controle no SQLite

Além das tabelas de domínio espelhadas (`folders`, `images`, `annotations`) acrescidas de colunas locais auxiliares (`local_uri`, `local_thumb_uri`, `sync_status`), o SQLite mantém duas estruturas de controle:

- **`sync_outbox` (Fila de saída ordenada):**
  - `seq` (`INTEGER PRIMARY KEY AUTOINCREMENT`) — preserva a ordem causal (ex.: criar pasta -> criar imagem dentro dela -> salvar desenho na imagem);
  - `entity_type` (`'folder' | 'image' | 'annotation'`);
  - `entity_id` (`TEXT`);
  - `operation` (`'UPSERT' | 'DELETE_STORAGE'`);
  - `attempts` (`INTEGER`), `last_error` (`TEXT`), `created_at` (`TEXT`).
  - *Coalescência:* Múltiplas edições seguidas no mesmo desenho antes de sincronizar atualizam/compactam a pendência da mesma `entity_id`, enviando apenas o estado mais recente.
- **`sync_meta` (Metadados por usuário):**
  - Guarda os cursores `last_pulled_at` por tabela (ou cursor global monotônico do servidor) vinculados ao `owner_id` autenticado.

---

## 3. Fluxo de um Ciclo de Sincronização (Push -> Pull)

O ciclo é disparado (com *mutex* para evitar duas execuções paralelas): **(a)** ao abrir o app autenticado, **(b)** ao detectar retorno de rede (`NetInfo`), e **(c)** após gravações locais (com *debounce*).

```mermaid
sequenceDiagram
    participant UI as Interface (Android)
    participant SQL as SQLite + FileSystem
    participant Sync as SyncEngine
    participant Storage as Supabase Storage
    participant DB as Supabase Postgres

    UI->>SQL: Grava alteracao local + insere em sync_outbox
    SQL-->>UI: Resposta imediata (Estado: Pendente)
    UI->>Sync: Dispara sync (debounce / online)

    rect rgb(240, 248, 255)
        Note over Sync,DB: Etapa 1: PUSH (respeitando ordem de FK: folders -> images -> annotations)
        loop Para cada item em sync_outbox
            alt Entidade = image com arquivo local ainda nao enviado
                Sync->>Storage: Upload {owner_id}/{image_id}.ext e _thumb.ext (upsert: true)
            end
            Sync->>DB: UPSERT registro (id, owner_id, ..., deleted_at)
            DB-->>Sync: Retorna linha com updated_at oficial do servidor
            Sync->>SQL: Atualiza updated_at local e remove item da sync_outbox
            alt Exclusao confirmada com DELETE_STORAGE pendente
                Sync->>Storage: Remove binarios do bucket images (economia da cota de 1 GB)
            end
        end
    end

    rect rgb(240, 255, 244)
        Note over Sync,DB: Etapa 2: PULL (mudancas remotas desde last_pulled_at)
        Sync->>DB: SELECT * WHERE updated_at >= :last_pulled_at ORDER BY updated_at ASC
        DB-->>Sync: Lote de folders, images, annotations (incluindo deleted_at != null)
        Sync->>SQL: Aplica mudancas remotas (respeitando protecao de itens ainda na outbox)
        Sync->>SQL: Avanca cursor last_pulled_at
    end

    Sync-->>UI: Atualiza indicador para "Sincronizado"
```

---

## 4. Conflitos Possíveis e Como São Tratados

| Cenário de Conflito | Estratégia Escolhida (*Last-Write-Wins*) | Comportamento Resultante |
| :--- | :--- | :--- |
| **Mesma pasta/imagem renomeada em dois dispositivos antes de sincronizar** | *Last-Write-Wins (LWW)* no registro | A última escrita que chega ao Postgres (ou a que possui `updated_at` mais recente) prevalece em todos os dispositivos no próximo *pull*. |
| **Edição offline no celular vs. exclusão da mesma imagem na Web** | *LWW* com prioridade segura | Se a exclusão ocorreu depois, `deleted_at` prevalece e o item some; se uma nova edição for enviada depois sem `deleted_at`, documentaremos na Fase 6 se exclusão é terminal (*delete-wins*) para evitar "ressurreição" de imagem cujo arquivo já foi apagado do Storage (**recomendado: *delete-wins*** quando `deleted_at` já existe no servidor). |
| **Movimentação cruzada de pastas offline (`A -> B` no celular e `B -> A` na Web)** | Rejeição por trigger recursiva no Postgres | A segunda operação falha na constraint anti-ciclo do banco; o `SyncEngine` captura o erro, desfaz o `parent_id` inválido (voltando para a raiz ou estado remoto) e registra aviso sem travar o restante da fila. |
| **Desenho editado na mesma imagem em dois aparelhos sem sincronizar** | *LWW* do documento `annotations.strokes` | Como `strokes` é um único JSONB por imagem no MVP, a gravação mais recente substitui o conjunto anterior de traços. |

---

## 5. Limitações Conhecidas do Modelo no MVP

1. **Granularidade de conflito em desenhos:** O LWW opera no nível do registro `annotations` (1 por imagem), e não fazendo *merge* traço a traço (CRDT). Como o app é de uso individual (um mesmo estudante alternando entre celular e PC), conflitos simultâneos no mesmo segundo/sessão offline são raros e aceitáveis para a simplicidade do MVP.
2. **Download sob demanda de imagens grandes:** No *pull*, metadados do banco são pequenos e baixados imediatamente; já as miniaturas (~30 KB) são cacheadas com prioridade na grade, enquanto a imagem de alta resolução (~2000 px) é baixada e salva em cache local ao abrir a imagem (ou em pré-busca leve em Wi-Fi), economizando franquia de dados móveis e banda do Supabase.
3. **Janela do botão "Desfazer" na exclusão:** A remoção física dos arquivos no Supabase Storage só é enfileirada/executada após encerrar a janela temporária do *snackbar* **"Desfazer"** na interface, garantindo reversão instantânea caso o usuário tenha tocado em excluir por engano.
