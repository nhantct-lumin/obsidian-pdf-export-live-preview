/**
 * The parts of a longer export that are built around the note itself: the
 * title page, the table of contents, single pages in another orientation, and
 * several notes joined into one PDF. Pure HTML building, no Obsidian imports.
 */
import { TEXT } from './text';
import { type Orientation, PAGE_BREAK_HTML } from './exportMarkdown';
import type { ExportOptions } from './exportOptions';
import { escapeHtml } from './html';
import { BODY_ANCHOR, type Numbering } from './pageNumbering';
import { type FieldMark, withFieldLinks } from './formFields';
import { type CaptionProblems, anchorHtml, headingNumbers, linkNotes, numberCaptions, placeCaptions, withHeadingNumbers } from './longDocuments';

// ---------------------------------------------------------------- headings and contents

export interface TocHeading {
	level: number;
	text: string;
	id: string;
}

export const TOC_CLASS = 'lumin-toc';
export const TOC_TITLE = TEXT.pdf.contents;

/**
 * A unique id for a heading, used by the contents page links: `h-` plus the
 * heading text in lower case, letters and digits only. `used` collects the ids
 * handed out so far; a repeated heading gets `-2`, `-3`... `prefix` keeps the
 * ids of different notes in one combined PDF apart.
 */
export function headingId(text: string, used: Set<string>, prefix = ''): string {
	const slug =
		text
			.toLowerCase()
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.replace(/[^\p{L}\p{N}]+/gu, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 60) || 'section';
	const base = `h-${prefix}${slug}`;
	let id = base;
	for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
	used.add(id);
	return id;
}

/**
 * The contents page: a nested list of links to the headings down to `depth`.
 * A level that skips one (H1 then H3) nests one step, not two. Empty when no
 * heading is shallow enough.
 *
 * With `pages`, each entry ends with its page number. Chromium can't print
 * the page a link points to, so the first print passes `{}`: the
 * numbers' places are kept, empty, and the second print fills them in.
 */
export function tocHtml(headings: readonly TocHeading[], depth: number, pages?: Record<string, number>): string {
	const hs = headings.filter((h) => h.level <= depth && h.text.trim() !== '');
	if (hs.length === 0) return '';
	let out = `<nav class="${TOC_CLASS}"><div class="${TOC_CLASS}-title" role="heading" aria-level="1">${TOC_TITLE}</div>`;
	const open: number[] = [];
	for (const h of hs) {
		if (open.length === 0 || h.level > open[open.length - 1]!) {
			out += '<ol>';
			open.push(h.level);
		} else {
			out += '</li>';
			while (open.length > 1 && h.level <= open[open.length - 2]!) {
				out += '</ol></li>';
				open.pop();
			}
		}
		const text = escapeHtml(h.text.trim());
		const entry = pages ? `<span class="${TOC_CLASS}-text">${text}</span><span class="${TOC_CLASS}-leader"></span><span class="${TOC_CLASS}-page">${pages[h.id] ?? ''}</span>` : text;
		out += `<li dir="auto"><a href="#${escapeHtml(h.id)}">${entry}</a>`;
	}
	out += '</li>';
	while (open.length > 0) {
		out += '</ol>';
		open.pop();
		if (open.length > 0) out += '</li>';
	}
	return `${out}</nav>`;
}

// ---------------------------------------------------------------- title page

export interface TitlePageInfo {
	title: string;
	subtitle?: string;
	author?: string;
	date?: string;
}

export const COVER_CLASS = 'lumin-cover';
/** The properties the title page reads. */
export const TITLE_PAGE_PROPS = { title: 'title', subtitle: 'subtitle', author: 'author', date: 'date' } as const;

function propText(v: unknown): string {
	if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
	if (typeof v === 'number') return String(v);
	if (Array.isArray(v)) {
		return (v as unknown[])
			.map(propText)
			.filter((s) => s !== '')
			.join(', ');
	}
	return '';
}

/**
 * Title page text from a note's properties: `title` (or the file name),
 * `subtitle`, `author` (or `authors`; a list is joined with commas) and `date`.
 */
export function titlePageInfo(frontmatter: Record<string, unknown> | null | undefined, fallbackTitle: string): TitlePageInfo {
	const fm = frontmatter ?? {};
	const info: TitlePageInfo = { title: propText(fm[TITLE_PAGE_PROPS.title]) || fallbackTitle.trim() || TEXT.pdf.untitled };
	const subtitle = propText(fm[TITLE_PAGE_PROPS.subtitle]);
	const author = propText(fm[TITLE_PAGE_PROPS.author]) || propText(fm.authors);
	const date = propText(fm[TITLE_PAGE_PROPS.date]);
	if (subtitle) info.subtitle = subtitle;
	if (author) info.author = author;
	if (date) info.date = date;
	return info;
}

