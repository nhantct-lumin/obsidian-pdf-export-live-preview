import { PAGE_BREAK_CLASS } from './exportMarkdown';
import { COVER_CLASS, TOC_CLASS } from './documentParts';
import { ORIENT_CLASS } from './exportMarkdown';
import { type Alignment, type ExportOptions, type ExportStyle, type Margins, effectiveMargins, hasHeader, paperOf, watermarkOf } from './exportOptions';
import { escapeHtml } from './html';

export { escapeHtml };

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

interface StyleSpec {
	font: string;
	headingFont: string;
	lineHeight: number;
	paragraphGap: string;
	text: string;
	accent: string;
	justify: boolean;
	headingScale: number;
	/** Multiplies the font size option. */
	fontScale: number;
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
		fontScale: 1,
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
		fontScale: 1,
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
		fontScale: 1,
	},
	report: {
		font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif",
		headingFont: "Georgia, 'Times New Roman', Times, serif",
		lineHeight: 1.6,
		paragraphGap: '0.75em',
		text: '#1f2328',
		accent: '#1d4e89',
		justify: false,
		headingScale: 1.05,
		fontScale: 1,
	},
	large: {
		font: "Verdana, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
		headingFont: "Verdana, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
		lineHeight: 1.75,
		paragraphGap: '1em',
		text: '#000000',
		accent: '#0b4fae',
		justify: false,
		headingScale: 0.95,
		fontScale: 1.35,
	},
};

/** Report: a rule under level-1 and level-2 headings, in the accent colour. */
function styleExtras(style: ExportStyle, accent: string): string {
	if (style !== 'report') return '';
	return `h1, h2 { color: ${accent}; border-bottom: 1px solid color-mix(in srgb, ${accent} 35%, #fff); padding-bottom: 0.2em; }`;
}

export function buildCss(o: ExportOptions, ctx: PrintContext = {}): string {
	const s = STYLES[o.style];
	const h = (em: number): string => `${(em * s.headingScale).toFixed(2)}em`;
	return `
${pageCss(o, ctx)}
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${s.font}; font-size: ${Math.round(o.fontSize * s.fontScale * 10) / 10}px; line-height: ${s.lineHeight}; color: ${s.text}; background: #fff; overflow-wrap: break-word; }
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
${styleExtras(o.style, s.accent)}
${documentCss(o, s)}`;
}

/**
 * Font size for the watermark, as a percentage of the width between the left
 * and right margins, so the text spans the page diagonal whatever the paper
 * size: short text is capped, long text shrinks to fit.
 */
export function watermarkFontVw(text: string): number {
	const length = Math.max(1, Array.from(text).length);
	return Math.round(Math.min(24, 165 / length) * 10) / 10;
}

const mm = (n: number): number => Math.round(n * 100) / 100;

/**
 * The watermark for one page shape: an SVG as large as the paper, with the
 * text turned and centred between the margins.
 */
export function watermarkSvg(text: string, paper: { width: number; height: number }, m: Margins): string {
	const width = Math.max(1, paper.width - m.left - m.right);
	const x = mm(m.left + width / 2);
	const y = mm(m.top + Math.max(1, paper.height - m.top - m.bottom) / 2);
	const size = mm((watermarkFontVw(text) / 100) * width);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.width}mm" height="${paper.height}mm" viewBox="0 0 ${paper.width} ${paper.height}"><text x="${x}" y="${y}" dy="0.35em" text-anchor="middle" transform="rotate(-35 ${x} ${y})" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${size}" fill="rgba(0,0,0,0.09)">${escapeHtml(text)}</text></svg>`;
}

/**
 * The watermark is an image in the page's top-left corner margin box (D-39).
 * The box starts at the paper's corner and the image runs out of it over the
 * whole page, so every page gets a watermark fitted to its own shape: a
 * turned page and the title page too. It sits over the text, faint enough to
 * read through, because under the text it would be hidden by code blocks,
 * callouts and images.
 */
function watermarkBox(text: string, paper: { width: number; height: number }, m: Margins): string {
	if (!text) return '';
	return ` @top-left-corner { content: url("data:image/svg+xml,${encodeURIComponent(watermarkSvg(text, paper, m))}"); vertical-align: top; text-align: left; }`;
}

/** Wraps rendered note HTML in a complete page that loads nothing from the network. */
export function buildDocument(bodyHtml: string, title: string, o: ExportOptions, extraCss = '', customCss = '', ctx: PrintContext = {}): string {
	return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${EXPORT_CSP}">
<title>${escapeHtml(title)}</title>
<style>${buildCss(o, { title, ...ctx })}</style>${extraCss.trim() ? `\n<style>${safeStyleText(extraCss)}</style>` : ''}${customCss.trim() ? `\n<style>${safeStyleText(customCss)}</style>` : ''}
</head><body><div class="lumin-export">${bodyHtml}</div></body></html>`;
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
	/** The document title, for `{{title}}`. Defaults to `file`. */
	title?: string;
	/** The note's name, for `{{file}}`. Defaults to `title`. */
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
 * A CSS string literal that is safe inside a <style> element: quotes and
 * backslashes escaped, line breaks turned into spaces, and `<` written as
 * `\3C ` so the text can't close the element.
 */
export function cssString(s: string): string {
	return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\f]+/g, ' ').replace(/</g, '\\3C ')}"`;
}

