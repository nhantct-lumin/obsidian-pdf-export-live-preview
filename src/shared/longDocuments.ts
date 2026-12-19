/**
 * What longer documents need from the printed page: numbered headings,
 * numbered captions with references to them, footnotes whose links work in
 * the PDF, and links between notes that jump inside the PDF. Pure string work
 * on Markdown and on the rendered HTML, no Obsidian.
 */
import { TEXT } from './text';
import { escapeHtml } from './html';
import { mapOutsideFences } from './markdownLines';

// ---------------------------------------------------------------- heading numbers

export const HEADING_NUMBER_CLASS = 'lumin-heading-number';

interface Heading {
	level: number;
	id: string;
}

/**
 * "1", "1.2", "1.2.3" for each heading id. A level that skips one (H1 then
 * H3) nests one step, as in the contents. When the shallowest heading comes
 * first and is the only one at its level, it is the document's title: it
 * gets no number, and numbering starts under it. `titleFirst` says the first
 * heading is the title anyway (the note's name, added by "Title from file
 * name").
 */
export function headingNumbers(headings: readonly Heading[], titleFirst = false): Record<string, string> {
	const out: Record<string, string> = {};
	if (headings.length === 0) return out;
	const top = Math.min(...headings.map((h) => h.level));
	const first = headings[0]!;
	const titled = titleFirst || (first.level === top && headings.filter((h) => h.level === top).length === 1 && headings.length > 1);
	const stack: Array<{ level: number; count: number }> = [];
	for (const h of titled ? headings.slice(1) : headings) {
		let popped: number | undefined;
		while (stack.length > 0 && stack[stack.length - 1]!.level > h.level) popped = stack.pop()!.count;
		const last = stack[stack.length - 1];
		if (last && last.level === h.level) last.count++;
		else stack.push({ level: h.level, count: (popped ?? 0) + 1 });
		out[h.id] = stack.map((s) => s.count).join('.');
	}
	return out;
}

const HEADING_TAG = /<h([1-6])\b([^>]*)>/g;
const ID_ATTR = /\sid="([^"]*)"/;

/** Puts each heading's number at the start of the heading, so it is also in the bookmarks. */
export function withHeadingNumbers(html: string, numbers: Readonly<Record<string, string>>): string {
	return html.replace(HEADING_TAG, (tag, _level: string, attrs: string) => {
		const id = ID_ATTR.exec(attrs)?.[1];
		const n = id === undefined ? undefined : numbers[id];
		return n === undefined ? tag : `${tag}<span class="${HEADING_NUMBER_CLASS}">${n}</span> `;
	});
}

// ---------------------------------------------------------------- captions and references

export const CAPTION_CLASS = 'lumin-caption';
export const XREF_CLASS = 'lumin-xref';
/** The class that carries a caption's label, or the label a reference points to: `lumin-ref-fig-sales`. */
const REF_CLASS = 'lumin-ref';

export type CaptionKind = 'figure' | 'table';

/**
 * The words a caption line can start with, in a few languages. The caption
 * prints with the word as written, so "Hình: …" prints "Hình 1." and a
 * reference to it reads "Hình 1".
 */
export const CAPTION_WORDS: Readonly<Record<CaptionKind, readonly string[]>> = {
	figure: ['Figure', 'Hình', 'Abbildung', 'Figura', 'Figuur', 'Figur', 'Рисунок', '図', '图'],
	table: ['Table', 'Bảng', 'Tabelle', 'Tabla', 'Tableau', 'Tabella', 'Tabela', 'Tabel', 'Таблица', '表'],
};
const KIND_OF_WORD = new Map<string, CaptionKind>((Object.keys(CAPTION_WORDS) as CaptionKind[]).flatMap((k) => CAPTION_WORDS[k].map((w) => [w, k] as const)));

/** A label: `fig:` or `tbl:`, then letters, digits, `_` or `-`, ending in a letter or digit. */
const LABEL = '(?:fig|tbl):[A-Za-z0-9_-]*[A-Za-z0-9]';
/** `Figure: Sales by region {#fig:sales}` or `Table: Prices`, alone on its line. A full-width colon needs no space after it. */
const CAPTION_LINE = new RegExp(`^ {0,3}(${[...KIND_OF_WORD.keys()].join('|')})(?::[ \\t]+|：[ \\t]*)(.*?)(?:[ \\t]*\\{#(${LABEL})\\})?[ \\t]*$`, 'u');
/** `@fig:sales` or `@tbl:prices`, not inside a word or an address. */
const REFERENCE = new RegExp(`(^|[^\\w@./:-])@(${LABEL})`, 'g');
const CAPTION_NUMBER_CLASS = `${CAPTION_CLASS}-number`;

