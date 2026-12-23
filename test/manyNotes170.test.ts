import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/export/electronPdf', () => ({
	printHtmlToPdf: vi.fn(async (html: string) => new TextEncoder().encode(html).buffer),
}));
vi.mock('../src/export/printedPages', () => ({ readPrintedPages: vi.fn(), readHeight: vi.fn() }));

import { printHtmlToPdf } from '../src/export/electronPdf';
import { PdfExporter } from '../src/export/pdfExporter';
import { readHeight } from '../src/export/printedPages';
import type { RenderedPart } from '../src/shared/documentParts';
import { buildCss } from '../src/shared/exportHtml';
import { type ExportLink, renameInExportLinks, sanitizeExportLinks, serializeExportLinks } from '../src/shared/exportLinks';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from '../src/shared/exportOptions';
import { MAX_LONG_PAGE_MM, longPageHeight, longPageOptions } from '../src/shared/longPage';
import { optionsForNote } from '../src/shared/noteExportOptions';
import { type NoteRef, compiledNotes, folderIndexNote, missingLinks, orderByIndex } from '../src/shared/noteOrder';
import { canvasRatio } from '../src/shared/previewZoom';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const ref = (path: string | null, offset: number, embed = false): NoteRef => ({ path, offset, embed });
const decode = (b: ArrayBuffer): string => new TextDecoder().decode(b);

describe('notes of an index note', () => {
	const refs = [ref('B.md', 30), ref('Embedded.md', 20, true), ref('A.md', 10), ref('A.md', 40), ref('Index.md', 5), ref(null, 50)];

	it('takes each linked note once, in the order of the text, after the index itself', () => {
		expect(compiledNotes('Index.md', refs, true)).toEqual(['Index.md', 'A.md', 'B.md']);
	});

	it('takes embedded notes too when the index, where they already print, is left out', () => {
		expect(compiledNotes('Index.md', refs, false)).toEqual(['A.md', 'Embedded.md', 'B.md']);
	});

	it('keeps a note that is embedded and also linked', () => {
		expect(compiledNotes('Index.md', [ref('A.md', 1, true), ref('A.md', 2)], true)).toEqual(['Index.md', 'A.md']);
	});

	it('counts the links to notes that do not exist', () => {
		expect(missingLinks(refs)).toBe(1);
	});
});

describe('a folder in the order of its index note', () => {
	it('finds the note named after the folder first, then index, _index and README', () => {
		const folder = { path: 'Work/Book', name: 'Book' };
		expect(folderIndexNote(folder, ['Work/Book/index.md', 'Work/Book/book.md'])).toBe('Work/Book/book.md');
		expect(folderIndexNote(folder, ['Work/Book/README.md', 'Work/Book/_index.md'])).toBe('Work/Book/_index.md');
		expect(folderIndexNote(folder, ['Work/Book/Part/index.md'])).toBeNull();
		expect(folderIndexNote({ path: '', name: 'Vault' }, ['A.md', 'Index.md'])).toBe('Index.md');
	});

	it('puts the index first, then the notes it names, then the rest', () => {
		const notes = ['F/1.md', 'F/2.md', 'F/3.md', 'F/index.md'];
		expect(orderByIndex(notes, 'F/index.md', [ref('F/3.md', 1), ref('Other.md', 2), ref('F/1.md', 3)])).toEqual(['F/index.md', 'F/3.md', 'F/1.md', 'F/2.md']);
		expect(orderByIndex(notes, 'F/index.md', [ref('Other.md', 2)])).toBeNull();
	});
});

describe('records of a PDF made from an index note', () => {
	const link: ExportLink = { pdf: 'F/Book.pdf', notes: ['F/index.md', 'F/1.md'], options: opts(), name: 'Book', at: '2026-12-23T00:00:00.000Z', index: 'F/index.md', withIndex: false };

	it('keeps the index note, and follows it when it moves', () => {
		expect(sanitizeExportLinks(serializeExportLinks([link]))).toEqual([link]);
		expect(renameInExportLinks([link], 'F/index.md', 'F/Start.md')![0]).toMatchObject({ index: 'F/Start.md', notes: ['F/Start.md', 'F/1.md'] });
		// The index isn't in the PDF, so only `index` changes.
		expect(renameInExportLinks([{ ...link, notes: ['F/1.md'] }], 'F/index.md', 'F/Start.md')![0]!.index).toBe('F/Start.md');
	});

	it('leaves older records without an index note as they were', () => {
		const { index: _i, withIndex: _w, ...old } = link;
		expect(sanitizeExportLinks(serializeExportLinks([old]))).toEqual([old]);
	});
});

