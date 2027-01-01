/**
 * Reading the text back out of a generated guide PDF.
 *
 * The English guide draws its text with base-14 fonts, so the words are
 * stored as plain strings in the file. The Arabic guide draws with an
 * embedded CID font, so its words are stored as glyph ids and the mapping
 * back to text lives in the font's ToUnicode map. This module handles both,
 * so a test can ask the PDF what it says.
 */
import { winAnsiBytes } from './guide-text.mjs';

/** The WinAnsi code points that are not the same as Latin-1. */
const WIN_ANSI_HIGH = new Map([
  [0x80, 0x20ac],
  [0x82, 0x201a],
  [0x83, 0x0192],
  [0x84, 0x201e],
  [0x85, 0x2026],
  [0x86, 0x2020],
  [0x87, 0x2021],
  [0x88, 0x02c6],
  [0x89, 0x2030],
  [0x8a, 0x0160],
  [0x8b, 0x2039],
  [0x8c, 0x0152],
  [0x8e, 0x017d],
  [0x91, 0x2018],
  [0x92, 0x2019],
  [0x93, 0x201c],
  [0x94, 0x201d],
  [0x95, 0x2022],
  [0x96, 0x2013],
  [0x97, 0x2014],
  [0x98, 0x02dc],
  [0x99, 0x2122],
  [0x9a, 0x0161],
  [0x9b, 0x203a],
  [0x9c, 0x0153],
  [0x9e, 0x017e],
]);

/** Decode the bytes of a base-14 text string into text. */
function decodeWinAnsi(bytes) {
  let out = '';
  for (const byte of bytes) {
    if (byte < 0x80 || byte > 0x9f) {
      out += String.fromCharCode(byte);
      continue;
    }
    out += String.fromCodePoint(WIN_ANSI_HIGH.get(byte) ?? byte);
  }
  return out;
}

/** Decode the bytes of a PDF literal string, undoing its escapes. */
function decodeLiteral(literal) {
  const bytes = [];
  for (let i = 0; i < literal.length; i += 1) {
    if (literal[i] !== '\\') {
      bytes.push(literal.charCodeAt(i));
      continue;
    }
    i += 1;
    const escaped = literal[i];
    if (escaped === 'n') bytes.push(0x0a);
    else if (escaped === 'r') bytes.push(0x0d);
    else if (escaped === 't') bytes.push(0x09);
    else if (escaped >= '0' && escaped <= '7') {
      const octal = literal.slice(i, i + 3);
      bytes.push(parseInt(octal, 8));
      i += 2;
    } else bytes.push(escaped.charCodeAt(0));
  }
  return decodeWinAnsi(bytes);
}

/** Parse the `beginbfchar` blocks of a ToUnicode CMap. */
function parseCMap(body) {
  const map = new Map();
  for (const block of body.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const entry of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const gid = parseInt(entry[1], 16);
      const text = [...entry[2].matchAll(/.{1,4}/g)]
        .map((hex) => String.fromCodePoint(parseInt(hex[0], 16)))
        .join('');
      map.set(gid, text);
    }
  }
  return map;
}

