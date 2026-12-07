/**
 * Page numbers that Chromium can't work out in one pass (D-41): the page each
 * contents entry points to, and the page total when the numbering starts after
 * the title page or the contents. The export prints once, reads where the
 * headings landed, and prints again with the numbers filled in. Pure, no Obsidian.
 */
import type { ExportOptions } from './exportOptions';

/** The id of an empty block just before the first note, so the first pass can find where the notes start. */
export const BODY_ANCHOR = 'lumin-body';

/** Where things landed in a printed PDF, as page numbers counted from 1 on the paper. */
export interface PrintedPages {
	/** Pages in the PDF. */
	pages: number;
	/** Page of each heading the contents links to, by id. */
	headings: Record<string, number>;
	/** Page the notes start on (the page after the title page and contents). */
	bodyStart?: number;
}

/** The numbers printed on the second pass. */
export interface Numbering {
	/** The total for `{{total}}`: the pages that are counted. */
	total: number;
	/** The page number shown in the contents for each heading id. */
	headings: Record<string, number>;
}

/** What the document has before the notes. */
export interface FrontMatter {
	cover: boolean;
	contents: boolean;
}

/** True when some header, footer or page number text uses `{{total}}`. */
export function usesTotal(o: ExportOptions): boolean {
	const texts = [o.headerText, o.footerText, o.pageNumbers ? o.pageNumberFormat : ''];
	return texts.some((t) => t.includes('{{total}}'));
}

/** True when pages before the notes aren't counted: the title page, and the contents too when asked. */
export function skipsPages(o: ExportOptions, front: FrontMatter): boolean {
	if (o.pageNumbersFrom === 'first-page') return false;
	return front.cover || (o.pageNumbersFrom === 'after-contents' && front.contents);
}

/** True when the PDF must be printed twice: for the contents' page numbers, or for a total that leaves pages out. */
export function needsSecondPass(o: ExportOptions, front: FrontMatter): boolean {
	return (front.contents && o.tocPageNumbers) || (usesTotal(o) && skipsPages(o, front));
}

/** How many pages come before page 1. */
export function uncountedPages(o: ExportOptions, front: FrontMatter, printed: PrintedPages): number {
	if (o.pageNumbersFrom === 'first-page') return 0;
	const cover = front.cover ? 1 : 0;
	if (o.pageNumbersFrom === 'after-title-page' || !front.contents) return cover;
	return Math.max(cover, (printed.bodyStart ?? cover + 1) - 1);
}

/** The numbers for the second pass, from where things landed in the first. */
export function numberingFrom(o: ExportOptions, front: FrontMatter, printed: PrintedPages): Numbering {
	const skip = uncountedPages(o, front, printed);
	const headings: Record<string, number> = {};
	for (const [id, page] of Object.entries(printed.headings)) {
		if (page - skip >= 1) headings[id] = page - skip;
	}
	return { total: Math.max(1, printed.pages - skip), headings };
}

/** True when the second pass put every heading on the page the first pass found. */
export function sameHeadingPages(a: PrintedPages, b: PrintedPages): boolean {
	const ids = new Set([...Object.keys(a.headings), ...Object.keys(b.headings)]);
	return a.pages === b.pages && a.bodyStart === b.bodyStart && [...ids].every((id) => a.headings[id] === b.headings[id]);
}
