/**
 * Builds the downloadable printing guides from the guides' own source files.
 *
 * apps/web/public/guide/guide-content.html is the single source for the
 * English printable guide, and apps/web/public/guide/guide-content.ar.html
 * for the Arabic one. This script reads them, lays the content out on A4
 * pages, and writes the PDFs the guide pages link to for download.
 *
 * The PDF is written by hand (no PDF library) so the output is byte-for-byte
 * deterministic: regenerating it on any machine produces the same file, and
 * the committed PDF can be checked against the source.
 *
 * The English guide is set in Helvetica, a base-14 font every reader has.
 * The Arabic guide is set in IBM Plex Sans Arabic, the same Arabic face the
 * site uses, which is embedded in the file and shaped with HarfBuzz, so the
 * Arabic joins and ligatures the way they do on the web page.
 *
 * Usage: node scripts/build-guide-pdf.mjs [--check]
 *   --check  regenerate in memory and fail if a committed PDF differs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PdfDocument } from './lib/pdf.mjs';
import { FAMILIES, TextEngine, winAnsiBytes } from './lib/guide-text.mjs';
import { createShaper, parseTrueType } from './lib/truetype.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The guides this script builds. */
const GUIDES = [
  {
    id: 'en',
    source: 'apps/web/public/guide/guide-content.html',
    output: 'apps/web/public/guide/printing-guide.pdf',
    direction: 'ltr',
    runningHead: 'Celia Print  ·  CAIRO, EGYPT',
    pageLabel: (page, total) => `Page ${pad(page)} / ${pad(total)}`,
    footLeft: 'Celia Print · Cairo, Egypt',
    footRight: (page) => `Free T-Shirt Printing Guide · Page ${pad(page)}`,
  },
  {
    id: 'ar',
    source: 'apps/web/public/guide/guide-content.ar.html',
    output: 'apps/web/public/guide/printing-guide.ar.pdf',
    direction: 'rtl',
    runningHead: 'سيليا برنت · القاهرة، مصر',
    pageLabel: (page, total) => `صفحة ${pad(page)} / ${pad(total)}`,
    footLeft: 'سيليا برنت · القاهرة، مصر',
    footRight: (page) => `دليل طباعة التيشيرت المجاني · صفحة ${pad(page)}`,
  },
];

// The Arabic guide is set in the same Arabic face the site uses, so the
// download reads like the page it was downloaded from.
const FONT_FILES = {
  regular: 'assets/fonts/IBMPlexSansArabic-Regular.ttf',
  bold: 'assets/fonts/IBMPlexSansArabic-Bold.ttf',
};

// The links in the guide open pages of the live site, so they are written as
// full addresses on the origin the site is deployed to — the one place that
// origin is written down.
const siteConfig = JSON.parse(readFileSync(join(root, 'apps/web/site.config.json'), 'utf8'));
const ORIGIN = String(siteConfig.origin ?? '').replace(/\/+$/, '');

