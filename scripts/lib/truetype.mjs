/**
 * TrueType metrics and Arabic shaping for the guide PDF.
 *
 * The guide is set in two fonts: Helvetica for the Latin text (a base-14 PDF
 * font, so it costs nothing to embed) and IBM Plex Sans Arabic for the Arabic
 * text, which is embedded in the PDF as a CID font.
 *
 * Arabic needs shaping: a letter takes a different form depending on the
 * letters around it, and some pairs become a single ligature. That work is
 * done by HarfBuzz — the same engine browsers use — through the `harfbuzzjs`
 * WebAssembly build, so the guide is shaped the way the web page is.
 */
import * as hb from 'harfbuzzjs';

/** The TrueType tables the PDF writer needs from a font file. */
export function parseTrueType(buffer) {
  const numTables = buffer.readUInt16BE(4);
  const tables = {};
  for (let i = 0; i < numTables; i += 1) {
    const offset = 12 + i * 16;
    const tag = buffer.subarray(offset, offset + 4).toString('latin1');
    tables[tag] = {
      offset: buffer.readUInt32BE(offset + 8),
      length: buffer.readUInt32BE(offset + 12),
    };
  }

  const head = tables.head.offset;
  const unitsPerEm = buffer.readUInt16BE(head + 18);
  const bbox = [
    buffer.readInt16BE(head + 36),
    buffer.readInt16BE(head + 38),
    buffer.readInt16BE(head + 40),
    buffer.readInt16BE(head + 42),
  ];

  const hhea = tables.hhea.offset;
  const ascender = buffer.readInt16BE(hhea + 4);
  const descender = buffer.readInt16BE(hhea + 6);
  const numberOfHMetrics = buffer.readUInt16BE(hhea + 34);
  const numGlyphs = buffer.readUInt16BE(tables.maxp.offset + 4);

  const hmtx = tables.hmtx.offset;
  const advances = new Array(numGlyphs);
  let lastAdvance = 0;
  for (let i = 0; i < numGlyphs; i += 1) {
    if (i < numberOfHMetrics) lastAdvance = buffer.readUInt16BE(hmtx + i * 4);
    advances[i] = lastAdvance;
  }

  const scale = 1000 / unitsPerEm;
  return {
    buffer,
    unitsPerEm,
    bbox,
    ascender: Math.round(ascender * scale),
    descender: Math.round(descender * scale),
    numGlyphs,
    /** The advance width of a glyph, in 1/1000 em (the PDF's unit). */
    widthOf(glyphId) {
      return Math.round((advances[glyphId] ?? 0) * scale);
    },
  };
}

/**
 * A HarfBuzz shaper bound to one font file. One shaper per font; each
 * shaped run gets its own buffer.
 */
export function createShaper(fontBuffer) {
  const bytes = fontBuffer.buffer.slice(
    fontBuffer.byteOffset,
    fontBuffer.byteOffset + fontBuffer.byteLength,
  );
  const face = new hb.Face(new hb.Blob(bytes));
  const font = new hb.Font(face);

  /**
   * Shape one run of text.
   *
   * Returns the glyphs in the order they must be drawn, with the advance of
   * each glyph in 1/1000 em, and the source text each glyph stands for (for
   * the PDF's ToUnicode map, so the text can be read back out of the file).
   */
  function shape(text, { direction = 'rtl', script = 'arab', language = 'ar' } = {}) {
    if (text === '') return [];
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.setDirection(direction === 'rtl' ? hb.Direction.RTL : hb.Direction.LTR);
    buffer.setScript(script);
    buffer.setLanguage(language);
    hb.shape(font, buffer);

    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    const scale = 1000 / face.upem;

    // HarfBuzz reports, for every glyph, the index of the source character
    // it starts at. The characters a glyph covers run up to the next cluster
    // that starts later — which is how ligatures are recovered. In right to
    // left text the clusters run backwards along the glyphs, so the ranges
    // are worked out from the sorted set of clusters, not from the order the
    // glyphs came back in.
    const clusterEnds = new Map();
    const clusters = [...new Set(infos.map((info) => info.cluster))].sort((a, b) => a - b);
    clusters.forEach((cluster, index) => {
      clusterEnds.set(cluster, index + 1 < clusters.length ? clusters[index + 1] : text.length);
    });
    const glyphs = infos.map((info, index) => {
      const covered = text.slice(info.cluster, clusterEnds.get(info.cluster));
      // A letter and the marks that ride on it share one cluster. A pair of
      // letters that became one glyph share one too, and the difference
      // matters: the first is a letter with marks, the second is a ligature.
      const rest = [...covered].slice(1).join('');
      const marked = rest !== '' && [...rest].every((ch) => COMBINING_MARKS.test(ch));
      return {
        gid: info.codepoint,
        cluster: info.cluster,
        text: covered,
        base: marked ? [...covered][0] : covered,
        marks: marked ? rest : '',
        advance: Math.round((positions[index]?.xAdvance ?? 0) * scale),
        xOffset: Math.round((positions[index]?.xOffset ?? 0) * scale),
        yOffset: Math.round((positions[index]?.yOffset ?? 0) * scale),
      };
    });
    return glyphs;
  }

  return { shape, upem: face.upem };
}

/**
 * The Arabic marks that ride on a letter: the shadda, the vowel signs, the
 * tanween.
 */
const COMBINING_MARKS =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED]/;

/**
 * The Arabic ranges that need shaping. Everything else in the guide is
 * Latin and set in Helvetica.
 */
export function isArabicCodePoint(codePoint) {
  return (
    (codePoint >= 0x0600 && codePoint <= 0x06ff) || // Arabic
    (codePoint >= 0x0750 && codePoint <= 0x077f) || // Arabic Supplement
    (codePoint >= 0x08a0 && codePoint <= 0x08ff) || // Arabic Extended-A
    (codePoint >= 0xfb50 && codePoint <= 0xfdff) || // Arabic Presentation Forms-A
    (codePoint >= 0xfe70 && codePoint <= 0xfeff) // Arabic Presentation Forms-B
  );
}

/**
 * Split a string into runs of Arabic and non-Arabic text. The split keeps
 * every character, so the runs can be laid out one after another.
 */
export function splitByScript(text) {
  const runs = [];
  let current = null;
  for (const ch of text) {
    const arabic = isArabicCodePoint(ch.codePointAt(0) ?? 0);
    if (!current || current.arabic !== arabic) {
      current = { arabic, text: '' };
      runs.push(current);
    }
    current.text += ch;
  }
  return runs.filter((run) => run.text !== '');
}
