/**
 * Turns the resume Markdown into a plain, typographic A4 PDF.
 * Uses the PDF standard fonts, so nothing has to be loaded from disk.
 */
import { PDFDocument, type PDFFont, StandardFonts, rgb } from 'pdf-lib';

const PAGE = { height: 841.89, width: 595.28 };
const MARGIN = { bottom: 64, top: 64, x: 62 };
const INK = rgb(0.08, 0.08, 0.08);
const GREY = rgb(0.45, 0.45, 0.45);
const RULE = rgb(0.82, 0.82, 0.82);

const REPLACEMENTS: Record<string, string> = {
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '←': '<-',
  '→': '->',
  '◦': '-',
  '✓': 'x',
};

type Run = { bold: boolean; text: string };

/** `**bold**`, `` `code` `` and `[label](url)` become styled runs of words. */
function toRuns(text: string): Run[] {
  const runs: Run[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/gu;
  for (const part of text.split(pattern).filter(Boolean)) {
    if (part.startsWith('**')) {
      runs.push({ bold: true, text: part.slice(2, -2) });
    } else if (part.startsWith('`')) {
      runs.push({ bold: false, text: part.slice(1, -1) });
    } else {
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/u);
      if (link) {
        const target = link[2]
          .replace(/^mailto:/u, '')
          .replace(/^https?:\/\//u, '');
        runs.push({
          bold: false,
          text: [target, link[2]].includes(link[1])
            ? link[1]
            : `${link[1]} (${target})`,
        });
      } else {
        runs.push({ bold: false, text: part });
      }
    }
  }
  return runs;
}

export async function renderResumePdf(markdown: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());

  // Standard fonts only cover Latin-1-ish text: swap or drop everything else.
  const clean = (text: string) =>
    [...text]
      .map((char) => REPLACEMENTS[char] ?? char)
      .join('')
      .split('')
      .filter((char) => supported.has(char.codePointAt(0) ?? 0))
      .join('');

  const title = clean(
    markdown.match(/^# (.+)$/mu)?.[1]?.replaceAll(/[*`]/gu, '') ?? 'Resume',
  );
  pdf.setTitle(title);
  pdf.setAuthor('Philipp Pertermann');
  pdf.setCreator('pertermann.de');

  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN.top;
  const width = PAGE.width - MARGIN.x * 2;

  const need = (height: number) => {
    if (y - height < MARGIN.bottom) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = PAGE.height - MARGIN.top;
    }
  };

  const paragraph = (
    runs: Run[],
    options: {
      color?: ReturnType<typeof rgb>;
      forceBold?: boolean;
      indent?: number;
      marker?: string;
      size: number;
    },
  ) => {
    const {
      color = INK,
      forceBold = false,
      indent = 0,
      marker,
      size,
    } = options;
    const leading = size * 1.5;
    const space = regular.widthOfTextAtSize(' ', size);
    // A word can span runs ("**seit 10/2026**:" is bold text plus a regular
    // colon), so break only where the source text has whitespace.
    type Piece = { font: PDFFont; text: string };
    const words: Piece[][] = [];
    let current: Piece[] = [];
    for (const run of runs) {
      const font = run.bold || forceBold ? bold : regular;
      for (const part of clean(run.text).split(/(\s+)/u)) {
        if (part === '') continue;
        if (/^\s+$/u.test(part)) {
          if (current.length > 0) words.push(current);
          current = [];
        } else {
          current.push({ font, text: part });
        }
      }
    }
    if (current.length > 0) words.push(current);

    let x = MARGIN.x + indent;
    let first = true;
    need(leading);
    if (marker) {
      page.drawText(marker, {
        color: GREY,
        font: regular,
        size,
        x: MARGIN.x + indent - 11,
        y: y - size,
      });
    }
    for (const word of words) {
      const wordWidth = word.reduce(
        (sum, piece) => sum + piece.font.widthOfTextAtSize(piece.text, size),
        0,
      );
      if (!first && x + wordWidth > MARGIN.x + width) {
        y -= leading;
        need(leading);
        x = MARGIN.x + indent;
      }
      for (const piece of word) {
        page.drawText(piece.text, {
          color,
          font: piece.font,
          size,
          x,
          y: y - size,
        });
        x += piece.font.widthOfTextAtSize(piece.text, size);
      }
      x += space;
      first = false;
    }
    y -= leading;
  };

  for (const raw of markdown.replaceAll('\r', '').split('\n')) {
    if (raw.startsWith('# ')) {
      paragraph(toRuns(raw.slice(2)), { forceBold: true, size: 20 });
      y -= 4;
    } else if (raw.startsWith('## ')) {
      y -= 12;
      need(40);
      paragraph([{ bold: true, text: raw.slice(3).toUpperCase() }], {
        color: GREY,
        size: 8.5,
      });
      page.drawLine({
        color: RULE,
        end: { x: MARGIN.x + width, y: y + 2 },
        start: { x: MARGIN.x, y: y + 2 },
        thickness: 0.6,
      });
      y -= 6;
    } else if (raw.startsWith('### ')) {
      y -= 4;
      need(30);
      paragraph(toRuns(raw.slice(4)), { forceBold: true, size: 10.5 });
    } else if (/^-{3,}$/u.test(raw.trim())) {
      y -= 6;
    } else if (/^ {2,}- /u.test(raw)) {
      paragraph(toRuns(raw.replace(/^ +- /u, '')), {
        color: GREY,
        indent: 26,
        marker: '-',
        size: 9.5,
      });
    } else if (raw.startsWith('- ')) {
      paragraph(toRuns(raw.slice(2)), { indent: 12, marker: '•', size: 10 });
    } else if (raw.trim() === '') {
      y -= 4;
    } else {
      paragraph(toRuns(raw), { size: 10 });
    }
  }

  const pages = pdf.getPages();
  for (const [index, current] of pages.entries()) {
    const label = `pertermann.de  ·  ${index + 1} / ${pages.length}`;
    current.drawText(label, {
      color: GREY,
      font: regular,
      size: 7.5,
      x: PAGE.width - MARGIN.x - regular.widthOfTextAtSize(label, 7.5),
      y: 34,
    });
  }

  return pdf.save();
}
