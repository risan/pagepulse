import { describe, expect, it } from 'vitest';
import { highlightCode } from './code-highlight';

describe('highlightCode', () => {
  it('keeps the original code as text while returning syntax classes', () => {
    const code = '<script defer src="/script.js" data-site="demo"></script>';
    const tokens = highlightCode(code, 'xml');

    expect(tokens.map((token) => token.text).join('')).toBe(code);
    expect(tokens.some((token) => token.className?.split(' ').includes('hljs-tag'))).toBe(true);
  });

  it('recognizes JavaScript keywords and preserves the source', () => {
    const code = 'const likes = cfAnalytics.like(1);';
    const tokens = highlightCode(code, 'javascript');

    expect(tokens.map((token) => token.text).join('')).toBe(code);
    expect(tokens.some((token) => token.className?.includes('hljs-keyword'))).toBe(true);
  });

  it('returns potentially unsafe source as plain token text', () => {
    const code = '<img src=x onerror=alert(1)>';
    const tokens = highlightCode(code, 'xml');

    expect(tokens.map((token) => token.text).join('')).toBe(code);
    expect(tokens.every((token) => token.className === undefined || /^[a-z0-9_ -]+$/i.test(token.className))).toBe(
      true,
    );
  });
});
