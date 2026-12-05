import { PAGE_BREAK_CLASS } from './exportMarkdown';
import { ALIGNMENTS, type Alignment, type ExportOptions, type ExportStyle, effectiveMargins, hasFooter, hasHeader, watermarkOf } from './exportOptions';

/**
 * Builds the standalone HTML page that is printed to PDF, and the print
 * options for Chromium's `printToPDF`. Pure string work, no Obsidian.
 *
 * The page carries a Content-Security-Policy that blocks every network load
 * (images must be inlined as data: URLs), so exporting never sends anything.
 */

export const EXPORT_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

const MM_PER_INCH = 25.4;

/**
 * Headings inside embedded notes are printed as `<div>`s with this class (and
 * `-1` … `-6` for the level), so they look like headings but aren't bookmarked.
 *
 * All headings also get `contain: paint`: with `break-after: avoid`, Chromium
 * tags a heading that is pushed to the next page twice, and its bookmark reads
 * "4. Callouts4. Callouts". Paint containment stops that without changing the
 * layout (checked in Electron 45 / Chromium 156).
 */
export const EMBED_HEADING_CLASS = 'lumin-embed-heading';

/**
 * Callout colours as "r, g, b", matching Obsidian's default theme. Aliases map
 * to the same colour, as in Obsidian. Unknown (custom) types use `note`.
 */
export const CALLOUT_COLORS: Record<string, string> = {
	note: '8, 109, 221',
	info: '8, 109, 221',
	todo: '8, 109, 221',
	abstract: '0, 191, 188',
	tip: '0, 191, 188',
	success: '8, 185, 78',
	question: '236, 117, 0',
	warning: '236, 117, 0',
	failure: '233, 49, 71',
	danger: '233, 49, 71',
	bug: '233, 49, 71',
	example: '120, 82, 238',
	quote: '158, 158, 158',
};

const CALLOUT_ALIASES: Record<string, keyof typeof CALLOUT_COLORS> = {
	summary: 'abstract',
	tldr: 'abstract',
	hint: 'tip',
	important: 'tip',
	check: 'success',
	done: 'success',
	help: 'question',
	faq: 'question',
	caution: 'warning',
	attention: 'warning',
	fail: 'failure',
	missing: 'failure',
	error: 'danger',
	cite: 'quote',
};

/**
 * Default callout icons, as in Obsidian's default theme. Each type lists the
 * current Lucide name first and an older name after it, because icon sets
 * rename icons between versions. Unknown (custom) types use the note icon.
 */
const CALLOUT_ICONS: Record<keyof typeof CALLOUT_COLORS, string[]> = {
	note: ['lucide-pencil'],
	info: ['lucide-info'],
	todo: ['lucide-circle-check', 'lucide-check-circle-2'],
	abstract: ['lucide-clipboard-list'],
	tip: ['lucide-flame'],
	success: ['lucide-check'],
	question: ['lucide-circle-help', 'lucide-help-circle'],
	warning: ['lucide-triangle-alert', 'lucide-alert-triangle'],
	failure: ['lucide-x'],
	danger: ['lucide-zap'],
	bug: ['lucide-bug'],
	example: ['lucide-list'],
	quote: ['lucide-quote'],
};

/** Icon IDs to try, in order, for a callout type (from `data-callout`), aliases included. */
export function calloutIconIds(type: string | null | undefined): string[] {
	const t = (type ?? '').trim().toLowerCase();
	const base = CALLOUT_ICONS[t] ? t : CALLOUT_ALIASES[t] ?? 'note';
	const ids = CALLOUT_ICONS[base] ?? [];
	return base === 'note' ? ids : [...ids, ...CALLOUT_ICONS.note!];
}

function calloutTypeCss(): string {
	const types = { ...CALLOUT_COLORS, ...Object.fromEntries(Object.entries(CALLOUT_ALIASES).map(([a, t]) => [a, CALLOUT_COLORS[t]!])) };
	return Object.entries(types)
		.map(([type, rgb]) => `.callout[data-callout="${type}"] { --lumin-callout: ${rgb}; }`)
		.join('\n');
}

/**
 * Syntax colours for the Prism tokens Obsidian puts in highlighted code blocks.
 * A light palette that stays readable in black-and-white print.
 */
