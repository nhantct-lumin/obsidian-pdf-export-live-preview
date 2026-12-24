import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/export/electronPdf', () => ({
	printHtmlToPdf: vi.fn(async (html: string) => new TextEncoder().encode(html).buffer),
}));
vi.mock('../src/export/printedPages', () => ({ readPrintedPages: vi.fn(), readHeight: vi.fn() }));
vi.mock('../src/export/imageRatio', () => ({ imageRatio: vi.fn(async () => 3) }));

import { MAX_FONT_BYTES, PdfExporter } from '../src/export/pdfExporter';
import type { RenderedPart } from '../src/shared/documentParts';
import { buildCss, buildDocument } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, effectiveMargins, sanitizeExportOptions } from '../src/shared/exportOptions';
import { headerImageSize } from '../src/shared/headerImage';
import { longPageOptions } from '../src/shared/longPage';
import { cleanCalloutColors, cleanSnippets, fontNames, fontSiblings, isFontFile, rgbOf, snippetChoices, snippetName, variableWeights } from '../src/shared/look';
import { optionsForNote } from '../src/shared/noteExportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => sanitizeExportOptions({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const decode = (b: ArrayBuffer): string => new TextDecoder().decode(b);
const LOGO = { url: 'data:image/png;base64,QUJD', ratio: 3 };

