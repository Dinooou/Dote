# ADR 0008: Arquitetura Sketchbook no Skia — Camadas Offscreen (`dstOut`), Traço em Tempo Real, Pontos Crus e CanvasKit Sob Demanda

- **Data:** 2026-12-11
- **Status:** Aceita

## Contexto

Na Fase 5 evoluímos o editor de anotações sobre imagens (**RF04**, **RF05**, **RF06**, **RF12** e **RNF09**) para uma experiência completa estilo **Sketchbook** em tema claro com `@shopify/react-native-skia` (`2.14.0`), `react-native-gesture-handler` v3 (`~3.3.0`) e `perfect-freehand`. Cinco desafios técnicos precisavam ser resolvidos sem atalhos:

1. **Borracha real localizada por camada:** Apagar somente a região exata por onde a borracha passa (com suporte a espessura, dureza e opacidade), sem apagar o traço inteiro e **sem jamais furar a fotografia original ao fundo** ou outras camadas;
2. **Zero atraso (traço em tempo real junto com o dedo/mouse):** No RNGH v3 com Reanimated 4 instalado, configurar apenas `runOnJS: true` em `usePanGesture` fazia o traço só aparecer ao soltar o dedo;
3. **Parâmetros de Sketchbook sem mutar pontos crus:** Dureza (`hardness`), opacidade, 5 instrumentos (`pen`, `pencil`, `brush`, `highlighter`, `eraser`) e alternância `"Traço suave"` (`perfect-freehand`) preservando os pontos crus `[x, y, pressure]` no JSONB `version: 1`;
4. **Sobreposições ricas ancoradas à imagem:** Textos editáveis (`Título 1/2/3/Texto`, fontes e cores) e *Post-its* arrastáveis que acompanham perfeitamente o zoom e o arraste da folha;
5. **Skia na Web (`canvaskit.wasm` de ~8 MB):** Carregar sob demanda apenas ao abrir o editor, sem bloquear o Login ou a navegação de pastas.

## Alternativas Consideradas

1. **Borracha pintando da cor branca vs. Composição Porter-Duff `dstOut` em `<Group layer>`:** Pintar de branco cobriria a foto do caderno ao fundo! Já envolver cada camada visível em `<Group layer={<Paint opacity={layer.opacity} />}>` instrui o Skia a alocar um *offscreen framebuffer* transparente exclusivo para aquela camada: dentro dele, traços com `blendMode="dstOut"` subtraem apenas o canal alfa dos rabiscos daquela camada, revelando intacta a fotografia renderizada abaixo.
2. **Recriar SVG string inteira a cada evento de toque vs. `Skia.PathBuilder` incremental + `disableReanimated: true`:** No código interno de `useGestureCallbacks.js` do RNGH v3, quando `Reanimated` está presente e `disableReanimated` não é `true`, o handler nativo desvia os eventos contínuos `onUpdate` para uma *worklet* vazia quando `runOnJS: true`. Passar `disableReanimated: true` restaura o fluxo contínuo de `onUpdate` a 60–120 Hz, e acumular segmentos quadráticos em `O(1)` via `Skia.PathBuilder.Make().setIsVolatile(true)` com *flush* por `requestAnimationFrame` mantém o risco colado à ponta do dedo mesmo em traços longos.
3. **Criar novas tabelas SQL para camadas/textos/post-its vs. Evoluir o documento JSONB `annotations.strokes` (`version: 1`):** Como camadas, textos e Post-its pertencem atomicamente à mesma anotação 1:1 da imagem e participam juntos da mesma pilha de **Desfazer / Refazer**, mantê-los no envelope JSONB `version: 1` (`layers`, `activeLayerId`, `strokes`, `textItems`, `postItItems`) preserva compatibilidade total com a constraint `annotations_strokes_envelope_check` já aplicada no Supabase e garante atomicidade na sincronização offline da Fase 6.

## Decisão

1. **Isolamento por Camada via Offscreen Buffer Skia + `dstOut` + `<BlurMask>`:** Cada camada visível é renderizada em seu próprio `<Group layer={<Paint opacity={layer.opacity} />}>`. A dureza (`0..100%`) é convertida em desfoque Gaussiano (`computeBlurSigmaForHardness`), e a borracha desenha com `blendMode="dstOut"` exclusivamente dentro do buffer da camada ativa.
2. **Streaming em Tempo Real (`disableReanimated: true` + `Skia.PathBuilder` + `React.memo`):** Os traços finalizados ficam memorizados (`MemoizedStrokePath`), enquanto apenas o traço vivo em andamento é atualizado via `requestAnimationFrame`.
3. **Pipeline Puro de Pontos Crus (`stroke-geometry.ts`) e Coordenadas da Imagem Base:** Todos os traços, textos e Post-its são persistidos em pixels da imagem original (`0..width`, `0..height`), garantindo alinhamento idêntico entre Android e Web e permitindo ligar/desligar `"Traço suave"` a qualquer momento sem regravar dados.
4. **Carregamento Web Isolado (`WithSkiaWeb` + `setup-skia-web public`):** O binário `canvaskit.wasm` é copiado automaticamente no `postinstall` para `public/` (ignorado pelo Git) e carregado sob demanda apenas na rota `/image/[imageId]`.

## Motivo

Une experiência visual e tátil de aplicativo de *sketchbook* (borracha real, camadas com opacidade, dureza, matriz HSV, textos e Post-its em tema claro) com arquitetura limpa, imutabilidade dos dados brutos e zero regressão no schema PostgreSQL existente.
