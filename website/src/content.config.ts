import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';

export const collections = {
  docs: defineCollection({
    loader: glob({
      pattern: ['README.md', 'docs/*.md'],
      base: '..',
      generateId: ({ entry }) => (entry === 'README.md' ? 'start' : entry.replace(/^docs\/|\.md$/g, '')),
    }),
  }),
};
