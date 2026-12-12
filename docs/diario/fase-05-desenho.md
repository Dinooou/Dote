# Diário de Bordo — Fase 5: Editor Estilo Sketchbook no Skia, Camadas, Textos, Post-its e "Traço suave"

- **Data:** 10 e 11 de dezembro de 2026
- **Branch:** `feat/fase-05-desenho`
- **Issue relacionada:** `#11`

---

## 1. O que foi construído nesta fase

Na Fase 5 construímos e refinamos o núcleo interativo de estudo do **Dote** (**RF04**, **RF05**, **RF06**, **RF12**, **RNF04** e **RNF09**), transformando o visualizador em um editor completo estilo **Sketchbook** em **tema claro** unificado com o restante do aplicativo:

1. **5 Instrumentos de Desenho + Borracha Real Localizada (`SkiaAnnotationStage` e `DrawingToolbar`):**
   - **Caneta (`pen`)**, **Lápis grafite (`pencil`)**, **Pincel artístico (`brush`)**, **Marca-texto (`highlighter`)** e **Borracha real (`eraser`)**;
   - Cada instrumento memoriza individualmente sua **cor**, **espessura (`1..120 px`)**, **dureza (`0..100%`)** via filtro Gaussiano `<BlurMask>` e **opacidade (`5..100%`)**;
   - Todos os parâmetros contínuos contam com **barra deslizante + campo numérico editável** (`NumericSliderRow`), como em aplicativos profissionais de *sketch*;
   - **Borracha real por região (`blendMode="dstOut"`):** em vez de apagar o traço inteiro ao encostar, recorta apenas os pixels exatos por onde a borracha passa dentro da camada ativa, respeitando espessura, dureza e opacidade da borracha e mantendo a foto original 100% intacta.
2. **Seletor de Cores com Matriz 2D e Escala de Matiz (`ColorMatrixPickerModal` e `color-utils.ts`):**
   - Matriz bidimensional **Saturação × Brilho (Value)** combinada com barra deslizante de **Matiz (`0°..360°`)**, entrada direta de código `#HEX` e amostras rápidas (além de opção `Transparente` para fundo de textos).
3. **Sistema de Camadas (Layers) com Opacidade Individual (`LayersPanelModal`):**
   - Criação de múltiplas camadas, seleção de camada ativa, alternância de visibilidade (mostrar/ocultar), controle deslizante + numérico de **opacidade da camada (`0..100%`)**, reordenação (subir/descer), renomeação e exclusão — tudo integrado à pilha de **Desfazer / Refazer**.
4. **Textos e Post-its Inline Redimensionáveis pelas Bordas (`ResizableOverlayBox` e `OverlayInspectorBar`):**
   - **Edição inline e barra isolada estilo Canva:** sem modais centrais tampando a imagem — os textos e Post-its são digitados diretamente sobre a foto, enquanto uma pílula flutuante isolada na borda da área de estudo exibe os ajustes (fonte, tamanho `[- N +]`, cores, presets `T1/T2/T3/Texto`, **opacidade do Post-it** e ordem frente/trás);
   - **8 alças de redimensionamento estilo PowerPoint/Canva:** arrastar bordas e cantos redimensiona largura e altura (escalando a fonte proporcionalmente nos cantos das caixas de texto).
5. **Dock Flutuante nas 4 Extremidades com Flyout Único de Pincéis, Reordenação por Arraste e `Ctrl+Z` (`DrawingToolbar`):**
   - Barra flutuante reposicionável para qualquer uma das **4 extremidades** (`bottom`, `top`, `left`, `right`) por clique ou arraste, com menus *flyout* orientados dinamicamente para dentro da tela;
   - **Botão único de Pincéis:** abre a lista de instrumentos ao clicar e fecha automaticamente após a escolha;
   - **Reordenação por arraste (estilo barra de tarefas do Windows):** cada ícone da barra pode ser arrastado ao longo do *dock* para personalizar a ordem das ferramentas, salva em `AsyncStorage`;
   - Atalhos de teclado **`Ctrl+Z`** (Desfazer), **`Ctrl+Y` / `Ctrl+Shift+Z`** (Refazer) e **`Delete`** na Web, além da remoção do texto `"Última alteração"` dentro da tela do editor para manter o estúdio limpo e vivo.