/** The address a link in the guide opens. */
function absoluteUri(href) {
  if (/^https?:\/\//i.test(href)) return href;
  return `${ORIGIN}${href.startsWith('/') ? '' : '/'}${href}`;
}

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
const BODY = { family: 'regular', size: 9.6, leading: 13.4 };
const H1 = { family: 'bold', size: 24, leading: 28 };
const H2 = { family: 'bold', size: 14, leading: 18 };
const SMALL = { family: 'regular', size: 8.4, leading: 11 };
const TABLE = { family: 'regular', size: 7.6, leading: 9.6 };
const TABLE_HEAD = { family: 'bold', size: 7.6, leading: 9.6 };

const INK = '0.12 0.16 0.25';
const RULE = '0.78 0.80 0.84';
const ZEBRA = '0.955 0.96 0.97';

function pad(number) {
  return String(number).padStart(2, '0');
}

// ---------- A small HTML reader ----------
//
// The guide is a hand-written, well-formed document, so a minimal parser is
// enough — and it keeps the script free of dependencies.

const VOID_TAGS = new Set(['br', 'img', 'meta', 'link', 'input', 'hr', 'source', 'path', 'area']);

// The elements that carry a block of their own. A box that holds none of
// them is a note written straight into the box.
const BLOCK_TAGS = new Set(['p', 'div', 'ul', 'ol', 'li', 'table', 'h1', 'h2', 'h3', 'section']);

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
      const hrefAttr = inner.match(/href\s*=\s*"([^"]*)"/i);
      const node = {
        tag,
        classes: new Set((classAttr?.[1] ?? '').split(/\s+/).filter(Boolean)),
        href: hrefAttr ? decodeEntities(hrefAttr[1]) : null,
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
  times: '×',
  laquo: '«',
  raquo: '»',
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

/**
 * The words of a node, in document order, each with the link it belongs to.
 *
 * The words are the same ones the text of the node holds — the text split
 * on whitespace — so the layout of the guide does not change. What is new is
 * that a word inside an anchor remembers the address it points at, so the
 * page can be given a clickable area over the words that carry it.
 */
function wordsOf(node, href = null) {
  const words = [];
  for (const part of node.parts) {
    if (typeof part === 'string') {
      for (const word of decodeEntities(part.trim()).split(/\s+/)) {
        if (word !== '') words.push({ text: word, href });
      }
      continue;
    }
    if (part.tag === 'br') continue;
    for (const word of wordsOf(part, part.href ?? href)) words.push(word);
  }
  return words;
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

/** The rows of a table, as arrays of cell words. */
function tableRows(table) {
  const rows = [];
  for (const row of findAll(table, (node) => node.tag === 'tr')) {
    const cells = row.parts
      .filter((part) => typeof part !== 'string' && (part.tag === 'td' || part.tag === 'th'))
      .map((cell) => ({ text: textOf(cell), words: wordsOf(cell) }));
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
      blocks.push({ type: 'h1', words: wordsOf(child) });
      continue;
    }
    if (tag === 'h2') {
      blocks.push({ type: 'h2', words: wordsOf(child) });
      continue;
    }
    if (tag === 'table') {
      const rows = tableRows(child);
      if (rows.length) blocks.push({ type: 'table', rows });
      continue;
    }
    if (tag === 'p') {
      const type = cls.has('si') ? 'small' : cls.has('cs') ? 'lead' : 'p';
      blocks.push({ type, words: wordsOf(child) });
      continue;
    }
    if (tag === 'li') {
      blocks.push({ type: 'li', words: wordsOf(child) });
      continue;
    }
    if (tag === 'div' && cls.has('m')) {
      // A numbered mistake: the number, the headline, and the explanation.
      const numberNode = findAll(child, (n) => n.classes.has('mn'))[0];
      const number = numberNode ? textOf(numberNode) : '';
      const body = findAll(child, (n) => n.classes.has('mt'))[0];
      const strong = body ? findAll(body, (n) => n.tag === 'strong')[0] : undefined;
      const headline = strong ? wordsOf(strong) : [];
      const bodyWords = body ? wordsOf(body) : [];
      // The headline opens the box, so the explanation is what follows it.
      const explanation = bodyWords.slice(headline.length);
      blocks.push({
        type: 'li',
        words: [
          { text: `${number}.`, href: null },
          ...headline,
          ...(explanation.length ? [{ text: '—', href: null }, ...explanation] : []),
        ],
      });
      continue;
    }
    if (tag === 'div' && cls.has('csh')) {
      // The heading of the color separation box.
      blocks.push({ type: 'h2', words: wordsOf(child) });
      continue;
    }
    if (tag === 'div' && (cls.has('vb') || cls.has('nb') || cls.has('csn'))) {
      // A callout box: its paragraphs are set as notes.
      const inner = [];
      walk(child, inner);
      if (inner.length === 0) {
        // A callout whose text is not in paragraphs of its own.
        const words = wordsOf(child);
        if (words.length) blocks.push({ type: 'note', words });
        continue;
      }
      for (const block of inner) {
        blocks.push(block.type === 'p' ? { ...block, type: 'note' } : block);
      }
      continue;
    }
    if (tag === 'div' && !findAll(child, (node) => BLOCK_TAGS.has(node.tag)).length) {
      // A note that is written straight into a box of its own, with no
      // paragraph of its own inside it.
      const words = wordsOf(child);
      if (words.length) blocks.push({ type: 'small', words });
      continue;
    }
    walk(child, blocks);
  }
}

// ---------- Laying a page out ----------

/**
 * Turn one laid-out line into the pieces the PDF draws.
 *
 * Each item is a piece of text drawn in one direction. A left to right item
 * — a line of Latin text, or a Latin term inside an Arabic sentence — is
 * merged into a single text-showing operator.
 */
function drawable(items, engine, style) {
  const size = style.size;
  const drawn = items.map((item) => {
    const runs = item.dir === 'ltr' ? TextEngine.merge(item.runs) : item.runs;
    return {
      dir: item.dir,
      runs,
      widths: runs.map((run) => engine.measure([run], size)),
      width: item.width,
    };
  });
  // An empty cell still takes a line, the way a blank row of the source
  // table does.
  if (drawn.length === 0) {
    drawn.push({
      dir: 'ltr',
      runs: [{ kind: 'latin', font: FAMILIES[style.family].latin, text: '', width: 0 }],
      widths: [0],
      width: 0,
    });
  }
  return { items: drawn, width: items.reduce((sum, item) => sum + item.width, 0) };
}

/**
 * Place the pieces of one line.
 *
 * In left to right text the line starts at `left` and the pieces follow it
 * in reading order. In right to left text the line ends at `left + width`
 * and the pieces are laid out from the right, so the first piece of the line
 * is the rightmost one — the way the sentence reads. A left to right piece
 * inside a right to left line keeps its own direction, so an English term is
 * never drawn backwards.
 */
function placeItems(drawn, left, direction, width) {
  const placed = [];
  if (direction === 'rtl') {
    let cursor = left + width;
    for (const item of drawn) {
      if (item.dir === 'ltr') {
        let x = cursor - item.width;
        for (const [index, run] of item.runs.entries()) {
          placed.push({ ...run, x });
          x += item.widths[index];
        }
      } else {
        let cursorInside = cursor;
        for (const [index, run] of item.runs.entries()) {
          cursorInside -= item.widths[index];
          placed.push({ ...run, x: cursorInside });
        }
      }
      cursor -= item.width;
    }
    return placed;
  }
  let cursor = left;
  for (const item of drawn) {
    let x = cursor;
    for (const [index, run] of item.runs.entries()) {
      placed.push({ ...run, x });
      x += item.widths[index];
    }
    cursor += item.width;
  }
  return placed;
}

function layoutPage(blocks, pageNumber, totalPages, guide, engine) {
  const direction = guide.direction;
  const lines = [];
  const rects = [];
  const links = [];
  let y = CONTENT_TOP;

  /**
   * Add a paragraph. `style` says how it is set; `indent` how far it is
   * indented from the start of the line (the left in Latin text, the right in
   * Arabic).
   *
   * The paragraph is a list of words, and a word that belongs to a link
   * takes the page's clickable area with it.
   */
  const push = (words, style, indent = 0, width = CONTENT_W) => {
    for (const line of engine.wrap(words, style.family, style.size, width - indent)) {
      if (y < CONTENT_BOTTOM) return false;
      const drawn = drawable(line.items, engine, style);
      const left =
        direction === 'rtl' ? MARGIN_X + CONTENT_W - indent - drawn.width : MARGIN_X + indent;
      for (const run of placeItems(drawn.items, left, direction, drawn.width)) {
        lines.push({ ...run, style, y });
        if (run.href) links.push(linkArea(run, style, y));
      }
      y -= style.leading;
    }
    return true;
  };

  for (const block of blocks) {
    if (block.type === 'table') {
      const { columns, rowHeight } = measureTable(block.rows, engine);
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
        // In Arabic the first column of the table is the rightmost one.
        const ordered = direction === 'rtl' ? [...cells].reverse() : cells;
        const widths = direction === 'rtl' ? [...columns].reverse() : columns;
        let cellX = MARGIN_X;
        ordered.forEach((cell, colIndex) => {
          const style = isHead ? TABLE_HEAD : TABLE;
          const cellWidth = widths[colIndex] ?? widths[widths.length - 1];
          for (const [lineIndex, line] of engine
            .wrap(cell.words, style.family, style.size, cellWidth - 8)
            .entries()) {
            const drawn = drawable(line.items, engine, style);
            const left = direction === 'rtl' ? cellX + cellWidth - 4 - drawn.width : cellX + 4;
            for (const run of placeItems(drawn.items, left, direction, drawn.width)) {
              const lineY = rowY - lineIndex * style.leading;
              lines.push({ ...run, style, y: lineY });
              if (run.href) links.push(linkArea(run, style, lineY));
            }
          }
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
      push(block.words, H1);
      y -= 10;
      continue;
    }
    if (block.type === 'h2') {
      y -= 10;
      push(block.words, H2);
      y -= 3;
      continue;
    }
    if (block.type === 'lead') {
      push(block.words, { family: 'regular', size: 10.6, leading: 14.6 }, 0, CONTENT_W);
      y -= 8;
      continue;
    }
    if (block.type === 'li') {
      push([{ text: '•', href: null }, ...block.words], BODY, 12, CONTENT_W - 12);
      y -= 2;
      continue;
    }
    if (block.type === 'note') {
      push(block.words, SMALL, 10, CONTENT_W - 10);
      y -= 4;
      continue;
    }
    if (block.type === 'small') {
      push(block.words, SMALL);
      y -= 5;
      continue;
    }
    push(block.words, BODY);
    y -= 8;
  }

  // The running head and the foot follow the page's direction: the brand
  // sits on the outside edge, the page number on the other.
  const headStyle = { family: 'bold', size: 8.4, leading: 10 };
  const headRightStyle = { family: 'regular', size: 8.4, leading: 10 };
  const footStyle = { family: 'regular', size: 7.6, leading: 9 };

  const running = (text, style, edge) => {
    const drawn = drawable(engine.items(text, style.family, style.size), engine, style);
    const left = edge === 'right' ? MARGIN_X + CONTENT_W - drawn.width : MARGIN_X;
    return placeItems(drawn.items, left, direction, drawn.width).map((run) => ({
      ...run,
      style,
    }));
  };

  // The brand sits on the outside edge of the page and the page number on
  // the other, so the two swap sides when the guide is in Arabic.
  const brandEdge = direction === 'rtl' ? 'right' : 'left';
  const numberEdge = direction === 'rtl' ? 'left' : 'right';

  const head = running(guide.runningHead, headStyle, brandEdge);
  const headRight = running(guide.pageLabel(pageNumber, totalPages), headRightStyle, numberEdge);
  const foot = running(guide.footLeft, footStyle, brandEdge);
  const footRight = running(guide.footRight(pageNumber), footStyle, numberEdge);

  const runningHead = [...head, ...headRight];
  const runningFoot = [...foot, ...footRight];

  for (const line of runningHead) line.y = PAGE_H - 40;
  for (const line of runningFoot) line.y = 38;

  return {
    lines: [...runningHead, ...lines, ...runningFoot],
    rects: [
      ...rects,
      { x: MARGIN_X, y: PAGE_H - 48, w: CONTENT_W, h: 0.8, fill: INK },
      { x: MARGIN_X, y: 50, w: CONTENT_W, h: 0.6, fill: RULE },
    ],
    links: mergeLinks(links),
  };
}

/**
 * The clickable area of a word that belongs to a link.
 *
 * The area covers the word as it is drawn: from just under the baseline to
 * the top of the line, so the whole word is clickable and the area of one
 * word does not reach into the next line.
 */
function linkArea(run, style, baseline) {
  return {
    x: run.x,
    y: baseline - style.size * 0.16,
    width: (run.width * style.size) / 1000,
    height: style.size * 1.1,
    uri: run.href,
  };
}

/**
 * One area per link and line.
 *
 * The words of a link are drawn in pieces — an Arabic phrase and the Latin
 * path inside it are two pieces — and a reader expects to click the phrase,
 * not one word of it. So the areas of the same link on the same line become
 * one area over the whole phrase.
 */
function mergeLinks(links) {
  const merged = [];
  for (const link of links) {
    const last = merged[merged.length - 1];
    if (last && last.uri === link.uri && Math.abs(last.y - link.y) < 0.01) {
      const right = Math.max(last.x + last.width, link.x + link.width);
      const left = Math.min(last.x, link.x);
      last.x = left;
      last.width = right - left;
      continue;
    }
    merged.push({ ...link });
  }
  return merged;
}

/** Column widths and the row height a table needs. */
function measureTable(rows, engine) {
  const columnCount = Math.max(...rows.map((row) => row.length));
  const natural = new Array(columnCount).fill(0);
  for (const row of rows) {
    row.forEach((cell, index) => {
      const width = engine.measure(engine.runs(cell.text, 'regular'), TABLE.size);
      natural[index] = Math.max(natural[index], width);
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
          return (
            engine.wrap(cell.words, TABLE.family, TABLE.size, width - 8).length * TABLE.leading
          );
        }),
      ),
    ),
  );
  return { columns: widths, rowHeight: rowHeight + 5 };
}

// ---------- Writing the PDF ----------

/** Build the whole PDF file as a Buffer. */
function buildPdf(pages) {
  const document = new PdfDocument();
  document.addBaseFont('F1', 'Helvetica');
  document.addBaseFont('F2', 'Helvetica-Bold');

  // The ToUnicode map of the Arabic font: which text each glyph stands for,
  // so the guide can be read (and searched) out of the finished file.
  const toUnicode = { regular: new Map(), bold: new Map() };
  for (const page of pages) {
    for (const line of page.lines) {
      if (line.kind !== 'cid') continue;
      const map = toUnicode[line.font === 'A2' ? 'bold' : 'regular'];
      line.gids.forEach((gid, index) => {
        const text = line.glyphText[index];
        if (text && !map.has(gid)) map.set(gid, text);
      });
    }
  }

  // The Arabic font is only embedded in a guide that uses it, so the
  // English guide stays as small as it can be.
  if (toUnicode.regular.size > 0 || toUnicode.bold.size > 0) {
    const metrics = {
      regular: parseTrueType(readFileSync(join(root, FONT_FILES.regular))),
      bold: parseTrueType(readFileSync(join(root, FONT_FILES.bold))),
    };
    document.addCidFont('A1', {
      fontFile: readFileSync(join(root, FONT_FILES.regular)),
      metrics: metrics.regular,
      toUnicode: toUnicode.regular,
      bold: false,
    });
    document.addCidFont('A2', {
      fontFile: readFileSync(join(root, FONT_FILES.bold)),
      metrics: metrics.bold,
      toUnicode: toUnicode.bold,
      bold: true,
    });
  }

  for (const page of pages) {
    let content = '';
    for (const rect of page.rects) {
      content += `q ${rect.fill} rg ${rect.x.toFixed(2)} ${rect.y.toFixed(2)} ${rect.w.toFixed(2)} ${rect.h.toFixed(2)} re f Q\n`;
    }
    for (const line of page.lines) {
      const operator = line.kind === 'cid' ? cidString(line.gids) : latinString(line.text);
      content += `BT /${line.font} ${line.style.size} Tf ${INK} rg ${line.x.toFixed(2)} ${line.y.toFixed(2)} Td ${operator} Tj ET\n`;
    }
    // The links of the page: the words that carry one become a clickable
    // area that opens the page of the site they name.
    const links = page.links.map((link) => ({
      x: link.x,
      y: link.y,
      width: link.width,
      height: link.height,
      uri: absoluteUri(link.uri),
    }));
    document.addPage({ width: PAGE_W, height: PAGE_H, content, links });
  }

  return document.build();
}

/** A text-showing operator for a base-14 font. */
function latinString(text) {
  const bytes = [];
  for (const byte of winAnsiBytes(text)) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) bytes.push(0x5c);
    bytes.push(byte);
  }
  return `(${Buffer.from(bytes).toString('latin1')})`;
}

