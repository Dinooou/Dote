# ADR 0011: Distribuição Direta por APK no EAS Build, Injeção Segura de Ambiente e Princípio do Menor Privilégio no Android

- **Data:** 2026-12-27
- **Status:** Aceita

## Contexto

Na Fase 8 preparamos a geração do instalador nativo Android do **Dote** (**RF10**, **RNF01**, **RNF05** e **RNF08**) para uso real por estudantes universitários (~10 usuários iniciais) sem intermediação da Google Play Store. Três desafios práticos do ecossistema Expo / EAS Build precisavam ser endereçados:

1. **Formato padrão `.aab` vs. `.apk` instalável diretamente:** Por padrão, builds de produção no EAS geram um *Android App Bundle* (`.aab`), que só pode ser instalado através da Play Store — celulares Android físicos exigem um arquivo **`.apk`** assinado para instalação direta (*sideloading* / QR Code).
2. **Variáveis `.env` ignoradas pelo Git nos servidores em nuvem do EAS:** Como o `.env` não é versionado no Git (**RNF01**), o empacotador remoto do EAS Build não enxergaria `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` a menos que elas sejam enviadas com segurança para o cofre de variáveis de ambiente do EAS (`eas env:push`) vinculadas ao perfil do `eas.json`.
3. **Compatibilidade entre `eas init` e `app.config.ts` dinâmico + Permissões mínimas:** Quando um projeto possui apenas `app.config.ts` (sem `app.json`), o comando `eas init` não consegue gravar `extra.eas.projectId` sozinho. Além disso, bibliotecas multimídia costumam declarar permissões extras no `AndroidManifest.xml` (como `RECORD_AUDIO`) que o aplicativo não utiliza.

## Alternativas Consideradas

1. **Compilação local com Android Studio/Gradle (`expo run:android --variant release`) vs. EAS Build em nuvem:** Compilar localmente exige ~12 GB de Android SDK/NDK/JDK configurados na máquina e gerenciamento manual de *keystore* `.jks`. O plano gratuito do **EAS Build** compila em container Linux limpo na nuvem, gerencia a *keystore* Android automaticamente e gera um link HTTPS + QR Code para instalar o `.apk` direto nos aparelhos dos estudantes a custo R$ 0 (**RNF08**).
2. **Gravar `EXPO_PUBLIC_*` dentro do `eas.json` vs. `eas env:push` com `"environment": "preview"`:** Mesmo sendo chaves públicas, manter URLs e chaves fora do `eas.json` e enviá-las via `eas-cli env:push preview --path .env` evita acoplamento do repositório a uma instância específica do Supabase e segue as boas práticas oficiais do EAS.

## Decisão

1. **Perfis `preview` e `production` com `"buildType": "apk"` em `eas.json`:** Ambos geram `.apk` instalável diretamente, vinculados aos ambientes `"preview"` e `"production"` do EAS Services e com `"appVersionSource": "remote"`.
2. **Cooperação `app.json` minimalista + `app.config.ts`:** Mantemos `app.json` (`{ "expo": {} }`) exclusivamente para receber `extra.eas.projectId` gravado automaticamente pelo `eas init`, propagado por `...config.extra` no `app.config.ts`, enquanto toda a identidade do app continua centralizada em `src/config/app-meta.json`.
3. **Menor privilégio e tema dinâmico (`Claro / Escuro / Sistema`) no Android e na Web:** Bloqueamos explicitamente `android.permission.RECORD_AUDIO` via `android.blockedPermissions` e mantemos `userInterfaceStyle: "automatic"` em `app.config.ts`, combinando a detecção reativa do tema do celular (`useColorScheme` + `Appearance.setColorScheme`) com um seletor local de 3 modos (`Claro`, `Escuro` e `Sistema` — padrão `system`) persistido em `AsyncStorage`, sem nunca alterar as cores da imagem original ou do papel de desenho Skia.

## Motivo

Permite gerar e atualizar o `.apk` em 4 comandos simples sem instalar Android Studio localmente, sem expor configurações no Git e pedindo ao estudante apenas as permissões estritamente necessárias (câmera e fotos).
