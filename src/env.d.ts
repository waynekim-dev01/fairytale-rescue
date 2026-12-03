/** 빌드할 때 vite.config.ts가 채워 넣는 값 */
declare const __APP_VERSION__: string;
declare const __COMMIT__: string;

declare module '*.json5' {
  const value: unknown;
  export default value;
}
