/**
 * Plain-terminal rendering shared by `curl pertermann.de` and the SSH service.
 * Only bold, dim and underline are used so it looks right on any colour scheme.
 */

export const SITE = 'https://pertermann.de';
export const SSH_HOST = process.env.RESUME_SSH_HOST ?? 'ssh.pertermann.de';

const ESC = '\u001B[';
export const style = {
  bold: (text: string) => `${ESC}1m${text}${ESC}22m`,
  dim: (text: string) => `${ESC}2m${text}${ESC}22m`,
  underline: (text: string) => `${ESC}4m${text}${ESC}24m`,
};

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001B\[[0-9;]*m/gu;
export const visibleLength = (text: string) =>
  [...text.replaceAll(ANSI_PATTERN, '')].length;

/** Removes control characters so stored labels cannot mess with a terminal. */
export const printable = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replaceAll(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/gu, '');

/**
 * Word-wraps text that may already contain ANSI styling. `first` starts the
 * first line (e.g. a bullet), `rest` the following ones.
 */
export function wrap(
  text: string,
  width: number,
  first = '',
  rest = '',
): string[] {
  const lines: string[] = [];
  let line = first;
  let empty = true;
  for (const word of text.split(/\s+/u).filter(Boolean)) {
    if (!empty && visibleLength(`${line} ${word}`) > width) {
      lines.push(line);
      line = rest + word;
    } else {
      line = empty ? line + word : `${line} ${word}`;
    }
    empty = false;
  }
  lines.push(line);
  return lines;
}

function inline(text: string) {
  return printable(text)
    .replaceAll(/\*\*([^*]+)\*\*/gu, (_, bold: string) => style.bold(bold))
    .replaceAll(/`([^`]+)`/gu, '$1')
    .replaceAll(
      /\[([^\]]+)\]\(([^)]+)\)/gu,
      (_, label: string, href: string) => {
        const target = href
          .replace(/^mailto:/u, '')
          .replace(/^https?:\/\//u, '');
        return label === target || label === href
          ? style.underline(label)
          : `${label} ${style.dim(`(${target})`)}`;
      },
    );
}

export type Rendered = {
  lines: string[];
  /** Section heading and the line it starts on, for "read up to" tracking. */
  sections: { line: number; title: string }[];
};

export function renderMarkdown(markdown: string, width: number): Rendered {
  const columns = Math.max(30, Math.min(width, 84));
  const lines: string[] = [];
  const sections: Rendered['sections'] = [];

  for (const raw of markdown.replaceAll('\r', '').split('\n')) {
    if (raw.startsWith('# ')) {
      lines.push(style.bold(inline(raw.slice(2)).toUpperCase()));
    } else if (raw.startsWith('## ')) {
      const title = printable(raw.slice(3));
      if (lines.at(-1) !== '') lines.push('');
      sections.push({ line: lines.length, title });
      lines.push(
        style.bold(title.toUpperCase()),
        style.dim('─'.repeat(columns)),
      );
    } else if (raw.startsWith('### ')) {
      lines.push(...wrap(style.bold(inline(raw.slice(4))), columns));
    } else if (/^-{3,}$/u.test(raw.trim())) {
      // Section headings already draw a rule; a second one would be noise.
      if (lines.at(-1) !== '') lines.push('');
    } else if (/^ {2,}- /u.test(raw)) {
      lines.push(
        ...wrap(inline(raw.replace(/^ +- /u, '')), columns, '    ◦ ', '      '),
      );
    } else if (raw.startsWith('- ')) {
      lines.push(...wrap(inline(raw.slice(2)), columns, '  • ', '    '));
    } else if (raw.trim() === '') {
      if (lines.at(-1) !== '') lines.push('');
    } else {
      lines.push(...wrap(inline(raw), columns));
    }
  }
  while (lines.at(-1) === '') lines.pop();
  return { lines, sections };
}

/** The business card shown by `curl pertermann.de` and as the SSH home screen. */
export function card(posts: { slug: string; title: string }[] = []): string[] {
  const row = (label: string, value: string) =>
    `  ${style.dim(label.padEnd(10))}${value}`;
  return [
    '',
    `  ${style.bold('PERTERMANN')}`,
    `  ${style.dim('Philipp Pertermann · software, servers and the odd physics note')}`,
    '',
    row('web', SITE.replace('https://', '')),
    row('github', 'github.com/PrtmPhlp'),
    row('mail', 'contact@pertermann.de'),
    row('status', 'status.pertermann.de'),
    '',
    ...(posts.length > 0
      ? [
          `  ${style.dim('writing')}`,
          ...posts
            .slice(0, 5)
            .map(
              (post) =>
                `  ${printable(post.title)} ${style.dim(`/writing/${post.slug}`)}`,
            ),
          '',
        ]
      : []),
    `  ${style.dim('try')}`,
    `  ssh ${SSH_HOST}             ${style.dim('the same, but you can scroll')}`,
    `  curl -L pertermann.de/r/<code>    ${style.dim('resume, with the code you were given')}`,
    '',
  ];
}

export function resumeFooter(token: string): string[] {
  return [
    '',
    style.dim(`pdf   curl -L ${SITE}/r/${token}/pdf -o pertermann-resume.pdf`),
    style.dim(`web   ${SITE}/r/${token}`),
    '',
  ];
}
