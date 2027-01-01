/**
 * The types of the guide's PDF reader (scripts/lib/pdf-text.mjs).
 *
 * The reader itself is plain JavaScript so the generator and the launch
 * guard can use it without a build step. These declarations are what the
 * TypeScript tests see.
 */

/** A link annotation of a guide PDF. */
export interface PdfLink {
  /** The page the link sits on, counted from 1. */
  page: number;
  /** The address the link opens. */
  uri: string;
  /** The clickable area, in PDF user space: left, bottom, right, top. */
  rect: [number, number, number, number];
}

/** The text a PDF file draws, in the order it draws it. */
export function extractPdfText(buffer: Buffer): string;

/** The link annotations of a PDF file, with the page each one sits on. */
export function extractPdfLinks(buffer: Buffer): PdfLink[];