const TOKEN_CSS = [
	'.token.comment, .token.prolog, .token.doctype, .token.cdata { color: #6a737d; font-style: italic; }',
	'.token.punctuation { color: #57606a; }',
	'.token.keyword, .token.atrule, .token.important, .token.selector { color: #cf222e; }',
	'.token.string, .token.char, .token.attr-value, .token.regex, .token.template-string { color: #0a3069; }',
	'.token.number, .token.boolean, .token.constant, .token.symbol { color: #0550ae; }',
	'.token.function, .token.class-name { color: #8250df; }',
	'.token.property, .token.tag, .token.attr-name, .token.builtin, .token.variable { color: #953800; }',
	'.token.operator, .token.entity, .token.url { color: #24292f; }',
	'.token.inserted { color: #116329; } .token.deleted { color: #82071e; }',
	'.token.bold { font-weight: bold; } .token.italic { font-style: italic; }',
].join('\n');

export function escapeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

interface StyleSpec {
	font: string;
	headingFont: string;
	lineHeight: number;
	paragraphGap: string;
	text: string;
	accent: string;
	justify: boolean;
	headingScale: number;
}

const STYLES: Record<ExportStyle, StyleSpec> = {
	clean: {
		font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif",
		headingFont: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif",
		lineHeight: 1.55,
		paragraphGap: '0.7em',
		text: '#1f2328',
		accent: '#2f5bd3',
		justify: false,
		headingScale: 1,
	},
	formal: {
		font: "Georgia, 'Times New Roman', Times, serif",
		headingFont: "Georgia, 'Times New Roman', Times, serif",
		lineHeight: 1.6,
		paragraphGap: '0.8em',
		text: '#111111',
		accent: '#111111',
		justify: true,
		headingScale: 0.9,
	},
	compact: {
		font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif",
		headingFont: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif",
		lineHeight: 1.35,
		paragraphGap: '0.4em',
		text: '#1f2328',
		accent: '#2f5bd3',
		justify: false,
		headingScale: 0.85,
	},
};

export function buildCss(o: ExportOptions): string {
	const s = STYLES[o.style];
	const h = (em: number): string => `${(em * s.headingScale).toFixed(2)}em`;
	return `
@page { size: ${o.pageSize} ${o.landscape ? 'landscape' : 'portrait'}; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${s.font}; font-size: ${o.fontSize}px; line-height: ${s.lineHeight}; color: ${s.text}; background: #fff; overflow-wrap: break-word; }
p, ul, ol, blockquote, table, pre, .callout { margin: 0 0 ${s.paragraphGap}; }
p { text-align: ${s.justify ? 'justify' : 'left'}; orphans: 3; widows: 3; }
h1, h2, h3, h4, h5, h6, .${EMBED_HEADING_CLASS} { font-family: ${s.headingFont}; font-weight: bold; line-height: 1.25; margin: 1.2em 0 0.5em; break-after: avoid; page-break-after: avoid; contain: paint; }
h1, .${EMBED_HEADING_CLASS}-1 { font-size: ${h(1.8)}; } h2, .${EMBED_HEADING_CLASS}-2 { font-size: ${h(1.45)}; } h3, .${EMBED_HEADING_CLASS}-3 { font-size: ${h(1.2)}; } h4, .${EMBED_HEADING_CLASS}-4 { font-size: ${h(1.1)}; } h5, .${EMBED_HEADING_CLASS}-5 { font-size: ${h(1)}; } h6, .${EMBED_HEADING_CLASS}-6 { font-size: ${h(0.95)}; color: #57606a; }
body > :first-child, .lumin-export > :first-child { margin-top: 0; }
a { color: ${s.accent}; text-decoration: underline; }
a.tag { text-decoration: none; font-size: 0.88em; padding: 0.1em 0.55em; border-radius: 2em; background: color-mix(in srgb, ${s.accent} 10%, #fff); white-space: nowrap; }
img, svg { max-width: 100%; height: auto; break-inside: avoid; }
hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.2em 0; }
blockquote { border-left: 3px solid #d0d7de; padding: 0.1em 0 0.1em 1em; color: #57606a; }
code { font-family: Menlo, Consolas, 'Courier New', monospace; font-size: 0.88em; background: #f3f4f6; padding: 0.1em 0.3em; border-radius: 3px; }
pre { background: #f6f8fa; padding: 0.8em 1em; border-radius: 4px; white-space: pre-wrap; break-inside: avoid; }
pre code { background: none; padding: 0; }
kbd { font-family: Menlo, Consolas, 'Courier New', monospace; font-size: 0.85em; padding: 0.05em 0.4em; border: 1px solid #d0d7de; border-bottom-width: 2px; border-radius: 4px; background: #f6f8fa; white-space: nowrap; }
${TOKEN_CSS}
table { border-collapse: collapse; width: 100%; break-inside: auto; }
tr { break-inside: avoid; }
th, td { border: 1px solid #d0d7de; padding: 0.35em 0.6em; text-align: left; vertical-align: top; }
th[align=center], td[align=center] { text-align: center; } th[align=right], td[align=right] { text-align: right; }
th { background: #f3f4f6; }
ul.contains-task-list, ul:has(> li > input[type=checkbox]) { list-style: none; padding-left: 1.2em; }
.callout { --lumin-callout: ${CALLOUT_COLORS.note}; border-left: 3px solid rgb(var(--lumin-callout)); background: color-mix(in srgb, rgb(var(--lumin-callout)) 8%, #fff); padding: 0.6em 0.9em; break-inside: avoid; }
${calloutTypeCss()}
.callout-title { display: flex; align-items: center; gap: 0.4em; font-weight: 600; color: rgb(var(--lumin-callout)); margin-bottom: 0.3em; }
.callout-icon { display: flex; flex: none; } .callout-icon svg { width: 1.1em; height: 1.1em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.callout-fold { display: none; }
.callout-content { display: block !important; color: ${s.text}; }.lumin-missing-image { font-style: italic; color: #57606a; }
.${PAGE_BREAK_CLASS} { break-after: page; page-break-after: always; height: 0; margin: 0; }
${watermarkCss(o)}`;
}