function refClass(label: string): string {
	return `${REF_CLASS}-${label.replace(':', '-')}`;
}

/**
 * Turns caption lines into caption blocks and `@fig:name` references into
 * marks, outside code. The numbers are filled in when the notes are put
 * together (see numberCaptions), so they run on across the notes of a
 * combined PDF. The line's word decides the kind: a `{#fig:…}` label on a
 * `Table:` line still labels that table.
 */
export function markCaptions(body: string): string {
	return mapOutsideFences(body, (line) => {
		const c = CAPTION_LINE.exec(line.normalize('NFC'));
		if (c && c[2]!.trim() !== '') {
			const kind = KIND_OF_WORD.get(c[1]!)!;
			const cls = [CAPTION_CLASS, `${CAPTION_CLASS}-${kind}`, ...(c[3] ? [refClass(c[3])] : [])].join(' ');
			return ['', `<div class="${cls}"><span class="${CAPTION_NUMBER_CLASS}">${escapeHtml(c[1]!)}</span> ${escapeHtml(c[2]!.trim())}</div>`, ''];
		}
		return markReferences(line);
	});
}

/** References in one line of text; inline code is left alone. */
function markReferences(line: string): string {
	if (!line.includes('@fig:') && !line.includes('@tbl:')) return line;
	return line
		.split(/(`+[^`]*`+)/)
		.map((piece, i) => (i % 2 === 1 ? piece : piece.replace(REFERENCE, (_m, before: string, label: string) => `${before}<span class="${XREF_CLASS} ${refClass(label)}">@${label}</span>`)))
		.join('');
}

const CAPTION_TAG = new RegExp(
	`<div\\b[^>]*\\bclass="([^"]*\\b${CAPTION_CLASS}-(figure|table)\\b[^"]*)"[^>]*>(?:<span\\b[^>]*\\bclass="${CAPTION_NUMBER_CLASS}"[^>]*>([^<]*)</span> ?)?`,
	'g',
);
const XREF_TAG = new RegExp(`<span\\b[^>]*\\bclass="([^"]*\\b${XREF_CLASS}\\b[^"]*)"[^>]*>([^<]*)</span>`, 'g');
const LABEL_IN_CLASS = new RegExp(`\\b${REF_CLASS}-(fig|tbl)-([A-Za-z0-9_-]+)`);

function captionWord(kind: CaptionKind): string {
	return kind === 'figure' ? TEXT.pdf.figure : TEXT.pdf.table;
}

/** What went wrong with captions, for the export window to say: references that found no caption, and labels used twice. */
export interface CaptionProblems {
	missing: string[];
	duplicate: string[];
}

/**
 * Numbers the captions of every note in order, figures and tables apart:
 * "Figure 1.", "Table 1."... Then each reference becomes a link to its caption
 * reading "Figure 2". A reference finds captions in its own note only; one
 * that finds none prints as written, marked, and is listed in `problems`. A
 * label used twice in a note points to its first caption.
 */
export function numberCaptions(htmls: readonly string[]): { htmls: string[]; problems: CaptionProblems } {
	const count: Record<CaptionKind, number> = { figure: 0, table: 0 };
	const missing = new Set<string>();
	const duplicate = new Set<string>();
	const out = htmls.map((html, part) => {
		const labels = new Map<string, { word: string; n: number; id: string }>();
		const numbered = html.replace(CAPTION_TAG, (tag, cls: string, kind: CaptionKind, written: string | undefined) => {
			const n = ++count[kind];
			const word = written ?? captionWord(kind);
			const m = LABEL_IN_CLASS.exec(cls);
			let open = tag.slice(0, tag.indexOf('>') + 1);
			if (m) {
				const label = `${m[1]}:${m[2]}`;
				const id = `lumin-${part + 1}-${m[1]}-${m[2]}`;
				if (labels.has(label)) duplicate.add(label);
				else {
					labels.set(label, { word, n, id });
					open = open.replace(/>$/, ` id="${id}">`);
				}
			}
			return `${open}<span class="${CAPTION_NUMBER_CLASS}">${word} ${n}.</span> `;
		});
		return numbered.replace(XREF_TAG, (_tag, cls: string, written: string) => {
			const m = LABEL_IN_CLASS.exec(cls);
			const target = m ? labels.get(`${m[1]}:${m[2]}`) : undefined;
			if (!target) {
				missing.add(written.replace(/^@/, ''));
				return `<span class="${XREF_CLASS} ${XREF_CLASS}-missing">${written}</span>`;
			}
			return `<a class="${XREF_CLASS}" href="#${target.id}">${target.word} ${target.n}</a>`;
		});
	});
	return { htmls: out, problems: { missing: [...missing], duplicate: [...duplicate] } };
}

/** The problems as notes for the export window's status line: ` · 1 reference not found: @fig:x`. */
export function captionNotes(p: CaptionProblems): string {
	const notes: string[] = [];
	if (p.missing.length > 0) notes.push(TEXT.exportWindow.referencesMissing(p.missing.length, p.missing.map((l) => `@${l}`).join(', ')));
	if (p.duplicate.length > 0) notes.push(TEXT.exportWindow.labelsTwice(p.duplicate.length, p.duplicate.join(', ')));
	return notes.map((n) => ` · ${n}`).join('');
}

const CAPTION_OPEN = new RegExp(`<div\\b([^>]*\\bclass="[^"]*\\b${CAPTION_CLASS}-(figure|table)\\b[^"]*"[^>]*)>`, 'g');
/** The block Obsidian may put each paragraph, table or HTML block in. */
const SECTION_OPEN = /<div class="el-[^"]*">\s*$/;

/**
 * Ties each numbered caption to what it describes, so the tagged PDF knows
 * (and screen readers say) which caption belongs to which figure or table: a
 * figure caption next to a paragraph that holds only an image becomes a
 * `<figcaption>` with it in a `<figure>`; a table caption next to a table
 * becomes the table's `<caption>`. A caption next to anything else stays as
 * it is.
 */
export function placeCaptions(html: string): string {
	let out = html;
	let from = 0;
	for (;;) {
		CAPTION_OPEN.lastIndex = from;
		const m = CAPTION_OPEN.exec(out);
		if (!m) return out;
		const close = out.indexOf('</div>', m.index + m[0].length);
		if (close < 0) return out;
		const cap = { attrs: m[1]!.replace(/\sxmlns="[^"]*"/, ''), inner: out.slice(m.index + m[0].length, close), start: m.index, end: close + 6 };
		const before = SECTION_OPEN.exec(out.slice(Math.max(0, cap.start - 100), cap.start));
		const after = /^\s*<\/div>/.exec(out.slice(cap.end));
		if (before && after) {
			cap.start -= before[0].length;
			cap.end += after[0].length;
		}
		const placed = m[2] === 'table' ? placeTableCaption(out, cap) : placeFigureCaption(out, cap);
		if (placed) {
			out = placed.html;
			from = placed.next;
		} else from = close + 6;
	}
}

interface CaptionBlock {
	attrs: string;
	inner: string;
	start: number;
	end: number;
}

function withClass(attrs: string, cls: string): string {
	return attrs.replace(/\bclass="/, `class="${cls} `);
}

function placeTableCaption(html: string, cap: CaptionBlock): { html: string; next: number } | null {
	const after = /^\s*(?:<div class="el-[^"]*">\s*)?<table\b[^>]*>/.exec(html.slice(cap.end));
	if (after) {
		const caption = `<caption${cap.attrs.startsWith(' ') ? '' : ' '}${cap.attrs}>${cap.inner}</caption>`;
		const tagEnd = cap.end + after[0].length;
		return { html: html.slice(0, cap.start) + html.slice(cap.end, tagEnd) + caption + html.slice(tagEnd), next: cap.start + (tagEnd - cap.end) + caption.length };
	}
	const before = /<\/table>\s*(?:<\/div>\s*)?$/.exec(html.slice(0, cap.start));
	if (!before) return null;
	const open = html.lastIndexOf('<table', before.index);
	const tagEnd = open < 0 ? -1 : html.indexOf('>', open) + 1;
	if (tagEnd <= 0) return null;
	const caption = `<caption ${withClass(cap.attrs, `${CAPTION_CLASS}-below`).trim()}>${cap.inner}</caption>`;
	return { html: html.slice(0, tagEnd) + caption + html.slice(tagEnd, cap.start) + html.slice(cap.end), next: cap.end + caption.length - (cap.end - cap.start) };
}

/** True when a paragraph's HTML holds an image and no text. */
function imageOnly(p: string): boolean {
	return /<(img|svg)\b/.test(p) && p.replace(/<svg\b[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').trim() === '';
}

function placeFigureCaption(html: string, cap: CaptionBlock): { html: string; next: number } | null {
	const figcaption = `<figcaption ${cap.attrs.trim()}>${cap.inner}</figcaption>`;
	// The image above the caption, as usual.
	const before = /<\/p>\s*(?:<\/div>\s*)?$/.exec(html.slice(0, cap.start));
	if (before) {
		let start = html.lastIndexOf('<p', before.index);
		while (start >= 0 && !/^<p[\s>]/.test(html.slice(start, start + 3))) start = html.lastIndexOf('<p', start - 1);
		if (start >= 0 && imageOnly(html.slice(start, before.index))) {
			const section = SECTION_OPEN.exec(html.slice(Math.max(0, start - 100), start));
			if (section) start -= section[0].length;
			const figure = `<figure class="lumin-figure">${html.slice(start, cap.start)}${figcaption}</figure>`;
			return { html: html.slice(0, start) + figure + html.slice(cap.end), next: start + figure.length };
		}
	}
	// Or the image below it.
	const after = /^\s*(?:<div class="el-[^"]*">\s*)?<p[\s>]/.exec(html.slice(cap.end));
	if (!after) return null;
	const pEnd = html.indexOf('</p>', cap.end);
	if (pEnd < 0 || !imageOnly(html.slice(cap.end + after[0].length, pEnd))) return null;
	const close = /^<\/p>\s*(?:<\/div>)?/.exec(html.slice(pEnd))!;
	const hadSection = /<div class="el-/.test(after[0]);
	const end = pEnd + (hadSection ? close[0].length : 4);
	const figure = `<figure class="lumin-figure">${figcaption}${html.slice(cap.end, end)}</figure>`;
	return { html: html.slice(0, cap.start) + figure + html.slice(end), next: cap.start + figure.length };
}

// ---------------------------------------------------------------- footnotes

const FOOTNOTE_ID_ATTR = /\sdata-footnote-id="([^"]*)"/;
const FOOTNOTE_HREF = /(\shref=")#((?:fn|fnref)\b[^"]*)"/g;

