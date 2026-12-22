/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' in device-testing builds (npm run phone, npm run e2e): /diagnostics, ?trace, ?record. */
  readonly VITE_DEVICE_QA?: 'true' | 'false';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
