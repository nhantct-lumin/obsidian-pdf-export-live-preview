import type { ExportOptions } from './exportOptions';
import { markCaptions } from './longDocuments';
import { mapOutsideFences } from './markdownLines';
import { propertiesTableHtml, propertyNameList, propertyRows } from './noteProperties';

/**
 * Prepares a note's Markdown for PDF export. Pure string work, no Obsidian.
 *
 * - `///` alone on a line (outside code blocks) becomes a page break;
 *   `/// landscape` and `/// portrait` start pages in that orientation.
 * - Optional page break before every level-1 heading except the first.
 * - Frontmatter is removed, or kept as a YAML code block.
 * - Optional title from the file name.
 * - Optional captions: `Figure:` and `Table:` lines, and `@fig:name` references.
 */

export const PAGE_BREAK_CLASS = 'lumin-page-break';

export type Orientation = 'landscape' | 'portrait';
export const ORIENT_CLASS = 'lumin-orient';

/** What `/// landscape` or `/// portrait` leaves in the Markdown. The renderer turns it into a run of pages. */
export function orientationMarker(o: Orientation): string {
	return `<div class="${ORIENT_CLASS} ${ORIENT_CLASS}-${o}"></div>`;
}

const ORIENT_LINE = /^\/\/\/[ \t]*(landscape|portrait)$/i;
export const PAGE_BREAK_HTML = `<div class="${PAGE_BREAK_CLASS}"></div>`;

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const H1 = /^ {0,3}#[ \t]+\S/;

export function splitFrontmatter(md: string): { frontmatter: string | null; body: string } {
	const m = FRONTMATTER.exec(md);
	if (!m) return { frontmatter: null, body: md };
	return { frontmatter: m[1] ?? '', body: md.slice(m[0].length) };
}

/** Applies page breaks outside fenced code blocks. */
export function applyPageBreaks(body: string, breakBeforeH1: boolean): string {
	let seenH1 = false;
	let seenContent = false;
	return mapOutsideFences(
		body,
		(line) => {
			if (line.trim() === '///') return ['', PAGE_BREAK_HTML, ''];
			const orient = ORIENT_LINE.exec(line.trim());
			if (orient) return ['', orientationMarker(orient[1]!.toLowerCase() as Orientation), ''];
			const out: string[] = [];
			if (H1.test(line)) {
				if (breakBeforeH1 && seenH1 && seenContent) out.push('', PAGE_BREAK_HTML, '');
				seenH1 = true;
			}
			if (line.trim() !== '') seenContent = true;
			out.push(line);
			return out;
		},
		() => {
			seenContent = true;
		},
	);
}

/**
 * Moves every heading down one level (`#` becomes `##`), outside fenced code.
 * Level 6 stays level 6. Used when several notes go into one PDF under their
 * names, so a note's own headings sit under its name in the bookmarks.
 */
export function shiftHeadings(body: string): string {
	return mapOutsideFences(body, (line) => line.replace(/^( {0,3})(#{1,5})(?=[ \t]|$)/, '$1$2#'));
}

/**
 * The Markdown to render for one note. `extra.properties` is the note's parsed
 * frontmatter (from Obsidian's cache), needed for the properties table; without
 * it the table is left out, as for a selection, a canvas or a base.
 */
export function prepareMarkdown(md: string, fileStem: string, o: ExportOptions, extra: { shiftHeadings?: boolean; properties?: Record<string, unknown> | null } = {}): string {
	const split = splitFrontmatter(md);
	const frontmatter = split.frontmatter;
	const shifted = extra.shiftHeadings ? shiftHeadings(split.body) : split.body;
	const body = o.captions ? markCaptions(shifted) : shifted;
	const parts: string[] = [];
	if (o.titleFromFileName) parts.push(`# ${fileStem.replace(/^#+\s*/, '')}`, '');
	if (frontmatter !== null && !o.hideFrontmatter && o.propertiesStyle === 'table') {
		const table = propertiesTableHtml(propertyRows(extra.properties, propertyNameList(o.propertyNames)));
		if (table !== '') parts.push(table, '');
	} else if (frontmatter !== null && !o.hideFrontmatter && frontmatter.trim() !== '') {
		const fence = frontmatter.includes('```') ? '~~~~' : '```';
		parts.push(`${fence}yaml`, frontmatter, fence, '');
	}
	parts.push(applyPageBreaks(body, o.breakBeforeH1));
	return parts.join('\n');
}
