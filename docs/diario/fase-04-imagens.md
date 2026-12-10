# Diário de Bordo — Fase 4: Importação de Imagens, Compressão, Miniaturas e Grade

- **Data:** 10 de dezembro de 2026
- **Branch:** `feat/fase-04-imagens`
- **Issue relacionada:** `#9`

---

## 1. O que foi construído nesta fase

Na Fase 4 demos vida ao conteúdo central de estudo do **Dote** (**RF03**, **RF04**, **RF07**, **RF11** e **RNF03**):

1. **Pipeline de Redimensionamento e Compressão (`src/features/images/image-processor.ts` e `image-domain.ts`):**
   - Redimensionamento proporcional sem *upscale* (`computeResizeTarget`): limita apenas o eixo maior a `2000 px` (`compress: 0.8`, JPEG) e gera em cascata a miniatura de `400 px` (`compress: 0.75`, JPEG);
   - Derivação inteligente de nome inicial a partir do arquivo ou carimbo de data/hora quando a foto vem de cache temporário da câmera com nome UUID;
   - Configuração explícita do plugin `expo-image-picker` no `app.config.ts` com `microphonePermission: false` (princípio do menor privilégio: um app de fotos de caderno não deve pedir acesso ao microfone do estudante!).
2. **Repositórios de Imagens por Plataforma (`SqliteImagesRepository` e `SupabaseImagesRepository`):**
   - **Android (`.native.ts`):** Persiste imagem principal e miniatura no armazenamento interno do app (`dote-images/{owner_id}/`), mede `size_bytes` real, grava metadados no `expo-sqlite` + fila `sync_outbox` e exibe instantaneamente offline;
   - **Web (`.web.ts`):** Faz upload dos `Blob`s para o bucket privado `images` (`{owner_id}/{image_id}.jpg` e `_thumb.jpg`), grava em `public.images` (com rollback automático no Storage se o insert falhar) e resolve URLs assinadas em lote via `createSignedUrls` com cache em memória.
3. **Grade Responsiva, Ações e Visualização (`FolderBrowser` e `ImageViewerScreen`):**
   - Botões **Galeria** (seleção múltipla) e **Câmera** no Android, e **Importar imagens** (múltiplos arquivos) na Web, com banner de progresso em tempo real (`1 de N`);
   - Grade responsiva (`2` colunas no celular, `3` colunas em telas `>= 640 px`) usando `expo-image`, exibindo nome e `"Última alteração há X"`;
   - Toque longo na miniatura abrindo `ImageActionsModal` com **data e hora exatas**, dimensões em pixels, tamanho em KB/MB e opções de **Renomear**, **Mover para outra pasta** e **Excluir** com *snackbar* **"Desfazer"**;
   - Rota `/image/[imageId]` exibindo a imagem em alta definição (~2000 px), pronta para receber zoom/arraste com 2 dedos e desenho Skia na Fase 5;
   - 6 novos testes unitários adicionados (`36/36` testes totais aprovados).

---

## 2. Problemas/Detalhes Técnicos Encontrados e Como Foram Resolvidos

- **Mudança da API do `expo-file-system` no SDK 58:** Ao consultar a documentação atual do SDK 58 antes de codificar, identificamos que os métodos baseados em URI (`documentDirectory`, `makeDirectoryAsync`, `copyAsync`, `getInfoAsync`, `deleteAsync`) foram movidos para o submódulo `expo-file-system/legacy` (enquanto a raiz expõe as novas classes `File`/`Directory`). Importar de `expo-file-system/legacy` evitou avisos de depreciação e erros em tempo de execução.
- **Limpeza segura de binários combinada com o botão "Desfazer":** Se apagássemos o arquivo `.jpg` do Supabase Storage no exato milissegundo em que o usuário toca em "Excluir", clicar em **"Desfazer"** 2 segundos depois deixaria o registro do banco apontando para um arquivo inexistente! Por outro lado, se o usuário excluísse duas imagens seguidas ou saísse da pasta antes dos 6,5 segundos, o `onDismiss` simples do snackbar poderia perder a referência da primeira imagem. **Solução:** Mantemos a pendência em um `useRef` (`pendingUndoRef`): se o usuário clicar em **Desfazer**, restauramos `deleted_at = null` com o arquivo intacto; se o tempo expirar, se outra exclusão substituir a barra ou se a tela desmontar, `purgeDeletedImageBinaries` remove os binários com segurança (também estendido para exclusão de pastas com imagens!).
- **Alinhamento da última linha da grade (`FlatList` com `numColumns`):** Em grades com `flex: 1`, quando a última linha tem apenas 1 item, ele esticaria para ocupar 100% da largura se não limitarmos `maxWidth`. Aplicamos `maxWidth` proporcional ao número de colunas (`49%` para 2 colunas e `32.5%` para 3 colunas).

---

## 3. O que aprendi / Conceitos aplicados

- **Princípio do Menor Privilégio em Permissões Mobile:** Bibliotecas de mídia frequentemente injetam permissões amplas por padrão (como `RECORD_AUDIO` para gravação de vídeo no `expo-image-picker`). Auditar e desligar permissões desnecessárias na configuração nativa aumenta a confiança do usuário e evita reprovações futuras em lojas.
- **Redimensionamento em Cascata (2000 px -> 400 px):** Reaproveitar o bitmap já reduzido para gerar a miniatura diminui drasticamente picos de alocação de memória durante importações em lote.
- **Propagação Automática no Grafo de Domínio:** Como o repositório de pastas da Fase 3 já agregava `images.updated_at` na árvore recursiva, importar, renomear ou mover uma imagem dentro de `"Faculdade > Cálculo II"` atualizou automaticamente a `"Última alteração"` tanto de `"Cálculo II"` quanto de `"Faculdade"` sem precisar tocar na lógica da Fase 3!

---

## 4. Próximos Passos (Fase 5)

- Instalar `@shopify/react-native-skia` e `perfect-freehand` nas versões compatíveis com o Expo SDK 58;
- Evoluir `/image/[imageId]` para o visualizador e editor completo com zoom/arraste de 2 dedos e desenho de 1 dedo/caneta stylus (pressão)/mouse (caneta, marca-texto semitransparente, borracha por traço inteiro, cores, espessuras, desfazer/refazer e salvamento automático com *debounce*);
- Construir a tela de **Configurações** com a preferência local `"Traço suave"` (`false` por padrão), renderizando os mesmos pontos crus com ou sem `perfect-freehand` em tempo real.
