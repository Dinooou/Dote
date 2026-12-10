# ADR 0008: Separação entre Pontos Crus e Renderização `perfect-freehand` + CanvasKit Sob Demanda

- **Data:** 2026-12-10
- **Status:** Aceita

## Contexto

Na Fase 5 implementamos o editor de desenho sobre imagens (**RF04**, **RF05**, **RF06**, **RF12** e **RNF09**) com `@shopify/react-native-skia`, `react-native-gesture-handler` v3 e `perfect-freehand`. Três desafios técnicos precisavam ser resolvidos de forma limpa:
1. Permitir alternar `"Traço suave"` a qualquer momento (inclusive em desenhos antigos) sem regravar nem distorcer os dados;
2. Distinguir com precisão **1 dedo / caneta / mouse** (desenhar ou apagar) de **2 dedos** (zoom de pinça + arraste) sem deixar "pontos fantasmas" no início de uma pinça;
3. Suportar Skia na Web (que depende do binário `canvaskit.wasm` de ~8 MB) sem travar o carregamento inicial das telas de Login e Pastas.

## Alternativas Consideradas

1. **Pré-calcular o polígono do `perfect-freehand` antes de salvar no banco:** Descartado porque viola frontalmente o **RF12** e o **RNF09** (tornaria impossível desligar `"Traço suave"` em desenhos existentes e inflaria em ~5–10× o tamanho do JSONB `strokes`).
2. **Carregar `LoadSkiaWeb()` globalmente no `index.web.js` vs. `WithSkiaWeb` sob demanda na rota `/image/[imageId]`:** Carregar globalmente bloquearia o primeiro acesso à tela de Login esperando o download do `.wasm`. Usar `WithSkiaWeb` restrito ao wrapper `skia-stage-host.web.tsx` (com `locateFile: (file) => '/' + file` e cópia automatizada via `postinstall: setup-skia-web public`) mantém o restante do app Web instantâneo e não versiona um binário de 8 MB no Git.
3. **API legada `Gesture.Pan()` vs. Hooks do Gesture Handler v3 (`usePanGesture`, `usePinchGesture`, `useSimultaneousGestures`):** Na versão `~3.3.0` do `react-native-gesture-handler` (Expo SDK 58), o builder `Gesture.Pan()` foi marcado como `@deprecated` em favor dos novos hooks `usePanGesture` / `usePinchGesture`.

## Decisão

1. **Pipeline puro `AnnotationStroke -> RenderableStrokeDescriptor` (`stroke-geometry.ts`):** Os pontos `[x, y, pressure]` são sempre gravados crus em pixels da imagem base (`0..width`, `0..height`). Em memória, `buildRenderableStroke(stroke, smoothStrokeEnabled)` gera um SVG Path em modo `stroke` (pontas arredondadas) quando desligado ou um polígono fechado `M ... Q ... Z` via `getStroke` (`mode: 'fill'`) quando ligado — detectando automaticamente se o traço possui variação real de pressão de caneta stylus (`simulatePressure: false`) ou toque comum (`simulatePressure: true`).
2. **Proteção anti-pinça nos gestos v3:** O `usePanGesture` de 1 ponteiro (`maxPointers: 1`) cancela automaticamente o rascunho em andamento assim que um segundo dedo toca a tela (`pinch` ou `2-finger pan`), descartando micro-toques abortados (`<= 4` pontos) para evitar rabiscos acidentais ao dar zoom.
3. **Isolamento Web com `WithSkiaWeb` + `setup-skia-web public` no `postinstall`:** Carrega o CanvasKit apenas quando o usuário abre o editor de imagem na Web.

## Motivo

Entrega desenho fluido, zero mutação da imagem original ou dos pontos crus, código geométrico 100% testável em Jest sem dependências nativas C++ e carregamento Web otimizado.
