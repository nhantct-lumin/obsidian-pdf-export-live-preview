import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { withFormFields } from '../src/shared/pdfForm';
import { withDocumentDetails } from '../src/shared/pdfInfo';
import { formFieldSpecs } from '../src/shared/formFields';
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, StandardFonts } from 'pdf-lib';
import { fitInto, sheetFor, sheetOrder, slotOf } from '../src/shared/sheetLayout';
import { imagePlan, isOpaque } from '../src/shared/imageQuality';
import { appendixLinks, optionsForNote } from '../src/shared/noteExportOptions';
import { DEFAULT_EXPORT_OPTIONS, renderKey, sanitizeExportOptions } from '../src/shared/exportOptions';
import { hasWebResources, stripWebResources } from '../src/shared/webResources';
import { EXPORT_CSP, EXPORT_CSP_WEB_IMAGES, buildDocument } from '../src/shared/exportHtml';
import { printerOptions } from '../src/shared/printing';
import { withAppendices, withSheetLayout } from '../src/export/pdfPages';
import { TEXT } from '../src/shared/text';

const A4 = { width: 595.28, height: 841.89 };

async function pdfWith(pages: number, title?: string, size: [number, number] = [A4.width, A4.height]): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (let i = 0; i < pages; i++) doc.addPage(size).drawText(`Page ${i + 1}`, { x: 50, y: 50, font, size: 12 });
	if (title) doc.setTitle(title);
	return doc.save();
}

describe('pages per sheet', () => {
	it('keeps reading order two to a sheet, with a blank half at the end when the count is odd', () => {
		expect(sheetOrder(5, 'two-up')).toEqual([
			[0, 1],
			[2, 3],
			[4, null],
		]);
		expect(sheetOrder(3, 'single')).toEqual([]);
		expect(sheetOrder(0, 'two-up')).toEqual([]);
	});

	it('orders a booklet so the folded stack reads in order, padded to a multiple of four', () => {
		// Pages 8·1, 2·7, 6·3, 4·5 for eight pages (indexes from 0).
		expect(sheetOrder(8, 'booklet')).toEqual([
			[7, 0],
			[1, 6],
			[5, 2],
			[3, 4],
		]);
		expect(sheetOrder(5, 'booklet')).toEqual([
			[null, 0],
			[1, null],
			[null, 2],
			[3, 4],
		]);
		expect(sheetOrder(1, 'booklet')).toEqual([
			[null, 0],
			[null, null],
		]);
	});

	it('turns the paper a quarter and splits it so two pages fit', () => {
		const sheet = sheetFor(A4);
		expect(sheet).toEqual({ width: A4.height, height: A4.width, split: 'columns' });
		expect(slotOf(sheet, 0)).toEqual({ x: 0, y: 0, width: A4.height / 2, height: A4.width });
		expect(slotOf(sheet, 1).x).toBeCloseTo(A4.height / 2);
		const turned = sheetFor({ width: A4.height, height: A4.width });
		expect(turned.split).toBe('rows');
		// The first page goes on top.
		expect(slotOf(turned, 0).y).toBeCloseTo(A4.height / 2);
		expect(slotOf(turned, 1).y).toBe(0);
	});

	it('fits a page into its half as large as it goes, centred', () => {
		const at = fitInto(A4, slotOf(sheetFor(A4), 1));
		expect(at.scale).toBeCloseTo(Math.SQRT1_2, 2);
		expect(at.y).toBeCloseTo(0, 0);
		expect(at.x + A4.width * at.scale).toBeCloseTo(A4.height, 0);
	});

	it('makes a PDF with half as many sheets, keeping the title and language', async () => {
		const src = await PDFDocument.load(await pdfWith(5, 'Plan'));
		src.catalog.set(PDFName.of('Lang'), src.context.obj('vi') as never);
		const out = await PDFDocument.load(await withSheetLayout(await src.save(), 'two-up'));
		expect(out.getPageCount()).toBe(3);
		const { width, height } = out.getPage(0).getSize();
		expect(width).toBeCloseTo(A4.height);
		expect(height).toBeCloseTo(A4.width);
		expect(out.getTitle()).toBe('Plan');
		const booklet = await PDFDocument.load(await withSheetLayout(await pdfWith(5), 'booklet'));
		expect(booklet.getPageCount()).toBe(4);
	});

	it('leaves the PDF alone with one page per sheet', async () => {
		const pdf = await pdfWith(2);
		expect(await withSheetLayout(pdf, 'single')).toBe(pdf);
	});

	it('asks the printer for two pages per sheet, but not for a booklet', () => {
		expect(printerOptions({ ...DEFAULT_EXPORT_OPTIONS, sheetLayout: 'two-up' }).pagesPerSheet).toBe(2);
		expect(printerOptions({ ...DEFAULT_EXPORT_OPTIONS, sheetLayout: 'booklet' }).pagesPerSheet).toBeUndefined();
		expect(printerOptions(DEFAULT_EXPORT_OPTIONS).pagesPerSheet).toBeUndefined();
	});
});