/**
 * Obsidian's footnotes, made to work as links in the PDF: every footnote and
 * reference has an id (Obsidian keeps some only in `data-footnote-id`), and
 * `prefix` keeps the footnotes of different notes in one PDF apart. Each
 * note's footnotes stay at the end of that note.
 */
export function prepareFootnotes(html: string, prefix = ''): string {
	if (!html.includes('footnote')) return html;
	const withIds = html.replace(/<(sup|li|section|span|a)\b([^>]*)>/g, (tag, name: string, attrs: string) => {
		// The way back from a footnote is an arrow; give it words for screen readers.
		if (name === 'a' && /\bfootnote-backref\b/.test(attr(attrs, 'class') ?? '') && attr(attrs, 'aria-label') === undefined) {
			return `<a${attrs} aria-label="${escapeHtml(TEXT.pdf.footnoteBack)}">`;
		}
		const fid = FOOTNOTE_ID_ATTR.exec(attrs)?.[1];
		if (fid === undefined) return tag;
		const rest = attrs.replace(/\sid="[^"]*"/, '');
		return `<${name}${rest} id="${prefix}${fid}">`;
	});
	return prefix === '' ? withIds : withIds.replace(FOOTNOTE_HREF, (_m, start: string, target: string) => `${start}#${prefix}${target}"`);
}

