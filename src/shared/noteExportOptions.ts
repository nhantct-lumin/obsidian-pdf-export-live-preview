/**
 * Export options a note sets for itself in its properties. Pure parsing,
 * no Obsidian imports. The properties override the remembered options when the
 * note is exported; a value that isn't valid is ignored.
 */
import {
	ALIGNMENTS,
	type Alignment,
	CODE_WRAPS,
	type CodeWrap,
	EXPORT_STYLES,
	type ExportOptions,
	type ExportStyle,
	MARGIN_PRESETS,
	MARGIN_SIDES,
	type Margins,
	PAGE_NUMBER_STARTS,
	PAGE_SIZES,
	type PageNumberStart,
	type PageSize,
	sanitizeExportOptions,
} from './exportOptions';
import { type ExportPreset, findPreset } from './exportPresets';
import { IMAGE_QUALITIES, type ImageQuality } from './imageQuality';
import { SHEET_LAYOUTS, type SheetLayout } from './sheetLayout';
import { HEADER_IMAGE_PAGES, type HeaderImagePages } from './headerImage';
import { TEXT_ALIGNS, type TextAlign, cleanCalloutColors, cleanSnippets, hexColor } from './look';

export const NOTE_PROPS = {
	preset: 'pdf_preset',
	pageSize: 'pdf_page_size',
	landscape: 'pdf_landscape',
	margins: 'pdf_margins',
	style: 'pdf_style',
	fontSize: 'pdf_font_size',
	header: 'pdf_header',
	footer: 'pdf_footer',
	pageNumbers: 'pdf_page_numbers',
	watermark: 'pdf_watermark',
	title: 'pdf_title',
	hideProperties: 'pdf_hide_properties',
	breakBeforeH1: 'pdf_break_before_h1',
	bookmarks: 'pdf_bookmarks',
	titlePage: 'pdf_title_page',
	toc: 'pdf_toc',
	tocDepth: 'pdf_toc_depth',
	tocPageNumbers: 'pdf_toc_page_numbers',
	pageNumbersFrom: 'pdf_page_numbers_from',
	watermarkColor: 'pdf_watermark_color',
	watermarkOpacity: 'pdf_watermark_opacity',
	watermarkAngle: 'pdf_watermark_angle',
	watermarkImage: 'pdf_watermark_image',
	code: 'pdf_code',
	codeLineNumbers: 'pdf_code_line_numbers',
	formFields: 'pdf_form_fields',
	headingNumbers: 'pdf_heading_numbers',
	captions: 'pdf_captions',
	images: 'pdf_images',
	layout: 'pdf_layout',
	properties: 'pdf_properties',
	longPage: 'pdf_long_page',
	font: 'pdf_font',
	headingFont: 'pdf_heading_font',
	codeFont: 'pdf_code_font',
	textAlign: 'pdf_text_align',
	lineHeight: 'pdf_line_height',
	paragraphSpacing: 'pdf_paragraph_spacing',
	paragraphIndent: 'pdf_paragraph_indent',
	headingColor: 'pdf_heading_color',
	calloutColors: 'pdf_callout_colors',
	cssSnippets: 'pdf_css_snippets',
	headerImage: 'pdf_header_image',
	headerImagePosition: 'pdf_header_image_position',
	headerImagePages: 'pdf_header_image_pages',
	/** Not an export option: PDFs from the vault added after the note's pages. */
	appendix: 'pdf_appendix',
} as const;

/** `pdf_layout` values, besides the option names themselves. */
const LAYOUT_WORDS: Record<string, SheetLayout> = { '2-up': 'two-up', 'two up': 'two-up', '2 up': 'two-up', one: 'single', '1-up': 'single' };

/**
 * The files a note's `pdf_appendix` names, as links: `[[Terms.pdf]]`,
 * `Terms.pdf`, or a list of either. An alias after `|` is dropped.
 */
export function appendixLinks(v: unknown): string[] {
	const items = Array.isArray(v) ? (v as unknown[]) : [v];
	const out: string[] = [];
	for (const item of items) {
		if (typeof item !== 'string') continue;
		const link = item.trim().replace(/^!?\[\[/, '').replace(/\]\]$/, '').split('|')[0]!.split('#')[0]!.trim();
		if (link !== '' && !out.includes(link)) out.push(link);
	}
	return out;
}

