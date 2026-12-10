# Diário de Bordo — Fase 2: Autenticação e Sessão Segura

- **Data:** 10 de dezembro de 2026
- **Branch:** `feat/fase-02-autenticacao`
- **Issue relacionada:** `#5`

---

## 1. O que foi construído nesta fase

Na Fase 2 conectamos o aplicativo ao **Supabase Auth** e ao banco configurado na Fase 1, entregando o ciclo completo de autenticação (**RF01**):

1. **Persistência criptografada de sessão (`src/features/auth/session-storage.ts`):**
   - Implementação do padrão `LargeSecureStore` no celular combinando `expo-secure-store` (guarda apenas a chave AES-256 de 64 caracteres hexadecimais), `expo-crypto` (geração criptograficamente segura de 32 bytes de chave + 16 bytes de IV a cada escrita) e `@react-native-async-storage/async-storage` (armazena o payload cifrado com `aes-js` em modo CTR);
   - Adaptador Web (`createWebAuthStorage`) com proteção contra ausência de `window` para não quebrar a exportação estática futura na Fase 7;
   - Sanitização preventiva das chaves enviadas ao `expo-secure-store` (`[A-Za-z0-9._-]`).
2. **Cliente Supabase tipado e ciclo de vida mobile (`src/core/supabase/client.ts`):**
   - Singleton preguiçoso (*lazy*) tipado com `<Database>` da Fase 1;
   - Integração com `AppState` do React Native (`startAutoRefresh` quando o app está em primeiro plano e `stopAutoRefresh` em segundo plano) para economizar bateria e renovar tokens automaticamente ao reabrir o app.
3. **Contexto de Autenticação e Integração com `public.profiles` (`src/features/auth/auth-context.tsx`):**
   - `AuthProvider` e hook `useAuth` gerenciando `session`, `user`, `profile`, `signIn`, `signUp` e `signOut`;
   - Ao autenticar, busca automaticamente a linha correspondente em `public.profiles` (criada pela trigger `on_auth_user_created` da Fase 1), com fallback offline para os metadados do JWT caso o usuário abra o app sem internet;
   - Tratamento transparente tanto para projetos Supabase com confirmação de e-mail ativada quanto desativada.
4. **Telas e Proteção de Rotas no Expo Router (`src/app/(auth)` e `src/app/(app)`):**
   - Componentes reutilizáveis `TextField` (com botão acessível Mostrar/Ocultar senha) e `PrimaryButton` com altura mínima de `52 dp` (alvos de toque grandes — RNF04);
   - Telas em português para **Login** (`/login`), **Cadastro** (`/register`) e tela inicial autenticada (`/`) exibindo saudação personalizada e botão **Sair da conta**;
   - 7 novos testes unitários cobrindo criptografia de sessões > 4 KB, rotação de chave/IV, recuperação de dados corrompidos, validações de formulário e tradução de erros (`19/19` testes totais aprovados).

---

## 2. Problemas/Detalhes Técnicos Encontrados e Como Foram Resolvidos

- **Plugin nativo em configuração dinâmica (`app.config.ts`):** Ao rodar `npx expo install expo-secure-store`, a CLI avisou que não edita automaticamente arquivos dinâmicos `.ts`. **Solução:** Adicionamos explicitamente `'expo-secure-store'` ao array `plugins` de `app.config.ts`.
- **Prevenção de colisão de rota `/` no Expo Router:** No Expo Router, pastas entre parênteses como `(app)` são grupos lógicos que não entram na URL; manter simultaneamente `src/app/index.tsx` e `src/app/(app)/index.tsx` geraria duas rotas disputando o caminho `/`. **Solução:** Removemos o `src/app/index.tsx` da Fase 0 e centralizamos a rota `/` em `src/app/(app)/index.tsx`, protegida pelo layout `src/app/(app)/_layout.tsx` que redireciona visitantes não autenticados para `/login`.
- **Segurança criptográfica no modo AES-CTR:** Tutoriais antigos do `LargeSecureStore` usavam um contador fixo `Counter(1)`. Embora gerassem nova chave por escrita, decidimos gerar **tanto** uma chave nova de 256 bits **quanto** um IV aleatório de 128 bits a cada gravação (`ivHex:ciphertextHex`), seguindo boas práticas modernas de criptografia simétrica (ADR 0006).

---

## 3. O que aprendi / Conceitos aplicados

- **Criptografia Híbrida de Armazenamento Local (*Envelope Encryption*):** Quando um cofre de hardware tem limite pequeno de espaço (`expo-secure-store`, ~2 KB), não guardamos o arquivo grande dentro dele — guardamos os dados cifrados no armazenamento comum e trancamos apenas a chave simétrica pequena dentro do cofre de hardware.
- **Route Groups no Expo Router (`(auth)` e `(app)`):** Permitem aplicar guardas de autenticação inteiras no arquivo `_layout.tsx` de um grupo sem poluir as URLs da versão Web (o usuário vê `/login` e `/`, nunca `/(auth)/login`).
- **Injeção de Dependência para Testabilidade:** Receber `secureDriver`, `payloadDriver` e `getRandomBytes` por parâmetro opcional no construtor de `LargeSecureStore` permitiu testar toda a lógica AES-256 em milissegundos no Jest sem depender de hardware Android real.

---

## 4. Próximos Passos (Fase 3)

- Implementar a camada de repositório de pastas seguindo o ADR 0002 (`expo-sqlite` local no Android + adaptador Supabase na Web);
- Construir criação, renomeação, movimentação (com bloqueio preventivo de ciclos na UI) e exclusão com *snackbar* **"Desfazer"** para pastas e subpastas em qualquer nível (RF02);
- Implementar o cálculo recursivo e a formatação automática a cada ~30–60 s de `"Última alteração há X"` com `date-fns` (`pt-BR`) e toque longo exibindo data/hora exatas (RF11).
