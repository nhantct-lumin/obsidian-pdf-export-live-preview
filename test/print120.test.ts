import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/export/electronPdf', () => ({
	printHtmlToPdf: vi.fn(async (html: string) => new TextEncoder().encode(html).buffer),
	printHtmlToPrinter: vi.fn(async () => true),
}));
vi.mock('../src/export/printedPages', () => ({
	readPrintedPages: vi.fn(),
}));

import { printHtmlToPdf, printHtmlToPrinter } from '../src/export/electronPdf';
import { PdfExporter } from '../src/export/pdfExporter';
import { readPrintedPages } from '../src/export/printedPages';
import type { RenderedPart } from '../src/shared/documentParts';
import { NoPrinterError, type PrintTarget, isNoPrinter, isPrintCancelled, printerOptions, runPrintJob } from '../src/shared/printing';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../src/shared/exportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });

function setup() {
	const file = { path: 'Notes/Plan.md', basename: 'Plan', extension: 'md', stat: { mtime: 1 }, parent: { path: 'Notes' } };
	const app = {
		vault: { cachedRead: vi.fn(async () => '# One'), getFileByPath: vi.fn(() => null), createBinary: vi.fn() },
		metadataCache: { getFileCache: () => ({ embeds: [], frontmatter: {} }), getFirstLinkpathDest: () => null },
	};
	const exporter = new PdfExporter(app as never);
	const part: RenderedPart = { html: '<h1 id="h-one">One</h1>', css: '', headings: [{ level: 1, text: 'One', id: 'h-one' }] };
	(exporter as unknown as { renderer: { render: () => Promise<RenderedPart> } }).renderer = { render: async () => part };
	return { exporter, file: file as never, app };
}

beforeEach(() => {
	vi.mocked(printHtmlToPdf).mockClear();
	vi.mocked(printHtmlToPrinter).mockClear();
	vi.mocked(readPrintedPages).mockReset();
});

describe('print', () => {
	it('always shows the print window, with the paper and orientation of the export', () => {
		expect(printerOptions(opts({ pageSize: 'Letter', landscape: true }))).toEqual({
			silent: false,
			printBackground: true,
			pageSize: 'Letter',
			landscape: true,
			margins: { marginType: 'default' },
		});
	});

	it('treats a closed print window as cancelled, not as an error', () => {
		expect(isPrintCancelled('cancelled')).toBe(true);
		expect(isPrintCancelled('Print job canceled')).toBe(true);
		expect(isPrintCancelled('Invalid printer settings')).toBe(false);
		expect(isPrintCancelled('')).toBe(false);
		expect(isPrintCancelled(undefined)).toBe(false);
	});

	it('hands over the page the PDF was made from', async () => {
		const { exporter, file } = setup();
		const pages: string[] = [];
		await exporter.build(file, opts(), { onPage: (page) => pages.push(page()) });
		expect(pages).toEqual([vi.mocked(printHtmlToPdf).mock.calls[0]![0]]);
	});

	it('hands over the last page when the PDF is printed again for page numbers', async () => {
		const { exporter, file } = setup();
		vi.mocked(readPrintedPages).mockResolvedValue({ pages: 3, headings: { 'h-one': 3 }, bodyStart: 3 });
		const pages: string[] = [];
		await exporter.build(file, opts({ titlePage: true, toc: true }), { onPage: (page) => pages.push(page()) });
		const calls = vi.mocked(printHtmlToPdf).mock.calls;
		expect(calls.length).toBe(2);
		expect(pages).toEqual([calls[1]![0]]);
		expect(pages[0]).toContain('<span class="lumin-toc-page">');
	});

	it('sends the page to the printer and saves nothing in the vault', async () => {
		const { exporter, app } = setup();
		await expect(exporter.sendToPrinter(() => '<html></html>', opts({ pageSize: 'A5' }))).resolves.toBe(true);
		expect(printHtmlToPrinter).toHaveBeenCalledWith('<html></html>', expect.objectContaining({ pageSize: 'A5', silent: false }));
		expect(app.vault.createBinary).not.toHaveBeenCalled();
	});

	it('tells a missing printer apart from other failures', () => {
		expect(isNoPrinter('No valid printers available')).toBe(true);
		expect(isNoPrinter('no printer')).toBe(true);
		expect(isNoPrinter('Invalid printer settings')).toBe(false);
		expect(isNoPrinter(undefined)).toBe(false);
	});
});

describe('one print job', () => {
	function target(over: Partial<PrintTarget> = {}) {
		let closed: () => void = () => undefined;
		let answer: (success: boolean, reason: string) => void = () => undefined;
		const t: PrintTarget = {
			print: vi.fn((_o, cb) => {
				answer = cb;
			}),
			onClosed: (l) => {
				closed = l;
			},
			...over,
		};
		return { t, close: () => closed(), answer: (s: boolean, r = '') => answer(s, r) };
	}
	const o = printerOptions(opts());
	const flush = () => new Promise((r) => setTimeout(r, 0));

	it('resolves true when the pages went to a printer', async () => {
		const { t, answer } = target();
		const job = runPrintJob(t, o);
		await flush();
		answer(true);
		await expect(job).resolves.toBe(true);
	});

	it('resolves false when the print window was cancelled', async () => {
		const { t, answer } = target();
		const job = runPrintJob(t, o);
		await flush();
		answer(false, 'cancelled');
		await expect(job).resolves.toBe(false);
	});

	it('resolves false when the window showing the page is closed, even if no answer comes', async () => {
		const { t, close } = target();
		const job = runPrintJob(t, o);
		await flush();
		close();
		await expect(job).resolves.toBe(false);
	});

	it('fails with advice when there is no printer, before opening the print window', async () => {
		const { t } = target({ getPrintersAsync: async () => [] });
		await expect(runPrintJob(t, o)).rejects.toBeInstanceOf(NoPrinterError);
		expect(t.print).not.toHaveBeenCalled();
	});

	it('prints when the list of printers can\'t be read', async () => {
		const { t, answer } = target({ getPrintersAsync: async () => Promise.reject(new Error('x')) });
		const job = runPrintJob(t, o);
		await flush();
		answer(true);
		await expect(job).resolves.toBe(true);
	});

	it('turns Electron\'s "no printers" reason into advice, and keeps other reasons', async () => {
		const a = target();
		const j1 = runPrintJob(a.t, o);
		await flush();
		a.answer(false, 'No valid printers available');
		await expect(j1).rejects.toBeInstanceOf(NoPrinterError);
		const b = target();
		const j2 = runPrintJob(b.t, o);
		await flush();
		b.answer(false, 'Invalid printer settings');
		await expect(j2).rejects.toThrow('Invalid printer settings');
	});
});
