import { describe, expect, it } from 'vitest';
import { WATERMARK_CLASS, buildCss, buildDocument, watermarkFontVw } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, MAX_WATERMARK_LENGTH, sanitizeExportOptions, watermarkOf } from '../src/shared/exportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });

describe('watermark', () => {
	it('is off by default and adds nothing to the page', () => {
		expect(DEFAULT_EXPORT_OPTIONS.watermarkText).toBe('');
		const page = buildDocument('<p>x</p>', 'T', opts());
		expect(page).not.toContain(WATERMARK_CLASS);
		expect(buildCss(opts({ watermarkText: '   ' }))).not.toContain(WATERMARK_CLASS);
	});

	it('adds one fixed element after the note, which Chromium repeats on every page', () => {
		const page = buildDocument('<p>x</p>', 'T', opts({ watermarkText: ' Draft ' }));
		expect(page).toContain(`<div class="lumin-export"><p>x</p></div><div class="${WATERMARK_CLASS}" aria-hidden="true">Draft</div></body>`);
		expect(page.split(`class="${WATERMARK_CLASS}"`)).toHaveLength(2);
		const css = buildCss(opts({ watermarkText: 'Draft' }));
		expect(css).toMatch(/\.lumin-watermark \{ position: fixed; top: 50%; left: 50%; transform: translate\(-50%, -50%\) rotate\(-35deg\);/);
		expect(css).toContain('pointer-events: none');
	});

	it('escapes the text', () => {
		const page = buildDocument('', 'T', opts({ watermarkText: '<b>A & B</b>' }));
		expect(page).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;</div>');
		expect(page).not.toContain('<b>A');
	});

	it('shrinks long text to fit the page and caps short text', () => {
		expect(watermarkFontVw('OK')).toBe(24);
		expect(watermarkFontVw('Draft')).toBe(24);
		expect(watermarkFontVw('Confidential')).toBeCloseTo(13.8, 1);
		expect(watermarkFontVw('x'.repeat(40))).toBeCloseTo(4.1, 1);
		expect(watermarkFontVw('')).toBe(24);
		expect(buildCss(opts({ watermarkText: 'Confidential' }))).toContain('font-size: 13.8vw;');
	});

	it('keeps stored text short, on one line, and ignores bad values', () => {
		expect(sanitizeExportOptions({ watermarkText: 'Do\nnot\t copy' }).watermarkText).toBe('Do not copy');
		expect(sanitizeExportOptions({ watermarkText: 'x'.repeat(100) }).watermarkText).toHaveLength(MAX_WATERMARK_LENGTH);
		expect(sanitizeExportOptions({ watermarkText: 42 }).watermarkText).toBe('');
		expect(sanitizeExportOptions({}).watermarkText).toBe('');
		expect(watermarkOf(opts({ watermarkText: '  Draft ' }))).toBe('Draft');
	});
});
