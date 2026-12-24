// The built-in DecompressionStream refuses gzip files that were joined, unlike gunzip and node:zlib.
declare module 'node:zlib' {
  export function gunzipSync(data: ArrayBuffer): Uint8Array;
}
