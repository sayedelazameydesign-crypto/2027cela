/**
 * Laying text out for the printable guide.
 *
 * A line of text is a list of items, and an item is a piece of text that is
 * drawn in one direction. Latin text is drawn left to right; Arabic text is
 * shaped by HarfBuzz and drawn in visual order, and a line of Arabic is laid
 * out right to left.
 *
 * The two meet whenever an Arabic sentence mentions an English term, and
 * that is where the care goes: a Latin term inside an Arabic sentence stays
 * a left-to-right island — "PDF" is never drawn backwards — and the spaces
 * around it keep their place.
 */
import { splitByScript } from './truetype.mjs';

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
  // The base-14 fonts have no star glyph; the guide's rating row uses one.
  [0x2605, 0x2a],
  [0x2606, 0x2a],
]);

/** The four fonts the guide is set in, and the family each belongs to. */
export const FAMILIES = {
  regular: { latin: 'F1', arabic: 'A1' },
  bold: { latin: 'F2', arabic: 'A2' },
};

/** Encode a string as PDF literal-string bytes in WinAnsi. */
export function winAnsiBytes(text) {
  const bytes = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    let byte;
    if (code < 0x100) byte = code;
    else if (WIN_ANSI.has(code)) byte = WIN_ANSI.get(code);
    else byte = 0x3f; // '?'
    bytes.push(byte);
  }
  return bytes;
}

/** Does this word carry any Arabic? Then it is written right to left. */
export function isRtlWord(word) {
  for (const ch of word) {
    if (ch.codePointAt(0) >= 0x0600 && ch.codePointAt(0) <= 0x06ff) return true;
    if (ch.codePointAt(0) >= 0x0750 && ch.codePointAt(0) <= 0x077f) return true;
    if (ch.codePointAt(0) >= 0x08a0 && ch.codePointAt(0) <= 0x08ff) return true;
  }
  return false;
}

/**
 * The text engine. It holds the Latin width tables and the Arabic shapers,
 * and turns strings into runs and items.
 */
export class TextEngine {
  /**
   * @param shapers  `regular` and `bold` Arabic shapers, from
   *                 scripts/lib/truetype.mjs
   */
  constructor(shapers) {
    this.shapers = shapers;
    this.spaces = {};
    for (const family of Object.keys(shapers)) {
      const glyphs = shapers[family].shape(' ', { direction: 'ltr', script: 'arab' });
      this.spaces[family] = { gid: glyphs[0]?.gid ?? 0, width: glyphs[0]?.advance ?? 250 };
    }
  }

  /** The width of a Latin string, in 1/1000 em. */
  latinWidth(text, family) {
    const table = family === 'bold' ? WIDTHS_BOLD : WIDTHS_REGULAR;
    let total = 0;
    for (const byte of winAnsiBytes(text)) {
      total += byte >= 32 && byte <= 126 ? table[byte - 32] : 556;
    }
    return total;
  }

  /**
   * Turn a string into the runs that draw it. The string is split by script:
   * Latin pieces keep their order and are drawn left to right, Arabic pieces
   * are shaped and drawn in visual order.
   *
   * `href` is the link the text belongs to, if any: it travels with the run
   * so the page can be given a clickable area where the text is drawn.
   */
  runs(text, family, href = null) {
    const runs = [];
    for (const part of splitByScript(text)) {
      if (part.arabic) {
        const glyphs = this.shapers[family].shape(part.text);
        const missing = glyphs.find((glyph) => glyph.gid === 0);
        if (missing) {
          throw new Error(
            `The Arabic font has no glyph for "${missing.text}" in "${text}". ` +
              'Rewrite it with characters the Arabic font has.',
          );
        }
        // A mark that rides on a letter is a glyph of its own, with no
        // width of its own. It carries the mark; the letter carries
        // itself.
        runs.push({
          kind: 'cid',
          font: FAMILIES[family].arabic,
          gids: glyphs.map((glyph) => glyph.gid),
          glyphText: glyphs.map((glyph) => (glyph.advance === 0 ? glyph.marks : glyph.base)),
          text: part.text,
          width: glyphs.reduce((sum, glyph) => sum + glyph.advance, 0),
          href,
        });
      } else {
        runs.push({
          kind: 'latin',
          font: FAMILIES[family].latin,
          text: part.text,
          width: this.latinWidth(part.text, family),
          href,
        });
      }
    }
    return runs;
  }

  /** A space in the base-14 font. */
  latinSpace(family) {
    return {
      kind: 'latin',
      font: FAMILIES[family].latin,
      text: ' ',
      width: this.latinWidth(' ', family),
    };
  }

  /** A space in the Arabic font, for the spaces of a right to left line. */
  arabicSpace(family) {
    const space = this.spaces[family];
    return {
      kind: 'cid',
      font: FAMILIES[family].arabic,
      gids: [space.gid],
      glyphText: [' '],
      text: ' ',
      width: space.width,
    };
  }

