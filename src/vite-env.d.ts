/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_HAS_LOCAL_CATALOGUE_MEDIA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __HAS_LOCAL_CATALOGUE_MEDIA__: boolean | undefined;
