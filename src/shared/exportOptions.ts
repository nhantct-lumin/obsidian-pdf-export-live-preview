import { TEXT } from './text';
import { IMAGE_QUALITIES, type ImageQuality } from './imageQuality';
import { SHEET_LAYOUTS, type SheetLayout } from './sheetLayout';
import { PROPERTIES_STYLES, type PropertiesStyle } from './noteProperties';
import { HEADER_IMAGE_PAGES, type HeaderImagePages } from './headerImage';
import {
	MAX_LINE_HEIGHT,
	MAX_PARAGRAPH_GAP,
	MAX_PARAGRAPH_INDENT,
	MIN_LINE_HEIGHT,
	TEXT_ALIGNS,
	type TextAlign,
	cleanCalloutColors,
	cleanFont,
	cleanSnippets,
	hexColor,
} from './look';

export { hexColor };

/**
 * Options for "Export to PDF". Pure data and validation, no Obsidian imports.
 * The export modal edits these and they are saved as the next export's defaults.
 */

export const PAGE_SIZES = ['A4', 'Letter', 'Legal', 'A5', 'A3'] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export const EXPORT_STYLES = ['clean', 'formal', 'compact', 'report', 'large'] as const;
export type ExportStyle = (typeof EXPORT_STYLES)[number];

export const STYLE_LABELS: Record<ExportStyle, string> = TEXT.labels.style;

