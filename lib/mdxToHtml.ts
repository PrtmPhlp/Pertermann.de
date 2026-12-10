import components from './rssMdxComponents';
import { MDXContent } from '@content-collections/mdx/react';
import { createElement } from 'react';

export async function mdxToHtml(code: string): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server');

  return renderToStaticMarkup(createElement(MDXContent, { code, components }));
}
