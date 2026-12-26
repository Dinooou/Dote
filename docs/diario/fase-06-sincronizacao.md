# Diário de Bordo — Fase 6: Modo Offline Completo, Sincronização Bidirecional e Exclusão Protegida (2s)

- **Data:** 26 de dezembro de 2026
- **Branch:** `feat/fase-06-sincronizacao`
- **Issue relacionada:** `#13`

---

## 1. O que foi construído nesta fase

Na Fase 6 concluímos a camada mais desafiadora de Engenharia de Software do **Dote** (**RF08**, **RF09**, **RNF02** e **RNF07**), conectando o banco local `expo-sqlite` e o cache de arquivos do Android ao backend Supabase de forma bidirecional, automática e resiliente a falhas:

1. **Especificação Prévia Aprovada (`docs/sincronizacao.md`):**
   - Antes de escrever o código do motor, documentamos todo o protocolo (`PUSH -> PULL -> CACHE`), a matriz de 6 cenários de conflito, a máquina de estados do indicador visual e as limitações conscientes do MVP, validando o desenho com o autor.
2. **Motor de Sincronização Bidirecional (`src/features/sync/`):**
   - **Arquitetura Hexagonal / Ports & Adapters:** O núcleo algorítmico puro (`sync-algorithms.ts`) opera sobre as interfaces `SyncLocalStore` (`sqlite-sync-store.native.ts`) e `SyncRemoteTransport` (`supabase-sync-transport.native.ts`);
   - **`PUSH` com Ordenação Topológica e Idempotência:** Envia primeiro `folders` ordenadas de pais para filhos (`sortFoldersTopologically`), depois binários `.jpg` / `_thumb.jpg` (`upsert: true`, controlados pela flag local `storage_uploaded` para nunca reenviar fotos ao apenas renomear/mover), metadados de `images`, documentos JSONB de `annotations` e, por último, remoções `DELETE_STORAGE` já fora da janela de *Desfazer*;
   - **`PULL` Incremental por Cursor do Servidor + Escudo de Edição Ativa:** Busca lotes paginados por `updated_at >= cursor` carimbado pelo Postgres, protegendo entidades que possuam alterações locais pendentes na `sync_outbox`;
   - **Cache Inteligente de Imagens:** Baixa automaticamente as miniaturas após o `PULL` para uso imediato da grade offline, faz download + persistência local sob demanda ao abrir uma foto em alta resolução pela primeira vez e pré-baixa fotos recentes gradualmente quando conectado ao Wi-Fi;
   - **Gatilhos Automáticos e Retentativa (`SyncProvider` com `expo-network` + `AppState`):** Sincroniza ao abrir o app, ao voltar a internet, ao retornar para o primeiro plano e `1,2 s` após mutações locais, com *mutex* anti-concorrência e *backoff* exponencial (`2s` até `60s`).
3. **Indicador Visual dos 4 Estados (`RF09` — `SyncStatusBadge`):**
   - Pílula interativa sempre visível nas telas de pastas e no cabeçalho do editor mostrando **`Sincronizado`**, **`Pendente`**, **`Offline`** ou **`Erro`**, com popover minimalista detalhando o estado e botão **"Sincronizar agora"**.
4. **Botão de Exclusão Protegida — Segurar por 2 Segundos (`HoldToDeleteButton`):**
   - Todos os botões de exclusão (pastas, imagens, camadas, caixas de texto e Post-its) agora exigem **pressionar e segurar por 2 segundos**, preenchendo o botão da esquerda para a direita com uma camada visual em tom mais escuro até confirmar a ação — prevenindo cliques acidentais sem abrir modais extras.
5. **Testes Unitários Críticos (`sync-engine.test.ts`):**
   - Cobertura determinística de ordenação topológica, estados `RF09`, *backoff*, retomada sem duplicação após queda de rede no meio do lote, *Delete-Wins*, resgate de foto inédita tirada offline em pasta excluída na Web e auto-cura de ciclo cruzado de pastas.

---

## 2. Problemas Técnicos Encontrados e Como Foram Resolvidos

- **Armadilha sutil entre Coalescência da Outbox e Chaves Estrangeiras Hierárquicas:** Durante a modelagem, percebemos que compactar edições repetidas na `sync_outbox` (`DELETE + INSERT`) altera a posição `seq` de uma pasta mãe caso ela seja renomeada *depois* da criação de uma subpasta offline. Se o `PUSH` seguisse apenas a ordem de `seq` (ou se o `PULL` seguisse apenas `updated_at ASC`), subpastas chegariam antes das pastas mães e falhariam na constraint `FOREIGN KEY (parent_id)`. **Solução:** Implementamos `sortFoldersTopologically` (busca em largura pais → filhos) aplicada tanto no `PUSH` quanto no `PULL`.
- **Upload binário confiável no Android React Native (`0.88`):** Em vez de depender de `fetch('file://...').blob()` (que pode gerar corpo vazio em algumas implementações nativas de rede no Android), lemos o arquivo local em Base64 via `expo-file-system` e decodificamos diretamente para um `ArrayBuffer` puro enviado ao Supabase Storage com `upsert: true`.
- **Hibernação automática do plano gratuito do Supabase após 7 dias sem acesso:** Ao retomar os trabalhos após uma semana, o projeto Supabase entrou em pausa automática (*Paused*). Restauramos pelo painel em ~1 minuto e confirmamos que todos os dados, políticas RLS e arquivos do Storage permanecem 100% preservados.

---

## 3. O que aprendi / Conceitos aplicados

- **Relógio Autoritativo vs. Relógio Físico de Clientes (*Clock Skew*):** Nunca usar o relógio do celular como cursor de busca no servidor — confiar exclusivamente nos timestamps `updated_at` gerados pela trigger do PostgreSQL evita perder registros caso o relógio do smartphone esteja desajustado.
- **Idempotência como base de tolerância a falhas:** Combinar UUIDs v4 gerados no cliente + `UPSERT` no banco + `upsert: true` no Storage transforma falhas de rede no meio do caminho em simples retentativas seguras.
- **Microinterações de Segurança (*Hold-to-Confirm*):** Substituir caixas de confirmação intrusivas por um gesto intencional de 2 segundos com barra de progresso escura melhora tanto a segurança quanto a fluidez da interface.

---

## 4. Próximos Passos (Fase 7)

- Validar e otimizar o **export estático Web do Expo (`npx expo export --platform web`)** garantindo carregamento correto do `canvaskit.wasm` e roteamento SPA (`vercel.json` com rewrite para `index.html`), e configurar o **deploy na Vercel**.
