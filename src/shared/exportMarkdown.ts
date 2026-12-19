import type { ExportOptions } from './exportOptions';
import { markCaptions } from './longDocuments';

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
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const H1 = /^ {0,3}#[ \t]+\S/;

export function splitFrontmatter(md: string): { frontmatter: string | null; body: string } {
	const m = FRONTMATTER.exec(md);
	if (!m) return { frontmatter: null, body: md };
	return { frontmatter: m[1] ?? '', body: md.slice(m[0].length) };
}

/** Applies page breaks outside fenced code blocks. */
export function applyPageBreaks(body: string, breakBeforeH1: boolean): string {
	const out: string[] = [];
	let fence: string | null = null;
	let seenH1 = false;
	let seenContent = false;
	for (const line of body.split(/\r?\n/)) {
		const f = FENCE.exec(line);
		if (fence) {
			out.push(line);
			if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
			continue;
		}
		if (f) {
			fence = f[1]!;
			seenContent = true;
			out.push(line);
			continue;
		}
		if (line.trim() === '///') {
			out.push('', PAGE_BREAK_HTML, '');
			continue;
		}
		const orient = ORIENT_LINE.exec(line.trim());
		if (orient) {
			out.push('', orientationMarker(orient[1]!.toLowerCase() as Orientation), '');
			continue;
		}
		if (H1.test(line)) {
			if (breakBeforeH1 && seenH1 && seenContent) out.push('', PAGE_BREAK_HTML, '');
			seenH1 = true;
		}
		if (line.trim() !== '') seenContent = true;
		out.push(line);
	}
	return out.join('\n');
}

/**
 * Moves every heading down one level (`#` becomes `##`), outside fenced code.
 * Level 6 stays level 6. Used when several notes go into one PDF under their
 * names, so a note's own headings sit under its name in the bookmarks.
 */
export function shiftHeadings(body: string): string {
	let fence: string | null = null;
	return body
		.split(/\r?\n/)
		.map((line) => {
			const f = FENCE.exec(line);
			if (fence) {
				if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
				return line;
			}
			if (f) {
				fence = f[1]!;
				return line;
			}
			return line.replace(/^( {0,3})(#{1,5})(?=[ \t]|$)/, '$1$2#');
		})
		.join('\n');
}

export function prepareMarkdown(md: string, fileStem: string, o: ExportOptions, extra: { shiftHeadings?: boolean } = {}): string {
	const split = splitFrontmatter(md);
	const frontmatter = split.frontmatter;
	const shifted = extra.shiftHeadings ? shiftHeadings(split.body) : split.body;
	const body = o.captions ? markCaptions(shifted) : shifted;
	const parts: string[] = [];
	if (o.titleFromFileName) parts.push(`# ${fileStem.replace(/^#+\s*/, '')}`, '');
	if (frontmatter !== null && !o.hideFrontmatter && frontmatter.trim() !== '') {
		const fence = frontmatter.includes('```') ? '~~~~' : '```';
		parts.push(`${fence}yaml`, frontmatter, fence, '');
	}
	parts.push(applyPageBreaks(body, o.breakBeforeH1));
	return parts.join('\n');
}