/** The text a PDF file draws, in the order it draws it. */
export function extractPdfText(buffer) {
  const raw = buffer.toString('latin1');

  const objects = parseObjects(raw);

  // Which ToUnicode map belongs to which font object.
  const fontMaps = new Map();
  for (const [number, body] of objects) {
    if (!/\/Subtype\s*\/Type0/.test(body)) continue;
    const reference = body.match(/\/ToUnicode\s+(\d+) 0 R/);
    if (!reference) continue;
    fontMaps.set(number, parseCMap(objects.get(Number(reference[1])) ?? ''));
  }

  // Which font object each resource name (/F1, /A1, …) stands for.
  const resourceFonts = new Map();
  for (const [, body] of objects) {
    if (!/\/Type\s*\/Page\b/.test(body)) continue;
    const fonts = body.match(/\/Font\s*<<([^>]*)>>/);
    if (!fonts) continue;
    for (const entry of fonts[1].matchAll(/\/([A-Za-z0-9]+)\s+(\d+) 0 R/g)) {
      resourceFonts.set(entry[1], Number(entry[2]));
    }
  }

  const pieces = [];
  for (const [, body] of objects) {
    if (!/\/Type\s*\/Page\b/.test(body)) continue;
    const content = body.match(/\/Contents\s+(\d+) 0 R/);
    if (!content) continue;
    const stream = objects.get(Number(content[1])) ?? '';
    pieces.push(...readContent(stream, resourceFonts, fontMaps));
  }
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * The link annotations of a PDF file: the clickable areas, with the address
 * each one opens and the page it sits on.
 *
 * This reads the annotations themselves, not the text of the page: a guide
 * whose links only look like links in its body text has no links at all.
 */
export function extractPdfLinks(buffer) {
  const objects = parseObjects(buffer.toString('latin1'));

  // The pages, in the order the page tree lists them.
  const pageIds = [];
  for (const [, body] of objects) {
    if (!/\/Type\s*\/Pages\b/.test(body)) continue;
    for (const kid of body.matchAll(/(\d+) 0 R/g)) pageIds.push(Number(kid[1]));
  }

  const links = [];
  pageIds.forEach((pageId, index) => {
    const page = objects.get(pageId) ?? '';
    const annots = page.match(/\/Annots\s*\[([^\]]*)\]/);
    if (!annots) return;
    for (const entry of annots[1].matchAll(/(\d+) 0 R/g)) {
      const annot = objects.get(Number(entry[1])) ?? '';
      if (!/\/Subtype\s*\/Link\b/.test(annot)) continue;
      const rect = annot.match(
        /\/Rect\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/,
      );
      const uri = annot.match(/\/URI\s*\(((?:\\.|[^\\)])*)\)/);
      if (!rect || !uri) continue;
      links.push({
        page: index + 1,
        uri: decodeLiteral(uri[1] ?? ''),
        rect: [Number(rect[1]), Number(rect[2]), Number(rect[3]), Number(rect[4])],
      });
    }
  });
  return links;
}

/** Every indirect object of a PDF file, by object number. */
function parseObjects(raw) {
  const objects = new Map();
  for (const match of raw.matchAll(/(\d+) 0 obj\b([\s\S]*?)endobj/g)) {
    objects.set(Number(match[1]), match[2]);
  }
  return objects;
}

/** Read one page's content stream. */
function readContent(stream, resourceFonts, fontMaps) {
  const text = [];
  let font = null;
  // The content streams are stored uncompressed, so the operators can be
  // read straight out of the file.
  const body = stream.slice(stream.indexOf('stream') + 'stream'.length);
  for (const match of body.matchAll(
    /\/([A-Za-z0-9]+)\s+[\d.]+\s+Tf|\(((?:\\.|[^\\)])*)\)\s*Tj|<([0-9a-fA-F]+)>\s*Tj/g,
  )) {
    if (match[1]) {
      font = match[1];
      continue;
    }
    if (match[3] !== undefined) {
      const map = fontMaps.get(resourceFonts.get(font)) ?? new Map();
      // The shaper hands back the Arabic glyphs in the order they are
      // drawn, which is the other way round from the order they are read.
      const gids = [];
      const hex = match[3];
      for (let i = 0; i + 4 <= hex.length; i += 4) gids.push(parseInt(hex.slice(i, i + 4), 16));
      let out = '';
      for (const gid of gids.reverse()) out += map.get(gid) ?? '';
      text.push(out);
      continue;
    }
    const literal = match[2] ?? '';
    const bytes = [];
    for (let i = 0; i < literal.length; i += 1) {
      if (literal[i] !== '\\') {
        bytes.push(literal.charCodeAt(i));
        continue;
      }
      i += 1;
      const escaped = literal[i];
      if (escaped === 'n') bytes.push(0x0a);
      else if (escaped === 'r') bytes.push(0x0d);
      else if (escaped === 't') bytes.push(0x09);
      else if (escaped >= '0' && escaped <= '7') {
        const octal = literal.slice(i, i + 3);
        bytes.push(parseInt(octal, 8));
        i += 2;
      } else bytes.push(escaped.charCodeAt(0));
    }
    text.push(decodeWinAnsi(bytes));
  }
  return text;
}

export { winAnsiBytes };