// ---------------------------------------------------------------- links between notes

/** Where an internal link points, as the renderer found it: a note's vault path and a heading, if any. */
export const LINK_TARGET_ATTR = 'data-lumin-target';
export const LINK_HEADING_ATTR = 'data-lumin-heading';

export interface LinkedPart {
	html: string;
	/** The note's vault path. */
	path?: string;
	headings: ReadonlyArray<{ text: string; id: string }>;
}

/** The id of the place where a note starts in the PDF. */
export function noteAnchorId(index: number): string {
	return `lumin-note-${index + 1}`;
}

/** An empty block with an id, and a link to it, so the PDF gets a place to jump to there. */
export function anchorHtml(id: string): string {
	return `<div id="${id}" class="lumin-anchor"><a class="lumin-anchor-link" href="#${id}"></a></div>`;
}

function normHeading(t: string): string {
	return t.replace(/\s+/g, ' ').trim().toLowerCase();
}

const ATTR_PATTERNS = new Map<string, RegExp>();

function attr(attrs: string, name: string): string | undefined {
	let re = ATTR_PATTERNS.get(name);
	if (!re) {
		re = new RegExp(`\\s${name}="([^"]*)"`);
		ATTR_PATTERNS.set(name, re);
	}
	const m = re.exec(attrs);
	return m ? m[1] : undefined;
}

