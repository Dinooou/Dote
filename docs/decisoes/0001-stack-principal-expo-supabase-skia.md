# ADR 0001: Escolha da Stack Principal (Expo SDK 58, Skia e Supabase)

- **Data:** 2026-12-09
- **Status:** Aceita

## Contexto

Precisamos construir um aplicativo de organização de anotações em imagens com desenho livre por cima das fotos, voltado inicialmente para ~10 estudantes universitários, com custo mensal R$ 0, distribuição Android via APK direto, versão Web hospedada gratuitamente, funcionamento offline completo no celular e qualidade de engenharia adequada para portfólio acadêmico/profissional.

## Alternativas Consideradas

1. **PWA puro (Web-only com Service Workers + IndexedDB):** Um único deploy web acessível no celular e PC. Descartado porque a experiência nativa de câmera/galeria múltipla, armazenamento persistente confiável de centenas de MB offline sem despejo pelo navegador (*storage eviction*) e baixa latência de toque/caneta stylus são inferiores a um app nativo real.
2. **Desenvolvimento nativo separado (Kotlin/Jetpack Compose no Android + React/Next.js na Web):** Máxima performance nativa, mas duplicaria toda a lógica de interface, canvas de desenho, regras de sincronização e testes entre duas bases de código distintas.
3. **Expo (React Native + TypeScript estrito + Expo Router) + `@shopify/react-native-skia` + Supabase:** Base única em TypeScript gerando binário nativo real no Android (APK via EAS Build) e bundle Web estático (deploy na Vercel), com motor gráfico 2D acelerado por GPU (Skia C++ no nativo e CanvasKit WASM na Web) e backend gerenciado em PostgreSQL com Row Level Security (Supabase).

## Decisão

Adotar **Expo SDK 58 (React Native 0.88, TypeScript estrito, Expo Router)** no cliente, **`@shopify/react-native-skia` + `react-native-gesture-handler` + `react-native-reanimated` + `perfect-freehand`** para a camada gráfica, **`expo-sqlite`** para persistência offline no celular e **Supabase (Auth, Postgres com RLS, Storage privado)** como backend.

## Motivo

- Compartilha regras de negócio, tipos TypeScript, serialização de traços e componentes entre Android e Web sem abrir mão de código nativo real;
- Não bloqueia suporte futuro a iOS;
- O Skia garante renderização fluida a 60/120 fps mesmo com dezenas de traços vetoriais e zoom/arraste simultâneo;
- O plano gratuito do Supabase (região São Paulo — baixa latência no Brasil) somado à Vercel e ao EAS atende integralmente à restrição de custo zero (RNF08) com segurança de banco relacional real (RLS).