export const ALIGNMENTS = ['left', 'center', 'right'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export const ALIGNMENT_LABELS: Record<Alignment, string> = TEXT.labels.alignment;

/** Which page is page 1. The pages before it show no page number. */
export const PAGE_NUMBER_STARTS = ['first-page', 'after-title-page', 'after-contents'] as const;
export type PageNumberStart = (typeof PAGE_NUMBER_STARTS)[number];

export const PAGE_NUMBER_START_LABELS: Record<PageNumberStart, string> = TEXT.labels.pageNumberStart;

/** Code lines longer than the page is wide: wrap them, or make the block's text smaller until they fit. */
export const CODE_WRAPS = ['wrap', 'shrink'] as const;
export type CodeWrap = (typeof CODE_WRAPS)[number];

export const CODE_WRAP_LABELS: Record<CodeWrap, string> = TEXT.labels.codeWrap;

export interface Margins {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export interface ExportOptions {
	pageSize: PageSize;
	landscape: boolean;
	/** Page margins in millimetres. */
	margins: Margins;
	style: ExportStyle;
	/** Body font size in px. */
	fontSize: number;
	/** Text at the top of every page. Empty hides the header. */
	headerText: string;
	/** Text at the bottom of every page. Empty shows only the page number, if on. */
	footerText: string;
	pageNumbers: boolean;
	/** `{{current}}`, `{{total}}` and `{{title}}` are replaced. */
	pageNumberFormat: string;
	/** Leave out the YAML frontmatter. When off, it is shown as a code block. */
	hideFrontmatter: boolean;
	/** Start the PDF with the note's file name as a heading. */
	titleFromFileName: boolean;
	/** Start a new page before every level-1 heading except the first. */
	breakBeforeH1: boolean;
	/** Add PDF bookmarks built from the headings. */
	outline: boolean;
	/** Text printed large and faint across every page, such as "Draft". Empty for none. */
	watermarkText: string;
	/** Where the header text sits in the top margin. */
	headerAlign: Alignment;
	/** Where the footer text sits in the bottom margin. */
	footerAlign: Alignment;
	/** Where the page number sits in the bottom margin. */
	pageNumberAlign: Alignment;
	/** Start with a title page from the note's properties, with no header or footer. */
	titlePage: boolean;
	/** Add a contents page with links to the headings. */
	toc: boolean;
	/** Deepest heading level listed in the contents. */
	tocDepth: number;
	/** Which page is counted as page 1. */
	pageNumbersFrom: PageNumberStart;
	/** Show each heading's page number in the contents (printed twice to find them). */
	tocPageNumbers: boolean;
	/** Watermark colour, as `#rrggbb`. */
	watermarkColor: string;
	/** Watermark opacity in percent. */
	watermarkOpacity: number;
	/** Watermark angle in degrees; positive rises from left to right. */
	watermarkAngle: number;
	/** An image from the vault printed faint in the middle of every page. Empty for none. */
	watermarkImage: string;
	/** What to do with code lines too long for the page. */
	codeWrap: CodeWrap;
	/** Number the lines of code blocks. */
	codeLineNumbers: boolean;
	/** Add a PDF form field at every field mark (`field: signature`), so the PDF can be filled in or signed. */
	formFields: boolean;
	/** Number the headings: 1, 1.1, 1.1.1. */
	headingNumbers: boolean;
	/** Lines that start with `Figure:` or `Table:` become numbered captions, and `@fig:name` refers to them. */
	captions: boolean;
	/** Make large images smaller, so the PDF is lighter. */
	imageQuality: ImageQuality;
	/** One page per sheet, two side by side, or a booklet. */
	sheetLayout: SheetLayout;
	/** How the properties print when `hideFrontmatter` is off: a table, or the YAML as written (before 1.6.0). */
	propertiesStyle: PropertiesStyle;
	/** For the table: the property names to print, separated by commas, in that order. Empty prints all. */
	propertyNames: string;
	/** The whole document on one long page, as wide as the paper. Too long for one page: normal pages. */
	longPage: boolean;
	/** The body font: installed fonts by name, or a font file in the vault. Empty for the style's own. */
	bodyFont: string;
	/** The heading font, the same way. Empty for the style's own, or the body font when the style has one font. */
	headingFont: string;
	/** The font of code, the same way. */
	codeFont: string;
	/** How paragraphs line up. */
	textAlign: TextAlign;
	/** Line height, as a multiple of the font size. Null for the style's own. */
	lineHeight: number | null;
	/** Space between paragraphs, in em. Null for the style's own. */
	paragraphGap: number | null;
	/** Indent of the first line of a paragraph that follows another, in em. */
	paragraphIndent: number;
	/** The headings' colour, as `#rrggbb`. Empty for the style's own. */
	headingColor: string;
	/** Colours by callout type: `note: #2f5bd3, tip: #00aa77`. */
	calloutColors: string;
	/** CSS snippets from Obsidian's snippets folder, by file name without `.css`. */
	cssSnippets: string[];
	/** An image from the vault in the header, such as a logo. Empty for none. */
	headerImage: string;
	/** Where the header image sits in the top margin. */
	headerImageAlign: Alignment;
	/** Every page, or only the first. */
	headerImagePages: HeaderImagePages;
}

/**
 * The options that change the rendered note. Every other option only changes
 * how the rendered note is laid out and printed, so the export window renders
 * a note once and prints it again when one of those changes.
 */
export const RENDER_OPTIONS = ['titleFromFileName', 'hideFrontmatter', 'breakBeforeH1', 'captions', 'imageQuality', 'propertiesStyle', 'propertyNames'] as const satisfies ReadonlyArray<keyof ExportOptions>;

/** Equal for two sets of options that render the note the same way. */
export function renderKey(o: ExportOptions): string {
	return RENDER_OPTIONS.map((k) => `${k}=${String(o[k])}`).join('&');
}

export const MARGIN_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type MarginSide = (typeof MARGIN_SIDES)[number];

/** The margin choices offered by name. Anything else is "custom". */
export const MARGIN_PRESETS: Record<string, Margins> = {
	normal: { top: 20, right: 18, bottom: 20, left: 18 },
	narrow: { top: 12, right: 12, bottom: 12, left: 12 },
	wide: { top: 30, right: 25, bottom: 30, left: 25 },
};

/** The name of the preset these margins match, or `custom`. */
export function marginPreset(m: Margins): string {
	for (const [name, preset] of Object.entries(MARGIN_PRESETS)) {
		if (MARGIN_SIDES.every((side) => preset[side] === m[side])) return name;
	}
	return 'custom';
}

/**
 * A margin typed into a field, in mm: a number from 0 to MAX_MARGIN_MM with
 * one decimal (a comma works as the decimal mark). Null while the field is
 * empty or not a number, so a half-typed value doesn't change the page.
 */
export function parseMarginInput(text: string): number | null {
	const t = text.trim().replace(',', '.');
	if (t === '' || !/^\d*\.?\d*$/.test(t) || t === '.') return null;
	const v = Number(t);
	return Number.isFinite(v) ? Math.min(MAX_MARGIN_MM, Math.max(0, Math.round(v * 10) / 10)) : null;
}

export const MAX_WATERMARK_LENGTH = 40;
export const MIN_WATERMARK_OPACITY = 3;
export const MAX_WATERMARK_OPACITY = 60;
export const MAX_WATERMARK_IMAGE_PATH = 300;
export const MIN_FONT_SIZE = 9;
export const MAX_FONT_SIZE = 18;
export const MAX_MARGIN_MM = 50;
/** Header and footer are drawn inside the margin, so it needs at least this much room. */
export const MIN_BAND_MARGIN_MM = 12;

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
	pageSize: 'A4',
	landscape: false,
	margins: { top: 20, right: 18, bottom: 20, left: 18 },
	style: 'clean',
	fontSize: 12,
	headerText: '',
	footerText: '',
	pageNumbers: true,
	pageNumberFormat: 'Page {{current}} of {{total}}',
	hideFrontmatter: true,
	titleFromFileName: false,
	breakBeforeH1: false,
	outline: true,
	watermarkText: '',
	headerAlign: 'left',
	footerAlign: 'left',
	pageNumberAlign: 'right',
	titlePage: false,
	toc: false,
	tocDepth: 3,
	pageNumbersFrom: 'after-title-page',
	tocPageNumbers: true,
	watermarkColor: '#000000',
	watermarkOpacity: 9,
	watermarkAngle: 35,
	watermarkImage: '',
	codeWrap: 'wrap',
	codeLineNumbers: false,
	formFields: false,
	headingNumbers: false,
	captions: false,
	imageQuality: 'original',
	sheetLayout: 'single',
	propertiesStyle: 'table',
	propertyNames: '',
	longPage: false,
	bodyFont: '',
	headingFont: '',
	codeFont: '',
	textAlign: 'style',
	lineHeight: null,
	paragraphGap: null,
	paragraphIndent: 0,
	headingColor: '',
	calloutColors: '',
	cssSnippets: [],
	headerImage: '',
	headerImageAlign: 'right',
	headerImagePages: 'all',
};

function clamp(n: unknown, min: number, max: number, fallback: number): number {
	const v = typeof n === 'number' ? n : typeof n === 'string' && n.trim() !== '' ? Number(n) : NaN;
	return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 10) / 10)) : fallback;
}