/** `pdf_page_numbers_from` values, besides the option names themselves. */
const PAGE_NUMBER_START_WORDS: Record<string, PageNumberStart> = {
	first: 'first-page',
	'title page': 'after-title-page',
	title: 'after-title-page',
	contents: 'after-contents',
	toc: 'after-contents',
};

function readBool(v: unknown): boolean | null {
	if (typeof v === 'boolean') return v;
	if (typeof v !== 'string') return null;
	const t = v.trim().toLowerCase();
	if (t === 'true' || t === 'yes' || t === 'on') return true;
	if (t === 'false' || t === 'no' || t === 'off') return false;
	return null;
}

/**
 * `pdf_properties`: `hide` (or false, no, none), `table` (or true, yes), `yaml`,
 * or the names of the properties to print as a table, as a list or separated by commas.
 */
export function readPropertiesChoice(v: unknown): Pick<ExportOptions, 'hideFrontmatter'> & Partial<Pick<ExportOptions, 'propertiesStyle' | 'propertyNames'>> | null {
	if (Array.isArray(v)) {
		const names = (v as unknown[]).filter((n): n is string | number => typeof n === 'string' || typeof n === 'number').map((n) => String(n).replace(/,/g, ' ').trim()).filter((n) => n !== '');
		return names.length === 0 ? null : { hideFrontmatter: false, propertiesStyle: 'table', propertyNames: names.join(', ') };
	}
	const bool = readBool(v);
	if (bool !== null) return bool ? { hideFrontmatter: false, propertiesStyle: 'table' } : { hideFrontmatter: true };
	if (typeof v !== 'string' || v.trim() === '') return null;
	const t = v.trim().toLowerCase();
	if (t === 'hide' || t === 'none') return { hideFrontmatter: true };
	if (t === 'table') return { hideFrontmatter: false, propertiesStyle: 'table' };
	if (t === 'yaml') return { hideFrontmatter: false, propertiesStyle: 'yaml' };
	return { hideFrontmatter: false, propertiesStyle: 'table', propertyNames: v.trim() };
}

function readNumber(v: unknown): number | null {
	const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.trim().replace(',', '.')) : NaN;
	return Number.isFinite(n) ? n : null;
}

function readText(v: unknown): string | null {
	if (typeof v === 'string') return v;
	return typeof v === 'number' ? String(v) : null;
}

function readChoice<T extends string>(v: unknown, choices: readonly T[]): T | null {
	if (typeof v !== 'string') return null;
	const t = v.trim().toLowerCase();
	return choices.find((c) => c.toLowerCase() === t) ?? null;
}

/** A file named as a path or a link: `Assets/logo.png` or `[[logo.png]]`. */
function linkText(v: string): string {
	return v.trim().replace(/^!?\[\[|\]\]$/g, '').split('|')[0]!;
}

/** A font: `Inter`, `Fonts/Lora.ttf`, `[[Lora.ttf]]`, or a list of names. */
function readFont(v: unknown): string | null {
	if (Array.isArray(v)) return (v as unknown[]).filter((n) => typeof n === 'string').join(', ');
	return typeof v === 'string' ? linkText(v) : null;
}

/** `note: "#2f5bd3"` as a map, a list of `note #2f5bd3`, or text with commas. Null when no colour is valid. */
export function readCalloutColors(v: unknown): string | null {
	const text = (item: unknown): string => {
		if (typeof item === 'string') return item;
		if (Array.isArray(item)) return (item as unknown[]).map(text).join(', ');
		if (!item || typeof item !== 'object') return '';
		return Object.entries(item as Record<string, unknown>).map(([type, color]) => (typeof color === 'string' ? `${type}: ${color}` : '')).join(', ');
	};
	return cleanCalloutColors(text(v)) || null;
}

/** `narrow`, one number for every side, or four numbers: top, right, bottom, left (mm). */
function readMargins(v: unknown): Margins | null {
	if (typeof v === 'string' && MARGIN_PRESETS[v.trim().toLowerCase()]) return { ...MARGIN_PRESETS[v.trim().toLowerCase()]! };
	if (Array.isArray(v)) {
		const nums = (v as unknown[]).map(readNumber);
		if (nums.length !== 4 || nums.some((n) => n === null || n < 0)) return null;
		const m = {} as Margins;
		MARGIN_SIDES.forEach((side, i) => (m[side] = nums[i]!));
		return m;
	}
	const all = readNumber(v);
	return all === null || all < 0 ? null : { top: all, right: all, bottom: all, left: all };
}

export interface NoteExportOptions {
	options: ExportOptions;
	/** The property names that were used, in the order above. Empty when the note sets nothing. */
	used: string[];
}

