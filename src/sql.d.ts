// The Cloudflare plugin for Vite bundles .sql files as text.
declare module '*.sql' {
  const text: string;
  export default text;
}
