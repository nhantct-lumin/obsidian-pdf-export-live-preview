import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/export/electronPdf', () => ({
	printHtmlToPdf: vi.fn(async (html: string) => new TextEncoder().encode(html).buffer),
}));
vi.mock('../src/export/printedPages', () => ({
	readPrintedPages: vi.fn(),
}));

import { printHtmlToPdf } from '../src/export/electronPdf';
import { ExportStoppedError, PdfExporter } from '../src/export/pdfExporter';
import { readPrintedPages } from '../src/export/printedPages';
import type { RenderedPart } from '../src/shared/documentParts';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../src/shared/exportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const decode = (b: ArrayBuffer): string => new TextDecoder().decode(b);

/** An exporter over one note with two headings; the printed "PDF" is the page's HTML. */
function setup(frontmatter: Record<string, unknown> = {}, files: Record<string, { size: number; extension: string }> = {}) {
	const file = { path: 'Notes/Plan.md', basename: 'Plan', extension: 'md', stat: { mtime: 1 }, parent: { path: 'Notes' } };
	const vaultFile = (path: string) => (files[path] ? { path, extension: files[path].extension, stat: { size: files[path].size } } : null);
	const app = {
		vault: { cachedRead: vi.fn(async () => '# One\n\n## Two'), getFileByPath: vi.fn(vaultFile), readBinary: vi.fn(async () => new Uint8Array([1, 2, 3]).buffer) },
		metadataCache: { getFileCache: () => ({ embeds: [], frontmatter }), getFirstLinkpathDest: () => null },
	};
	const exporter = new PdfExporter(app as never);
	const part: RenderedPart = {
		html: '<h1 id="h-one">One</h1><h2 id="h-two">Two</h2>',
		css: '',
		headings: [
			{ level: 1, text: 'One', id: 'h-one' },
			{ level: 2, text: 'Two', id: 'h-two' },
		],
	};
	(exporter as unknown as { renderer: { render: () => Promise<RenderedPart> } }).renderer = { render: async () => part };
	return { exporter, file: file as never };
}

beforeEach(() => {
	vi.mocked(printHtmlToPdf).mockClear();
	vi.mocked(readPrintedPages).mockReset();
});

describe('printing twice for page numbers (11.1, 11.2)', () => {
	it('prints once when nothing needs the first print', async () => {
		const { exporter, file } = setup();
		await exporter.build(file, opts());
		expect(printHtmlToPdf).toHaveBeenCalledTimes(1);
		expect(readPrintedPages).not.toHaveBeenCalled();
	});

	it('prints again with the contents\' page numbers and the total, counted after the title page', async () => {
		const { exporter, file } = setup();
		vi.mocked(readPrintedPages).mockResolvedValue({ pages: 5, headings: { 'h-one': 3, 'h-two': 4 }, bodyStart: 3 });
		const html = decode(await exporter.build(file, opts({ titlePage: true, toc: true })));
		expect(printHtmlToPdf).toHaveBeenCalledTimes(2);
		expect(vi.mocked(readPrintedPages).mock.calls[0]![1]).toEqual(['h-one', 'h-two']);
		const first = vi.mocked(printHtmlToPdf).mock.calls[0]![0];
		expect(first).toContain('<span class="lumin-toc-page"></span>');
		expect(first).toContain('counter(pages)');
		expect(first).toContain('id="lumin-body"');
		expect(html).toContain('<span class="lumin-toc-text">One</span><span class="lumin-toc-leader"></span><span class="lumin-toc-page">2</span>');
		expect(html).toContain('"Page " counter(page) " of " "4"');
	});

	it('prints a third time when the second print moved a heading, and no more', async () => {
		const { exporter, file } = setup();
		vi.mocked(readPrintedPages)
			.mockResolvedValueOnce({ pages: 9, headings: { 'h-one': 3, 'h-two': 8 }, bodyStart: 3 })
			.mockResolvedValueOnce({ pages: 10, headings: { 'h-one': 3, 'h-two': 9 }, bodyStart: 3 });
		const html = decode(await exporter.build(file, opts({ toc: true, pageNumbersFrom: 'after-contents' })));
		expect(printHtmlToPdf).toHaveBeenCalledTimes(3);
		expect(readPrintedPages).toHaveBeenCalledTimes(2);
		expect(html).toContain('<span class="lumin-toc-page">7</span>');
		expect(html).toContain('" of " "8"');
	});

	it('can be stopped between the prints', async () => {
		const { exporter, file } = setup();
		let stop = false;
		vi.mocked(readPrintedPages).mockImplementation(async () => {
			stop = true;
			return { pages: 3, headings: {}, bodyStart: 2 };
		});
		await expect(exporter.build(file, opts({ toc: true }), { stopped: () => stop })).rejects.toBeInstanceOf(ExportStoppedError);
		expect(printHtmlToPdf).toHaveBeenCalledTimes(1);
	});
});

describe('watermark image (11.4)', () => {
	it('is read from the vault and put in the page as a data: URL', async () => {
		const { exporter, file } = setup({}, { 'Assets/logo.png': { size: 3, extension: 'png' } });
		const html = decode(await exporter.build(file, opts({ watermarkImage: 'Assets/logo.png' })));
		expect(html).toContain(encodeURIComponent('<image href="data:image/png;base64,AQID"'));
	});

	it('says what is wrong with an image it can\'t use', async () => {
		const { exporter, file } = setup({}, { 'big.png': { size: 2 * 1024 * 1024, extension: 'png' }, 'notes.md': { size: 1, extension: 'md' } });
		await expect(exporter.build(file, opts({ watermarkImage: 'missing.png' }))).rejects.toThrow("The watermark image wasn't found: missing.png");
		await expect(exporter.build(file, opts({ watermarkImage: 'big.png' }))).rejects.toThrow('larger than 1 MB');
		await expect(exporter.build(file, opts({ watermarkImage: 'notes.md' }))).rejects.toThrow('must be a PNG');
	});
});

describe('PDF details (11.6)', () => {
	it('takes the language from the note\'s properties', async () => {
		const { exporter, file } = setup({ lang: 'vi', author: 'Ann' });
		const html = decode(await exporter.build(file, opts()));
		expect(html).toContain('<html lang="vi">');
	});
});
