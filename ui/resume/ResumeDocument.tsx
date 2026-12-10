import Link from 'next/link';

function isSafeHref(href: string): boolean {
  if (href.startsWith('/')) return true;

  try {
    const url = new URL(href);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string) {
  const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
  const tokens = text.split(tokenRegex).filter(Boolean);

  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong className="text-foreground font-medium" key={key}>
          {token.slice(2, -2)}
        </strong>
      );
    }

    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code className="bg-muted rounded px-1 py-0.5 text-[12px]" key={key}>
          {token.slice(1, -1)}
        </code>
      );
    }

    const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2];

      if (!isSafeHref(href)) {
        return <span key={key}>{label}</span>;
      }

      const external = href.startsWith('http') || href.startsWith('mailto:');
      return (
        <Link
          className="text-foreground hover:text-foreground/60 underline underline-offset-2 transition-colors"
          href={href}
          key={key}
          rel={external ? 'noopener noreferrer' : undefined}
          target={external ? '_blank' : undefined}
        >
          {label}
        </Link>
      );
    }

    return <span key={key}>{token}</span>;
  });
}

/** The resume itself. Used by the personal link page and the password page. */
export default function ResumeDocument({
  markdown,
  pdfHref,
  sshHint,
}: {
  markdown: string;
  pdfHref: string;
  sshHint: string;
}) {
  const lines = markdown.split('\n');

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="text-muted-foreground mb-6 flex items-center justify-between font-mono text-xs print:hidden">
        <span>{sshHint}</span>
        <a
          className="hover:text-foreground underline underline-offset-2 transition-colors"
          download
          href={pdfHref}
        >
          pdf
        </a>
      </div>
      <div
        className="space-y-0.5 font-mono text-[13px] leading-relaxed"
        id="resume-document"
      >
        {lines.map((line, index) => {
          const key = `line-${index}`;

          if (line.startsWith('# ')) {
            return (
              <h1
                className="text-foreground text-[15px] font-semibold"
                key={key}
              >
                {renderInline(line.slice(2), key)}
              </h1>
            );
          }

          if (line.startsWith('## ')) {
            return (
              <h2
                className="text-muted-foreground mt-6 mb-1 text-[13px] font-medium tracking-wide uppercase"
                data-section={line.slice(3)}
                key={key}
              >
                {renderInline(line.slice(3), key)}
              </h2>
            );
          }

          if (line.startsWith('### ')) {
            return (
              <h3
                className="text-foreground mt-3 text-[13px] font-medium"
                key={key}
              >
                {renderInline(line.slice(4), key)}
              </h3>
            );
          }

          if (/^-{3,}$/.test(line.trim())) {
            return <hr className="border-border my-4" key={key} />;
          }

          if (/^ {2,}- /.test(line)) {
            return (
              <p className="text-muted-foreground ml-6" key={key}>
                ◦ {renderInline(line.replace(/^ +- /, ''), key)}
              </p>
            );
          }

          if (/^- /.test(line)) {
            return (
              <p className="text-foreground/80 ml-3" key={key}>
                • {renderInline(line.slice(2), key)}
              </p>
            );
          }

          if (line.trim() === '') {
            return <div className="h-1" key={key} />;
          }

          return (
            <p className="text-foreground/80" key={key}>
              {renderInline(line, key)}
            </p>
          );
        })}
      </div>
    </div>
  );
}
