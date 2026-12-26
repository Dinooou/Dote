# Protocolo e Arquitetura de Sincronização Offline-First (Fase 6)

Este documento especifica o desenho completo do motor de sincronização bidirecional do **Dote** (**RF08**, **RF09**, **RNF02** e **RNF07**), detalhando as estruturas do SQLite local, a ordem causal de envio/recebimento, o ciclo de vida dos arquivos de imagem, o tratamento determinístico de todos os conflitos possíveis e as limitações conscientes do MVP.

---

## 1. Escopo por Plataforma e Princípios Fundamentais

1. **Divisão clara entre Android e Web (decisão fixa do projeto):**
   - **Android (`.native.ts` — Offline-First completo):** A interface lê e grava 100% no banco local `expo-sqlite` (`dote_offline_v1.db`) e no sistema de arquivos local (`expo-file-system`), respondendo instantaneamente mesmo em modo avião. O `SyncEngine` atua exclusivamente em segundo plano.
   - **Web (`.web.ts` — Online direto):** Opera conectada diretamente ao Supabase (Postgres + Storage), exibindo apenas um indicador leve de conectividade (`Sincronizado` quando online / `Offline` caso o navegador perca internet).
2. **IDs UUID v4 gerados no cliente (`expo-crypto`):**
   - `folders.id`, `images.id` e `annotations.id` nascem no próprio aparelho. Não existem "IDs temporários", eliminando remapeamento de chaves estrangeiras ao sincronizar pastas e imagens criadas offline.
3. **Relógio autoritativo único no Servidor (`updated_at`):**
   - No Postgres, uma *trigger* `BEFORE INSERT OR UPDATE` força `updated_at = now()`. O relógio do celular é usado **apenas** para exibição imediata provisória na tela antes do envio; os cursores de sincronização (`last_pulled_*_at`) guardam **exclusivamente** timestamps devolvidos pelo Postgres, blindando o protocolo contra celulares com horário atrasado ou adiantado.
4. **Exclusão lógica (*Tombstones* com `deleted_at`):**
   - Nenhum registro sincronizável sofre `DELETE` físico na Data API. Preencher `deleted_at` propaga a exclusão para outros aparelhos conectados à mesma conta e permite limpar caches locais obsoletos.
5. **Idempotência e retomada segura (*Crash & Network Resilience*):**
   - Uploads no Storage usam `upsert: true` nos caminhos determinísticos `{owner_id}/{image_id}.jpg` e `{owner_id}/{image_id}_thumb.jpg`.
   - Escritas no Postgres usam `UPSERT` (`ON CONFLICT (id)` para `folders`/`images` e `ON CONFLICT (image_id)` para `annotations`).
   - Cada item só é removido da fila `sync_outbox` **após** confirmação HTTP `2xx` do servidor. Se a bateria acabar ou o sinal cair no 4º item de uma fila de 10, a próxima execução retoma do 4º item sem duplicar os 3 primeiros.

---

## 2. Estrutura Local no SQLite (`dote_offline_v1.db`)

As tabelas locais já operam desde a Fase 3. Na Fase 6 adicionamos de forma idempotente apenas a coluna auxiliar `storage_uploaded INTEGER NOT NULL DEFAULT 0` em `images` para separar o upload binário da atualização de metadados (evitando reenviar 400 KB de foto quando o usuário apenas renomeia ou move uma imagem já sincronizada!):

| Tabela Local | Papel na Sincronização |
| :--- | :--- |
| **`folders`** | Espelha `public.folders` + `sync_status` (`'pending' \| 'synced' \| 'error'`). |
| **`images`** | Espelha `public.images` + `local_uri`, `local_thumb_uri`, `storage_uploaded` (`0 \| 1`) e `sync_status`. |
| **`annotations`** | Espelha `public.annotations` (com o JSONB `version: 1` serializado contendo `layers`, `strokes`, `textItems` e `postItItems`) + `sync_status`. |
| **`sync_outbox`** | Fila de pendências locais por `owner_id`: `(seq AUTOINCREMENT, owner_id, entity_type, entity_id, operation, attempts, last_error, created_at)`. |
| **`sync_meta`** | Dicionário chave-valor por `owner_id` que persiste os cursores `last_pulled_folders_at`, `last_pulled_images_at`, `last_pulled_annotations_at` e `last_synced_at`. |

