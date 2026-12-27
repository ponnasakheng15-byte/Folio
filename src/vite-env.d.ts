/// <reference types="vite/client" />

declare module 'virtual:hunspell-en' {
  export const aff: string;
  export const dic: string;
}

declare module 'nspell' {
  export interface NSpellInstance {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string, model?: string): NSpellInstance;
    remove(word: string): NSpellInstance;
    personal(dic: string): NSpellInstance;
  }

  function nspell(aff: string | ArrayBuffer | Uint8Array, dic?: string | ArrayBuffer | Uint8Array): NSpellInstance;
  export default nspell;
}