/** A number from `min` to `max` with two decimals, or null when there is none. */
function optional(v: unknown, min: number, max: number): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 100) / 100)) : null;
}

function text(v: unknown, fallback: string, max = 200): string {
	return typeof v === 'string' ? v.slice(0, max) : fallback;
}

function align(v: unknown, fallback: Alignment): Alignment {
	return (ALIGNMENTS as readonly unknown[]).includes(v) ? (v as Alignment) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
	return typeof v === 'boolean' ? v : fallback;
}

function choice<T extends string>(v: unknown, choices: readonly T[], fallback: T): T {
	return (choices as readonly unknown[]).includes(v) ? (v as T) : fallback;
}

/** A vault path as typed: trimmed, with forward slashes and no leading slash. */
export function cleanVaultPath(v: unknown): string {
	if (typeof v !== 'string') return '';
	return v.trim().replace(/\\/g, '/').replace(/^\/+/, '').slice(0, MAX_WATERMARK_IMAGE_PATH);
}

/** Merges stored data over the defaults and drops anything invalid. */
export function sanitizeExportOptions(raw: unknown): ExportOptions {
	const d = DEFAULT_EXPORT_OPTIONS;
	const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const m = r.margins && typeof r.margins === 'object' ? (r.margins as Record<string, unknown>) : {};
	return {
		pageSize: (PAGE_SIZES as readonly unknown[]).includes(r.pageSize) ? (r.pageSize as PageSize) : d.pageSize,
		landscape: bool(r.landscape, d.landscape),
		margins: {
			top: clamp(m.top, 0, MAX_MARGIN_MM, d.margins.top),
			right: clamp(m.right, 0, MAX_MARGIN_MM, d.margins.right),
			bottom: clamp(m.bottom, 0, MAX_MARGIN_MM, d.margins.bottom),
			left: clamp(m.left, 0, MAX_MARGIN_MM, d.margins.left),
		},
		style: (EXPORT_STYLES as readonly unknown[]).includes(r.style) ? (r.style as ExportStyle) : d.style,
		fontSize: clamp(r.fontSize, MIN_FONT_SIZE, MAX_FONT_SIZE, d.fontSize),
		headerText: text(r.headerText, d.headerText),
		footerText: text(r.footerText, d.footerText),
		pageNumbers: bool(r.pageNumbers, d.pageNumbers),
		pageNumberFormat: text(r.pageNumberFormat, d.pageNumberFormat, 100) || d.pageNumberFormat,
		hideFrontmatter: bool(r.hideFrontmatter, d.hideFrontmatter),
		titleFromFileName: bool(r.titleFromFileName, d.titleFromFileName),
		breakBeforeH1: bool(r.breakBeforeH1, d.breakBeforeH1),
		outline: bool(r.outline, d.outline),
		watermarkText: text(r.watermarkText, d.watermarkText, MAX_WATERMARK_LENGTH).replace(/\s+/g, ' '),
		headerAlign: align(r.headerAlign, d.headerAlign),
		footerAlign: align(r.footerAlign, d.footerAlign),
		pageNumberAlign: align(r.pageNumberAlign, d.pageNumberAlign),
		titlePage: bool(r.titlePage, d.titlePage),
		toc: bool(r.toc, d.toc),
		tocDepth: Math.round(clamp(r.tocDepth, 1, 6, d.tocDepth)),
		pageNumbersFrom: choice(r.pageNumbersFrom, PAGE_NUMBER_STARTS, d.pageNumbersFrom),
		tocPageNumbers: bool(r.tocPageNumbers, d.tocPageNumbers),
		watermarkColor: hexColor(r.watermarkColor, d.watermarkColor),
		watermarkOpacity: Math.round(clamp(r.watermarkOpacity, MIN_WATERMARK_OPACITY, MAX_WATERMARK_OPACITY, d.watermarkOpacity)),
		watermarkAngle: Math.round(clamp(r.watermarkAngle, -90, 90, d.watermarkAngle)),
		watermarkImage: cleanVaultPath(r.watermarkImage),
		codeWrap: choice(r.codeWrap, CODE_WRAPS, d.codeWrap),
		codeLineNumbers: bool(r.codeLineNumbers, d.codeLineNumbers),
		formFields: bool(r.formFields, d.formFields),
		headingNumbers: bool(r.headingNumbers, d.headingNumbers),
		captions: bool(r.captions, d.captions),
		imageQuality: choice(r.imageQuality, IMAGE_QUALITIES, d.imageQuality),
		sheetLayout: choice(r.sheetLayout, SHEET_LAYOUTS, d.sheetLayout),
		propertiesStyle: choice(r.propertiesStyle, PROPERTIES_STYLES, d.propertiesStyle),
		propertyNames: text(r.propertyNames, d.propertyNames, 500).replace(/\s+/g, ' ').trim(),
		longPage: bool(r.longPage, d.longPage),
		bodyFont: cleanFont(r.bodyFont),
		headingFont: cleanFont(r.headingFont),
		codeFont: cleanFont(r.codeFont),
		textAlign: choice(r.textAlign, TEXT_ALIGNS, d.textAlign),
		lineHeight: optional(r.lineHeight, MIN_LINE_HEIGHT, MAX_LINE_HEIGHT),
		paragraphGap: optional(r.paragraphGap, 0, MAX_PARAGRAPH_GAP),
		paragraphIndent: optional(r.paragraphIndent, 0, MAX_PARAGRAPH_INDENT) ?? d.paragraphIndent,
		headingColor: hexColor(r.headingColor, d.headingColor),
		calloutColors: cleanCalloutColors(r.calloutColors),
		cssSnippets: cleanSnippets(r.cssSnippets),
		headerImage: cleanVaultPath(r.headerImage),
		headerImageAlign: align(r.headerImageAlign, d.headerImageAlign),
		headerImagePages: choice(r.headerImagePages, HEADER_IMAGE_PAGES, d.headerImagePages),
	};
}

