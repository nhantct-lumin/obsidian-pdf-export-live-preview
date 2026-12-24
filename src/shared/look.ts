/**
 * How the text looks beyond the style: fonts, paragraphs, colours and the
 * user's CSS snippets. Pure parsing and CSS, no Obsidian imports.
 */
import type { ExportOptions } from './exportOptions';

/** A colour as `#rrggbb` in lower case (`#abc` is widened), or the fallback. */
export function hexColor(v: unknown, fallback: string): string {
	if (typeof v !== 'string') return fallback;
	const t = v.trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(t)) return t;
	const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(t);
	return short ? `#${short[1]!.repeat(2)}${short[2]!.repeat(2)}${short[3]!.repeat(2)}` : fallback;
}

/** How paragraphs line up: as the style has it, or always one way. */
export const TEXT_ALIGNS = ['style', 'left', 'justify'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export const MIN_LINE_HEIGHT = 1;
export const MAX_LINE_HEIGHT = 3;
export const MAX_PARAGRAPH_GAP = 3;
export const MAX_PARAGRAPH_INDENT = 5;

// ---------------------------------------------------------------- fonts

export const MAX_FONT_NAME = 300;

/** The parts of the text that can have their own font. */
export const FONT_ROLES = ['body', 'heading', 'code'] as const;
export type FontRole = (typeof FONT_ROLES)[number];

/** A font as typed: a name, or the path of a font file in the vault. One line, trimmed. */
export function cleanFont(v: unknown): string {
	if (typeof v !== 'string') return '';
	const t = v.replace(/\s+/g, ' ').trim().slice(0, MAX_FONT_NAME).trim();
	return isFontFile(t) ? t.replace(/\\/g, '/').replace(/^\/+/, '') : t;
}

const FONT_FORMATS: Record<string, { mime: string; format: string }> = {
	ttf: { mime: 'font/ttf', format: 'truetype' },
	otf: { mime: 'font/otf', format: 'opentype' },
	woff: { mime: 'font/woff', format: 'woff' },
	woff2: { mime: 'font/woff2', format: 'woff2' },
};

/** Whether this names a font file rather than an installed font. */
export function isFontFile(font: string): boolean {
	return /\.(ttf|otf|woff2?)$/i.test(font);
}

const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded']);

/** Installed fonts as a CSS list: `Inter, Arial` becomes `"Inter", "Arial"`. Empty when nothing is named. */
export function fontNames(font: string): string {
	return font
		.split(',')
		.map((n) => n.trim().replace(/^["']|["']$/g, '').trim())
		.filter((n) => n !== '')
		.map((n) => (GENERIC_FONTS.has(n.toLowerCase()) ? n.toLowerCase() : `"${n.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\3C ')}"`))
		.join(', ');
}

/** One font file for one weight and slant. */
export interface FontFace {
	/** `400`, `700`, or a range for a variable font. */
	weight: string;
	italic: boolean;
	/** The file's extension, in lower case. */
	extension: string;
	base64: string;
}

/** The name a vault font has inside the page. */
export function fontFamily(role: FontRole): string {
	return `lumin-font-${role}`;
}

export function fontFaceCss(role: FontRole, face: FontFace): string {
	const f = FONT_FORMATS[face.extension];
	if (!f) return '';
	return `@font-face { font-family: "${fontFamily(role)}"; font-weight: ${face.weight}; font-style: ${face.italic ? 'italic' : 'normal'}; font-display: block; src: url("data:${f.mime};base64,${face.base64}") format("${f.format}"); }`;
}

/**
 * The bold and italic files that go with a font file, by the usual naming:
 * `Lora-Regular.ttf` has `Lora-Bold.ttf`, `Lora-Italic.ttf` and
 * `Lora-BoldItalic.ttf`. Paths to look for next to it; any may be missing.
 */
export function fontSiblings(path: string): Array<{ path: string; weight: string; italic: boolean }> {
	const m = /^(.*?)([-_ ]?)(?:regular|book|roman)?\.([a-z0-9]+)$/i.exec(path);
	if (!m) return [];
	const [, stem, sep, ext] = m;
	const seps = sep ? [sep] : ['-', '_', ' ', ''];
	const out: Array<{ path: string; weight: string; italic: boolean }> = [];
	for (const [names, weight, italic] of [[['Bold'], '700', false], [['Italic'], '400', true], [['BoldItalic', 'Bold Italic'], '700', true]] as const) {
		for (const s of seps) for (const n of names) out.push({ path: `${stem}${s}${n}.${ext}`, weight, italic });
	}
	return out;
}

/** The weights a TTF or OTF variable font covers, such as `100 900`, or null for an ordinary font. */
export function variableWeights(data: ArrayBuffer): string | null {
	const v = new DataView(data);
	try {
		const tag = (at: number): string => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));
		const tables = v.getUint16(4);
		for (let i = 0; i < tables; i++) {
			const record = 12 + i * 16;
			if (tag(record) !== 'fvar') continue;
			const table = v.getUint32(record + 8);
			const first = table + v.getUint16(table + 4);
			const count = v.getUint16(table + 8);
			const size = v.getUint16(table + 10);
			for (let a = 0; a < count; a++) {
				const axis = first + a * size;
				if (tag(axis) === 'wght') return `${v.getInt16(axis + 4)} ${v.getInt16(axis + 12)}`;
			}
		}
	} catch {
		// Shorter than its own table says: not a font we can read.
	}
	return null;
}

// ---------------------------------------------------------------- callout colours

const MAX_CALLOUT_COLORS = 40;

/**
 * Callout colours as typed, one form for all: `note: #2f5bd3, tip: #00aa77`.
 * Takes commas, semicolons or lines between them, and a colon, equals sign or
 * space before the colour. Anything that isn't a type and a colour is dropped;
 * a type named twice keeps the last.
 */
export function cleanCalloutColors(v: unknown): string {
	return [...parseCalloutColors(v)].map(([type, color]) => `${type}: ${color}`).join(', ');
}

export function parseCalloutColors(v: unknown): Map<string, string> {
	const out = new Map<string, string>();
	if (typeof v !== 'string') return out;
	for (const item of v.split(/[,;\n]/)) {
		const m = /^\s*([\p{L}\p{N}_-][\p{L}\p{N}_ -]*?)\s*[:=\s]\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\s*$/iu.exec(item);
		if (!m || (out.size >= MAX_CALLOUT_COLORS && !out.has(m[1]!.toLowerCase()))) continue;
		out.set(m[1]!.toLowerCase(), hexColor(m[2], '#000000'));
	}
	return out;
}

/** `#2f5bd3` as `47, 91, 211`. */
export function rgbOf(hex: string): string {
	return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ');
}

/** The callout colour rules. A type's colour also goes to its other names (`warning` to `caution`), unless they have their own. */
function calloutColorCss(colors: string, aliases: Readonly<Record<string, string>>): string {
	const chosen = parseCalloutColors(colors);
	const all = new Map<string, string>();
	for (const [alias, type] of Object.entries(aliases)) if (chosen.has(type)) all.set(alias, chosen.get(type)!);
	for (const [type, color] of chosen) all.set(type, color);
	// Both names of the colour, so a snippet's own `--callout-color` doesn't win over the option.
	return [...all].map(([type, color]) => `.callout[data-callout="${type}"] { --lumin-callout: ${rgbOf(color)}; --callout-color: ${rgbOf(color)}; }`).join('\n');
}

// ---------------------------------------------------------------- the page's CSS

/** The rules for paragraphs and colours that differ from the style. `headings` selects every heading, `titles` the title page's and the contents' titles. */
export function lookCss(o: ExportOptions, headings: string, titles: string, aliases: Readonly<Record<string, string>>): string {
	const out: string[] = [];
	if (o.paragraphGap !== null) out.push(`p:has(+ p) { margin-bottom: ${o.paragraphGap}em; }`);
	if (o.paragraphIndent > 0) out.push(`p + p { text-indent: ${o.paragraphIndent}em; } li p, td p, blockquote p, .callout p { text-indent: 0; }`);
	if (o.headingColor !== '') {
		out.push(
			`${headings}, ${titles}, .lumin-heading-number { color: ${o.headingColor}; }`,
			o.style === 'report' ? `h1, h2 { border-bottom-color: color-mix(in srgb, ${o.headingColor} 35%, #fff); }` : '',
		);
	}
	out.push(calloutColorCss(o.calloutColors, aliases));
	return out.filter((r) => r !== '').join('\n');
}

// ---------------------------------------------------------------- CSS snippets

export const MAX_SNIPPETS = 30;
export const MAX_SNIPPET_NAME = 120;
/** The most snippet CSS put in one page, all together. */
export const MAX_SNIPPET_CSS = 1024 * 1024;

/** A snippet's name: its file name without `.css`. Empty when it could point outside the snippets folder. */
export function snippetName(v: unknown): string {
	if (typeof v !== 'string') return '';
	const t = v.trim().replace(/\.css$/i, '').trim();
	return t === '' || t.length > MAX_SNIPPET_NAME || /[\\/\p{Cc}]/u.test(t) || /^\.+$/.test(t) ? '' : t;
}

/** The chosen snippets: valid names, each once, in the order given. */
export function cleanSnippets(v: unknown): string[] {
	const out: string[] = [];
	for (const item of Array.isArray(v) ? (v as unknown[]) : []) {
		const name = snippetName(item);
		if (name !== '' && !out.includes(name) && out.length < MAX_SNIPPETS) out.push(name);
	}
	return out;
}

/** Snippets to offer: the ones in the folder by name, and chosen ones that aren't there any more, so they can be turned off. */
export function snippetChoices(found: readonly string[], chosen: readonly string[]): Array<{ name: string; missing: boolean }> {
	const sorted = [...found].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
	return [...sorted.map((name) => ({ name, missing: false })), ...chosen.filter((n) => !found.includes(n)).map((name) => ({ name, missing: true }))];
}

/** The classes Obsidian's reading view has, so a snippet's rules find the note. */
export const SNIPPET_BODY_CLASS = 'theme-light';
export const SNIPPET_NOTE_CLASS = 'markdown-preview-view markdown-rendered';

/**
 * Snippets often set Obsidian's CSS variables instead of writing rules. With a
 * snippet chosen, the page reads the common ones; one that isn't set changes
 * nothing. `accent` and `text` are the style's own colours.
 */
export function snippetVariablesCss(headings: readonly string[], colors: { text: string; accent: string }, embedClass: string): string {
	return [
		`body { color: var(--text-normal, ${colors.text}); }`,
		`a { color: var(--link-color, var(--text-accent, ${colors.accent})); }`,
		...headings.map((color, i) => `h${i + 1}, .${embedClass}-${i + 1} { color: var(--h${i + 1}-color, ${color}); }`),
		'strong { color: var(--bold-color, inherit); } em { color: var(--italic-color, inherit); }',
		'mark { background: var(--text-highlight-bg, #ff0); }',
		'.callout { border-left-color: rgb(var(--callout-color, var(--lumin-callout))); background: color-mix(in srgb, rgb(var(--callout-color, var(--lumin-callout))) 8%, transparent); }',
		'.callout-title { color: rgb(var(--callout-color, var(--lumin-callout))); }',
	].join('\n');
}
