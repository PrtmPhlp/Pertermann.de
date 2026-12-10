import { rehypePrettyCodeOptions } from './lib/rehypePrettyCodeOptions';
import { defineCollection, defineConfig } from '@content-collections/core';
import { compileMDX } from '@content-collections/mdx';
import readingTime from 'reading-time';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeKatex from 'rehype-katex';
import rehypePrettyCode from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { z } from 'zod';

const SITE_URL = 'https://pertermann.de';

const writings = defineCollection({
  directory: 'data/writing',
  include: '*.mdx',
  name: 'writings',
  schema: z.object({
    content: z.string(),
    image: z.string(),
    // YAML turns an unquoted 2024-01-02 into a Date; normalise to YYYY-MM-DD.
    publishedAt: z
      .union([z.string(), z.date()])
      .transform((value) =>
        value instanceof Date ? value.toISOString().slice(0, 10) : value,
      ),
    summary: z.string(),
    title: z.string(),
  }),
  transform: async (document, context) => {
    const code = await compileMDX(context, document, {
      rehypePlugins: [
        rehypeSlug,
        [rehypePrettyCode, rehypePrettyCodeOptions],
        [rehypeAutolinkHeadings, { properties: { className: ['anchor'] } }],
        rehypeKatex,
      ],
      remarkPlugins: [remarkGfm, remarkMath],
    });
    const slug = document._meta.path;
    const { content, ...frontmatter } = document;
    const stats = readingTime(content);

    return {
      ...frontmatter,
      code,
      readingTime: {
        minutes: stats.minutes,
        text: stats.text,
        time: stats.time,
        words: stats.words,
      },
      slug,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        author: { '@type': 'Person', name: 'Pertermann' },
        dateModified: document.publishedAt,
        datePublished: document.publishedAt,
        description: document.summary,
        headline: document.title,
        image: `${SITE_URL}${document.image}`,
        url: `${SITE_URL}/writing/${slug}`,
      },
      wordCount: content.split(/\s+/gu).length,
    };
  },
});

export default defineConfig({
  content: [writings],
});
