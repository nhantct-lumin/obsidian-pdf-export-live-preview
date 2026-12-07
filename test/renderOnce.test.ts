import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/export/electronPdf', () => ({
	printHtmlToPdf: vi.fn(async (html: string) => new TextEncoder().encode(html).buffer),
}));

import { printHtmlToPdf } from '../src/export/electronPdf';
import { type BuildRun, ExportStoppedError, PdfExporter, RenderCache } from '../src/export/pdfExporter';
import type { RenderedPart } from '../src/shared/documentParts';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../src/shared/exportOptions';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });

/** An exporter over one note whose renderer records the Markdown it was given. */
function setup(note = '# Hello\n\nBody', part: Partial<RenderedPart> = {}) {
	const file = { path: 'Notes/Plan.md', basename: 'Plan', extension: 'md', stat: { mtime: 1 }, parent: { path: 'Notes' } };
	const app = {
		vault: { cachedRead: vi.fn(async () => note) },
		metadataCache: { getFileCache: () => ({ embeds: [] }), getFirstLinkpathDest: () => null },
	};
	const exporter = new PdfExporter(app as never);
	const rendered: string[] = [];
	(exporter as unknown as { renderer: { render: (md: string) => Promise<RenderedPart> } }).renderer = {
		render: async (md: string) => {
			rendered.push(md);
			return { html: `<p>${rendered.length}</p>`, css: '', headings: [], ...part };
		},
	};
	vi.mocked(printHtmlToPdf).mockClear();
	return { exporter, file: file as never, rendered, app };
}

describe('render once, print many (10.1)', () => {
	it('renders the note once while only page options change, and prints every time', async () => {
		const { exporter, file, rendered } = setup();
		const cache = new RenderCache();
		const stages: string[] = [];
		const run: BuildRun = { cache, onStage: (s) => stages.push(s) };
		await exporter.build(file, opts(), run);
		await exporter.build(file, opts({ pageSize: 'Letter', style: 'formal', headerText: 'H', toc: true }), run);
		expect(rendered).toHaveLength(1);
		expect(printHtmlToPdf).toHaveBeenCalledTimes(2);
		expect(stages).toEqual(['render', 'print', 'print']);
		await exporter.build(file, opts({ titleFromFileName: true }), run);
		expect(rendered).toHaveLength(2);
		expect(rendered[1]).toMatch(/^# Plan/);
	});

	it('renders again after the note was edited', async () => {
		const { exporter, file, rendered } = setup();
		const cache = new RenderCache();
		await exporter.build(file, opts(), { cache });
		(file as unknown as { stat: { mtime: number } }).stat.mtime = 2;
		await exporter.build(file, opts(), { cache });
		expect(rendered).toHaveLength(2);
	});

	it('shares one render between builds asked for at the same time, and forgets a failed one', async () => {
		const cache = new RenderCache();
		let calls = 0;
		const ok = (): Promise<RenderedPart> => {
			calls++;
			return Promise.resolve({ html: '', css: '', headings: [] });
		};
		const a = cache.get('k', ok);
		const b = cache.get('k', ok);
		expect(b.cached).toBe(true);
		expect(await a.part).toBe(await b.part);
		expect(calls).toBe(1);
		const failed = cache.get('x', () => Promise.reject(new Error('boom')));
		await expect(failed.part).rejects.toThrow('boom');
		expect(cache.get('x', ok).cached).toBe(false);
	});

	it('renders without a cache when none is given', async () => {
		const { exporter, file, rendered } = setup();
		await exporter.build(file, opts());
		await exporter.build(file, opts());
		expect(rendered).toHaveLength(2);
	});
});

describe('stopping an export (10.5)', () => {
	it('stops before rendering, before printing and after printing', async () => {
		const { exporter, file, rendered } = setup();
		await expect(exporter.build(file, opts(), { stopped: () => true })).rejects.toBeInstanceOf(ExportStoppedError);
		expect(rendered).toHaveLength(0);

		let stop = false;
		const run: BuildRun = { stopped: () => stop, onStage: (s) => (stop = s === 'print' ? stop : true) };
		await expect(exporter.build(file, opts(), run)).rejects.toBeInstanceOf(ExportStoppedError);
		expect(rendered).toHaveLength(1);
		expect(printHtmlToPdf).not.toHaveBeenCalled();

		let printed = false;
		vi.mocked(printHtmlToPdf).mockImplementationOnce(async () => {
			printed = true;
			return new ArrayBuffer(1);
		});
		await expect(exporter.build(file, opts(), { stopped: () => printed })).rejects.toThrow('Export stopped. Nothing was saved.');
	});
});

describe('waiting for other plugins (10.3)', () => {
	it('tells the window whether the note had finished', async () => {
		const done = setup();
		const seen: boolean[] = [];
		await done.exporter.build(done.file, opts(), { onSettled: (s) => seen.push(s) });
		const loading = setup('x', { unsettled: true });
		await loading.exporter.build(loading.file, opts(), { onSettled: (s) => seen.push(s) });
		expect(seen).toEqual([true, false]);
	});
});

describe('export a selection (10.4)', () => {
	it('exports the given Markdown instead of the note, with the note\'s name and properties', async () => {
		const { exporter, file, rendered, app } = setup('# Whole note');
		await exporter.build(file, opts({ titleFromFileName: true }), { markdown: 'Only **this** part' });
		expect(app.vault.cachedRead).not.toHaveBeenCalledWith(file);
		expect(rendered[0]).toBe('# Plan\n\nOnly **this** part');
	});
});
