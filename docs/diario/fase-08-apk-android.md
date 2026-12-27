# Diário de Bordo — Fase 8: Geração do APK Android via EAS Build e Permissões Mínimas

- **Data:** 27 de dezembro de 2026
- **Branch:** `feat/fase-08-apk-android`
- **Issue relacionada:** `#19`

---

## 1. O que foi construído nesta fase

Na Fase 8 preparamos, validamos e documentamos todo o pipeline de empacotamento nativo Android do **Dote** para distribuição direta via arquivo **`.apk`** usando o **EAS Build** (**RF10**, **RNF01**, **RNF05** e **RNF08**):

1. **Perfis `apk` e Vinculação de Ambientes no EAS (`eas.json` e `package.json`):**
   - Configurados os perfis `preview` (`distribution: "internal"`, ideal para compartilhar por link/QR Code com os ~10 estudantes iniciais) e `production` (`autoIncrement: true`) com `"android": { "buildType": "apk" }` e `"environment"` explícito;
   - Adicionados scripts npm padronizados: `npm run eas:login`, `npm run eas:init`, `npm run eas:env:preview`, `npm run eas:env:production`, `npm run build:apk:preview` e `npm run build:apk:production`.
2. **Integração Automática do `eas init` com `app.config.ts` (`app.json` + `app.config.ts`):**
   - Adicionado um `app.json` base (`{ "expo": {} }`) integrado ao `...config.extra` do `app.config.ts`, permitindo que o comando `npx eas-cli init` registre automaticamente o `extra.eas.projectId` sem exigir edição manual de código TypeScript e mantendo `src/config/app-meta.json` como fonte única do nome e pacote do app.
3. **Endurecimento de Permissões e Tema Dinâmico (`Claro / Escuro / Sistema`) (`app.config.ts` e `src/shared/theme/app-theme.ts`):**
   - Aplicado o **Princípio do Menor Privilégio** com `android.blockedPermissions: ["android.permission.RECORD_AUDIO"]`, garantindo que o `.apk` instalado jamais solicite permissão de microfone ao usuário;
   - Mantido `userInterfaceStyle: "automatic"` no `app.config.ts` e implementado o sistema completo de temas com 3 modos (`Claro`, `Escuro` e `Sistema`, iniciando em `Sistema` para acompanhar automaticamente o tema do celular/navegador), persistido localmente no `AsyncStorage` e aplicado em todas as telas, modais e barras flutuantes do estúdio Sketchbook (mantendo a foto e o papel branco sob ela fiéis às cores originais).
4. **Testes Automatizados e Documentação:**
   - Criada a suíte `src/config/__tests__/eas-android-config.test.ts` e expandida `src/features/settings/__tests__/preferences-storage.test.ts` validando os perfis `apk`, `userInterfaceStyle: "automatic"`, a resolução/persistência dos 3 modos de tema, a ausência de chaves hardcoded em `eas.json`, a propagação do `projectId` e o bloqueio de permissões intrusivas;
   - Atualizado o `README.md` com o roteiro passo a passo completo para gerar, baixar e instalar o `.apk` no aparelho Android.

---

## 2. Problemas Técnicos Previstos e Como Foram Evitados

- **`.env` local não é enviado ao servidor do EAS Build:** Como o `.env` está corretamente no `.gitignore`, rodar `eas build` sem configurar variáveis remotas geraria um `.apk` exibindo a tela de *"Configuração de ambiente pendente"*. **Solução:** Vinculamos `"environment": "preview"` no `eas.json` e criamos o atalho `npm run eas:env:preview` (`npx eas-cli env:push preview --path .env`), que envia as variáveis `EXPO_PUBLIC_*` do `.env` local diretamente para o ambiente seguro do EAS em um único comando.
- **Limitação do `eas init` em projetos com `app.config.ts`:** A CLI do EAS não edita arquivos `.ts` diretamente. Ao fornecer `app.json` minimalista e propagar `...config.extra` em `app.config.ts`, a CLI grava o `projectId` em `app.json` de forma transparente (se o `expo-doctor` apontar duplicidade, documentamos e ajustamos imediatamente).

---

## 3. O que aprendi / Conceitos aplicados

- **Diferença entre `.aab` (*Android App Bundle*) e `.apk` (*Android Package Kit*):** O `.aab` delega à Google Play Store a geração de APKs fatiados por arquitetura de CPU/densidade de tela; já para distribuição direta fora da loja, o formato universal instalável pelo Android continua sendo o `.apk` assinado com *keystore* gerenciada.
- **Princípio do Menor Privilégio em Mobile (`AndroidManifest.xml`):** Auditar e bloquear permissões transitivas de plugins nativos aumenta a confiança do usuário ao instalar o aplicativo e reduz a superfície de privacidade.

---

## 4. Próximos Passos (Fase 9 — Fase Final)

- Implementar a **Recuperação de Senha por e-mail** e a **Exclusão Completa da Conta + Dados + Arquivos do Storage (`RNF06`)** usando uma **Supabase Edge Function** no servidor (garantindo que a chave `service_role` jamais entre no aplicativo, no repositório ou no chat).
