/**
 * Builds the downloadable printing guide from the guide's own source file.
 *
 * apps/web/public/guide/guide-content.html is the single source for the
 * printable guide: this script reads it, lays the content out on A4 pages,
 * and writes apps/web/public/guide/printing-guide.pdf — the file the guide
 * page links to for download.
 *
 * The PDF is written by hand (no PDF library) so the output is byte-for-byte
 * deterministic: regenerating it on any machine produces the same file, and
 * the committed PDF can be checked against the source. The text is stored
 * uncompressed, so the content stays greppable — the tests read the PDF as
 * Latin-1 and look for the guide's own wording.
 *
 * Usage: node scripts/build-guide-pdf.mjs [--check]
 *   --check  regenerate in memory and fail if the committed PDF differs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(root, 'apps/web/public/guide/guide-content.html');
const OUTPUT = join(root, 'apps/web/public/guide/printing-guide.pdf');

// ---------- Page geometry (A4, in PostScript points) ----------
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 52;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 58;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const CONTENT_TOP = PAGE_H - MARGIN_TOP;
const CONTENT_BOTTOM = MARGIN_BOTTOM;

// ---------- Type scale ----------
const BODY = { font: 'F1', size: 9.6, leading: 13.4 };
const H1 = { font: 'F2', size: 24, leading: 28 };
const H2 = { font: 'F2', size: 14, leading: 18 };
const SMALL = { font: 'F1', size: 8.4, leading: 11 };
const TABLE = { font: 'F1', size: 7.6, leading: 9.6 };
const TABLE_HEAD = { font: 'F2', size: 7.6, leading: 9.6 };

const INK = '0.12 0.16 0.25';
const RULE = '0.78 0.80 0.84';
const ZEBRA = '0.955 0.96 0.97';

// Adobe's standard Helvetica widths (1/1000 em) for the printable ASCII
// range, so the text can be wrapped without overflowing the margins.
const WIDTHS_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const WIDTHS_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

function textWidth(text, font, size) {
  const table = font === 'F2' ? WIDTHS_BOLD : WIDTHS_REGULAR;
  let total = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    total += code >= 32 && code <= 126 ? table[code - 32] : 556;
  }
  return (total * size) / 1000;
}

/** Wrap a string to a width, breaking on spaces. */
function wrap(text, font, size, width) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, font, size) <= width || line === '') {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// ---------- A small HTML reader ----------
//
// The guide is a hand-written, well-formed document, so a minimal parser is
// enough — and it keeps the script free of dependencies.

const VOID_TAGS = new Set(['br', 'img', 'meta', 'link', 'input', 'hr', 'source', 'path', 'area']);

function parseHtml(html) {
  const root = { tag: '#root', classes: new Set(), parts: [] };
  const stack = [root];
  const tagPattern = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g;
  let match;
  while ((match = tagPattern.exec(html)) !== null) {
    const token = match[0];
    if (token.startsWith('<!--') || token.startsWith('<![CDATA[')) continue;
    if (token.startsWith('</')) {
      const name = token.slice(2, -1).trim().toLowerCase();
      // Close the nearest matching open element; ignore stray closers.
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === name) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (token.startsWith('<')) {
      const selfClosing = token.endsWith('/>');
      const inner = token.slice(1, selfClosing ? -2 : -1);
      const nameMatch = inner.match(/^([a-zA-Z][\w:-]*)/);
      if (!nameMatch) continue;
      const tag = nameMatch[1].toLowerCase();
      const classAttr = inner.match(/class\s*=\s*"([^"]*)"/i);
      const node = {
        tag,
        classes: new Set((classAttr?.[1] ?? '').split(/\s+/).filter(Boolean)),
        parts: [],
      };
      stack[stack.length - 1].parts.push(node);
      if (!selfClosing && !VOID_TAGS.has(tag)) stack.push(node);
      continue;
    }
    stack[stack.length - 1].parts.push(token);
  }
  return root;
}

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  rarr: '->',
  larr: '<-',
  eacute: 'é',
  deg: '°',
  euro: '€',
};