/**
 * The options for one note: `base` (the remembered options), replaced by the
 * note's `pdf_preset` when that preset exists, then changed by each of the
 * note's other `pdf_` properties.
 */
export function optionsForNote(
	frontmatter: Record<string, unknown> | null | undefined,
	base: ExportOptions,
	presets: readonly ExportPreset[] = [],
): NoteExportOptions {
	const fm = frontmatter ?? {};
	const used: string[] = [];
	let o: ExportOptions = sanitizeExportOptions(base);
	const set = <T>(prop: string, value: T | null, apply: (v: T) => Partial<ExportOptions>): void => {
		if (value === null) return;
		o = { ...o, ...apply(value) };
		used.push(prop);
	};

	const presetName = readText(fm[NOTE_PROPS.preset]);
	const preset = presetName === null ? undefined : findPreset(presets, presetName);
	if (preset) {
		o = sanitizeExportOptions(preset.options);
		used.push(NOTE_PROPS.preset);
	}
	set(NOTE_PROPS.pageSize, readChoice<PageSize>(fm[NOTE_PROPS.pageSize], PAGE_SIZES), (pageSize) => ({ pageSize }));
	set(NOTE_PROPS.landscape, readBool(fm[NOTE_PROPS.landscape]), (landscape) => ({ landscape }));
	set(NOTE_PROPS.margins, readMargins(fm[NOTE_PROPS.margins]), (margins) => ({ margins }));
	set(NOTE_PROPS.style, readChoice<ExportStyle>(fm[NOTE_PROPS.style], EXPORT_STYLES), (style) => ({ style }));
	set(NOTE_PROPS.fontSize, readNumber(fm[NOTE_PROPS.fontSize]), (fontSize) => ({ fontSize }));
	set(NOTE_PROPS.header, readText(fm[NOTE_PROPS.header]), (headerText) => ({ headerText }));
	set(NOTE_PROPS.footer, readText(fm[NOTE_PROPS.footer]), (footerText) => ({ footerText }));
	set(NOTE_PROPS.pageNumbers, readBool(fm[NOTE_PROPS.pageNumbers]), (pageNumbers) => ({ pageNumbers }));
	set(NOTE_PROPS.watermark, readText(fm[NOTE_PROPS.watermark]), (watermarkText) => ({ watermarkText }));
	set(NOTE_PROPS.title, readBool(fm[NOTE_PROPS.title]), (titleFromFileName) => ({ titleFromFileName }));
	set(NOTE_PROPS.hideProperties, readBool(fm[NOTE_PROPS.hideProperties]), (hideFrontmatter) => ({ hideFrontmatter }));
	set(NOTE_PROPS.properties, readPropertiesChoice(fm[NOTE_PROPS.properties]), (choice) => choice);
	set(NOTE_PROPS.longPage, readBool(fm[NOTE_PROPS.longPage]), (longPage) => ({ longPage }));
	set(NOTE_PROPS.breakBeforeH1, readBool(fm[NOTE_PROPS.breakBeforeH1]), (breakBeforeH1) => ({ breakBeforeH1 }));
	set(NOTE_PROPS.bookmarks, readBool(fm[NOTE_PROPS.bookmarks]), (outline) => ({ outline }));
	set(NOTE_PROPS.titlePage, readBool(fm[NOTE_PROPS.titlePage]), (titlePage) => ({ titlePage }));
	set(NOTE_PROPS.toc, readBool(fm[NOTE_PROPS.toc]), (toc) => ({ toc }));
	set(NOTE_PROPS.tocDepth, readNumber(fm[NOTE_PROPS.tocDepth]), (tocDepth) => ({ tocDepth }));
	set(NOTE_PROPS.tocPageNumbers, readBool(fm[NOTE_PROPS.tocPageNumbers]), (tocPageNumbers) => ({ tocPageNumbers }));
	const from = fm[NOTE_PROPS.pageNumbersFrom];
	set(
		NOTE_PROPS.pageNumbersFrom,
		readChoice<PageNumberStart>(from, PAGE_NUMBER_STARTS) ?? (typeof from === 'string' ? (PAGE_NUMBER_START_WORDS[from.trim().toLowerCase()] ?? null) : null),
		(pageNumbersFrom) => ({ pageNumbersFrom }),
	);
	set(NOTE_PROPS.watermarkColor, readText(fm[NOTE_PROPS.watermarkColor]), (watermarkColor) => ({ watermarkColor }));
	set(NOTE_PROPS.watermarkOpacity, readNumber(fm[NOTE_PROPS.watermarkOpacity]), (watermarkOpacity) => ({ watermarkOpacity }));
	set(NOTE_PROPS.watermarkAngle, readNumber(fm[NOTE_PROPS.watermarkAngle]), (watermarkAngle) => ({ watermarkAngle }));
	set(NOTE_PROPS.watermarkImage, readText(fm[NOTE_PROPS.watermarkImage]), (watermarkImage) => ({ watermarkImage: linkText(watermarkImage) }));
	set(NOTE_PROPS.font, readFont(fm[NOTE_PROPS.font]), (bodyFont) => ({ bodyFont }));
	set(NOTE_PROPS.headingFont, readFont(fm[NOTE_PROPS.headingFont]), (headingFont) => ({ headingFont }));
	set(NOTE_PROPS.codeFont, readFont(fm[NOTE_PROPS.codeFont]), (codeFont) => ({ codeFont }));
	set(NOTE_PROPS.textAlign, readChoice<TextAlign>(fm[NOTE_PROPS.textAlign], TEXT_ALIGNS), (textAlign) => ({ textAlign }));
	set(NOTE_PROPS.lineHeight, readNumber(fm[NOTE_PROPS.lineHeight]), (lineHeight) => ({ lineHeight }));
	set(NOTE_PROPS.paragraphSpacing, readNumber(fm[NOTE_PROPS.paragraphSpacing]), (paragraphGap) => ({ paragraphGap }));
	set(NOTE_PROPS.paragraphIndent, readNumber(fm[NOTE_PROPS.paragraphIndent]), (paragraphIndent) => ({ paragraphIndent }));
	set(NOTE_PROPS.headingColor, hexColor(fm[NOTE_PROPS.headingColor], '') || null, (headingColor) => ({ headingColor }));
	set(NOTE_PROPS.calloutColors, readCalloutColors(fm[NOTE_PROPS.calloutColors]), (calloutColors) => ({ calloutColors }));
	const snippets = fm[NOTE_PROPS.cssSnippets];
	// An empty list turns off the ones used last time.
	const names = typeof snippets === 'string' ? snippets.split(',') : Array.isArray(snippets) ? (snippets as unknown[]) : null;
	set(NOTE_PROPS.cssSnippets, names, (list) => ({ cssSnippets: cleanSnippets(list) }));
	set(NOTE_PROPS.headerImage, readText(fm[NOTE_PROPS.headerImage]), (headerImage) => ({ headerImage: linkText(headerImage) }));
	set(NOTE_PROPS.headerImagePosition, readChoice<Alignment>(fm[NOTE_PROPS.headerImagePosition], ALIGNMENTS), (headerImageAlign) => ({ headerImageAlign }));
	set(NOTE_PROPS.headerImagePages, readChoice<HeaderImagePages>(fm[NOTE_PROPS.headerImagePages], HEADER_IMAGE_PAGES), (headerImagePages) => ({ headerImagePages }));
	set(NOTE_PROPS.code, readChoice<CodeWrap>(fm[NOTE_PROPS.code], CODE_WRAPS), (codeWrap) => ({ codeWrap }));
	set(NOTE_PROPS.codeLineNumbers, readBool(fm[NOTE_PROPS.codeLineNumbers]), (codeLineNumbers) => ({ codeLineNumbers }));
	set(NOTE_PROPS.formFields, readBool(fm[NOTE_PROPS.formFields]), (formFields) => ({ formFields }));
	set(NOTE_PROPS.headingNumbers, readBool(fm[NOTE_PROPS.headingNumbers]), (headingNumbers) => ({ headingNumbers }));
	set(NOTE_PROPS.captions, readBool(fm[NOTE_PROPS.captions]), (captions) => ({ captions }));
	set(NOTE_PROPS.images, readChoice<ImageQuality>(fm[NOTE_PROPS.images], IMAGE_QUALITIES), (imageQuality) => ({ imageQuality }));
	const layout = fm[NOTE_PROPS.layout];
	set(
		NOTE_PROPS.layout,
		readChoice<SheetLayout>(layout, SHEET_LAYOUTS) ?? (typeof layout === 'string' ? (LAYOUT_WORDS[layout.trim().toLowerCase()] ?? null) : null),
		(sheetLayout) => ({ sheetLayout }),
	);
	return { options: sanitizeExportOptions(o), used };
}
