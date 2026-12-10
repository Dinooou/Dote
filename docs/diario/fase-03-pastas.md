# Diário de Bordo — Fase 3: Pastas, Subpastas e Indicador "Última alteração"

- **Data:** 10 de dezembro de 2026
- **Branch:** `feat/fase-03-pastas`
- **Issue relacionada:** `#7`

---

## 1. O que foi construído nesta fase

Na Fase 3 construímos o primeiro módulo completo de domínio do **Dote** (**RF02** e **RF11**), inaugurando na prática nossa arquitetura *offline-first* com padrão **Repository**:

1. **Banco Local `expo-sqlite` no Android + Padrão Repository por Plataforma:**
   - Inicialização do banco local `dote_offline_v1.db` (`src/core/db/sqlite.native.ts`) em modo `WAL` com chaves estrangeiras ativas e tabelas locais já preparadas para as próximas fases (`folders`, `images`, `annotations`, `sync_outbox` e `sync_meta`);
   - `SqliteFoldersRepository` (`repository.native.ts`) gravando localmente em transações atômicas com enfileiramento coalescente na `sync_outbox`;
   - `SupabaseFoldersRepository` (`repository.web.ts`) falando diretamente com a Data API do Supabase na versão Web.
2. **Regras Puras de Árvore de Pastas e Cálculo Recursivo de Datas (`src/features/folders/folder-tree.ts`):**
   - Validação de nomes (`1..120` caracteres), construção de trilha *breadcrumb* (`Início > Faculdade > Cálculo II > Provas`) e prevenção de ciclos (`canMoveFolderToTarget`) impedindo mover uma pasta para dentro de si mesma ou de qualquer descendente;
   - Algoritmo linear $O(V + E)$ com memoização (`computeEffectiveFolderTimestamps`) que calcula a `"Última alteração"` de cada pasta considerando a própria pasta, todas as subpastas descendentes, imagens e anotações ativas dentro delas.
3. **Tempo Relativo em Tempo Real (`date-fns` `pt-BR`):**
   - Utilitário `formatLastModifiedLabel` (`src/shared/utils/relative-time.ts`): retorna `"Última alteração agora mesmo"` abaixo de 1 minuto e `"Última alteração há X"` a partir de 60 segundos, além de `formatExactDateTime` (`dd/MM/yyyy 'às' HH:mm:ss`);
   - Hook `useNowTicker(30_000)` que atualiza os rótulos automaticamente a cada 30 segundos enquanto a tela está aberta e ao retornar do segundo plano.
4. **Interface Pensada para Toque (`FolderBrowser` e Modais):**
   - Navegação em profundidade ilimitada via rota dinâmica `/folder/[folderId]` com *breadcrumbs* clicáveis;
   - Criação, renomeação, modal de movimentação com destinos inválidos visualmente bloqueados e explicados, painel de **toque longo** exibindo data e hora exatas e exclusão em cascata com *snackbar* **"Desfazer"** (~6,5 s);
   - 9 novos testes unitários adicionados (`30/30` testes totais aprovados).

---

## 2. Problemas/Detalhes Técnicos Encontrados e Como Foram Resolvidos

- **Isolamento do `expo-sqlite` fora do bundle Web:** Nas versões modernas do Expo SDK, importar `expo-sqlite` estaticamente na Web faz o Metro tentar empacotar o `wa-sqlite.wasm` (que exige cabeçalhos HTTP `Cross-Origin-Opener-Policy` e `Cross-Origin-Embedder-Policy` na hospedagem). Como nossa versão Web opera online direto no Supabase, usamos a resolução nativa do Metro por extensão de arquivo (`repository.native.ts` vs. `repository.web.ts`), mantendo o bundle Web leve e 100% livre de dependências SQLite.
- **Determinismo nos testes unitários de `formatDistanceToNowStrict`:** A função `formatDistanceToNowStrict` do `date-fns` compara internamente contra o relógio atual (`Date.now()`). Para permitir injetar qualquer `now` arbitrário nos testes unitários e no *ticker* da UI sem precisar congelar timers globais, calculamos `diffMs = now.getTime() - target.getTime()` e normalizamos a referência com `roundingMethod: 'floor'`, garantindo que `60s..119s` retorne sempre `"há 1 minuto"`.
- **Reversão cirúrgica no botão "Desfazer":** Ao excluir uma pasta com subpastas, gravamos o mesmo timestamp `deletedAt` em todos os itens ativos da subárvore e devolvemos um `DeletedSubtreeSnapshot` com a lista exata de IDs afetados. Se o usuário tocar em **Desfazer**, restauramos apenas os registros daquele snapshot, sem risco de "ressuscitar" subpastas que já haviam sido excluídas dias antes.

---

## 3. O que aprendi / Conceitos aplicados

- **Resolução de Módulos por Plataforma no Metro (`.native.ts` / `.web.ts`):** Permite trocar implementações inteiras de infraestrutura em tempo de compilação sem espalhar `if (Platform.OS === 'web')` pelas telas React.
- **Agregação Bottom-Up com Memoização em Árvores (DAGs):** Calcular a data máxima de uma pasta percorrendo recursivamente seus filhos com cache (`Map<folderId, isoString>`) visita cada pasta, imagem e anotação apenas uma vez ($O(V + E)$), mantendo a listagem instantânea mesmo com centenas de subpastas.
- **UX de *Optimistic/Reversible Delete* (Padrão Undo Toast):** Substituir caixas de diálogo bloqueantes por exclusão imediata + barra de *"Desfazer"* reduz cliques no fluxo de estudo e protege contra toques acidentais em telas sensíveis ao toque.

---

## 4. Próximos Passos (Fase 4)

- Instalar `expo-image-picker`, `expo-image-manipulator` e `expo-file-system`;
- Implementar a importação de imagens dentro das pastas (seleção múltipla da galeria e câmera no celular; seletor de arquivos na Web) com redimensionamento (~2000 px), compressão (~0.8) e geração de miniatura (~400 px);
- Exibir a grade de miniaturas dentro de cada pasta e implementar ações de renomear, mover e excluir imagens (com atualização automática da `"Última alteração"` da pasta!).
