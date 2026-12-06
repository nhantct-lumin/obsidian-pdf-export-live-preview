import { describe, expect, it } from 'vitest';
import { MAX_EXPORT_CSS_LENGTH, sanitizeSettings } from '../src/settings';
import { EXPORT_CSP, buildDocument, cssString, localDate, marginContent, pageCss } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, MARGIN_PRESETS, sanitizeExportOptions } from '../src/shared/exportOptions';
import type { ExportPreset } from '../src/shared/exportPresets';
import { NOTE_PROPS, optionsForNote } from '../src/shared/noteExportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const ctx = { file: 'My <note>', date: '2026-12-04' };

/** The margin boxes in the page CSS, as box name → content. */
function boxes(css: string): Record<string, string> {
	const first = css.split('\n')[0]!;
	return Object.fromEntries([...first.matchAll(/@((?:top|bottom)-(?:left|center|right)) \{ content: (.*?); font-family/g)].map((m) => [m[1]!, m[2]!]));
}

describe('header and footer placeholders (6.5)', () => {
	it('fills in {{file}} and {{date}}, escaped for CSS', () => {
		expect(marginContent('{{file}} · {{date}}', ctx)).toBe('"My \\3C note>" " · " "2026-12-04"');
		expect(marginContent('{{current}}/{{total}}', ctx)).toBe('counter(page) "/" counter(pages)');
		expect(marginContent('{{file}}', { title: 'T' })).toBe('"T"');
		expect(marginContent('{{date}}')).toBe('""');
		expect(marginContent('{{nope}}')).toBe('"{{nope}}"');
		expect(cssString('a\\b "c"\nd')).toBe('"a\\\\b \\"c\\" d"');
	});

	it('works in the header, the footer and the page number text', () => {
		const b = boxes(pageCss(opts({ headerText: '{{file}}', footerText: 'Printed {{date}}', pageNumberFormat: '{{current}} of {{total}} · {{file}}' }), ctx));
		expect(b['top-left']).toBe('"My \\3C note>"');
		expect(b['bottom-left']).toBe('"Printed " "2026-12-04"');
		expect(b['bottom-right']).toBe('counter(page) " of " counter(pages) " · " "My \\3C note>"');
	});

	it('formats the date in local time', () => {
		expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
		expect(localDate(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
	});
});

describe('header and footer position (6.5)', () => {
	it('keeps the old layout by default: text left, page number right', () => {
		expect(DEFAULT_EXPORT_OPTIONS).toMatchObject({ headerAlign: 'left', footerAlign: 'left', pageNumberAlign: 'right' });
		expect(boxes(pageCss(opts({ headerText: 'H', footerText: 'F', pageNumberFormat: 'N' })))).toEqual({ 'top-left': '"H"', 'bottom-left': '"F"', 'bottom-right': '"N"' });
	});

	it('puts each piece in its margin box', () => {
		const css = pageCss(opts({ headerText: 'H', headerAlign: 'right', footerText: 'F', footerAlign: 'right', pageNumberFormat: 'N', pageNumberAlign: 'center' }));
		expect(boxes(css)).toEqual({ 'top-right': '"H"', 'bottom-center': '"N"', 'bottom-right': '"F"' });
	});

	it('joins the footer text and the page number when they share a box', () => {
		expect(boxes(pageCss(opts({ footerText: 'F', footerAlign: 'center', pageNumberFormat: 'N', pageNumberAlign: 'center' })))).toEqual({ 'bottom-center': '"F" " · " "N"' });
	});

	it('has no margin boxes when there is no header, footer or page number', () => {
		expect(boxes(pageCss(opts({ pageNumbers: false })))).toEqual({});
	});

	it('round-trips through sanitizeExportOptions and drops bad values', () => {
		const o = sanitizeExportOptions({ headerAlign: 'center', footerAlign: 'right', pageNumberAlign: 'left' });
		expect(o).toMatchObject({ headerAlign: 'center', footerAlign: 'right', pageNumberAlign: 'left' });
		expect(sanitizeExportOptions(JSON.parse(JSON.stringify(o)))).toEqual(o);
		expect(sanitizeExportOptions({ headerAlign: 'middle', footerAlign: 3 })).toMatchObject({ headerAlign: 'left', footerAlign: 'left' });
	});
});

describe('custom CSS (6.6)', () => {
	it('comes last, after the built-in and math styles', () => {
		const page = buildDocument('<p>x</p>', 'T', opts(), 'mjx-c { x: 1 }', '.lumin-export h1 { color: red; }');
		const styles = page.split('<style>');
		expect(styles).toHaveLength(4);
		expect(styles[2]).toContain('mjx-c');
		expect(styles[3]).toContain('.lumin-export h1 { color: red; }');
		expect(buildDocument('', 'T', opts(), '', '   ').split('<style>')).toHaveLength(2);
	});

	it('cannot close its style element or loosen the page', () => {
		const page = buildDocument('', 'T', opts(), '', 'p{}</style><script>alert(1)</script><style>');
		expect(page).not.toContain('</style><script>');
		expect(page).toContain(`content="${EXPORT_CSP}"`);
		expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<style>'));
	});

	it('round-trips through the settings, with a length limit', () => {
		expect(sanitizeSettings({}).exportCss).toBe('');
		const s = sanitizeSettings({ exportCss: 'h1 { color: red; }\n' });
		expect(sanitizeSettings(JSON.parse(JSON.stringify(s))).exportCss).toBe('h1 { color: red; }\n');
		expect(sanitizeSettings({ exportCss: 'x'.repeat(MAX_EXPORT_CSS_LENGTH + 5) }).exportCss).toHaveLength(MAX_EXPORT_CSS_LENGTH);
		expect(sanitizeSettings({ exportCss: 42 }).exportCss).toBe('');
	});
});

describe('per-note options in properties (6.4)', () => {
	const base = opts({ fontSize: 13, headerText: 'Base' });
	const presets: ExportPreset[] = [{ name: 'Contract', options: opts({ style: 'formal', pageSize: 'Letter', watermarkText: 'Draft' }) }];

	it('changes nothing for a note without pdf_ properties', () => {
		expect(optionsForNote(undefined, base)).toEqual({ options: base, used: [] });
		expect(optionsForNote({ title: 'x', tags: ['a'] }, base)).toEqual({ options: base, used: [] });
		expect(optionsForNote(null, base).used).toEqual([]);
	});

	it('reads each property', () => {
		const r = optionsForNote(
			{
				pdf_page_size: 'letter',
				pdf_landscape: true,
				pdf_margins: 'narrow',
				pdf_style: 'Formal',
				pdf_font_size: '14',
				pdf_header: 'Acme',
				pdf_footer: '',
				pdf_page_numbers: 'no',
				pdf_watermark: 'Draft',
				pdf_title: 'yes',
				pdf_hide_properties: false,
				pdf_break_before_h1: true,
				pdf_bookmarks: false,
			},
			base,
		);
		expect(r.options).toMatchObject({
			pageSize: 'Letter',
			landscape: true,
			margins: MARGIN_PRESETS.narrow,
			style: 'formal',
			fontSize: 14,
			headerText: 'Acme',
			footerText: '',
			pageNumbers: false,
			watermarkText: 'Draft',
			titleFromFileName: true,
			hideFrontmatter: false,
			breakBeforeH1: true,
			outline: false,
		});
		expect(r.used).toHaveLength(13);
		expect(r.used[0]).toBe(NOTE_PROPS.pageSize);
	});

	it('reads margins as a name, one number or four numbers', () => {
		expect(optionsForNote({ pdf_margins: 15 }, base).options.margins).toEqual({ top: 15, right: 15, bottom: 15, left: 15 });
		expect(optionsForNote({ pdf_margins: [10, 20, 30, 40] }, base).options.margins).toEqual({ top: 10, right: 20, bottom: 30, left: 40 });
		expect(optionsForNote({ pdf_margins: 999 }, base).options.margins.top).toBe(50);
		for (const bad of [[10, 20], 'huge', -5, [1, 2, 3, 'x'], true]) {
			expect(optionsForNote({ pdf_margins: bad }, base)).toEqual({ options: base, used: [] });
		}
	});

	it('ignores values that are not valid, and empty properties', () => {
		const r = optionsForNote({ pdf_page_size: 'B5', pdf_landscape: 'maybe', pdf_style: 'fancy', pdf_font_size: 'big', pdf_header: null, pdf_watermark: ['a'] }, base);
		expect(r).toEqual({ options: base, used: [] });
		expect(optionsForNote({ pdf_font_size: 99 }, base).options.fontSize).toBe(18);
	});

	it('starts from the preset, then applies the other properties', () => {
		const r = optionsForNote({ pdf_preset: 'contract', pdf_page_size: 'A5' }, base, presets);
		expect(r.options).toMatchObject({ style: 'formal', pageSize: 'A5', watermarkText: 'Draft', fontSize: 12, headerText: '' });
		expect(r.used).toEqual([NOTE_PROPS.preset, NOTE_PROPS.pageSize]);
	});

	it('ignores a preset that does not exist', () => {
		expect(optionsForNote({ pdf_preset: 'Nope' }, base, presets)).toEqual({ options: base, used: [] });
		expect(optionsForNote({ pdf_preset: 'Contract' }, base)).toEqual({ options: base, used: [] });
	});
});
