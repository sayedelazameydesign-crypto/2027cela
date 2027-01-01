/**
 * A minimal PDF writer for the printable guide.
 *
 * The guide is written by hand rather than with a PDF library so the output
 * is byte-for-byte deterministic: regenerating it on any machine produces the
 * same file, and the committed PDF can be checked against the source.
 *
 * Two kinds of font are supported:
 *
 * - Base-14 fonts (Helvetica, Helvetica-Bold). Nothing is embedded; the
 *   reader supplies the glyphs. Used for Latin text.
 * - One embedded CID font (IBM Plex Sans Arabic), used for Arabic text. Its
 *   glyphs are addressed by glyph id with the Identity-H encoding, and a
 *   ToUnicode map records what each glyph stands for so the text can be read
 *   back out of the file.
 *
 * A page may also carry link annotations: the clickable areas of the guide
 * that open another page of the site.
 */
import { deflateSync } from 'node:zlib';

export class PdfDocument {
  constructor() {
    // Object 1 is the catalog and object 2 is the page tree. They are
    // reserved up front so the fonts and pages can point at them.
    this.objects = ['', ''];
    this.pages = [];
    this.fonts = new Map();
  }

  /**
   * Register a base-14 font (Helvetica and friends).
   * Returns the font resource name, e.g. 'F1'.
   */
  addBaseFont(resourceName, baseFont) {
    const id = this._push(
      `<< /Type /Font /Subtype /Type1 /BaseFont /${baseFont} /Encoding /WinAnsiEncoding >>`,
    );
    this.fonts.set(resourceName, { kind: 'base14', id });
    return resourceName;
  }

  /**
   * Register an embedded TrueType font as a CID font.
   *
   * `fontFile` is the raw TTF, `metrics` the parsed font (from
   * scripts/lib/truetype.mjs), and `toUnicode` a map of glyph id to the text
   * that glyph stands for.
   */
  addCidFont(resourceName, { fontFile, metrics, toUnicode, bold }) {
    const compressed = deflateSync(fontFile, { level: 9 });
    const fileId = this._push(
      `<< /Length ${compressed.length} /Length1 ${fontFile.length} /Filter /FlateDecode >>\n` +
        `stream\n${compressed.toString('latin1')}\nendstream`,
    );
    const name = `IBMPlexSansArabic${bold ? '-Bold' : ''}`;
    const descriptorId = this._push(
      `<< /Type /FontDescriptor /FontName /${name} /Flags 4 ` +
        `/FontBBox [${metrics.bbox.join(' ')}] /ItalicAngle 0 ` +
        `/Ascent ${metrics.ascender} /Descent ${metrics.descender} ` +
        `/CapHeight ${metrics.ascender} /StemV ${bold ? 120 : 80} /FontFile2 ${fileId} 0 R >>`,
    );
    const widths = [...toUnicode.keys()].sort((a, b) => a - b);
    const descendantId = this._push(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} ` +
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ' +
        `/FontDescriptor ${descriptorId} 0 R /DW 1000 /W [${widthArray(widths, metrics)}] ` +
        '/CIDToGIDMap /Identity >>',
    );
    const toUnicodeId = this._push(asStream(toUnicodeCMap(toUnicode)));
    const id = this._push(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H ` +
        `/DescendantFonts [${descendantId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`,
    );
    this.fonts.set(resourceName, { kind: 'cid', id });
    return resourceName;
  }

  /**
   * Add a page. `content` is the already-built content stream.
   *
   * `links` are the clickable areas of the page: `{ x, y, width, height, uri }`,
   * with the rectangle in the same user space as the page (the origin at the
   * bottom left, `y` the bottom edge of the area). Each one becomes a link
   * annotation that opens the address.
   */
  addPage({ width, height, content, links = [] }) {
    this.pages.push({ width, height, content, links });
  }

  _push(body) {
    this.objects.push(body);
    return this.objects.length; // 1-based object number
  }

  /** Assemble the file. */
  build() {
    const catalogId = 1;
    const pagesId = 2;
    const fontResources = `<< ${[...this.fonts.entries()]
      .map(([name, font]) => `/${name} ${font.id} 0 R`)
      .join(' ')} >>`;

    const pageIds = [];
    for (const page of this.pages) {
      const contentId = this._push(
        `<< /Length ${Buffer.byteLength(page.content, 'latin1')} >>\nstream\n${page.content}endstream`,
      );
      // The clickable areas of the page. Each one is an annotation with a
      // URI action, and the page points at them.
      const annotations = page.links.map((link) => {
        const x0 = link.x;
        const y0 = link.y;
        const x1 = link.x + link.width;
        const y1 = link.y + link.height;
        return this._push(
          `<< /Type /Annot /Subtype /Link ` +
            `/Rect [${x0.toFixed(2)} ${y0.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}] ` +
            '/Border [0 0 0] /H /I ' +
            `/A << /Type /Action /S /URI /URI ${literalString(link.uri)} >> >>`,
        );
      });
      const annots = annotations.length
        ? ` /Annots [${annotations.map((id) => `${id} 0 R`).join(' ')}]`
        : '';
      pageIds.push(
        this._push(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
            `/Resources << /Font ${fontResources} >> /Contents ${contentId} 0 R${annots} >>`,
        ),
      );
    }

    this.objects[0] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    this.objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [];
    for (let i = 0; i < this.objects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += `${i + 1} 0 obj\n${this.objects[i]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
      pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    pdf +=
      `trailer\n<< /Size ${this.objects.length + 1} /Root ${catalogId} 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
  }
}

/** The /W array: the width of every glyph the document uses. */
function widthArray(glyphIds, metrics) {
  const parts = [];
  let run = [];
  let previous = null;
  const flush = () => {
    if (run.length === 0) return;
    parts.push(`${run[0]} [${run.map((gid) => metrics.widthOf(gid)).join(' ')}]`);
    run = [];
  };
  for (const gid of glyphIds) {
    if (previous !== null && gid !== previous + 1) flush();
    run.push(gid);
    previous = gid;
  }
  flush();
  return parts.join(' ');
}

/** Wrap a blob of bytes as a PDF stream object. */
function asStream(body) {
  return `<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`;
}

/** A PDF literal string, with the characters that would end it escaped. */
function literalString(text) {
  let out = '(';
  for (const byte of Buffer.from(String(text), 'latin1')) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += '\\';
    out += String.fromCharCode(byte);
  }
  return `${out})`;
}

/** A ToUnicode map, so the text can be read back out of the PDF. */
function toUnicodeCMap(toUnicode) {
  const entries = [...toUnicode.entries()].sort((a, b) => a[0] - b[0]);
  const chunks = [];
  for (let i = 0; i < entries.length; i += 100) {
    const slice = entries.slice(i, i + 100);
    const body = slice
      .map(
        ([gid, text]) =>
          `<${gid.toString(16).padStart(4, '0')}> <${[...text]
            .map((ch) => ch.codePointAt(0).toString(16).padStart(4, '0'))
            .join('')}>`,
      )
      .join('\n');
    chunks.push(`${slice.length} beginbfchar\n${body}\nendbfchar`);
  }
  return (
    '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
    '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' +
    `${chunks.join('\n')}\n` +
    'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'
  );
}