/**
 * Header or footer text as a CSS `content` value for a page margin box.
 * `{{current}}` and `{{total}}` become the page counters; `{{title}}`,
 * `{{file}}` and `{{date}}` are filled in from `ctx`.
 */
export function marginContent(format: string, ctx: PrintContext = {}): string {
	const title = ctx.title ?? ctx.file ?? '';
	const file = ctx.file ?? ctx.title ?? '';
	return format
		.split(/(\{\{(?:current|total|title|file|date)\}\})/)
		.map((part) => {
			if (part === '{{current}}') return 'counter(page)';
			if (part === '{{total}}') return 'counter(pages)';
			if (part === '{{title}}') return cssString(title);
			if (part === '{{file}}') return cssString(file);
			if (part === '{{date}}') return cssString(ctx.date ?? '');
			return part === '' ? '' : cssString(part);
		})
		.filter((p) => p !== '')
		.join(' ');
}

const MARGIN_BOX_STYLE = "font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 8px; color: #57606a;";
const NO_MARGINS: Margins = { top: 0, right: 0, bottom: 0, left: 0 };
const BOXES = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;

/**
 * Page size, margins, header and footer as CSS `@page` rules (D-38). The
 * header and footer are page margin boxes, so a page can turn them off (the
 * title page) or change orientation (`/// landscape`) and keep them. When the
 * footer text and the page number share a side they are joined with " · ".
 */
export function pageCss(o: ExportOptions, ctx: PrintContext = {}): string {
	const m = effectiveMargins(o);
	const slots: Record<string, string[]> = {};
	const put = (edge: 'top' | 'bottom', a: Alignment, content: string): void => {
		const key = `${edge}-${a === 'center' ? 'center' : a}`;
		(slots[key] ??= []).push(content);
	};
	if (hasHeader(o)) put('top', o.headerAlign, marginContent(o.headerText.trim(), ctx));
	if (o.footerText.trim()) put('bottom', o.footerAlign, marginContent(o.footerText.trim(), ctx));
	if (o.pageNumbers) put('bottom', o.pageNumberAlign, marginContent(o.pageNumberFormat, ctx));
	const boxes = BOXES.filter((b) => slots[b])
		.map((b) => `@${b} { content: ${slots[b]!.join(' " · " ')}; ${MARGIN_BOX_STYLE} }`)
		.join(' ');
	const size = o.pageSize;
	const none = BOXES.map((b) => `@${b} { content: none; }`).join(' ');
	const text = watermarkOf(o);
	const paper = paperOf(o);
	const turned = (landscape: boolean): { width: number; height: number } => paperOf({ pageSize: size, landscape });
	return [
		`@page { size: ${size} ${o.landscape ? 'landscape' : 'portrait'}; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${boxes ? ` ${boxes}` : ''}${watermarkBox(text, paper, m)} }`,
		`@page lumin-landscape { size: ${size} landscape;${watermarkBox(text, turned(true), m)} }`,
		`@page lumin-portrait { size: ${size} portrait;${watermarkBox(text, turned(false), m)} }`,
		`@page lumin-cover { margin: 0; ${none}${watermarkBox(text, paper, NO_MARGINS)} }`,
	].join('\n');
}

/** Title page, contents page and orientation runs. */
function documentCss(o: ExportOptions, s: StyleSpec): string {
	const paper = paperOf(o);
	return [
		// The title page has no margins, so it pads itself; 1 mm short of the paper so it never spills onto a second page.
		`.${COVER_CLASS} { page: lumin-cover; box-sizing: border-box; height: ${paper.height - 1}mm; padding: 0 ${Math.max(o.margins.left, 20)}mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; break-after: page; }`,
		`.${COVER_CLASS}-title { font-family: ${s.headingFont}; font-size: 2.6em; font-weight: bold; line-height: 1.2; color: ${s.text}; }`,
		`.${COVER_CLASS}-subtitle { font-size: 1.35em; color: #57606a; margin-top: 0.6em; }`,
		`.${COVER_CLASS}-author { font-size: 1.1em; margin-top: 3em; }`,
		`.${COVER_CLASS}-date { font-size: 1em; color: #57606a; margin-top: 0.5em; }`,
		`.${TOC_CLASS} { break-after: page; }`,
		`.${TOC_CLASS}-title { font-family: ${s.headingFont}; font-size: 1.6em; font-weight: bold; margin-bottom: 0.8em; }`,
		`.${TOC_CLASS} ol { list-style: none; margin: 0; padding-left: 0; }`,
		`.${TOC_CLASS} ol ol { padding-left: 1.4em; }`,
		`.${TOC_CLASS} li { margin: 0.3em 0; }`,
		`.${TOC_CLASS} > ol > li > a { font-weight: 600; }`,
		`.${TOC_CLASS} a { color: ${s.text}; text-decoration: none; }`,
		`.lumin-landscape { page: lumin-landscape; }`,
		`.lumin-portrait { page: lumin-portrait; }`,
		`.${ORIENT_CLASS} { display: none; }`,
	].join('\n');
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

/**
 * Options for Electron's printToPDF. Size, margins, header and footer all come
 * from the page's own `@page` rules (see pageCss), which Chromium follows over
 * these margins; Chromium's header and footer templates are not used (D-38).
 */
export function printOptions(o: ExportOptions): PrintOptions {
	const m = effectiveMargins(o);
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
		displayHeaderFooter: false,
		headerTemplate: '<span></span>',
		footerTemplate: '<span></span>',
		preferCSSPageSize: true,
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