describe('appendix', () => {
	it('reads the links in pdf_appendix, once each', () => {
		expect(appendixLinks('[[Terms.pdf]]')).toEqual(['Terms.pdf']);
		expect(appendixLinks(['[[Terms.pdf|the terms]]', 'Folder/Price list.pdf', '[[Terms.pdf]]', '', 3, null])).toEqual(['Terms.pdf', 'Folder/Price list.pdf']);
		expect(appendixLinks('![[Scan.pdf#page=2]]')).toEqual(['Scan.pdf']);
		expect(appendixLinks(undefined)).toEqual([]);
	});

	it("adds every appendix page after the note's pages, with a bookmark for each appendix", async () => {
		const note = await pdfWith(2, 'Plan');
		const out = await PDFDocument.load(
			await withAppendices(
				note,
				[
					{ name: 'Terms', bytes: await pdfWith(3) },
					{ name: 'Price list', bytes: await pdfWith(1) },
				],
				true,
			),
		);
		expect(out.getPageCount()).toBe(6);
		expect(out.getTitle()).toBe('Plan');
		const outlines = out.catalog.lookup(PDFName.of('Outlines'), PDFDict);
		expect(outlines.lookup(PDFName.of('Count'), PDFNumber).asNumber()).toBe(2);
		const first = outlines.lookup(PDFName.of('First'), PDFDict);
		const last = outlines.lookup(PDFName.of('Last'), PDFDict);
		expect(first.get(PDFName.of('Next'))).toBe(outlines.get(PDFName.of('Last')));
		expect(String(first.get(PDFName.of('Title')))).toContain('FEFF');
		// The bookmark opens the appendix's first page: page 3 of the result.
		const dest = last.lookup(PDFName.of('Dest')) as unknown as { get(i: number): unknown };
		expect(dest.get(0)).toBe(out.getPage(5).ref);
		expect(dest.get(0)).toBeInstanceOf(PDFRef);
	});

	it("keeps a printed PDF's details, tags and fillable fields when appending", async () => {
		// Printed by Chromium, then given details and fields as incremental updates, as an export does.
		const printed = new Uint8Array(readFileSync('test/fixtures/form-fields/printed.pdf'));
		const detailed = withDocumentDetails(printed, { author: 'Ann', subject: 'Plan' });
		const filled = withFormFields(detailed, formFieldSpecs([{ id: 'lumin-field-1', mark: { type: 'signature', signer: 1, label: '' } }]), 'mm/dd/yyyy').bytes;
		const before = await PDFDocument.load(filled, { updateMetadata: false });
		const out = await PDFDocument.load(await withAppendices(filled, [{ name: 'Terms', bytes: await pdfWith(2) }], true), { updateMetadata: false });
		expect(out.getPageCount()).toBe(before.getPageCount() + 2);
		expect(out.getAuthor()).toBe('Ann');
		expect(out.getSubject()).toBe('Plan');
		expect(out.getForm().getFields().map((x) => x.getName())).toEqual(before.getForm().getFields().map((x) => x.getName()));
		expect(out.getForm().getFields().length).toBeGreaterThan(0);
		expect(out.catalog.get(PDFName.of('StructTreeRoot'))).toBeDefined();
		expect(out.catalog.get(PDFName.of('MarkInfo'))).toBeDefined();
		const sheets = await PDFDocument.load(await withSheetLayout(filled, 'two-up'), { updateMetadata: false });
		expect(sheets.getPageCount()).toBe(Math.ceil(before.getPageCount() / 2));
		expect(sheets.getAuthor()).toBe('Ann');
	});

	it('adds no bookmarks when bookmarks are off, and changes nothing without appendices', async () => {
		const note = await pdfWith(1);
		const out = await PDFDocument.load(await withAppendices(note, [{ name: 'A', bytes: await pdfWith(1) }], false));
		expect(out.catalog.get(PDFName.of('Outlines'))).toBeUndefined();
		expect(await withAppendices(note, [], true)).toBe(note);
	});

	it('says which appendix is not a PDF', async () => {
		await expect(withAppendices(await pdfWith(1), [{ name: 'Notes', bytes: new TextEncoder().encode('not a pdf') }], true)).rejects.toThrow(TEXT.errors.appendixUnreadable('Notes'));
	});
});