function unescapeAttr(v: string): string {
	return v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/**
 * Links to notes and headings (`[[Plan]]`, `[[Plan#Budget]]`, `[[#Budget]]`)
 * jump to that place when it is in the PDF: a heading, or the start of a note
 * in a combined PDF. A link to anything else prints as plain text, since a
 * link to a vault file can't open from a PDF. A note that a link points to
 * gets an anchor at its start. Returns the new HTML of each part.
 */
export function linkNotes(parts: readonly LinkedPart[]): string[] {
	if (!parts.some((p) => p.html.includes('internal-link'))) return parts.map((p) => p.html);
	const byPath = new Map<string, number>();
	parts.forEach((p, i) => {
		if (p.path !== undefined && !byPath.has(p.path)) byPath.set(p.path, i);
	});
	const anchored = new Set<number>();
	const rewritten = parts.map((p) => {
		const open: boolean[] = [];
		return p.html.replace(/<a\b([^>]*)>|<\/a>/g, (tag, attrs: string | undefined) => {
			if (attrs === undefined) return open.pop() === false ? '</span>' : tag;
			const cls = attr(attrs, 'class') ?? '';
			if (!/\binternal-link\b/.test(cls)) {
				open.push(true);
				return tag;
			}
			const target = unescapeAttr(attr(attrs, LINK_TARGET_ATTR) ?? '');
			const index = target === '' ? undefined : byPath.get(target);
			if (index === undefined) {
				open.push(false);
				return `<span class="internal-link">`;
			}
			const heading = normHeading(unescapeAttr(attr(attrs, LINK_HEADING_ATTR) ?? ''));
			const found = heading === '' ? undefined : parts[index]!.headings.find((h) => normHeading(h.text) === heading);
			if (heading !== '' && !found) {
				open.push(false);
				return `<span class="internal-link">`;
			}
			if (!found) anchored.add(index);
			open.push(true);
			return `<a class="internal-link" href="#${escapeHtml(found ? found.id : noteAnchorId(index))}">`;
		});
	});
	return rewritten.map((html, i) => (anchored.has(i) ? `${anchorHtml(noteAnchorId(i))}${html}` : html));
}

/** A link's target (`Plan#Budget`, `#Budget`, `Plan`) as the note's link text and its heading. */
export function splitLinkHref(href: string): { link: string; heading: string } {
	const hash = href.indexOf('#');
	return { link: (hash < 0 ? href : href.slice(0, hash)).trim(), heading: hash < 0 ? '' : linkHeading(href.slice(hash)) };
}

/** The heading part of a link's target (`Plan#Goals#Budget` → `Budget`); empty for none or a block (`#^abc`). */
export function linkHeading(subpath: string): string {
	const pieces = subpath.split('#').filter((s) => s.trim() !== '');
	const last = pieces[pieces.length - 1] ?? '';
	return last.startsWith('^') ? '' : last.trim();
}

export const LONG_DOCUMENT_CSS = `.${HEADING_NUMBER_CLASS} { margin-inline-end: 0.15em; }
.${CAPTION_CLASS} { font-size: 0.9em; color: #57606a; text-align: center; margin: 0.4em 0 1em; break-inside: avoid; }
.${CAPTION_CLASS}-number { font-weight: 600; color: inherit; }
.${CAPTION_CLASS}-table { break-after: avoid; page-break-after: avoid; }
.${CAPTION_CLASS}-figure { break-before: avoid; page-break-before: avoid; }
a.${XREF_CLASS} { text-decoration: none; }
.${XREF_CLASS}-missing { color: #cf222e; font-weight: 600; }
figure.lumin-figure { margin: 1em 0; break-inside: avoid; page-break-inside: avoid; }
figure.lumin-figure > p, figure.lumin-figure > div > p { margin: 0; text-align: center; }
figure.lumin-figure > figcaption.${CAPTION_CLASS} { margin: 0.4em 0 0; }
figure.lumin-figure > figcaption.${CAPTION_CLASS}:first-child { margin: 0 0 0.4em; }
caption.${CAPTION_CLASS} { caption-side: top; margin: 0 0 0.4em; }
caption.${CAPTION_CLASS}-below { caption-side: bottom; margin: 0.4em 0 0; }
.footnotes { font-size: 0.85em; margin-top: 2em; }
.footnotes hr, hr.footnotes-sep { width: 30%; margin: 0 0 0.8em; }
.footnotes ol { padding-inline-start: 1.6em; }
.footnotes li { margin-bottom: 0.3em; }
.footnote-ref a, sup a.footnote-link, a.footnote-backref { text-decoration: none; }
span.internal-link { color: inherit; text-decoration: none; }`;
