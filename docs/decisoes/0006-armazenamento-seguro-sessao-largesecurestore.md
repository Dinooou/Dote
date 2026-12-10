# ADR 0006: Persistência Segura de Sessão com `LargeSecureStore` (AES-256-CTR)

- **Data:** 2026-12-10
- **Status:** Aceita

## Contexto

O requisito **RF01** determina que a sessão de autenticação (e-mail e senha via Supabase Auth) seja persistida de forma segura utilizando `expo-secure-store`, sem tomar decisões que bloqueiem suporte futuro a iOS e mantendo funcionamento normal na versão Web.

Duas restrições técnicas colidem caso `expo-secure-store` seja passado diretamente ao `createClient` do `@supabase/supabase-js`:
1. **Limite de ~2048 bytes (2 KB):** O Keychain nativo (especialmente rígido no iOS e limitado em implementações antigas) falha ou rejeita valores acima de 2 KB, enquanto o JSON completo da sessão do Supabase (JWT `access_token`, `refresh_token` e `user_metadata`) frequentemente ultrapassa 2,5–4 KB.
2. **Ausência na Web:** `expo-secure-store` não possui implementação de armazenamento seguro equivalente em navegadores Web.

## Alternativas Consideradas

1. **Usar `expo-secure-store` direto:** Simples, porém sujeito a falhas silenciosas de logout quando o payload da sessão passa de 2048 bytes e incompatível com iOS futuro e Web.
2. **Usar `AsyncStorage` puro sem criptografia:** Não tem limite de 2 KB, mas grava o `access_token` e o `refresh_token` em texto puro no disco do aparelho, não cumprindo o requisito de armazenamento seguro (`expo-secure-store`) do RF01.
3. **Padrão `LargeSecureStore` no mobile (`expo-secure-store` + `AsyncStorage` com AES-256-CTR) + adaptador `localStorage` protegido na Web:**
   - Em cada gravação de sessão no celular, gera-se uma nova chave aleatória de 256 bits (32 bytes) e um vetor inicial de contador (IV) de 128 bits (16 bytes) via `expo-crypto`;
   - Apenas a chave AES em hexadecimal (64 bytes — muito abaixo do teto de 2048 bytes) é gravada no cofre de hardware (`expo-secure-store`);
   - O JSON da sessão cifrado com `aes-js` (`ivHex:ciphertextHex`) é salvo no `AsyncStorage`;
   - Na Web (`Platform.OS === 'web'`), utiliza-se um adaptador em torno de `window.localStorage` com verificação contra ambientes sem `window` (pré-renderização/export estático).

## Decisão

Adotar a **Alternativa 3 (`LargeSecureStore` com rotação de chave e IV a cada escrita no mobile + `createWebAuthStorage` na Web)** em `src/features/auth/session-storage.ts`.

## Motivo

- Cumpre integralmente o **RF01** protegendo o segredo criptográfico no hardware do celular (`expo-secure-store`);
- Suporta sessões de qualquer tamanho sem risco de estourar o limite de 2048 bytes no Android ou em futura compilação para iOS;
- Rotacionar tanto a chave AES-256 quanto o IV de 128 bits a cada `setItem` elimina qualquer risco criptográfico de reuso de par `(chave, contador)` no modo AES-CTR;
- Caso o cache local seja corrompido, o adaptador limpa os resíduos e retorna `null` de forma resiliente, reconduzindo o usuário à tela de Login sem travar o aplicativo.