### Coalescência na `sync_outbox` e Proteção da Janela "Desfazer"
- **Coalescência:** Se o usuário fizer 30 traços seguidos em uma imagem enquanto está sem internet, `enqueueLocalSyncMutation` substitui a entrada `UPSERT` anterior daquela `annotation` na `sync_outbox`. Quando a internet volta, apenas **1 requisição** com o documento final consolidado é enviada.
- **Janela do Snackbar "Desfazer" (~6,5 s):** Ao excluir uma pasta ou imagem, o repositório grava imediatamente o `UPSERT` com `deleted_at` preenchido, mas a operação `DELETE_STORAGE` (que apaga definitivamente os arquivos `.jpg` no bucket do Supabase para economizar a cota gratuita de 1 GB) **só entra na `sync_outbox` após expirar o tempo do botão "Desfazer"**. Além disso, o `SyncEngine` aguarda qualquer janela ativa de *Desfazer* antes de executar `DELETE_STORAGE`.

---

## 3. Fluxo Completo de um Ciclo (`PUSH` → `PULL` → `CACHE`)

Um *mutex* em memória garante que **nunca rodem dois ciclos simultâneos**. Se uma nova edição local acontecer durante um ciclo em andamento, uma flag `rerunRequested = true` agenda automaticamente um ciclo complementar logo ao término do atual.

### Gatilhos Automáticos
1. **Abertura / Login:** Assim que a sessão autenticada é restaurada no Android;
2. **Retorno de Conectividade:** Monitorado via `expo-network` (`Network.addNetworkStateListener`) quando `isConnected && isInternetReachable !== false` transiciona de offline para online;
3. **Retorno ao Primeiro Plano:** Via `AppState` (`change` → `'active'`);
4. **Após Mutações Locais:** Com *debounce* de `~1,2 s` após criar/editar pastas, importar imagens ou salvar rabiscos;
5. **Toque Manual no Indicador de Sincronização:** Permite forçar sincronização imediata ou retentar em caso de erro.

```mermaid
sequenceDiagram
    participant UI as App Android (UI)
    participant SQL as SQLite + FileSystem
    participant Sync as SyncEngine (Mutex)
    participant Store as Supabase Storage
    participant PG as Supabase Postgres

    UI->>SQL: Grava no SQLite + enfileira em sync_outbox
    SQL-->>UI: Resposta em < 10 ms (Indicador: Pendente)
    UI->>Sync: Gatilho (debounce 1.2s / volta da rede / abertura)

    rect rgb(238, 242, 255)
        Note over Sync,PG: ETAPA 1 — PUSH (Ordem estrita de integridade referencial)
        Sync->>SQL: 1.1 Le folders pendentes e ordena topologicamente (Pais antes de Filhos)
        Sync->>PG: UPSERT folders (em ordem topologica) -> recebe updated_at do servidor
        Sync->>SQL: 1.2 Le images pendentes (UPSERT)
        loop Para cada imagem ativa com storage_uploaded = 0
            Sync->>Store: Upload main.jpg e thumb.jpg (upsert: true)
            Sync->>SQL: Marca storage_uploaded = 1
        end
        Sync->>PG: UPSERT images -> recebe updated_at do servidor
        Sync->>SQL: 1.3 Le annotations pendentes (UPSERT)
        Sync->>PG: UPSERT annotations (onConflict: image_id) -> recebe updated_at
        Sync->>SQL: 1.4 Le operacoes DELETE_STORAGE (ja fora da janela Desfazer)
        Sync->>Store: Remove main.jpg e thumb.jpg do Storage
        Sync->>SQL: Remove itens concluidos da sync_outbox
    end

    rect rgb(240, 253, 244)
        Note over Sync,PG: ETAPA 2 — PULL INCREMENTAL (Por cursor updated_at do servidor)
        Sync->>PG: SELECT folders WHERE updated_at >= :cursor ORDER BY updated_at ASC, id ASC
        Sync->>SQL: Ordena pais->filhos, aplica linhas sem pendencia na outbox e avanca cursor
        Sync->>PG: SELECT images WHERE updated_at >= :cursor ORDER BY updated_at ASC, id ASC
        Sync->>SQL: Aplica metadados (se deleted_at != null, limpa arquivos locais em cache)
        Sync->>PG: SELECT annotations WHERE updated_at >= :cursor ORDER BY updated_at ASC, id ASC
        Sync->>SQL: Aplica JSONB strokes (preservando linhas com edicao local pendente)
    end

    rect rgb(254, 249, 195)
        Note over Sync,Store: ETAPA 3 — CACHE DE ARQUIVOS (Segundo plano)
        Sync->>Store: Gera URLs assinadas em lote e baixa miniaturas (_thumb.jpg) faltantes
        Sync->>SQL: Atualiza local_thumb_uri (grade pronta para uso offline!)
    end

    Sync-->>UI: Estado = Sincronizado
```