/** Paper sizes in mm, portrait. */
export const PAPER_MM: Record<PageSize, { width: number; height: number }> = {
	A4: { width: 210, height: 297 },
	Letter: { width: 215.9, height: 279.4 },
	Legal: { width: 215.9, height: 355.6 },
	A5: { width: 148, height: 210 },
	A3: { width: 297, height: 420 },
};

/** The paper as printed, turned for landscape. */
export function paperOf(o: Pick<ExportOptions, 'pageSize' | 'landscape'>): { width: number; height: number } {
	const p = PAPER_MM[o.pageSize];
	return o.landscape ? { width: p.height, height: p.width } : { ...p };
}

/** Whether the header needs room in the top margin. An image only on the title page doesn't: that page has no margins. */
export function hasHeader(o: ExportOptions): boolean {
	return o.headerText.trim() !== '' || (o.headerImage !== '' && !(o.titlePage && o.headerImagePages === 'first'));
}

/** The watermark as printed: trimmed, or empty when there is none. */
export function watermarkOf(o: ExportOptions): string {
	return o.watermarkText.trim();
}

export function hasFooter(o: ExportOptions): boolean {
	return o.footerText.trim() !== '' || o.pageNumbers;
}

/** Margins actually used: a header or footer needs room in its margin. */
export function effectiveMargins(o: ExportOptions): Margins {
	return {
		...o.margins,
		top: hasHeader(o) ? Math.max(o.margins.top, MIN_BAND_MARGIN_MM) : o.margins.top,
		bottom: hasFooter(o) ? Math.max(o.margins.bottom, MIN_BAND_MARGIN_MM) : o.margins.bottom,
	};
}
