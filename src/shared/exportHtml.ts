import { PAGE_BREAK_CLASS } from './exportMarkdown';
import { COVER_CLASS, TOC_CLASS } from './documentParts';
import { ORIENT_CLASS } from './exportMarkdown';
import { type Alignment, type ExportOptions, type ExportStyle, type Margins, effectiveMargins, paperOf, watermarkOf } from './exportOptions';
import { CODE_LINE_CLASS } from './codeBlocks';
import { escapeHtml } from './html';
import { LONG_DOCUMENT_CSS } from './longDocuments';
import { BASE_CSS } from './baseDocument';
import { CANVAS_CSS } from './canvasDocument';
import { PLUGIN_CSS } from './pluginContent';
import { PROPERTIES_CSS } from './noteProperties';
import { longPageCss } from './longPage';
import { type HeaderImage, coverImageCss, headerImageSize, headerImageUrl } from './headerImage';
import { type FontRole, SNIPPET_BODY_CLASS, SNIPPET_NOTE_CLASS, lookCss, snippetVariablesCss } from './look';

export { escapeHtml };

/**
 * Builds the standalone HTML page that is printed to PDF, and the print
 * options for Chromium's `printToPDF`. Pure string work, no Obsidian.
 *
 * The page carries a Content-Security-Policy that blocks every network load
 * (images must be inlined as data: URLs), so exporting never sends anything.
 * Only when the user turns on images from the web may the page load images,
 * and nothing else, from https: and http: addresses.
 */

export const EXPORT_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

/** The policy when the user allowed images from the web. */
export const EXPORT_CSP_WEB_IMAGES = "default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; font-src data:";

const MM_PER_INCH = 25.4;

/**
 * Headings inside embedded notes are printed as `<div>`s with this class (and
 * `-1` … `-6` for the level), so they look like headings but aren't bookmarked.
 *
 * All headings also get `overflow: clip`: with `break-after: avoid`, Chromium
 * tags a heading that is pushed to the next page twice, and its bookmark reads
 * "4. Callouts4. Callouts". Clipping stops that without changing the layout.
 * It replaced `contain: paint`, which did the same but put every heading's
 * text after its section's text when the PDF is copied or read aloud
 * (checked in Electron 45 / Chromium 156).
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

/**
 * Field marks: a blank line to write on, sized for what goes there, or a
 * square for a checkbox. The empty link inside, when the PDF gets form fields,
 * covers the box exactly, so the field lands where the line is.
 */
const FIELD_CSS = `.lumin-field { display: inline-block; position: relative; box-sizing: border-box; max-width: 100%; margin: 0 0.15em; vertical-align: baseline; border-bottom: 0.75pt solid currentColor; }
.lumin-field-signature { width: 180pt; height: 36pt; } .lumin-field-initials { width: 54pt; height: 30pt; }
.lumin-field-text { width: 160pt; height: 18pt; } .lumin-field-date { width: 90pt; height: 18pt; }
.lumin-field-checkbox { width: 10pt; height: 10pt; border: 0.75pt solid currentColor; vertical-align: -1pt; }
.lumin-field-link { position: absolute; left: 0; top: 0; right: 0; bottom: 0; }`;

/** Report: a rule under level-1 and level-2 headings, in the accent colour. */
function styleExtras(style: ExportStyle, accent: string): string {
	// Captions and numbers follow the style: italic captions in the formal style, accent-coloured numbers in the report style.
	if (style === 'formal') return '.lumin-caption { font-style: italic; color: inherit; } .lumin-caption-number { font-style: normal; }';
	if (style !== 'report') return '';
	return `h1, h2 { color: ${accent}; border-bottom: 1px solid color-mix(in srgb, ${accent} 35%, #fff); padding-bottom: 0.2em; }
.lumin-caption-number, .lumin-heading-number { color: ${accent}; }`;
}

const HEADINGS = `h1, h2, h3, h4, h5, h6, .${EMBED_HEADING_CLASS}`;
const TITLES = `.${COVER_CLASS}-title, .${TOC_CLASS}-title`;
const CODE_FONT = "Menlo, Consolas, 'Courier New', monospace";