function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

/** The visible text of a node, in document order. */
function textOf(node) {
  const parts = [];
  for (const part of node.parts) {
    const text = typeof part === 'string' ? part : part.tag === 'br' ? ' ' : textOf(part);
    const trimmed = text.trim();
    if (trimmed) parts.push(trimmed);
  }
  return decodeEntities(parts.join(' ')).replace(/\s+/g, ' ').trim();
}

function findAll(node, predicate, found = []) {
  for (const part of node.parts) {
    if (typeof part === 'string') continue;
    if (predicate(part)) found.push(part);
    findAll(part, predicate, found);
  }
  return found;
}

// ---------- Reading the guide ----------

/** The rows of a table, as arrays of cell text. */
function tableRows(table) {
  const rows = [];
  for (const row of findAll(table, (node) => node.tag === 'tr')) {
    const cells = row.parts
      .filter((part) => typeof part !== 'string' && (part.tag === 'td' || part.tag === 'th'))
      .map((cell) => textOf(cell));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

/**
 * Turn a page of the guide into the blocks to lay out. The walk keeps the
 * document order, and the containers the guide uses for callouts and the
 * numbered list get their own block types.
 */
function blocksOf(page) {
  const blocks = [];
  walk(page, blocks);
  return blocks;
}

function walk(node, blocks) {
  for (const child of node.parts) {
    if (typeof child === 'string') continue;
    const { tag } = child;
    const cls = child.classes;

    if (tag === 'style' || tag === 'script') continue;
    // The running head and foot are drawn by the PDF itself.
    if (tag === 'div' && (cls.has('ph') || cls.has('fb'))) continue;

    if (tag === 'h1') {
      blocks.push({ type: 'h1', text: textOf(child) });
      continue;
    }
    if (tag === 'h2') {
      blocks.push({ type: 'h2', text: textOf(child) });
      continue;
    }
    if (tag === 'table') {
      const rows = tableRows(child);
      if (rows.length) blocks.push({ type: 'table', rows });
      continue;
    }
    if (tag === 'p') {
      const type = cls.has('si') ? 'small' : cls.has('cs') ? 'lead' : 'p';
      blocks.push({ type, text: textOf(child) });
      continue;
    }
    if (tag === 'li') {
      blocks.push({ type: 'li', text: textOf(child) });
      continue;
    }
    if (tag === 'div' && cls.has('m')) {
      // A numbered mistake: the number, the headline, and the explanation.
      const numberNode = findAll(child, (n) => n.classes.has('mn'))[0];
      const number = numberNode ? textOf(numberNode) : '';
      const body = findAll(child, (n) => n.classes.has('mt'))[0];
      const strong = body ? findAll(body, (n) => n.tag === 'strong')[0] : undefined;
      const headline = strong ? textOf(strong) : '';
      const explanation = body ? textOf(body).replace(headline, '').trim() : '';
      blocks.push({
        type: 'li',
        text: `${number}. ${headline}${explanation ? ` — ${explanation}` : ''}`,
      });
      continue;
    }
    if (tag === 'div' && (cls.has('vb') || cls.has('nb') || cls.has('csn'))) {
      // A callout box: its paragraphs are set as notes.
      const inner = [];
      walk(child, inner);
      for (const block of inner) {
        blocks.push(block.type === 'p' ? { ...block, type: 'note' } : block);
      }
      continue;
    }
    walk(child, blocks);
  }
}

// ---------- Laying a page out ----------

function layoutPage(blocks, pageNumber, totalPages) {
  const lines = [];
  const rects = [];
  let y = CONTENT_TOP;

  const push = (text, style, indent = 0, width = CONTENT_W) => {
    for (const wrapped of wrap(text, style.font, style.size, width - indent)) {
      if (y < CONTENT_BOTTOM) return false;
      lines.push({ text: wrapped, style, x: MARGIN_X + indent, y });
      y -= style.leading;
    }
    return true;
  };

  for (const block of blocks) {
    if (block.type === 'table') {
      const { columns, rowHeight } = measureTable(block.rows);
      if (y - rowHeight * block.rows.length < CONTENT_BOTTOM) break;
      let rowY = y;
      block.rows.forEach((cells, rowIndex) => {
        const isHead = rowIndex === 0;
        if (!isHead && rowIndex % 2 === 0) {
          rects.push({
            x: MARGIN_X,
            y: rowY - rowHeight + 4,
            w: CONTENT_W,
            h: rowHeight,
            fill: ZEBRA,
          });
        }
        let cellX = MARGIN_X;
        cells.forEach((cell, colIndex) => {
          const style = isHead ? TABLE_HEAD : TABLE;
          const cellWidth = columns[colIndex] ?? columns[columns.length - 1];
          const wrapped = wrap(cell, style.font, style.size, cellWidth - 8);
          wrapped.forEach((lineText, lineIndex) => {
            lines.push({
              text: lineText,
              style,
              x: cellX + 4,
              y: rowY - lineIndex * style.leading,
            });
          });
          cellX += cellWidth;
        });
        if (isHead) {
          rects.push({ x: MARGIN_X, y: rowY + 4, w: CONTENT_W, h: 0.8, fill: INK });
        }
        rowY -= rowHeight;
      });
      y = rowY - 12;
      continue;
    }

    if (block.type === 'h1') {
      y -= 2;
      push(block.text, H1);
      y -= 10;
      continue;
    }
    if (block.type === 'h2') {
      y -= 10;
      push(block.text, H2);
      y -= 3;
      continue;
    }
    if (block.type === 'lead') {
      push(block.text, { font: 'F1', size: 10.6, leading: 14.6 }, 0, CONTENT_W);
      y -= 8;
      continue;
    }
    if (block.type === 'li') {
      push(`•  ${block.text}`, BODY, 12, CONTENT_W - 12);
      y -= 2;
      continue;
    }
    if (block.type === 'note') {
      push(block.text, SMALL, 10, CONTENT_W - 10);
      y -= 4;
      continue;
    }
    if (block.type === 'small') {
      push(block.text, SMALL);
      y -= 5;
      continue;
    }
    push(block.text, BODY);
    y -= 8;
  }

  const headRightText = `Page ${String(pageNumber).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
  const footRightText = `Free T-Shirt Printing Guide · Page ${String(pageNumber).padStart(2, '0')}`;
  const head = {
    text: 'Celia Print  ·  CAIRO, EGYPT',
    style: { font: 'F2', size: 8.4, leading: 10 },
    x: MARGIN_X,
    y: PAGE_H - 40,
  };
  const headRight = {
    text: headRightText,
    style: { font: 'F1', size: 8.4, leading: 10 },
    x: PAGE_W - MARGIN_X - textWidth(headRightText, 'F1', 8.4),
    y: PAGE_H - 40,
  };
  const foot = {
    text: 'Celia Print · Cairo, Egypt',
    style: { font: 'F1', size: 7.6, leading: 9 },
    x: MARGIN_X,
    y: 38,
  };
  const footRight = {
    text: footRightText,
    style: { font: 'F1', size: 7.6, leading: 9 },
    x: PAGE_W - MARGIN_X - textWidth(footRightText, 'F1', 7.6),
    y: 38,
  };

  return {
    lines: [head, headRight, ...lines, foot, footRight],
    rects: [
      ...rects,
      { x: MARGIN_X, y: PAGE_H - 48, w: CONTENT_W, h: 0.8, fill: INK },
      { x: MARGIN_X, y: 50, w: CONTENT_W, h: 0.6, fill: RULE },
    ],
  };
}

/** Column widths and the row height a table needs. */
function measureTable(rows) {
  const columnCount = Math.max(...rows.map((row) => row.length));
  const natural = new Array(columnCount).fill(0);
  for (const row of rows) {
    row.forEach((cell, index) => {
      natural[index] = Math.max(natural[index], textWidth(cell, 'F1', TABLE.size));
    });
  }
  const total = natural.reduce((sum, value) => sum + value, 0);
  const widths = natural.map((value) =>
    total > 0 ? (value / total) * CONTENT_W : CONTENT_W / columnCount,
  );
  // No column may crowd out the others; the widest one gives up the space.
  const cap = CONTENT_W / columnCount + 36;
  for (let i = 0; i < widths.length; i += 1) widths[i] = Math.min(widths[i], cap);
  const overflow = widths.reduce((sum, value) => sum + value, 0) - CONTENT_W;
  if (overflow > 0) widths[widths.indexOf(Math.max(...widths))] -= overflow;

  const rowHeight = Math.max(
    ...rows.map((row) =>
      Math.max(
        ...row.map((cell, index) => {
          const width = widths[index] ?? widths[widths.length - 1];
          return wrap(cell, 'F1', TABLE.size, width - 8).length * TABLE.leading;
        }),
      ),
    ),
  );
  return { columns: widths, rowHeight: rowHeight + 5 };
}

// ---------- Writing the PDF ----------

// WinAnsiEncoding: the code points the base-14 fonts understand.
const WIN_ANSI = new Map([
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0152, 0x8c],
  // The base-14 fonts have no star glyph; the guide's rating row uses one.
  [0x2605, 0x2a],
  [0x2606, 0x2a],
]);

/** Encode a string as a PDF literal string in WinAnsi bytes. */
function pdfString(text) {
  const bytes = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    let byte;
    if (code < 0x100) byte = code;
    else if (WIN_ANSI.has(code)) byte = WIN_ANSI.get(code);
    else byte = 0x3f; // '?'
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) bytes.push(0x5c);
    bytes.push(byte);
  }
  return Buffer.from(bytes).toString('latin1');
}

/** Build the whole PDF file as a Buffer. */
function buildPdf(pages) {
  const objects = [];
  const push = (body) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  const catalogId = 1;
  const pagesId = 2;
  objects.push('', '');

  const fontRegularId = push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const fontBoldId = push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );

  const pageIds = [];
  for (const page of pages) {
    let content = '';
    for (const rect of page.rects) {
      content += `q ${rect.fill} rg ${rect.x.toFixed(2)} ${rect.y.toFixed(2)} ${rect.w.toFixed(2)} ${rect.h.toFixed(2)} re f Q\n`;
    }
    for (const line of page.lines) {
      content += `BT /${line.style.font} ${line.style.size} Tf ${INK} rg ${line.x.toFixed(2)} ${line.y.toFixed(2)} Td (${pdfString(line.text)}) Tj ET\n`;
    }
    const contentId = push(
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}endstream`,
    );

    const resources = `<< /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >>`;
    const pageId = push(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources ${resources} /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

// ---------- Run ----------

const html = readFileSync(SOURCE, 'utf8');
const document = parseHtml(html);
const body = document.parts.find((node) => typeof node !== 'string' && node.tag === 'body');
const guidePages = findAll(
  body ?? document,
  (node) => node.tag === 'div' && node.classes.has('page'),
);
const laidOut = guidePages.map((page, index) =>
  layoutPage(blocksOf(page), index + 1, guidePages.length),
);
const pdf = buildPdf(laidOut);

if (process.argv.includes('--check')) {
  const current = readFileSync(OUTPUT);
  if (!current.equals(pdf)) {
    console.error('apps/web/public/guide/printing-guide.pdf is out of date. Run: pnpm guide:pdf');
    process.exit(1);
  }
  console.log(
    `printing-guide.pdf is up to date (${guidePages.length} pages, ${pdf.length} bytes).`,
  );
} else {
  writeFileSync(OUTPUT, pdf);
  console.log(
    `Wrote apps/web/public/guide/printing-guide.pdf (${guidePages.length} pages, ${pdf.length} bytes).`,
  );
}
