import { describe, expect, it } from 'vitest';
import { buildDocument, pageCss, watermarkFontVw, watermarkSvg } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, MAX_WATERMARK_LENGTH, sanitizeExportOptions, watermarkOf } from '../src/shared/exportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const even = { top: 20, right: 20, bottom: 20, left: 20 };

/** The watermark image of each @page rule, decoded, by rule name ('' is the default rule). */
function images(css: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const line of css.split('\n')) {
		const name = /^@page ?([a-z-]*) \{/.exec(line)?.[1];
		const m = /@top-left-corner \{ content: url\("data:image\/svg\+xml,([^"]*)"\); vertical-align: top; text-align: left; \}/.exec(line);
		if (name !== undefined && m) out[name] = decodeURIComponent(m[1]!);
	}
	return out;
}

describe('watermark', () => {
	it('is off by default and adds nothing to the page', () => {
		expect(DEFAULT_EXPORT_OPTIONS.watermarkText).toBe('');
		expect(buildDocument('<p>x</p>', 'T', opts())).not.toContain('top-left-corner');
		expect(pageCss(opts({ watermarkText: '   ' }))).not.toContain('top-left-corner');
	});

	it('is an image in a margin box of every kind of page, and no element in the note (D-39)', () => {
		const page = buildDocument('<p>x</p>', 'T', opts({ watermarkText: ' Draft ' }));
		expect(page).toContain('<div class="lumin-export"><p>x</p></div></body>');
		const img = images(pageCss(opts({ watermarkText: ' Draft ' })));
		expect(Object.keys(img)).toEqual(['', 'lumin-landscape', 'lumin-portrait', 'lumin-cover']);
		expect(img['']).toContain('>Draft</text></svg>');
	});

	it('is centred between the margins and turned, at a size taken from the width between them', () => {
		const svg = watermarkSvg('Draft', { width: 210, height: 297 }, { top: 20, right: 15, bottom: 40, left: 35 });
		expect(svg).toContain('width="210mm" height="297mm" viewBox="0 0 210 297"');
		expect(svg).toContain('<text x="115" y="138.5" dy="0.35em" text-anchor="middle" transform="rotate(-35 115 138.5)"');
		expect(svg).toContain('font-size="38.4"');
		expect(svg).toContain('fill="rgba(0,0,0,0.09)"');
	});

	it('fits each page to its own shape: a turned page and the title page too', () => {
		const img = images(pageCss(opts({ watermarkText: 'Draft', pageSize: 'A4', landscape: false, margins: even })));
		expect(img['']).toContain('viewBox="0 0 210 297"');
		expect(img['']).toContain('<text x="105" y="148.5"');
		expect(img['lumin-landscape']).toContain('viewBox="0 0 297 210"');
		expect(img['lumin-landscape']).toContain('<text x="148.5" y="105"');
		expect(img['lumin-portrait']).toBe(img['']);
		expect(img['lumin-cover']).toContain('font-size="50.4"');
		const turned = images(pageCss(opts({ watermarkText: 'Draft', pageSize: 'Letter', landscape: true, margins: even })));
		expect(turned['']).toContain('viewBox="0 0 279.4 215.9"');
		expect(turned['lumin-landscape']).toBe(turned['']);
		expect(turned['lumin-portrait']).toContain('viewBox="0 0 215.9 279.4"');
	});

	it('escapes the text, in the image and in the style', () => {
		const css = pageCss(opts({ watermarkText: '<b>A & "B"</b>' }));
		expect(images(css)['']).toContain('>&lt;b&gt;A &amp; &quot;B&quot;&lt;/b&gt;</text>');
		expect(css).not.toContain('<');
		expect(css.split('"').length).toBe(pageCss(opts({ watermarkText: 'x' })).split('"').length);
		expect(buildDocument('', 'T', opts({ watermarkText: '</style><script>' }))).not.toContain('<script>');
	});

	it('shrinks long text to fit the page and caps short text', () => {
		expect(watermarkFontVw('OK')).toBe(24);
		expect(watermarkFontVw('Draft')).toBe(24);
		expect(watermarkFontVw('Confidential')).toBeCloseTo(13.8, 1);
		expect(watermarkFontVw('x'.repeat(40))).toBeCloseTo(4.1, 1);
		expect(watermarkFontVw('')).toBe(24);
		expect(watermarkSvg('Confidential', { width: 210, height: 297 }, even)).toContain('font-size="23.46"');
	});

	it('keeps stored text short, on one line, and ignores bad values', () => {
		expect(sanitizeExportOptions({ watermarkText: 'Do\nnot\t copy' }).watermarkText).toBe('Do not copy');
		expect(sanitizeExportOptions({ watermarkText: 'x'.repeat(100) }).watermarkText).toHaveLength(MAX_WATERMARK_LENGTH);
		expect(sanitizeExportOptions({ watermarkText: 42 }).watermarkText).toBe('');
		expect(sanitizeExportOptions({}).watermarkText).toBe('');
		expect(watermarkOf(opts({ watermarkText: '  Draft ' }))).toBe('Draft');
	});
});