/** The style with the export's own fonts, line height and alignment put in. Its fonts stay behind them, for characters they don't have. */
function styleFor(o: ExportOptions, fonts: PrintContext['fonts'] = {}): StyleSpec {
	const s = STYLES[o.style];
	const before = (font: string | undefined, own: string): string => (font ? `${font}, ${own}` : own);
	// In a style with one font for everything, the headings follow the body font.
	const heading = fonts.heading ?? (s.headingFont === s.font ? fonts.body : undefined);
	return {
		...s,
		font: before(fonts.body, s.font),
		headingFont: before(heading, s.headingFont),
		lineHeight: o.lineHeight ?? s.lineHeight,
		justify: o.textAlign === 'style' ? s.justify : o.textAlign === 'justify',
	};
}

/** The colour of each heading level, from the style or the export's own. */
function headingColors(o: ExportOptions, s: StyleSpec): string[] {
	return [1, 2, 3, 4, 5, 6].map((level) => (o.headingColor !== '' ? o.headingColor : level === 6 ? '#57606a' : o.style === 'report' && level <= 2 ? s.accent : 'inherit'));
}

export function buildCss(o: ExportOptions, ctx: PrintContext = {}): string {
	const s = styleFor(o, ctx.fonts);
	const codeFont = ctx.fonts?.code ? `${ctx.fonts.code}, ${CODE_FONT}` : CODE_FONT;
	const h = (em: number): string => `${(em * s.headingScale).toFixed(2)}em`;
	return `
${pageCss(o, ctx)}
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${s.font}; font-size: ${Math.round(o.fontSize * s.fontScale * 10) / 10}px; line-height: ${s.lineHeight}; color: ${s.text}; background: #fff; overflow-wrap: break-word; }
p, ul, ol, blockquote, table, pre, .callout { margin: 0 0 ${s.paragraphGap}; }
p { text-align: ${s.justify ? 'justify' : 'start'}; orphans: 3; widows: 3; }
${HEADINGS} { font-family: ${s.headingFont}; font-weight: bold; line-height: 1.25; margin: 1.2em 0 0.5em; break-after: avoid; page-break-after: avoid; overflow: clip; }
h1, .${EMBED_HEADING_CLASS}-1 { font-size: ${h(1.8)}; } h2, .${EMBED_HEADING_CLASS}-2 { font-size: ${h(1.45)}; } h3, .${EMBED_HEADING_CLASS}-3 { font-size: ${h(1.2)}; } h4, .${EMBED_HEADING_CLASS}-4 { font-size: ${h(1.1)}; } h5, .${EMBED_HEADING_CLASS}-5 { font-size: ${h(1)}; } h6, .${EMBED_HEADING_CLASS}-6 { font-size: ${h(0.95)}; color: #57606a; }
body > :first-child, .lumin-export > :first-child, .lumin-export > .lumin-anchor:first-child + * { margin-top: 0; }
.lumin-anchor { height: 0; margin: 0; } .lumin-anchor-link { position: absolute; width: 0; height: 0; overflow: hidden; }
a { color: ${s.accent}; text-decoration: underline; }
a.tag { text-decoration: none; font-size: 0.88em; padding: 0.1em 0.55em; border-radius: 2em; background: color-mix(in srgb, ${s.accent} 10%, transparent); white-space: nowrap; }
img, svg { max-width: 100%; height: auto; break-inside: avoid; }
hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.2em 0; }
blockquote { border-left: 3px solid #d0d7de; padding: 0.1em 0 0.1em 1em; color: #57606a; }
/* Keep short blocks on one page. Chromium still splits a block taller than the page, so long ones aren't cut off. */
blockquote, li:not(:has(ul, ol)), mjx-container[display="true"], .math-block, .lumin-properties { break-inside: avoid; }
/* Right-to-left text. Obsidian marks blocks dir="auto"; lists and quotes stay left to right, so their marks move here. */
li:dir(rtl) { margin-right: 1.5em; }
blockquote:has(> :first-child:dir(rtl)) { border-left: 0; border-right: 3px solid #d0d7de; padding: 0.1em 1em 0.1em 0; }
code { font-family: ${codeFont}; font-size: 0.88em; background: rgba(31, 35, 40, 0.05); padding: 0.1em 0.3em; border-radius: 3px; }
pre { background: rgba(31, 35, 40, 0.04); padding: 0.8em 1em; border-radius: 4px; white-space: pre-wrap; break-inside: avoid; tab-size: 4; }
pre code { background: none; padding: 0; }
${codeCss(o)}
kbd { font-family: ${codeFont}; font-size: 0.85em; padding: 0.05em 0.4em; border: 1px solid #d0d7de; border-bottom-width: 2px; border-radius: 4px; background: rgba(31, 35, 40, 0.04); white-space: nowrap; }
${TOKEN_CSS}
table { border-collapse: collapse; width: 100%; break-inside: auto; }
tr { break-inside: avoid; }
th, td { border: 1px solid #d0d7de; padding: 0.35em 0.6em; text-align: start; vertical-align: top; }
th[align=center], td[align=center] { text-align: center; } th[align=right], td[align=right] { text-align: right; }
th { background: rgba(31, 35, 40, 0.05); }
ul.contains-task-list, ul:has(> li > input[type=checkbox]) { list-style: none; padding-left: 1.2em; }
.callout { --lumin-callout: ${CALLOUT_COLORS.note}; border-left: 3px solid rgb(var(--lumin-callout)); background: color-mix(in srgb, rgb(var(--lumin-callout)) 8%, transparent); padding: 0.6em 0.9em; break-inside: avoid; }
${calloutTypeCss()}
.callout-title { display: flex; align-items: center; gap: 0.4em; font-weight: 600; color: rgb(var(--lumin-callout)); margin-bottom: 0.3em; }
.callout-icon { display: flex; flex: none; } .callout-icon svg { width: 1.1em; height: 1.1em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.callout-fold { display: none; }
.callout-content { display: block !important; color: ${s.text}; }.lumin-missing-image { font-style: italic; color: #57606a; }
${FIELD_CSS}
${LONG_DOCUMENT_CSS}
${CANVAS_CSS}
${BASE_CSS}
${PLUGIN_CSS}
${PROPERTIES_CSS}
.${PAGE_BREAK_CLASS} { break-after: page; page-break-after: always; height: 0; margin: 0; }
${styleExtras(o.style, s.accent)}
${documentCss(o, s)}
${coverHeaderImage(o, ctx)}
${ctx.snippetCss === undefined ? '' : snippetVariablesCss(headingColors(o, s), s, EMBED_HEADING_CLASS)}
${lookCss(o, HEADINGS, TITLES, CALLOUT_ALIASES)}${ctx.longPageMm === undefined ? '' : `\n${longPageCss(COVER_CLASS)}`}`;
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

/** How the watermark looks. */
export interface WatermarkLook {
	text: string;
	/** `#rrggbb`. */
	color: string;
	/** 0 to 1. */
	opacity: number;
	/** Degrees; positive rises from left to right. */
	angle: number;
	/** An image as a `data:` URL, printed in the middle of the page. */
	image?: string;
}

/** The watermark as the options ask for it, or null for none. `image` is the vault image as a data: URL. */
export function watermarkLook(o: ExportOptions, image?: string): WatermarkLook | null {
	const text = watermarkOf(o);
	if (!text && !image) return null;
	const look: WatermarkLook = { text, color: o.watermarkColor, opacity: o.watermarkOpacity / 100, angle: o.watermarkAngle };
	return image ? { ...look, image } : look;
}

/** The share of the space between the margins a watermark image may fill, each way. */
const WATERMARK_IMAGE_SHARE = 0.6;
/** cos 35°: the text was first sized for 35°, and keeps that size there. */
const COS_35 = 0.8192;

/**
 * The watermark for one page shape: an SVG as large as the paper, with the
 * text turned and centred between the margins, and the image (if any) in the
 * middle. The text is sized to the line through the middle at its angle.
 */
export function watermarkSvg(look: WatermarkLook, paper: { width: number; height: number }, m: Margins): string {
	const width = Math.max(1, paper.width - m.left - m.right);
	const height = Math.max(1, paper.height - m.top - m.bottom);
	const x = mm(m.left + width / 2);
	const y = mm(m.top + height / 2);
	const rad = (Math.abs(look.angle) * Math.PI) / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	const span = Math.min(cos > 1e-6 ? width / cos : Infinity, sin > 1e-6 ? height / sin : Infinity) * COS_35;
	const size = mm(Math.min(0.24 * Math.max(width, height), (watermarkFontVw(look.text) / 100) * span));
	const parts: string[] = [];
	if (look.image) {
		const w = mm(width * WATERMARK_IMAGE_SHARE);
		const h = mm(height * WATERMARK_IMAGE_SHARE);
		parts.push(`<image href="${escapeHtml(look.image)}" x="${mm(x - w / 2)}" y="${mm(y - h / 2)}" width="${w}" height="${h}" opacity="${look.opacity}" preserveAspectRatio="xMidYMid meet"/>`);
	}
	if (look.text) {
		parts.push(
			`<text x="${x}" y="${y}" dy="0.35em" text-anchor="middle" transform="rotate(${-look.angle} ${x} ${y})" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${look.color}" fill-opacity="${look.opacity}">${escapeHtml(look.text)}</text>`,
		);
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.width}mm" height="${paper.height}mm" viewBox="0 0 ${paper.width} ${paper.height}">${parts.join('')}</svg>`;
}

/**
 * The watermark is an image in the page's top-left corner margin box.
 * The box starts at the paper's corner and the image runs out of it over the
 * whole page, so every page gets a watermark fitted to its own shape: a
 * turned page and the title page too. Chromium paints it under the page's
 * content, so code blocks, tables, callouts and tags have see-through
 * backgrounds (they look the same on white paper) and it shows through them;
 * only images cover it (found in the 0.6.0 checks).
 */
function watermarkBox(look: WatermarkLook | null, paper: { width: number; height: number }, m: Margins): string {
	if (!look) return '';
	return ` @top-left-corner { content: url("data:image/svg+xml,${encodeURIComponent(watermarkSvg(look, paper, m))}"); vertical-align: top; text-align: left; }`;
}

/**
 * Code blocks. Each block carries its longest line (`--lumin-cols`)
 * and the digits of its line count (`--lumin-digits`), see codeBlocks.ts.
 * "Shrink to fit" makes a block's text smaller until its longest line fits,
 * down to a floor; lines still too long then wrap. Line numbers are drawn
 * beside each line, so long lines wrap under their own text.
 */
function codeCss(o: ExportOptions): string {
	const out: string[] = [];
	if (o.codeWrap === 'shrink') {
		const cols = o.codeLineNumbers ? '(var(--lumin-cols, 1) + var(--lumin-digits, 1) + 2)' : 'var(--lumin-cols, 1)';
		out.push(`pre { container-type: inline-size; } pre > code { font-size: max(5px, min(0.88em, calc(100cqw / (${cols} * 0.61)))); }`);
	}
	if (o.codeLineNumbers) {
		out.push(
			`pre > code { counter-reset: lumin-line; } .${CODE_LINE_CLASS} { display: block; position: relative; padding-left: calc((var(--lumin-digits, 1) + 2) * 1ch); }`,
			`.${CODE_LINE_CLASS}::before { counter-increment: lumin-line; content: counter(lumin-line); position: absolute; left: 0; width: calc(var(--lumin-digits, 1) * 1ch); text-align: right; color: #8c959f; }`,
		);
	}
	return out.join('\n');
}

/** A language tag such as `en`, `vi` or `pt-BR`, or null when `v` isn't one. */
export function languageTag(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	const t = v.trim().replace(/_/g, '-');
	return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/.test(t) ? t : null;
}

/** Wraps rendered note HTML in a complete page that loads nothing from the network. */
export function buildDocument(bodyHtml: string, title: string, o: ExportOptions, extraCss = '', customCss = '', ctx: PrintContext = {}): string {
	const lang = languageTag(ctx.lang);
	const style = (css: string | undefined): string => (css?.trim() ? `\n<style>${safeStyleText(css)}</style>` : '');
	const snippets = ctx.snippetCss !== undefined;
	const css = buildCss(o, { title, ...ctx });
	return `<!doctype html>
<html${lang ? ` lang="${lang}"` : ''}><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${ctx.webImages ? EXPORT_CSP_WEB_IMAGES : EXPORT_CSP}">
<title>${escapeHtml(title)}</title>
<style>${css}\n${marginImagesCss(css)}</style>${style(ctx.fontCss)}${style(extraCss)}${style(ctx.snippetCss)}${style(customCss)}
</head><body${snippets ? ` class="${SNIPPET_BODY_CLASS}"` : ''}><div class="lumin-export${snippets ? ` ${SNIPPET_NOTE_CLASS}` : ''}">${bodyHtml}</div></body></html>`;
}

/**
 * Loads the images of the page margins (the header image, the watermark) with
 * the page itself. Chromium only asks for them when it lays out the printed
 * pages, and Electron's `printToPDF` doesn't wait for them, so they were
 * missing from the PDF. The box takes no room and isn't drawn.
 */
function marginImagesCss(css: string): string {
	const urls = new Set<string>();
	for (const rule of css.split('\n')) if (rule.startsWith('@page')) for (const m of rule.matchAll(/url\("data:[^"]*"\)/g)) urls.add(m[0]);
	return urls.size === 0 ? '' : `html::before { content: ${Array.from(urls).join(' ')}; position: absolute; width: 0; height: 0; overflow: hidden; visibility: hidden; }`;
}

/** CSS text that can't close its <style> element early. */
export function safeStyleText(css: string): string {
	return css.replace(/<\/(style)/gi, '<\\/$1');
}

/**
 * The file a MathJax `@font-face` rule loads, as a path inside Obsidian's app
 * (`lib/mathjax/…/mjx-tex-n.woff2`), or null when the rule loads something
 * else. Only WOFF2 files under `lib/mathjax/` are accepted.
 */
export function mathFontPath(rule: string): string | null {
	const url = /src\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/i.exec(rule)?.[1];
	if (!url) return null;
	let path: string;
	try {
		path = decodeURIComponent(new URL(url, 'app://obsidian.md/').pathname);
	} catch {
		return null;
	}
	const at = path.indexOf('/lib/mathjax/');
	if (at < 0) return null;
	const rel = path.slice(at + 1);
	return /^lib\/mathjax\/[A-Za-z0-9_\-/]+\.woff2$/.test(rel) && !rel.includes('//') ? rel : null;
}

/**
 * Keeps the CSS rules MathJax needs to lay out math (fractions, roots, sub- and
 * superscripts). A `@font-face` rule loads its font from Obsidian's app, which
 * the export page can't do; when `fonts` has that font (base64, by
 * mathFontPath), the rule is kept with the font inlined as a `data:` URL
 *. Other `@font-face` rules are dropped. When no font could be inlined,
 * MATH_FONT_FALLBACK picks a serif font and restores the italics and bold
 * those fonts carried.
 */
export function mathCss(rules: readonly string[], fonts: ReadonlyMap<string, string> = new Map()): string {
	let inlined = 0;
	const kept: string[] = [];
	for (const r of rules) {
		if (!/^\s*@font-face\b/i.test(r)) {
			kept.push(r);
			continue;
		}
		const path = mathFontPath(r);
		const data = path ? fonts.get(path) : undefined;
		if (!data) continue;
		inlined++;
		kept.push(r.replace(/src\s*:[^;}]*/i, `src: url("data:font/woff2;base64,${data}") format("woff2")`));
	}
	if (!kept.some((r) => !/^\s*@font-face\b/i.test(r))) return '';
	return (inlined > 0 ? kept : [...kept, MATH_FONT_FALLBACK]).join('\n');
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
	/** The page total for `{{total}}`, when it leaves pages out and was found by a first print. */
	total?: number;
	/** The document's language, from the note's properties. */
	lang?: string;
	/** The watermark image as a `data:` URL. */
	watermarkImage?: string;
	/** The user allowed images from the web, so the page may load them. */
	webImages?: boolean;
	/** The note's properties as text, by lower-case name, for `{{prop:name}}`. */
	properties?: Readonly<Record<string, string>>;
	/** One long page of this height in mm, instead of the paper's (see longPage.ts). */
	longPageMm?: number;
	/** The export's own fonts as CSS `font-family` lists, for the parts that have one. */
	fonts?: Partial<Record<FontRole, string>>;
	/** The `@font-face` rules of fonts from the vault, with the files inside. */
	fontCss?: string;
	/** The chosen CSS snippets. Set (even to nothing) when any is chosen. */
	snippetCss?: string;
	/** The header image, loaded. */
	headerImage?: HeaderImage;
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
 * `{{file}}`, `{{date}}` and `{{prop:name}}` are filled in from `ctx`. A
 * property the note doesn't have prints nothing.
 */
export function marginContent(format: string, ctx: PrintContext = {}): string {
	const title = ctx.title ?? ctx.file ?? '';
	const file = ctx.file ?? ctx.title ?? '';
	return format
		.split(/(\{\{(?:current|total|title|file|date|prop:[^{}]+)\}\})/)
		.map((part) => {
			const prop = /^\{\{prop:([^{}]+)\}\}$/.exec(part);
			if (prop) return cssString(ctx.properties?.[prop[1]!.trim().toLowerCase()] ?? '');
			if (part === '{{current}}') return 'counter(page)';
			if (part === '{{total}}') return ctx.total === undefined ? 'counter(pages)' : cssString(String(ctx.total));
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
 * Page size, margins, header and footer as CSS `@page` rules. The
 * header and footer are page margin boxes, so a page can turn them off (the
 * title page) or change orientation (`/// landscape`) and keep them. When the
 * footer text and the page number share a side they are joined with " · ".
 *
 * Page 1 is the first page, or the page after the title page or the contents
 *: those pages set the page counter back to 0, and the contents then
 * prints its header and footer without the page number.
 */
export function pageCss(o: ExportOptions, ctx: PrintContext = {}): string {
	const m = effectiveMargins(o);
	const full = marginSlots(o, ctx, true);
	const boxes = BOXES.filter((b) => full[b])
		.map((b) => `@${b} { content: ${full[b]!}; ${MARGIN_BOX_STYLE} }`)
		.join(' ');
	const look = watermarkLook(o, ctx.watermarkImage);
	if (ctx.longPageMm !== undefined) {
		const long = { width: paperOf(o).width, height: ctx.longPageMm };
		return `@page { size: ${long.width}mm ${long.height}mm; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${watermarkBox(look, long, m)} }`;
	}
	const size = o.pageSize;
	const none = BOXES.map((b) => `@${b} { content: none; }`).join(' ');
	const paper = paperOf(o);
	const turned = (landscape: boolean): { width: number; height: number } => paperOf({ pageSize: size, landscape });
	// Named pages take the default page's watermark; only a page of another shape needs its own.
	const reset = o.pageNumbersFrom === 'first-page' ? '' : ' counter-reset: page 0;';
	const rules = [
		`@page { size: ${size} ${o.landscape ? 'landscape' : 'portrait'}; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${boxes ? ` ${boxes}` : ''}${watermarkBox(look, paper, m)} }`,
		`@page lumin-landscape { size: ${size} landscape;${o.landscape ? '' : watermarkBox(look, turned(true), m)} }`,
		`@page lumin-portrait { size: ${size} portrait;${o.landscape ? watermarkBox(look, turned(false), m) : ''} }`,
		`@page lumin-cover { margin: 0;${reset} ${none}${watermarkBox(look, paper, NO_MARGINS)} }`,
	];
	// On the first page only. A title page shows it itself (coverHeaderImage).
	if (ctx.headerImage && o.headerImagePages === 'first' && !o.titlePage) {
		const box = `top-${o.headerImageAlign}` as const;
		rules.push(`@page :first { @${box} { content: ${marginSlots(o, ctx, true, true)[box]!}; ${MARGIN_BOX_STYLE} } }`);
	}
	if (o.pageNumbersFrom === 'after-contents') {
		const front = marginSlots(o, ctx, false);
		const changed = BOXES.filter((b) => full[b] !== front[b])
			.map((b) => (front[b] ? `@${b} { content: ${front[b]}; ${MARGIN_BOX_STYLE} }` : `@${b} { content: none; }`))
			.join(' ');
		rules.push(`@page ${FRONT_PAGE} {${reset}${changed ? ` ${changed}` : ''} }`);
	}
	return rules.join('\n');
}

/** The header image at its printed size, or null when there is none. */
function headerImageOf(o: ExportOptions, ctx: PrintContext): { url: string; size: { width: number; height: number } } | null {
	if (!ctx.headerImage || o.headerImage === '') return null;
	const size = headerImageSize(ctx.headerImage.ratio, effectiveMargins(o), paperOf(o).width);
	return { url: headerImageUrl(ctx.headerImage, size), size };
}

/** The header image on the title page, when it is only for the first page. */
function coverHeaderImage(o: ExportOptions, ctx: PrintContext): string {
	const image = o.titlePage && o.headerImagePages === 'first' ? headerImageOf(o, ctx) : null;
	return image ? coverImageCss(COVER_CLASS, image.url, o.headerImageAlign, effectiveMargins(o), image.size) : '';
}

/** The margin boxes' contents by box name, with or without the page number. `firstPage` adds an image that is only on that page. */
function marginSlots(o: ExportOptions, ctx: PrintContext, withNumber: boolean, firstPage = false): Partial<Record<(typeof BOXES)[number], string>> {
	const slots: Record<string, string[]> = {};
	const put = (edge: 'top' | 'bottom', a: Alignment, content: string): void => {
		const key = `${edge}-${a === 'center' ? 'center' : a}`;
		(slots[key] ??= []).push(content);
	};
	const image = o.headerImagePages === 'all' || firstPage ? headerImageOf(o, ctx) : null;
	const text = o.headerText.trim() === '' ? '' : marginContent(o.headerText.trim(), ctx);
	if (image && text && o.headerAlign === o.headerImageAlign) {
		// On the same side: the image on the outside, the text next to it.
		put('top', o.headerAlign, o.headerAlign === 'right' ? `${text} "\\2002" ${image.url}` : `${image.url} "\\2002" ${text}`);
	} else {
		if (image) put('top', o.headerImageAlign, image.url);
		if (text) put('top', o.headerAlign, text);
	}
	if (o.footerText.trim()) put('bottom', o.footerAlign, marginContent(o.footerText.trim(), ctx));
	if (o.pageNumbers && withNumber) put('bottom', o.pageNumberAlign, marginContent(o.pageNumberFormat, ctx));
	const out: Partial<Record<(typeof BOXES)[number], string>> = {};
	for (const b of BOXES) if (slots[b]) out[b] = slots[b].join(' " · " ');
	return out;
}

/** The named page of the contents when it isn't counted. */
export const FRONT_PAGE = 'lumin-front';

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
		`.${TOC_CLASS} { break-after: page;${o.pageNumbersFrom === 'after-contents' ? ` page: ${FRONT_PAGE};` : ''} }`,
		`.${TOC_CLASS}-title { font-family: ${s.headingFont}; font-size: 1.6em; font-weight: bold; margin-bottom: 0.8em; }`,
		`.${TOC_CLASS} ol { list-style: none; margin: 0; padding-left: 0; }`,
		`.${TOC_CLASS} ol ol { padding-left: 1.4em; }`,
		`.${TOC_CLASS} li { margin: 0.3em 0; }`,
		`.${TOC_CLASS} > ol > li > a { font-weight: 600; }`,
		`.${TOC_CLASS} a { color: ${s.text}; text-decoration: none; }`,
		`.${TOC_CLASS} a:has(.${TOC_CLASS}-page) { display: flex; align-items: baseline; }`,
		`.${TOC_CLASS}-text { flex: 0 1 auto; }`,
		`.${TOC_CLASS}-leader { flex: 1 1 1em; min-width: 1em; margin: 0 0.4em; border-bottom: 1px dotted #b0b7bf; }`,
		`.${TOC_CLASS}-page { flex: none; min-width: 2.2em; text-align: right; font-variant-numeric: tabular-nums; font-weight: normal; }`,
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
 * these margins; Chromium's header and footer templates are not used.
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
		// Always tagged: screen readers and copied text need the structure, bookmarks or not.
		generateTaggedPDF: true,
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