6. **Preferência Local `"Traço suave"` (`src/features/settings/`):**
   - Tela de Configurações com `"Traço suave"` (`perfect-freehand`) **desativado por padrão (`false`)** na primeira instalação (**RF12**), aplicado puramente na exibição sem alterar os pontos crus salvos (**RNF09**).

---

## 2. Problemas Técnicos Encontrados e Como Foram Resolvidos

- **Traço só aparecia ao tirar o dedo/mouse no Gesture Handler v3 (`~3.3.0`):** Na primeira versão do editor, havia um atraso perceptível em que o risco só surgia ao finalizar o toque. Ao auditar o código interno de `useGestureCallbacks.js` do `react-native-gesture-handler` v3, identificamos a causa raiz: quando `react-native-reanimated` está instalado no projeto e `disableReanimated` não é `true`, o RNGH registra um `reanimatedEventHandler` que intercepta os eventos contínuos `onUpdate` e, quando `runOnJS: true` está ativo, substitui os callbacks de UI por `EMPTY_UI_CALLBACKS`! **Solução:** Configuramos `disableReanimated: true` nos hooks `usePanGesture` e `usePinchGesture` e implementamos construção incremental em `O(1)` com `Skia.PathBuilder.Make().setIsVolatile(true)` + *flush* sincronizado via `requestAnimationFrame` e `React.memo` nos traços já concluídos. O risco agora acompanha o dedo ou mouse instantaneamente em tempo real.
- **Como apagar apenas onde a borracha passa sem furar a foto ao fundo:** Se usássemos `blendMode="dstOut"` diretamente no canvas raiz do Skia, a borracha apagaria também os pixels da fotografia do caderno, abrindo um buraco transparente. **Solução:** Envolvemos cada camada em `<Group layer={<Paint opacity={layer.opacity} />}>`. Isso cria um buffer *offscreen* isolado por camada: o `dstOut` da borracha remove apenas a tinta daquela camada específica e depois o Skia compõe o resultado limpo sobre a fotografia intacta.
- **API `SkPath` imutável vs. `SkPathBuilder` no Skia v2.14:** Na versão 2.x do `@shopify/react-native-skia`, `SkPath` tornou-se estritamente imutável (sem `.moveTo()` / `.quadTo()`), delegando mutações incrementais para `Skia.PathBuilder.Make()`. O modo estrito do TypeScript (`tsc --noEmit`) detectou a diferença imediatamente durante a compilação, permitindo adotar a API moderna `SkPathBuilder.build()` antes mesmo do teste em tela.
- **Carregamento do `canvaskit.wasm` na Web com `app.config.ts`:** Configuramos `setup-skia-web public` no `postinstall` e `locateFile: (file) => '/' + file` no `WithSkiaWeb` para que o binário WASM seja resolvido da raiz mesmo em rotas dinâmicas `/image/[imageId]`.

---

## 3. O que aprendi / Conceitos aplicados

- **Composição Alfa Porter-Duff (`DstOut`) e *Offscreen Framebuffers*:** Entender na prática como editores gráficos (Photoshop, Procreate, Sketchbook) implementam camadas e borrachas não destrutivas isolando buffers de transparência na GPU.
- **Investigação de Causa Raiz em Bibliotecas de Terceiros:** Em vez de tentar contornos superficiais para a latência do toque, ler a implementação real do pacote em `node_modules` revelou exatamente por que `onUpdate` estava sendo silenciado entre RNGH v3 e Reanimated 4.
- **Modelagem Documental Evolutiva e Retrocompatível:** Expandir o payload JSONB `version: 1` com campos opcionais normalizados na leitura (`normalizePayloadToDocument`) permitiu adicionar camadas, textos e Post-its mantendo 100% de compatibilidade com os dados já gravados e com as constraints SQL da Fase 1.

---

## 4. Próximos Passos (Fase 6)

- Revisar e apresentar `docs/sincronizacao.md` contemplando também o comportamento de conflitos (*last-write-wins*) sobre o documento JSONB enriquecido (camadas, traços, textos e Post-its) e **aguardar aprovação explícita do autor antes de implementar o motor de sincronização da Fase 6**.