describe('image size', () => {
	it('keeps images as they are on Original, and for types it should not redraw', () => {
		expect(imagePlan('original', 'image/png', 5000, 4000)).toBeNull();
		expect(imagePlan('screen', 'image/gif', 5000, 4000)).toBeNull();
		expect(imagePlan('screen', 'image/svg+xml', 5000, 4000)).toBeNull();
		expect(imagePlan('print', 'image/png', 0, 10)).toBeNull();
	});

	it('shrinks to the longest side allowed, keeping the shape', () => {
		expect(imagePlan('print', 'image/jpeg', 6000, 4000)).toEqual({ width: 2400, height: 1600, format: 'jpeg', quality: 0.85 });
		expect(imagePlan('screen', 'image/jpeg', 4000, 6000)).toEqual({ width: 933, height: 1400, format: 'jpeg', quality: 0.72 });
	});

	it('for printing, leaves small images alone and keeps screenshots lossless', () => {
		expect(imagePlan('print', 'image/jpeg', 1200, 800)).toBeNull();
		expect(imagePlan('print', 'image/png', 1200, 800)).toBeNull();
		expect(imagePlan('print', 'image/png', 3000, 1500)?.format).toBe('png');
		expect(imagePlan('print', 'image/bmp', 100, 100)?.format).toBe('png');
	});

	it('for the screen, saves pictures as JPEG unless they have transparent pixels', () => {
		expect(imagePlan('screen', 'image/png', 800, 600)?.format).toBe('jpeg-if-opaque');
		expect(isOpaque([0, 0, 0, 255, 9, 9, 9, 255])).toBe(true);
		expect(isOpaque([0, 0, 0, 255, 9, 9, 9, 254])).toBe(false);
	});

	it('renders the note again when the image size changes, but not for pages per sheet', () => {
		expect(renderKey({ ...DEFAULT_EXPORT_OPTIONS, imageQuality: 'screen' })).not.toBe(renderKey(DEFAULT_EXPORT_OPTIONS));
		expect(renderKey({ ...DEFAULT_EXPORT_OPTIONS, sheetLayout: 'booklet' })).toBe(renderKey(DEFAULT_EXPORT_OPTIONS));
	});
});

describe('options', () => {
	it('defaults to original images and one page per sheet, and drops unknown values', () => {
		expect(DEFAULT_EXPORT_OPTIONS.imageQuality).toBe('original');
		expect(DEFAULT_EXPORT_OPTIONS.sheetLayout).toBe('single');
		expect(sanitizeExportOptions({ imageQuality: 'tiny', sheetLayout: 'four-up' })).toMatchObject({ imageQuality: 'original', sheetLayout: 'single' });
		expect(sanitizeExportOptions({ imageQuality: 'print', sheetLayout: 'two-up' })).toMatchObject({ imageQuality: 'print', sheetLayout: 'two-up' });
	});

	it('reads pdf_images and pdf_layout from a note, with a few other words for the layout', () => {
		const r = optionsForNote({ pdf_images: 'Screen', pdf_layout: '2-up' }, DEFAULT_EXPORT_OPTIONS);
		expect(r.options).toMatchObject({ imageQuality: 'screen', sheetLayout: 'two-up' });
		expect(r.used).toEqual(['pdf_images', 'pdf_layout']);
		expect(optionsForNote({ pdf_layout: 'Booklet' }, DEFAULT_EXPORT_OPTIONS).options.sheetLayout).toBe('booklet');
		expect(optionsForNote({ pdf_layout: 'poster', pdf_images: 'huge' }, DEFAULT_EXPORT_OPTIONS).used).toEqual([]);
	});
});

describe('images from the web', () => {
	const md = ['![Chart](https://example.com/chart.png)', '<img src="https://example.com/a.png" alt="A">', '![Talk](https://www.youtube.com/watch?v=abc)', '<iframe src="https://example.com/map"></iframe>', '![Logo][logo]', '', '[logo]: https://example.com/logo.png'].join('\n');

	it('stays offline by default', () => {
		const out = stripWebResources(md);
		expect(out).not.toContain('https://example.com/chart.png)');
		expect(out).not.toContain('<img');
		expect(hasWebResources(md)).toBe(true);
	});

	it('keeps only images when the user allowed them: no players, frames or web styles', () => {
		const out = stripWebResources(md, { images: true });
		expect(out).toContain('![Chart](https://example.com/chart.png)');
		expect(out).toContain('<img src="https://example.com/a.png" alt="A">');
		expect(out).toContain('![Logo][logo]');
		expect(out).not.toContain('youtube.com/watch');
		expect(out).not.toContain('<iframe');
		expect(hasWebResources('![Chart](https://example.com/chart.png)', { images: true })).toBe(false);
		expect(stripWebResources('<style>@import url(https://example.com/x.css);</style>', { images: true })).not.toContain('example.com');
	});

	it('lets the page load web images, and nothing else, only when allowed', () => {
		expect(buildDocument('<p>x</p>', 'T', DEFAULT_EXPORT_OPTIONS)).toContain(`content="${EXPORT_CSP}"`);
		const allowed = buildDocument('<p>x</p>', 'T', DEFAULT_EXPORT_OPTIONS, '', '', { webImages: true });
		expect(allowed).toContain(`content="${EXPORT_CSP_WEB_IMAGES}"`);
		expect(EXPORT_CSP_WEB_IMAGES).toMatch(/img-src data: https: http:;/);
		expect(EXPORT_CSP_WEB_IMAGES.replace(/img-src[^;]*;/, '')).not.toMatch(/https?:/);
	});
});
