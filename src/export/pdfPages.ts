import { EncryptedPDFError, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, type PDFRef, PDFString } from 'pdf-lib';
import { type SheetLayout, fitInto, sheetFor, sheetOrder, slotOf } from '../shared/sheetLayout';
import { TEXT } from '../shared/text';

/**
 * Work on the finished PDF's pages, after Chromium printed them: PDFs from the
 * vault added at the end, and two pages on each sheet. Uses pdf-lib, which
 * reads and writes PDF files in memory. No network, no Obsidian.
 */

/** A PDF from the vault to add after the note's pages. */
export interface Appendix {
	/** The file's name without `.pdf`, used for its bookmark and in errors. */
	name: string;
	bytes: ArrayBuffer | Uint8Array;
}

const LOAD = { updateMetadata: false } as const;

async function loadAppendix(a: Appendix): Promise<PDFDocument> {
	try {
		return await PDFDocument.load(a.bytes, LOAD);
	} catch (e) {
		if (e instanceof EncryptedPDFError) throw new Error(TEXT.errors.appendixLocked(a.name));
		throw new Error(TEXT.errors.appendixUnreadable(a.name));
	}
}

/**
 * Adds every page of each appendix after the PDF's own pages. With
 * `bookmarks`, each appendix gets a bookmark with its name, after the
 * bookmarks of the headings. The note's pages, links, tags and form fields
 * are kept as they are.
 */
export async function withAppendices(pdf: Uint8Array, appendices: readonly Appendix[], bookmarks: boolean): Promise<Uint8Array> {
	if (appendices.length === 0) return pdf;
	const doc = await PDFDocument.load(pdf, LOAD);
	for (const a of appendices) {
		const src = await loadAppendix(a);
		const pages = await doc.copyPages(src, src.getPageIndices());
		for (const page of pages) {
			// The appendix's own reading order belongs to its own file; here it would point into the note's.
			page.node.delete(PDFName.of('StructParents'));
			doc.addPage(page);
		}
		if (bookmarks && pages[0]) addBookmark(doc, a.name, pages[0].ref);
	}
	return doc.save({ useObjectStreams: false });
}

/** A top-level bookmark at the end of the outline, opening `page`. */
function addBookmark(doc: PDFDocument, title: string, page: PDFRef): void {
	const ctx = doc.context;
	const OUTLINES = PDFName.of('Outlines');
	let outlinesRef = doc.catalog.get(OUTLINES) as PDFRef | undefined;
	let outlines = doc.catalog.lookupMaybe(OUTLINES, PDFDict);
	if (!outlines || !outlinesRef) {
		outlines = ctx.obj({ Type: 'Outlines' });
		outlinesRef = ctx.register(outlines);
		doc.catalog.set(OUTLINES, outlinesRef);
	}
	const item = ctx.obj({ Title: PDFHexString.fromText(title), Parent: outlinesRef, Dest: [page, 'Fit'] });
	const itemRef = ctx.register(item);
	const lastRef = outlines.get(PDFName.of('Last')) as PDFRef | undefined;
	const last = lastRef ? outlines.lookupMaybe(PDFName.of('Last'), PDFDict) : undefined;
	if (last && lastRef) {
		last.set(PDFName.of('Next'), itemRef);
		item.set(PDFName.of('Prev'), lastRef);
	} else {
		outlines.set(PDFName.of('First'), itemRef);
	}
	outlines.set(PDFName.of('Last'), itemRef);
	const count = outlines.lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber() ?? 0;
	outlines.set(PDFName.of('Count'), PDFNumber.of(count >= 0 ? count + 1 : count - 1));
}

/**
 * The pages laid out two to a sheet, as `sheetOrder` says. The sheet is the
 * first page's paper turned a quarter. The new file keeps the document's
 * details and language; links, bookmarks, tags and form fields don't carry
 * over, as the pages are drawn as pictures of themselves (still as text and
 * shapes, so nothing gets blurry).
 */
export async function withSheetLayout(pdf: Uint8Array, layout: SheetLayout): Promise<Uint8Array> {
	if (layout === 'single') return pdf;
	const src = await PDFDocument.load(pdf, LOAD);
	const pages = src.getPages();
	if (pages.length === 0) return pdf;
	const out = await PDFDocument.create({ updateMetadata: false });
	const drawn = await out.embedPages(pages);
	const sheet = sheetFor(pages[0]!.getSize());
	for (const side of sheetOrder(pages.length, layout)) {
		const page = out.addPage([sheet.width, sheet.height]);
		side.forEach((index, slot) => {
			const e = index === null ? undefined : drawn[index];
			if (!e) return;
			const at = fitInto({ width: e.width, height: e.height }, slotOf(sheet, slot as 0 | 1));
			page.drawPage(e, { x: at.x, y: at.y, xScale: at.scale, yScale: at.scale });
		});
	}
	copyDetails(src, out);
	return out.save({ useObjectStreams: false });
}

function copyDetails(from: PDFDocument, to: PDFDocument): void {
	const title = from.getTitle();
	if (title) to.setTitle(title, { showInWindowTitleBar: true });
	const author = from.getAuthor();
	if (author) to.setAuthor(author);
	const subject = from.getSubject();
	if (subject) to.setSubject(subject);
	const keywords = from.getKeywords();
	if (keywords) to.setKeywords([keywords]);
	const creator = from.getCreator();
	if (creator) to.setCreator(creator);
	const producer = from.getProducer();
	if (producer) to.setProducer(producer);
	const lang = from.catalog.lookup(PDFName.of('Lang'));
	if (lang instanceof PDFString || lang instanceof PDFHexString) to.catalog.set(PDFName.of('Lang'), lang);
}