export const WATERMARK_CLASS = 'lumin-watermark';

/**
 * Font size for the watermark, in vw (1vw = 1% of the page's content width),
 * so the text spans the page diagonal whatever the paper size: short text is
 * capped, long text shrinks to fit.
 */
export function watermarkFontVw(text: string): number {
	const length = Math.max(1, Array.from(text).length);
	return Math.round(Math.min(24, 165 / length) * 10) / 10;
}

/**
 * The watermark is one fixed element: Chromium repeats fixed elements on
 * every printed page. It sits over the text, faint enough to read through,
 * because under the text it would be hidden by code blocks, callouts and images.
 */
function watermarkCss(o: ExportOptions): string {
	const text = watermarkOf(o);
	if (!text) return '';
	return `.${WATERMARK_CLASS} { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-35deg); font-family: Helvetica, Arial, sans-serif; font-weight: 700; font-size: ${watermarkFontVw(text)}vw; line-height: 1; white-space: nowrap; color: rgba(0, 0, 0, 0.09); z-index: 1000; pointer-events: none; }
`;
}

function watermarkHtml(o: ExportOptions): string {
	const text = watermarkOf(o);
	return text ? `<div class="${WATERMARK_CLASS}" aria-hidden="true">${escapeHtml(text)}</div>` : '';
}