  /**
   * Group the runs of a string into items, one per script. A string that is
   * already one script — the running head of a page, say — is a single item.
   *
   * A space that sits between Arabic text and Latin text belongs to the
   * Arabic side. Left where it is, it would be drawn at the wrong end of the
   * Latin text and the two would run into each other.
   */
  items(text, family, size) {
    const items = [];
    for (const run of this.runs(text, family)) {
      const dir = run.kind === 'cid' ? 'rtl' : 'ltr';
      const last = items[items.length - 1];
      if (last && last.dir === dir) {
        last.runs.push(run);
      } else {
        items.push({ dir, runs: [run] });
      }
    }

    for (const [index, item] of items.entries()) {
      if (item.dir !== 'ltr') continue;
      const previous = items[index - 1];
      const next = items[index + 1];
      const first = item.runs[0];
      const last = item.runs[item.runs.length - 1];
      if (previous && previous.dir === 'rtl') {
        const leading = first.text.match(/^\s+/);
        if (leading) {
          first.text = first.text.slice(leading[0].length);
          previous.runs.push(this.arabicSpace(family));
        }
      }
      if (next && next.dir === 'rtl') {
        const trailing = last.text.match(/\s+$/);
        if (trailing) {
          last.text = last.text.slice(0, last.text.length - trailing[0].length);
          next.runs.unshift(this.arabicSpace(family));
        }
      }
    }

    for (const item of items) {
      item.width = item.runs.reduce((sum, run) => sum + this.measure([run], size), 0);
    }
    return items;
  }

  /**
   * Break a paragraph into lines that fit `width`.
   *
   * The paragraph is a list of words. A word is either a plain string or a
   * `{ text, href }` pair: the link a word belongs to travels with it, so
   * the page can be given a clickable area over the words that carry it.
   *
   * Arabic words are shaped one word at a time, which is safe: Arabic
   * letters never join across a space.
   */
  wrap(paragraph, family, size, width) {
    const words = (
      typeof paragraph === 'string'
        ? paragraph.split(/\s+/).filter((word) => word !== '')
        : paragraph
    ).map((word) => (typeof word === 'string' ? { text: word, href: null } : word));
    const infos = words.map((word) => {
      const runs = this.runs(word.text, family, word.href ?? null);
      return {
        rtl: isRtlWord(word.text),
        runs,
        width: this.measure(runs, size),
      };
    });

    const lines = [];
    let items = [];
    let lineWidth = 0;

    for (const [index, info] of infos.entries()) {
      if (index === 0) {
        items.push({ dir: info.rtl ? 'rtl' : 'ltr', runs: info.runs, width: info.width });
        lineWidth += info.width;
        continue;
      }
      const previous = infos[index - 1];
      // Two Latin words side by side are one left to right island, and the
      // space between them belongs inside it. Otherwise the space sits in
      // the right to left flow, between the two words.
      const bothLatin = !previous.rtl && !info.rtl;
      const space = bothLatin ? this.latinSpace(family) : this.arabicSpace(family);
      const spaceWidth = this.measure([space], size);
      if (items.length > 0 && lineWidth + spaceWidth + info.width > width) {
        lines.push({ items, width: lineWidth });
        items = [{ dir: info.rtl ? 'rtl' : 'ltr', runs: info.runs, width: info.width }];
        lineWidth = info.width;
        continue;
      }
      if (bothLatin) {
        const last = items[items.length - 1];
        last.runs = [...last.runs, space, ...info.runs];
        last.width += spaceWidth + info.width;
      } else {
        items.push({ dir: 'space', runs: [space], width: spaceWidth });
        items.push({ dir: info.rtl ? 'rtl' : 'ltr', runs: info.runs, width: info.width });
      }
      lineWidth += spaceWidth + info.width;
    }
    lines.push({ items, width: lineWidth });
    return lines;
  }

  /** The width of a list of runs, in points. */
  measure(runs, size) {
    const total = runs.reduce((sum, run) => sum + run.width, 0);
    return (total * size) / 1000;
  }

  /**
   * Merge neighbouring runs that use the same font, so a line of Latin text
   * is drawn with one text-showing operator instead of one per word.
   *
   * Only left to right items are merged. In a right to left item the runs
   * follow each other in reading order, which is the opposite of the order
   * they are drawn in. Runs that belong to different links stay apart: each
   * one has to keep its own clickable area.
   */
  static merge(runs) {
    const merged = [];
    for (const run of runs) {
      const last = merged[merged.length - 1];
      const sameLink = (last?.href ?? null) === (run.href ?? null);
      if (last && sameLink && last.kind === run.kind && last.font === run.font) {
        if (run.kind === 'latin') {
          last.text += run.text;
        } else {
          last.gids = [...last.gids, ...run.gids];
          last.glyphText = [...last.glyphText, ...run.glyphText];
        }
        last.width += run.width;
      } else {
        merged.push({
          ...run,
          ...(run.gids ? { gids: [...run.gids], glyphText: [...run.glyphText] } : {}),
        });
      }
    }
    return merged;
  }
}