/** A text-showing operator for the embedded CID font. */
function cidString(gids) {
  const hex = gids.map((gid) => gid.toString(16).padStart(4, '0')).join('');
  return `<${hex}>`;
}

// ---------- Run ----------

const shapers = {
  regular: createShaper(readFileSync(join(root, FONT_FILES.regular))),
  bold: createShaper(readFileSync(join(root, FONT_FILES.bold))),
};
const engine = new TextEngine(shapers);

const results = [];
for (const guide of GUIDES) {
  const html = readFileSync(join(root, guide.source), 'utf8');
  const document = parseHtml(html);
  const body = document.parts.find((node) => typeof node !== 'string' && node.tag === 'body');
  const guidePages = findAll(
    body ?? document,
    (node) => node.tag === 'div' && node.classes.has('page'),
  );
  const laidOut = guidePages.map((page, index) =>
    layoutPage(blocksOf(page), index + 1, guidePages.length, guide, engine),
  );
  results.push({ guide, pdf: buildPdf(laidOut) });
}

let stale = false;
for (const { guide, pdf } of results) {
  const output = join(root, guide.output);
  if (process.argv.includes('--check')) {
    let current = null;
    try {
      current = readFileSync(output);
    } catch {
      // The guide has not been written yet, so it is out of date.
    }
    if (!current || !current.equals(pdf)) {
      console.error(`${guide.output} is out of date. Run: pnpm guide:pdf`);
      stale = true;
      continue;
    }
    console.log(`${guide.output} is up to date (${pdf.length} bytes).`);
  } else {
    writeFileSync(output, pdf);
    console.log(`Wrote ${guide.output} (${pdf.length} bytes).`);
  }
}
if (stale) process.exit(1);