/** Wraps rendered note HTML in a complete page that loads nothing from the network. */
export function buildDocument(bodyHtml: string, title: string, o: ExportOptions, extraCss = '', customCss = ''): string {
	return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${EXPORT_CSP}">
<title>${escapeHtml(title)}</title>
<style>${buildCss(o)}</style>${extraCss.trim() ? `\n<style>${safeStyleText(extraCss)}</style>` : ''}${customCss.trim() ? `\n<style>${safeStyleText(customCss)}</style>` : ''}
</head><body><div class="lumin-export">${bodyHtml}</div>${watermarkHtml(o)}</body></html>`;
}

/** CSS text that can't close its <style> element early. */
export function safeStyleText(css: string): string {
	return css.replace(/<\/(style)/gi, '<\\/$1');
}

/**
 * Keeps the CSS rules MathJax needs to lay out math (fractions, roots, sub- and
 * superscripts). `@font-face` rules are dropped: their fonts are app URLs the
 * export page may not load. MATH_FONT_FALLBACK then picks a serif font and
 * restores the italics and bold those fonts carried.
 */
export function mathCss(rules: readonly string[]): string {
	const kept = rules.filter((r) => !/^\s*@font-face\b/i.test(r));
	return kept.length ? [...kept, MATH_FONT_FALLBACK].join('\n') : '';
}

/**
 * Without MathJax's TeX fonts:
 * - MathJax 3 printed every character upright in the default font (its fonts
 *   carried the italics), so the fallback restores italic and bold.
 * - MathJax 4 (Obsidian 1.11) clips each character to the box the TeX font
 *   measures. Fallback glyphs sit lower, so their bottoms were cut off
 *   (Fidelity 10, 2026-12-04). The clip is turned off.
 * Structure is right; large operators and the root bar are smaller or looser
 * than in the app, because the fallback font's glyphs differ.
 */
export const MATH_FONT_FALLBACK = `mjx-container [class*="TEX-"] { font-family: 'Times New Roman', 'STIX Two Text', serif; }
mjx-container .TEX-I, mjx-container .TEX-MI, mjx-container .TEX-BI, mjx-container .TEX-SSI { font-style: italic; }
mjx-container .TEX-B, mjx-container .TEX-BI, mjx-container .TEX-SSB, mjx-container .TEX-CB, mjx-container .TEX-FRB, mjx-container .TEX-VB { font-weight: bold; }
mjx-container mjx-c { clip-path: none !important; }`;

/** What the header and footer placeholders stand for in one export. */
export interface PrintContext {
	/** The note's name, for `{{file}}`. */
	file?: string;
	/** The export date as text, for `{{date}}`. */
	date?: string;
}

/** A date as `2026-12-04`, in local time. */
export function localDate(d: Date): string {
	const two = (n: number): string => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/**
 * Header or footer text as HTML. `{{current}}`, `{{total}}` and `{{title}}`
 * become Chromium's own placeholders; `{{file}}` and `{{date}}` are filled in
 * from `ctx`. Everything else is escaped.
 */
export function pageNumberHtml(format: string, ctx: PrintContext = {}): string {
	return format
		.split(/(\{\{(?:current|total|title|file|date)\}\})/)
		.map((part) => {
			if (part === '{{current}}') return '<span class="pageNumber"></span>';
			if (part === '{{total}}') return '<span class="totalPages"></span>';
			if (part === '{{title}}') return '<span class="title"></span>';
			if (part === '{{file}}') return ctx.file === undefined ? '<span class="title"></span>' : escapeHtml(ctx.file);
			if (part === '{{date}}') return escapeHtml(ctx.date ?? '');
			return escapeHtml(part);
		})
		.join('');
}

type Slots = Record<Alignment, string[]>;

/**
 * One line in the top or bottom margin with a left, centre and right slot.
 * Without centre text the two sides share the whole width, so a long text
 * isn't wrapped early; with it, the centre stays in the middle of the page.
 */
function band(slots: Slots, marginLeftMm: number, marginRightMm: number): string {
	const cell = (a: Alignment): string => `<span style="text-align:${a};">${slots[a].join(' · ')}</span>`;
	const layout = slots.center.length
		? 'display:grid;grid-template-columns:1fr auto 1fr;column-gap:8px;'
		: 'display:flex;justify-content:space-between;column-gap:8px;';
	return `<div style="width:100%;box-sizing:border-box;padding:0 ${marginRightMm}mm 0 ${marginLeftMm}mm;font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:8px;color:#57606a;${layout}align-items:center;">${ALIGNMENTS.map(cell).join('')}</div>`;
}

export interface PrintOptions {
	pageSize: string;
	landscape: boolean;
	printBackground: boolean;
	/** Inches, as Electron expects. */
	margins: { top: number; bottom: number; left: number; right: number };
	displayHeaderFooter: boolean;
	headerTemplate: string;
	footerTemplate: string;
	preferCSSPageSize: boolean;
	generateDocumentOutline: boolean;
	/** Chromium builds the outline from the tagged-PDF structure, so bookmarks need this on too. */
	generateTaggedPDF: boolean;
}

export function printOptions(o: ExportOptions, ctx: PrintContext = {}): PrintOptions {
	const m = effectiveMargins(o);
	const top: Slots = { left: [], center: [], right: [] };
	const bottom: Slots = { left: [], center: [], right: [] };
	if (hasHeader(o)) top[o.headerAlign].push(pageNumberHtml(o.headerText.trim(), ctx));
	if (o.footerText.trim()) bottom[o.footerAlign].push(pageNumberHtml(o.footerText.trim(), ctx));
	if (o.pageNumbers) bottom[o.pageNumberAlign].push(pageNumberHtml(o.pageNumberFormat, ctx));
	const header = hasHeader(o) ? band(top, m.left, m.right) : '<span></span>';
	const footer = hasFooter(o) ? band(bottom, m.left, m.right) : '<span></span>';
	return {
		pageSize: o.pageSize,
		landscape: o.landscape,
		printBackground: true,
		margins: {
			top: m.top / MM_PER_INCH,
			bottom: m.bottom / MM_PER_INCH,
			left: m.left / MM_PER_INCH,
			right: m.right / MM_PER_INCH,
		},
		displayHeaderFooter: hasHeader(o) || hasFooter(o),
		headerTemplate: header,
		footerTemplate: footer,
		preferCSSPageSize: false,
		generateDocumentOutline: o.outline,
		generateTaggedPDF: o.outline,
	};
}

/**
 * True when an embed's title line only repeats the first heading of the
 * embedded note (a note named "Plan" that starts with "# Plan"), or is empty.
 * Then the title is dropped, so the name doesn't print twice.
 */
export function isRedundantEmbedTitle(title: string, firstHeading: string | null | undefined): boolean {
	const norm = (t: string): string => t.replace(/\s+/g, ' ').trim().toLowerCase();
	const t = norm(title);
	return t === '' || (firstHeading != null && t === norm(firstHeading));
}
