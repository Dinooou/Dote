import rawAppMeta from './app-meta.json';

export interface AppMeta {
  /** Nome exibido na interface, cabeçalhos e ícone do aplicativo */
  readonly name: string;
  /** Identificador URL-safe usado pelo Expo e EAS */
  readonly slug: string;
  /** Esquema de deep linking (ex.: dote://) */
  readonly scheme: string;
  /** URL pública oficial da versão Web hospedada na Vercel (usada em links de e-mail) */
  readonly webUrl: string;
  /** Identificador de pacote Android (reverso de domínio sem acentos) */
  readonly androidPackage: string;
  /** Identificador de bundle iOS (reservado para compatibilidade futura) */
  readonly iosBundleIdentifier: string;
  /** Descrição curta exibida na tela inicial / sobre */
  readonly tagline: string;
  /** Versão semântica atual do aplicativo */
  readonly version: string;
}

/**
 * Fonte tipada da identidade do aplicativo.
 * Os valores brutos ficam centralizados em um único lugar: `src/config/app-meta.json`
 * (compatível tanto com o carregador CJS do `app.config.ts` no Expo/EAS quanto com o Metro e Jest).
 */
export const APP_META: AppMeta = rawAppMeta;
