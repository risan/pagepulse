import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import xml from 'highlight.js/lib/languages/xml';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('xml', xml);

export interface CodeToken {
  text: string;
  className?: string;
}

const highlightedMarkupPattern = /<span class="([^"]+)">|<\/span>|([^<]+)/g;
const safeEntityMap: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
};

export function highlightCode(code: string, language: 'javascript' | 'xml'): CodeToken[] {
  const highlighted = hljs.highlight(code, { language }).value;
  const tokens: CodeToken[] = [];
  const scopeStack: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = highlightedMarkupPattern.exec(highlighted)) !== null) {
    if (match[1]) {
      scopeStack.push(safeClassNames(match[1]));
    } else if (match[0] === '</span>') {
      scopeStack.pop();
    } else if (match[2]) {
      tokens.push({
        text: decodeHighlightedText(match[2]),
        className: scopeStack.filter(Boolean).join(' ') || undefined,
      });
    }
  }

  highlightedMarkupPattern.lastIndex = 0;
  return tokens.length > 0 ? tokens : [{ text: code }];
}

function safeClassNames(classNames: string): string {
  return classNames
    .split(/\s+/)
    .filter((className) => /^[a-z0-9_-]+$/i.test(className))
    .map((className) => (className.startsWith('hljs-') ? className : `hljs-${className}`))
    .join(' ');
}

function decodeHighlightedText(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot);|&#x27;|&#39;/g, (entity) => safeEntityMap[entity] ?? entity);
}