describe('one long page', () => {
	it('is as tall as the content and margins, at least the paper, at most what a PDF allows', () => {
		expect(longPageHeight(7200, { top: 20, bottom: 10 }, 297, 2)).toBe(2572);
		expect(longPageHeight(100, { top: 20, bottom: 20 }, 297, 2)).toBe(297);
		expect(longPageHeight(14_390, { top: 20, bottom: 20 }, 297, 2)).toBe(MAX_LONG_PAGE_MM);
	});

	it('has no header, footer, page numbers or sheets', () => {
		expect(longPageOptions(opts({ headerText: 'H', footerText: 'F', sheetLayout: 'booklet', toc: true }))).toMatchObject({ headerText: '', footerText: '', pageNumbers: false, tocPageNumbers: false, sheetLayout: 'single', toc: true });
	});

	it('sets one page size and takes out every break', () => {
		const css = buildCss(longPageOptions(opts({ landscape: true })), { longPageMm: 1234 });
		expect(css.match(/@page/g)).toHaveLength(1);
		expect(css).toContain('@page { size: 297mm 1234mm;');
		expect(css).toContain('break-after: auto !important; page: auto !important;');
		expect(buildCss(opts())).not.toContain('page: auto !important');
	});

	it('can be chosen by a note, and saved options stay valid', () => {
		expect(optionsForNote({ pdf_long_page: true }, DEFAULT_EXPORT_OPTIONS)).toMatchObject({ options: { longPage: true }, used: ['pdf_long_page'] });
		expect(sanitizeExportOptions({ longPage: 'yes' }).longPage).toBe(false);
	});

	it('draws a tall preview on a canvas the browser can hold', () => {
		expect(canvasRatio({ width: 600, height: 800 }, 2)).toBe(2);
		const tall = { width: 1600, height: 38_000 };
		const r = canvasRatio(tall, 2);
		expect(tall.height * r).toBeLessThanOrEqual(32_000);
		expect(tall.width * tall.height * r * r).toBeLessThanOrEqual(64_000_001);
	});
});

describe('exporting', () => {
	function setup(frontmatter: Record<string, unknown> = {}) {
		const note = (name: string) => ({ path: `F/${name}.md`, basename: name, extension: 'md', stat: { mtime: 1 }, parent: { path: 'F' } }) as never;
		const app = {
			vault: { cachedRead: async () => 'Text', getFileByPath: () => null },
			metadataCache: { getFileCache: (f: { basename: string }) => ({ embeds: [], frontmatter: f.basename === 'Index' ? frontmatter : {} }), getFirstLinkpathDest: () => null },
		};
		const exporter = new PdfExporter(app as never);
		const part: RenderedPart = { html: '<p>Text</p>', css: '', headings: [] };
		(exporter as unknown as { renderer: unknown }).renderer = { render: async () => part };
		return { exporter, note };
	}

	beforeEach(() => {
		vi.mocked(printHtmlToPdf).mockClear();
		vi.mocked(readHeight).mockReset();
	});

	it('measures the content on the tallest page, then prints a page of its height', async () => {
		const { exporter, note } = setup();
		vi.mocked(readHeight).mockResolvedValue({ pages: 1, height: 7200 });
		const onLongPage = vi.fn();
		const html = decode(await exporter.build(note('A'), opts({ longPage: true, headerText: 'Head', margins: { top: 10, right: 10, bottom: 10, left: 10 } }), { onLongPage }));
		expect(printHtmlToPdf).toHaveBeenCalledTimes(2);
		expect(vi.mocked(printHtmlToPdf).mock.calls[0]![0]).toContain('size: 210mm 5080mm');
		expect(html).toMatch(/size: 210mm 25\d\d(\.\d+)?mm/);
		expect(html).toMatch(/id="lumin-start".*<p>Text<\/p>.*id="lumin-end"/s);
		expect(html).not.toContain('"Head"');
		expect(onLongPage).toHaveBeenCalledWith(true);
	});

	it('gives the page more room when it spills over, and normal pages when the note is too long', async () => {
		const { exporter, note } = setup();
		const onLongPage = vi.fn();
		vi.mocked(readHeight).mockResolvedValueOnce({ pages: 1, height: 7200 }).mockResolvedValueOnce({ pages: 2, height: 1 }).mockResolvedValueOnce({ pages: 1, height: 7200 });
		await exporter.build(note('A'), opts({ longPage: true }), { onLongPage });
		expect(printHtmlToPdf).toHaveBeenCalledTimes(3);
		vi.mocked(readHeight).mockResolvedValue({ pages: 3, height: 50 });
		const html = decode(await exporter.build(note('A'), opts({ longPage: true }), { onLongPage }));
		expect(html).toContain('size: A4 portrait');
		expect(onLongPage.mock.calls).toEqual([[true], [false]]);
	});

	it('takes the title page and {{prop:…}} from the index note', async () => {
		const { exporter, note } = setup({ title: 'The Book', author: 'Sam', client: 'Acme' });
		const run = { headingPerNote: true, main: note('Index') };
		const html = decode((await exporter.buildCombined([note('A'), note('B')], opts({ titlePage: true, headerText: '{{prop:client}}', pageNumbers: false }), 'Index', run))!);
		expect(html).toContain('>The Book<');
		expect(html).toContain('>Sam<');
		expect(html).toContain('"Acme"');
		const plain = decode((await exporter.buildCombined([note('A'), note('B')], opts({ titlePage: true, headerText: '{{prop:client}}', pageNumbers: false }), 'Pile', { headingPerNote: true }))!);
		expect(plain).toContain('>Pile<');
		expect(plain).not.toContain('Acme');
	});
});
