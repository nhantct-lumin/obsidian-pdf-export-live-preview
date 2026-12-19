/**
 * What longer documents need from the printed page: numbered headings,
 * numbered captions with references to them, footnotes whose links work in
 * the PDF, and links between notes that jump inside the PDF. Pure string work
 * on Markdown and on the rendered HTML, no Obsidian.
 */
import { TEXT } from './text';
import { escapeHtml } from './html';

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
 * gets no number, and numbering starts under it.
 */
export function headingNumbers(headings: readonly Heading[]): Record<string, string> {
	const out: Record<string, string> = {};
	if (headings.length === 0) return out;
	const top = Math.min(...headings.map((h) => h.level));
	const first = headings[0]!;
	const titled = first.level === top && headings.filter((h) => h.level === top).length === 1 && headings.length > 1;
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
const KIND_OF_PREFIX: Record<string, CaptionKind> = { fig: 'figure', tbl: 'table' };

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** `Figure: Sales by region {#fig:sales}` or `Table: Prices`, alone on its line. */
const CAPTION_LINE = /^ {0,3}(Figure|Table):[ \t]+(.*?)(?:[ \t]*\{#((?:fig|tbl):[A-Za-z0-9_-]+)\})?[ \t]*$/;
/** `@fig:sales` or `@tbl:prices`, not inside a word or an address. */
const REFERENCE = /(^|[^\w@./:-])@((?:fig|tbl):[A-Za-z0-9_-]*[A-Za-z0-9])/g;

function refClass(label: string): string {
	return `${REF_CLASS}-${label.replace(':', '-')}`;
}

/**
 * Turns caption lines into caption blocks and `@fig:name` references into
 * marks, outside code. The numbers are filled in when the notes are put
 * together (see numberCaptions), so they run on across the notes of a
 * combined PDF. A caption's label only counts when its kind matches the line:
 * `{#fig:…}` on a `Figure:` line, `{#tbl:…}` on a `Table:` line.
 */
export function markCaptions(body: string): string {
	const out: string[] = [];
	let fence: string | null = null;
	for (const line of body.split(/\r?\n/)) {
		const f = FENCE.exec(line);
		if (fence) {
			out.push(line);
			if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
			continue;
		}
		if (f) {
			fence = f[1]!;
			out.push(line);
			continue;
		}
		const c = CAPTION_LINE.exec(line);
		if (c && c[2]!.trim() !== '') {
			const kind: CaptionKind = c[1] === 'Figure' ? 'figure' : 'table';
			const label = c[3] && KIND_OF_PREFIX[c[3].split(':')[0]!] === kind ? c[3] : null;
			const cls = [CAPTION_CLASS, `${CAPTION_CLASS}-${kind}`, ...(label ? [refClass(label)] : [])].join(' ');
			out.push('', `<div class="${cls}">${escapeHtml(c[2]!.trim())}</div>`, '');
			continue;
		}
		out.push(markReferences(line));
	}
	return out.join('\n');
}

/** References in one line of text; inline code is left alone. */
function markReferences(line: string): string {
	if (!line.includes('@fig:') && !line.includes('@tbl:')) return line;
	return line
		.split(/(`+[^`]*`+)/)
		.map((piece, i) => (i % 2 === 1 ? piece : piece.replace(REFERENCE, (_m, before: string, label: string) => `${before}<span class="${XREF_CLASS} ${refClass(label)}">@${label}</span>`)))
		.join('');
}

const CAPTION_TAG = new RegExp(`<div\\b[^>]*\\bclass="([^"]*\\b${CAPTION_CLASS}-(figure|table)\\b[^"]*)"[^>]*>`, 'g');
const XREF_TAG = new RegExp(`<span\\b[^>]*\\bclass="([^"]*\\b${XREF_CLASS}\\b[^"]*)"[^>]*>([^<]*)</span>`, 'g');
const LABEL_IN_CLASS = new RegExp(`\\b${REF_CLASS}-(fig|tbl)-([A-Za-z0-9_-]+)`);

function captionWord(kind: CaptionKind): string {
	return kind === 'figure' ? TEXT.pdf.figure : TEXT.pdf.table;
}

/**
 * Numbers the captions of every note in order, figures and tables apart:
 * "Figure 1.", "Table 1."... Then each reference becomes a link to its caption
 * reading "Figure 2". A reference finds captions in its own note only; one
 * that finds none prints as written.
 */
export function numberCaptions(htmls: readonly string[]): string[] {
	const count: Record<CaptionKind, number> = { figure: 0, table: 0 };
	return htmls.map((html, part) => {
		const labels = new Map<string, { kind: CaptionKind; n: number; id: string }>();
		const numbered = html.replace(CAPTION_TAG, (tag, cls: string, kind: CaptionKind) => {
			const n = ++count[kind];
			const m = LABEL_IN_CLASS.exec(cls);
			let open = tag;
			if (m) {
				const label = `${m[1]}:${m[2]}`;
				const id = `lumin-${part + 1}-${m[1]}-${m[2]}`;
				if (!labels.has(label)) {
					labels.set(label, { kind, n, id });
					open = tag.replace(/>$/, ` id="${id}">`);
				}
			}
			return `${open}<span class="${CAPTION_CLASS}-number">${captionWord(kind)} ${n}.</span> `;
		});
		return numbered.replace(XREF_TAG, (tag, cls: string, written: string) => {
			const m = LABEL_IN_CLASS.exec(cls);
			const target = m ? labels.get(`${m[1]}:${m[2]}`) : undefined;
			if (!target) return `<span class="${XREF_CLASS} ${XREF_CLASS}-missing">${written}</span>`;
			return `<a class="${XREF_CLASS}" href="#${target.id}">${captionWord(target.kind)} ${target.n}</a>`;
		});
	});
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

function normHeading(t: string): string {
	return t.replace(/\s+/g, ' ').trim().toLowerCase();
}

function attr(attrs: string, name: string): string | undefined {
	const m = new RegExp(`\\s${name}="([^"]*)"`).exec(attrs);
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
	return rewritten.map((html, i) => (anchored.has(i) ? `<div id="${noteAnchorId(i)}" class="lumin-anchor"><a class="lumin-anchor-link" href="#${noteAnchorId(i)}"></a></div>${html}` : html));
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
.footnotes { font-size: 0.85em; margin-top: 2em; }
.footnotes hr, hr.footnotes-sep { width: 30%; margin: 0 0 0.8em; }
.footnotes ol { padding-inline-start: 1.6em; }
.footnotes li { margin-bottom: 0.3em; }
.footnote-ref a, sup a.footnote-link, a.footnote-backref { text-decoration: none; }
span.internal-link { color: inherit; text-decoration: none; }`;
