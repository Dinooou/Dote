# ADR 0009: Motor de Sincronização Desacoplado, Ordenação Topológica de Pastas e Exclusão Protegida (Hold-to-Delete 2s)

- **Data:** 2026-12-26
- **Status:** Aceita

## Contexto

Na Fase 6 implementamos o modo offline completo no Android e a sincronização bidirecional (**RF08**, **RF09**, **RNF02** e **RNF07**) entre `expo-sqlite` + `expo-file-system` e `Supabase (Postgres + Storage)`, além de reforçar a segurança contra exclusões acidentais por toque involuntário na interface.

Quatro problemas clássicos de sistemas distribuídos *offline-first* precisavam ser resolvidos de forma determinística e testável:
1. **Inversão de ordem na fila `sync_outbox` após coalescência:** Se o estudante cria a pasta `A`, cria a subpasta `B` (`parent_id = A`) e depois renomeia `A` enquanto está offline, a coalescência atualiza o `seq` de `A` para depois de `B`. Enviar na ordem bruta de `seq` violaria a chave estrangeira `folders_parent_id_fkey` no Postgres (e o mesmo vale no `PULL` por `updated_at ASC`).
2. **Reenvio desnecessário de binários (`.jpg`) ao editar metadados:** Renomear ou mover uma foto já enviada não pode reenviar 400 KB de imagem pela rede móvel.
3. **Conflito entre exclusão remota na Web e edições/fotos offline no celular:** Distinguir uma imagem antiga cujo `.jpg` já foi apagado do Storage (*Delete-Wins*) de uma **foto inédita** tirada offline na aula dentro de uma pasta que havia sido apagada na Web (*nunca perder foto nova*).
4. **Testabilidade em Jest sem rede nem binários nativos:** Testar falhas parciais de rede, cursores, *backoff* e ciclos cruzados sem depender de um servidor Supabase ao vivo durante `npm test`.

## Alternativas Consideradas

1. **Acoplar SQL e chamadas Supabase dentro de um único serviço monolítico vs. Injeção de `SyncLocalStore` e `SyncRemoteTransport`:** Acoplar tornaria os testes unitários frágeis e cheios de *mocks* globais. Separar o algoritmo puro em `sync-algorithms.ts` operando sobre as interfaces `SyncLocalStore` e `SyncRemoteTransport` permitiu testar 100% dos cenários de falha e conflito em memória em milissegundos.
2. **`@react-native-community/netinfo` vs. `expo-network` oficial do SDK 58:** Adotamos `expo-network` (`getNetworkStateAsync` + `addNetworkStateListener`), mantido diretamente pela equipe do Expo com compatibilidade nativa garantida pelo `expo-doctor` (`20/20`).
3. **Diálogo modal extra "Tem certeza?" vs. Botão *Hold-to-Delete* de 2 segundos com preenchimento escuro (`HoldToDeleteButton`) + Snackbar "Desfazer":** Um segundo modal bloqueante quebraria a fluidez de estudo em tela de toque. Exigir segurar o botão de excluir por `2000 ms` com feedback visual contínuo (barra mais escura preenchendo o botão) elimina toques esbarrados sem abrir pop-ups extras, mantendo ainda o *snackbar* **"Desfazer"** como segunda rede de segurança.

## Decisão

1. **Algoritmo `PUSH -> PULL -> CACHE` puro (`sync-algorithms.ts`):**
   - Ordenação topológica em largura (`sortFoldersTopologically`) aplicada a lotes de `folders` tanto no `PUSH` quanto no `PULL`;
   - Coluna local `storage_uploaded` (`0 | 1`) em `images` para enviar os arquivos `.jpg` apenas uma vez;
   - Resolução determinística: *Last-Write-Wins* geral, *Delete-Wins* para imagens já expurgadas do Storage, **resgate automático de pasta** para fotos inéditas criadas offline e **auto-cura para a Raiz** caso ocorra ciclo cruzado de pastas (`ERRCODE 23514`);
   - Cache automático de miniaturas (`_thumb.jpg`) após o `PULL`, download sob demanda ao abrir uma imagem e pré-busca gradual em conexões Wi-Fi.
2. **Defesa em profundidade na exclusão (`HoldToDeleteButton` 2s + `UndoSnackbar` 6,5s):** Aplicada de forma consistente na exclusão de pastas, imagens, camadas, textos e Post-its.

## Motivo

Garante integridade referencial matemática, zero perda de fotos capturadas offline, economia de banda/cota gratuita do Supabase, prevenção ergonômica contra exclusões acidentais e cobertura de testes unitários rápida e determinística.
