import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const REPO = 'https://github.com/risan/pagepulse';

function text(node) {
  return node.value ?? (node.children ?? []).map(text).join('');
}

/** The guides are written for GitHub. This turns their links into links on this website. */
function websiteLink(url, file) {
  if (/^([a-z]+:|#)/.test(url)) {
    return url;
  }

  const [target, hash] = url.split('#');
  const name = path.relative(root, path.resolve(path.dirname(file), target));
  const guide = name.match(/^docs\/([a-z-]+)\.md$/);
  const page = name === 'README.md' ? '/docs/' : guide ? `/docs/${guide[1]}/` : `${REPO}/blob/main/${name}`;
  return hash ? `${page}#${hash}` : page;
}

function rewriteLinks(node, file) {
  if (node.type === 'link') {
    node.url = websiteLink(node.url, file);
  }

  (node.children ?? []).forEach((child) => rewriteLinks(child, file));
}

/** The first guide is the setup part of the README. */
function setupPart(children) {
  const at = (title) => {
    const index = children.findIndex((node) => node.type === 'heading' && node.depth === 2 && text(node) === title);
    if (index === -1) {
      throw new Error(`README.md has no part "${title}"`);
    }

    return index;
  };
  return children.slice(at('What you need'), at('Guides'));
}

export function repoDocs() {
  return (tree, file) => {
    if (path.relative(root, file.path) === 'README.md') {
      tree.children = setupPart(tree.children);
    }

    // The page shows its own title.
    tree.children = tree.children.filter((node) => !(node.type === 'heading' && node.depth === 1));
    rewriteLinks(tree, file.path);
  };
}
