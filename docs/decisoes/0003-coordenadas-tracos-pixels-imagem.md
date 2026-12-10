# ADR 0003: Coordenadas dos Traços em Pixels da Imagem Base

- **Data:** 2026-12-09
- **Status:** Aceita

## Contexto

Os desenhos (`annotations.strokes`) precisam cair exatamente sobre a mesma região da foto em qualquer dispositivo — seja em um celular Android estreito na vertical, seja em um monitor widescreen na versão Web, independentemente do nível de zoom atual. Além disso, os pontos crus precisam alimentar o algoritmo geométrico `perfect-freehand` quando a opção `"Traço suave"` estiver ativada.

As duas formas clássicas de tornar coordenadas independentes da tela são:
1. Coordenadas normalizadas no intervalo `[0, 1]` (`x_norm = x / width`, `y_norm = y / height`);
2. Coordenadas em pixels do espaço da imagem base (`0..width` e `0..height`, referentes às dimensões `width` e `height` gravadas na tabela `images` no momento da importação).

## Alternativas Consideradas

1. **Coordenadas normalizadas (`0..1`):** Funcionam bem para marcar um ponto isolado ("pin"), porém fotos de caderno raramente são quadradas (ex.: `1500 × 2000` px). Em um espaço `[0, 1] × [0, 1]` não quadrado, um deslocamento `0.05` representa `75 px` na horizontal e `100 px` na vertical (escala anisotrópica). Passar pontos normalizados diretamente ao `perfect-freehand` deformaria o cálculo da espessura e das extremidades arredondadas, exigindo multiplicar de volta por `width` e `height` antes de cada cálculo.
2. **Coordenadas em pixels da imagem base (`0..width`, `0..height`):** Preserva proporção isotrópica `1:1` entre os eixos X e Y. Um traço de `width: 6` tem `6` pixels da imagem em qualquer ângulo, o `perfect-freehand` calcula contornos circulares perfeitos diretamente sobre os pontos salvos, e a renderização em qualquer tela resume-se a aplicar uma matriz de transformação uniforme (`scale = displayWidth / image.width` composta com o zoom/arraste do usuário) em um `<Group>` do Skia.

## Decisão

Armazenar todos os pontos `[x, y, pressure]` e a espessura `width` de `annotations.strokes` **em pixels relativos às dimensões `width` × `height` da imagem base** armazenada no registro de `images`.

## Motivo

- Mantém isotropia geométrica (`1 px` horizontal = `1 px` vertical), evitando distorções em fotos retrato/paisagem;
- Integra-se diretamente ao `perfect-freehand` e ao Skia sem conversões intermediárias por ponto a cada quadro;
- Continua 100% independente do tamanho físico ou densidade de pixels (DPI) da tela em que o usuário estiver visualizando a anotação.