describe('fonts', () => {
	it('tells a font file from an installed font', () => {
		expect(['Lora.ttf', 'Fonts/Lora.OTF', 'a.woff', 'a.woff2'].every(isFontFile)).toBe(true);
		expect(['Inter', 'Times New Roman', 'Lora.ttc'].some(isFontFile)).toBe(false);
	});

	it('quotes names so they cannot end the rule or the style element', () => {
		expect(fontNames('Inter, "Times New Roman", serif')).toBe('"Inter", "Times New Roman", serif');
		expect(fontNames('a"; } </style>')).toBe('"a\\"; } \\3C /style>"');
		expect(fontNames(' , ')).toBe('');
	});

	it('looks for the bold and italic files next to a font', () => {
		expect(fontSiblings('Fonts/Lora-Regular.ttf').map((s) => s.path)).toEqual(['Fonts/Lora-Bold.ttf', 'Fonts/Lora-Italic.ttf', 'Fonts/Lora-BoldItalic.ttf', 'Fonts/Lora-Bold Italic.ttf']);
		expect(fontSiblings('Georgia.ttf').map((s) => s.path)).toContain('Georgia Bold.ttf');
	});

	it('reads the weights of a variable font', () => {
		const v = new DataView(new ArrayBuffer(80));
		const put = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
		v.setUint16(4, 1);
		put(12, 'fvar');
		v.setUint32(20, 28);
		v.setUint16(32, 16);
		v.setUint16(36, 1);
		v.setUint16(38, 20);
		put(44, 'wght');
		v.setInt16(48, 100);
		v.setInt16(56, 900);
		expect(variableWeights(v.buffer)).toBe('100 900');
		put(44, 'wdth');
		expect(variableWeights(v.buffer)).toBeNull();
		expect(variableWeights(new ArrayBuffer(3))).toBeNull();
	});

	it('puts the chosen font before the style\'s, and the headings follow it when the style has one font', () => {
		const clean = buildCss(opts(), { fonts: { body: '"Inter"' } });
		expect(clean).toMatch(/body \{ margin: 0; font-family: "Inter", -apple-system/);
		expect(clean).toMatch(/h6, \.lumin-embed-heading \{ font-family: "Inter", /);
		expect(buildCss(opts({ style: 'report' }), { fonts: { body: '"Inter"' } })).toMatch(/h6, \.lumin-embed-heading \{ font-family: Georgia/);
		expect(buildCss(opts(), { fonts: { code: '"Fira Code"' } })).toContain('code { font-family: "Fira Code", Menlo');
	});
});

describe('paragraphs and colours', () => {
	it('adds nothing when everything is as the style', () => {
		const css = buildCss(opts());
		for (const s of ['p + p', 'p:has(+ p)', '--callout-color', '--h1-color', '@font-face']) expect(css).not.toContain(s);
	});

	it('sets alignment, line height, spacing, indent and heading colour', () => {
		const css = buildCss(opts({ textAlign: 'justify', lineHeight: 2, paragraphGap: 0, paragraphIndent: 1.5, headingColor: '#C00' }));
		expect(css).toContain('line-height: 2;');
		expect(css).toContain('p { text-align: justify;');
		expect(css).toContain('p:has(+ p) { margin-bottom: 0em; }');
		expect(css).toContain('p + p { text-indent: 1.5em; }');
		expect(css).toContain('.lumin-heading-number { color: #cc0000; }');
		expect(buildCss(opts({ style: 'formal', textAlign: 'left' }))).toContain('p { text-align: start;');
	});

	it('keeps numbers inside their limits, and null for the style\'s own', () => {
		expect(opts({ lineHeight: 9, paragraphGap: -1, paragraphIndent: 50 })).toMatchObject({ lineHeight: 3, paragraphGap: 0, paragraphIndent: 5 });
		expect(sanitizeExportOptions({ lineHeight: 'x', paragraphGap: null })).toMatchObject({ lineHeight: null, paragraphGap: null, paragraphIndent: 0 });
	});

	it('reads callout colours in any of the usual forms, and drops the rest', () => {
		expect(cleanCalloutColors('Note: #abc; my-type = #00AA77\nred, tip red, "x" #123456')).toBe('note: #aabbcc, my-type: #00aa77');
		expect(cleanCalloutColors('note #111111, note #222222')).toBe('note: #222222');
		expect(rgbOf('#2f5bd3')).toBe('47, 91, 211');
	});

	it('gives a type\'s colour to its other names, unless they have their own', () => {
		const css = buildCss(opts({ calloutColors: 'warning: #010203, attention: #040506' }));
		expect(css).toContain('.callout[data-callout="caution"] { --lumin-callout: 1, 2, 3;');
		expect(css).toContain('.callout[data-callout="attention"] { --lumin-callout: 4, 5, 6;');
	});
});

describe('CSS snippets', () => {
	it('takes only names inside the snippets folder', () => {
		expect(cleanSnippets(['a.css', 'a', '../b', 'x/y', '..', '', 7, 'My snippet'])).toEqual(['a', 'My snippet']);
		expect(snippetName('a\u0000b')).toBe('');
		expect(cleanSnippets('a')).toEqual([]);
	});

	it('offers chosen snippets that are gone, so they can be turned off', () => {
		expect(snippetChoices(['b10', 'b2'], ['old', 'b2'])).toEqual([
			{ name: 'b2', missing: false },
			{ name: 'b10', missing: false },
			{ name: 'old', missing: true },
		]);
	});

	it('changes the page only when one is chosen, and goes before the custom CSS', () => {
		const plain = buildDocument('<p>x</p>', 't', opts());
		expect(plain).toContain('<body><div class="lumin-export">');
		const html = buildDocument('<p>x</p>', 't', opts(), '', '.custom {}', { snippetCss: '.snip { } </style>' });
		expect(html).toContain('<body class="theme-light"><div class="lumin-export markdown-preview-view markdown-rendered">');
		expect(html).toContain('var(--h1-color, inherit)');
		expect(html).toContain('.snip { } <\\/style>');
		expect(html.indexOf('.snip')).toBeLessThan(html.indexOf('.custom'));
		expect(html).toContain("default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:");
	});
});

describe('header image', () => {
	const o = (over: Partial<ExportOptions> = {}): ExportOptions => opts({ headerImage: 'logo.png', ...over });

	it('fits the top margin, and at most a third of the width', () => {
		expect(headerImageSize(3, DEFAULT_EXPORT_OPTIONS.margins, 210)).toEqual({ width: 36, height: 12 });
		expect(headerImageSize(20, DEFAULT_EXPORT_OPTIONS.margins, 210).width).toBe(58);
		expect(headerImageSize(1, { top: 50, right: 0, bottom: 0, left: 0 }, 210).height).toBe(25);
	});

	it('is on every page, beside the header text when they share a side', () => {
		expect(buildCss(o(), { headerImage: LOGO })).toMatch(/^@page \{ size: A4 portrait;.*@top-right \{ content: url\("data:image\/svg\+xml/m);
		expect(buildCss(o({ headerText: 'Acme', headerAlign: 'right' }), { headerImage: LOGO })).toMatch(/@top-right \{ content: "Acme" "\\2002" url\(/);
		expect(buildCss(o({ headerText: 'Acme', headerImageAlign: 'left' }), { headerImage: LOGO })).toMatch(/@top-left \{ content: url\([^;]*"\\2002" "Acme";/);
	});

	it('is only on the first page, or the title page when there is one', () => {
		const first = buildCss(o({ headerImagePages: 'first' }), { headerImage: LOGO });
		expect(first).toMatch(/@page :first \{ @top-right \{ content: url\(/);
		expect(first.match(/^@page \{.*$/m)![0]).not.toContain('@top-right');
		const cover = buildCss(o({ headerImagePages: 'first', titlePage: true }), { headerImage: LOGO });
		expect(cover).not.toContain('@page :first');
		expect(cover).toContain('.lumin-cover::before { content: url(');
	});

	it('needs room in the top margin where it is printed, and is left out of a long page', () => {
		const margins = { top: 5, right: 5, bottom: 5, left: 5 };
		expect(effectiveMargins(o({ margins })).top).toBe(12);
		expect(effectiveMargins(o({ margins, titlePage: true, headerImagePages: 'first' })).top).toBe(5);
		expect(longPageOptions(o()).headerImage).toBe('');
	});
});

describe('note properties', () => {
	it('sets every new option', () => {
		const { options, used } = optionsForNote(
			{
				pdf_font: ['Inter', 'Arial'],
				pdf_heading_font: '[[Lora.ttf]]',
				pdf_code_font: 'Fira Code',
				pdf_text_align: 'Justify',
				pdf_line_height: '1,4',
				pdf_paragraph_spacing: 0,
				pdf_paragraph_indent: 2,
				pdf_heading_color: '#c00',
				pdf_callout_colors: { note: '#010203', tip: 5 },
				pdf_css_snippets: 'print, wide.css',
				pdf_header_image: '![[logo.png|50]]',
				pdf_header_image_position: 'left',
				pdf_header_image_pages: 'first',
			},
			DEFAULT_EXPORT_OPTIONS,
		);
		expect(options).toMatchObject({
			bodyFont: 'Inter, Arial',
			headingFont: 'Lora.ttf',
			codeFont: 'Fira Code',
			textAlign: 'justify',
			lineHeight: 1.4,
			paragraphGap: 0,
			paragraphIndent: 2,
			headingColor: '#cc0000',
			calloutColors: 'note: #010203',
			cssSnippets: ['print', 'wide'],
			headerImage: 'logo.png',
			headerImageAlign: 'left',
			headerImagePages: 'first',
		});
		expect(used).toHaveLength(13);
	});

	it('ignores what is not valid, and an empty list turns snippets off', () => {
		expect(optionsForNote({ pdf_heading_color: 'red', pdf_callout_colors: 'note', pdf_font: 5, pdf_text_align: 'up' }, DEFAULT_EXPORT_OPTIONS).used).toEqual([]);
		expect(optionsForNote({ pdf_css_snippets: [] }, opts({ cssSnippets: ['a'] })).options.cssSnippets).toEqual([]);
	});
});

describe('exporting', () => {
	const adapter = { exists: vi.fn(), list: vi.fn(), read: vi.fn() };
	function setup(files: Record<string, number> = {}) {
		const file = (path: string) => (path in files ? { path, extension: path.split('.').pop()!, stat: { size: files[path] } } : null);
		const app = {
			vault: { configDir: '.obsidian', adapter, cachedRead: async () => 'x', getFileByPath: file, readBinary: vi.fn(async (f: { path: string }) => new TextEncoder().encode(f.path).buffer) },
			metadataCache: { getFileCache: () => ({ embeds: [], frontmatter: {} }), getFirstLinkpathDest: (name: string) => file(`Assets/${name}`) },
		};
		const exporter = new PdfExporter(app as never);
		const part: RenderedPart = { html: '<p>Text</p>', css: '', headings: [] };
		(exporter as unknown as { renderer: unknown }).renderer = { render: async () => part };
		const note = { path: 'A.md', basename: 'A', extension: 'md', stat: { mtime: 1 }, parent: { path: '' } } as never;
		return { app, build: async (over: Partial<ExportOptions>) => decode(await exporter.build(note, opts({ pageNumbers: false, ...over }))), exporter };
	}
	const b64 = (s: string): string => Buffer.from(s).toString('base64');

	beforeEach(() => {
		for (const f of Object.values(adapter)) f.mockReset();
	});

	it('puts a font from the vault in the page with its bold file, once for two uses', async () => {
		const { build } = setup({ 'Assets/Lora-Regular.ttf': 10, 'Assets/Lora-Bold.ttf': 10 });
		const html = await build({ bodyFont: 'Lora-Regular.ttf', headingFont: 'Lora-Regular.ttf' });
		expect(html.match(/@font-face/g)).toHaveLength(2);
		expect(html).toContain(`font-weight: 700; font-style: normal; font-display: block; src: url("data:font/ttf;base64,${b64('Assets/Lora-Bold.ttf')}") format("truetype")`);
		expect(html).toContain('font-family: "lumin-font-body", ');
	});

	it('says which font, image or snippet is missing or too large', async () => {
		await expect(setup().build({ bodyFont: 'No.ttf' })).rejects.toThrow('No.ttf');
		await expect(setup({ 'Big.ttf': MAX_FONT_BYTES + 1 }).build({ bodyFont: 'Big.ttf' })).rejects.toThrow('larger than');
		await expect(setup().build({ headerImage: 'logo.png' })).rejects.toThrow('header image');
		adapter.exists.mockResolvedValue(false);
		await expect(setup().build({ cssSnippets: ['gone'] })).rejects.toThrow('"gone"');
	});

	it('reads only the chosen snippets, from the snippets folder', async () => {
		adapter.exists.mockResolvedValue(true);
		adapter.read.mockResolvedValue('.from-snippet {}');
		const { build } = setup();
		expect(await build({})).not.toContain('from-snippet');
		expect(adapter.read).not.toHaveBeenCalled();
		expect(await build({ cssSnippets: ['wide'] })).toContain('.from-snippet {}');
		expect(adapter.read.mock.calls).toEqual([['.obsidian/snippets/wide.css']]);
	});

	it('lists the snippets, and none when the folder does not exist', async () => {
		adapter.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		adapter.list.mockResolvedValue({ files: ['.obsidian/snippets/a.css', '.obsidian/snippets/readme.txt'], folders: [] });
		const { exporter } = setup();
		expect(await exporter.snippetNames()).toEqual([]);
		expect(await exporter.snippetNames()).toEqual(['a']);
	});
});