/** The title page. Printed on a page of its own, with no header or footer (see coverCss in exportHtml.ts). */
export function titlePageHtml(info: TitlePageInfo): string {
	const line = (cls: string, text: string | undefined): string => (text ? `<div class="${COVER_CLASS}-${cls}" dir="auto">${escapeHtml(text)}</div>` : '');
	return `<section class="${COVER_CLASS}">${line('title', info.title)}${line('subtitle', info.subtitle)}${line('author', info.author)}${line('date', info.date)}</section>`;
}

// ---------------------------------------------------------------- orientation

export interface OrientationRun {
	orientation: Orientation;
	/** First block in the run (the block after the marker). */
	from: number;
	/** One past the last block in the run. */
	to: number;
}

/**
 * Splits the note's top-level blocks into runs: each marker starts a run in its
 * orientation that lasts until the next marker or the end. Blocks before the
 * first marker stay on the note's own pages. Empty runs are dropped.
 */
export function orientationRuns(markers: ReadonlyArray<Orientation | null>): OrientationRun[] {
	const runs: OrientationRun[] = [];
	let current: { orientation: Orientation; from: number } | null = null;
	markers.forEach((m, i) => {
		if (m === null) return;
		if (current && i > current.from) runs.push({ ...current, to: i });
		current = { orientation: m, from: i + 1 };
	});
	const last = current as { orientation: Orientation; from: number } | null;
	if (last && markers.length > last.from) runs.push({ ...last, to: markers.length });
	return runs;
}

// ---------------------------------------------------------------- putting it together

/** One rendered note: its HTML, the CSS it needs (math) and its headings. */
export interface RenderedPart {
	html: string;
	css: string;
	headings: TocHeading[];
	/** True when the note was still changing (for example another plugin's block still loading) when the wait ran out. */
	unsettled?: boolean;
	/** Images left out because they were too large. */
	imagesLeftOut?: number;
	/** The field marks printed in the note, in order, by the id of their element. */
	fields?: Array<{ id: string; mark: FieldMark }>;
	/** The note's vault path, so links to it can jump to it in a combined PDF. */
	path?: string;
}

/** What a printed body has before the notes. */
export function frontOf(parts: readonly RenderedPart[], o: ExportOptions, cover: TitlePageInfo | null): { cover: boolean; contents: boolean } {
	return { cover: o.titlePage && cover !== null, contents: o.toc && tocHtml(parts.flatMap((p) => p.headings), o.tocDepth) !== '' };
}

/** An empty block where the notes start, and a link to it, so the PDF gets a destination there. */
export const BODY_ANCHOR_HTML = anchorHtml(BODY_ANCHOR);

export interface BodyLayout {
	/** Mark where the notes start, for the first of two prints. */
	anchor?: boolean;
	/** The numbers found by the first print. Without them, the contents keeps empty places for its numbers. */
	numbering?: Numbering;
}

/**
 * The PDF's body: the title page (when on and given), the contents page (when
 * on and there are headings), then each note, with a page break between notes.
 */
export function assembleBody(
	parts: readonly RenderedPart[],
	o: ExportOptions,
	cover: TitlePageInfo | null,
	layout: BodyLayout = {},
): { html: string; css: string; captionProblems?: CaptionProblems } {
	const pieces: string[] = [];
	const allHeadings = parts.flatMap((p) => p.headings);
	// One note with its name added as the first heading: that heading is the title, not section 1.
	const numbers = o.headingNumbers ? headingNumbers(allHeadings, o.titleFromFileName && parts.length === 1) : {};
	if (o.titlePage && cover) pieces.push(titlePageHtml(cover));
	if (o.toc) {
		const toc = tocHtml(
			allHeadings.map((h) => (numbers[h.id] ? { ...h, text: `${numbers[h.id]} ${h.text}` } : h)),
			o.tocDepth,
			o.tocPageNumbers ? (layout.numbering?.headings ?? {}) : undefined,
		);
		if (toc) pieces.push(toc);
	}
	if (layout.anchor) pieces.push(BODY_ANCHOR_HTML);
	let htmls = parts.map((p) => (o.formFields && p.fields?.length ? withFieldLinks(p.html) : p.html));
	let captionProblems: CaptionProblems | undefined;
	if (o.captions) {
		const numbered = numberCaptions(htmls);
		htmls = numbered.htmls.map(placeCaptions);
		captionProblems = numbered.problems;
	}
	htmls = linkNotes(parts.map((p, i) => ({ html: htmls[i]!, headings: p.headings, ...(p.path === undefined ? {} : { path: p.path }) })));
	if (o.headingNumbers) htmls = htmls.map((h) => withHeadingNumbers(h, numbers));
	pieces.push(htmls.join(PAGE_BREAK_HTML));
	const css = [...new Set(parts.map((p) => p.css.trim()).filter((c) => c !== ''))].join('\n');
	return { html: pieces.join(''), css, ...(captionProblems ? { captionProblems } : {}) };
}

// ---------------------------------------------------------------- several notes

export const MAX_BATCH_NOTES = 200;

/** Notes in the order the file explorer shows them by name: by path, numbers in order, case ignored. */
export function sortForExport<T extends { path: string }>(files: readonly T[]): T[] {
	return [...files].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
}
