declare module '*.mp3' {
  const src: string;
  export default src;
}

declare namespace NodeJS {
  interface ProcessEnv {
    /** 'true' in device-testing builds (npm run phone, npm run e2e): /diagnostics, ?trace, ?record. */
    readonly REACT_APP_DEVICE_QA?: 'true' | 'false';
  }
}