### Por que a Ordenação Topológica de Pastas é Obrigatória no `PUSH` e no `PULL`?
Imagine que o estudante, **offline**, faça estes 3 passos:
1. Cria a pasta `"Faculdade"` (`seq = 1`);
2. Cria a subpasta `"Cálculo II"` dentro de `"Faculdade"` (`seq = 2`, `parent_id = Faculdade`);
3. Renomeia `"Faculdade"` para `"Faculdade 2026"` (a coalescência apaga `seq = 1` e cria `seq = 3`).

Agora `"Cálculo II"` (`seq = 2`) apareceria **antes** da pasta mãe `"Faculdade 2026"` (`seq = 3`) na fila! Se enviássemos na ordem bruta de `seq`, o Postgres rejeitaria `"Cálculo II"` por violação de chave estrangeira (`folders_parent_id_fkey`). O mesmo ocorre no `PULL` quando uma pasta mãe é renomeada depois da criação da subpasta (`updated_at` da mãe > `updated_at` da filha).
Por isso, o `SyncEngine` executa uma **ordenação topológica em largura (BFS, pais antes de filhos)** em todo lote de `folders`, tanto no `PUSH` quanto no `PULL`, garantindo integridade referencial matemática em 100% dos casos.

---

## 4. Estratégia de Cache de Imagens e Uso de Armazenamento

Para equilibrar experiência offline imediata (**RF08**) com economia de franquia de dados e memória do celular (**RNF03**):

1. **Imagens criadas no próprio celular:** Já nascem gravadas em `${documentDirectory}dote/images/{owner_id}/` (arquivo principal ~2000 px + miniatura ~400 px), portanto funcionam offline desde o primeiro milissegundo.
2. **Imagens criadas na Web (ou em outro celular) recebidas via `PULL`:**
   - **Miniaturas (`_thumb.jpg`, ~25–45 KB cada):** São baixadas automaticamente logo após o `PULL` de metadados usando URLs assinadas em lote (`createSignedUrls`), preenchendo `local_thumb_uri`. Assim, navegar pelas pastas e ver todas as grades funciona offline imediatamente.
   - **Imagem Principal (`{image_id}.jpg`, ~200–500 KB):**
     - Ao abrir uma imagem no visualizador/editor cujo `local_uri` ainda não está em disco, o repositório baixa o arquivo via URL assinada, **persiste definitivamente em `local_uri`** no sistema de arquivos local e abre no Skia — a partir daí ela fica 100% disponível offline para leitura e desenho;
     - Adicionalmente, em conexões **Wi-Fi**, o `SyncEngine` faz pré-download gradual (em fila leve de baixa prioridade, até um limite seguro por ciclo) das imagens principais recentes ainda não cacheadas, para que o estudante tenha seu caderno completo no bolso antes de sair de casa.
3. **Limpeza de cache ao receber exclusão remota:** Se o `PULL` trouxer `images.deleted_at IS NOT NULL`, os arquivos locais `local_uri` e `local_thumb_uri` correspondentes são removidos do aparelho de forma idempotente.

---

## 5. Matriz Completa de Conflitos e Resolução Determinística

Como o aplicativo é de uso individual (um mesmo estudante alternando entre seu celular Android e seu navegador no computador), adotamos **Last-Write-Wins (LWW)** combinado com **Delete-Wins sobre binários já expurgados** e **cura automática de ciclos**:

| # | Cenário de Conflito | Regra Aplicada | Resultado Prático para o Estudante |
| :---: | :--- | :--- | :--- |
| **1** | **Mesma pasta ou imagem renomeada/movida offline no celular e online na Web** | **Last-Write-Wins (LWW)** | Como o celular faz `PUSH` antes do `PULL`, a alteração offline pendente é gravada no Postgres com novo `updated_at` e passa a valer para ambos os dispositivos. |
| **2** | **Desenho / Camadas / Textos / Post-its editados na mesma imagem na Web e offline no celular** | **LWW no documento `annotations.strokes`** | O envelope JSONB `version: 1` (que agrupa atomicamente camadas, traços, textos e Post-its da imagem) é substituído pela última gravação sincronizada, mantendo consistência interna entre camadas e seus itens. |
| **3** | **Imagem excluída na Web (arquivo `.jpg` já apagado do Storage) vs. rabisco ou renomeação offline no celular** | **Delete-Wins (Exclusão Terminal de Imagem)** | Antes de enviar um `UPSERT` ativo (`deleted_at IS NULL`) de uma imagem já existente ou de sua anotação, se o servidor informar que aquela `image` já possui `deleted_at IS NOT NULL` (ou se a pasta pai foi excluída remotamente), a exclusão vence: o item local é marcado com `deleted_at` e a pendência obsoleta é descartada, evitando "ressuscitar" um registro cujo arquivo `.jpg` já não existe no Storage. |
| **4** | **Pasta `P` excluída na Web vs. nova imagem/subpasta criada offline dentro de `P` no celular** | **Preservação de Dados (Resgate para Raiz ou Restauração da Pasta)** | Para **nunca destruir uma foto nova** que o estudante tirou offline na aula: se uma imagem nova (`storage_uploaded = 0`) foi criada dentro de uma pasta `P` que havia sido excluída na Web, o `SyncEngine` reativa `P` (`deleted_at = NULL`, movendo `P` para a raiz caso seu pai também esteja excluído) para que a foto inédita suba em segurança! |
| **5** | **Ciclo cruzado de pastas (`A` movida para dentro de `B` offline no celular e `B` movida para dentro de `A` na Web)** | **Detecção por Trigger SQL + Cura Automática (*Self-Healing*)** | A trigger recursiva `prevent_folder_cycle` do Postgres bloqueia o ciclo (`ERRCODE 23514`). O `SyncEngine` captura esse código específico, move a pasta conflitante com segurança para a **Raiz (`parent_id = NULL`)**, reenvia o `UPSERT` e destrava a fila sem perder nenhuma pasta ou nota. |
| **6** | **Usuário está desenhando ativamente enquanto um `PULL` chega em segundo plano** | **Proteção de Entidade Suja (*Dirty-Entity Shield*)** | Durante o `PULL`, se `sync_outbox` possuir qualquer operação pendente para `entity_id`, o `PULL` **não sobrescreve** o registro local (a menos que seja exclusão terminal de imagem remota), preservando o trabalho em andamento do usuário para o próximo `PUSH`. |

---

## 6. Máquina de Estados do Indicador Visual (`RF09`) e Tolerância a Erros

Um componente discreto e legível no cabeçalho das telas de pastas/grade e do editor exibe em tempo real um dos **4 estados exigidos pelo RF09**:

```mermaid
stateDiagram-v2
    [*] --> Sincronizado : Online e outbox vazia
    [*] --> Offline : Sem rede ao abrir

    Sincronizado --> Pendente : Nova alteracao local ou ciclo ativo
    Pendente --> Sincronizado : Push + Pull concluidos (outbox = 0)
    Pendente --> Offline : Perda de conexao
    Pendente --> Erro : Falha HTTP / Timeout / Auth

    Offline --> Pendente : Conexao restaurada (dispara sync imediato)
    Offline --> Sincronizado : Conexao restaurada e outbox = 0 (apos Pull)

    Erro --> Pendente : Backoff exponencial ou toque manual "Tentar novamente"
    Erro --> Offline : Perda de conexao
```

- **Política de Retentativa (*Exponential Backoff*):** Em falhas transitórias de rede/servidor (ex.: `502/503`, timeout ou projeto Supabase acordando de hibernação), `attempts` é incrementado na `sync_outbox`, `last_error` registra a mensagem amigável, o indicador exibe **`Erro`** (permitindo toque para ver o motivo e retentar na hora) e um agendador tenta novamente em `2s → 4s → 8s → 16s → 32s → máx. 60s` enquanto houver rede.
- **Erros de Sessão Expirada (`401` / refresh token inválido):** Pausa o motor e solicita novo login sem apagar os dados locais pendentes daquele `owner_id`.

---

## 7. Limitações Conhecidas e Conscientes no MVP

1. **Sem *merge* traço-a-traço (CRDT) dentro da mesma imagem:** Como cada anotação guarda um documento JSONB rico (`layers`, `strokes` com borracha `dstOut`, `textItems` e `postItItems`), fundir edições concorrentes feitas offline ao mesmo tempo na mesma foto exigiria um CRDT gráfico complexo. Para uso individual de estudo, o *Last-Write-Wins* por documento de anotação é previsível, simples e livre de corrupção visual.
2. **Versão Web opera somente conectada:** Conforme decisão arquitetural fixa do projeto, o `expo-sqlite` offline e a `sync_outbox` rodam apenas no aplicativo nativo Android; a Web grava diretamente no Supabase.
3. **Tombstones acumulados a longo prazo:** Como registros excluídos permanecem com `deleted_at` preenchido no Postgres (apenas alguns bytes de texto por linha, já que os binários pesados `.jpg` **são** apagados do Storage), o impacto no limite de 500 MB do banco gratuito para ~10 estudantes é desprezível (< 1 MB em anos de uso). Uma rotina opcional de limpeza de *tombstones* com mais de 90 dias pode ser adicionada no futuro caso a base cresça.
