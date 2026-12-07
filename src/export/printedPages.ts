import { loadPdfJs } from 'obsidian';
import type { PrintedPages } from '../shared/pageNumbering';

/**
 * Reads where things landed in a printed PDF, for the second print (D-41).
 * Chromium turns every link target in the page (the contents' links, and the
 * marker where the notes start) into a named destination; the page each one
 * points to is read with the pdf.js that ships with Obsidian.
 */

interface PdfJsDoc {
	numPages: number;
	getDestinations(): Promise<Record<string, unknown[]> | null>;
	getPageIndex(ref: unknown): Promise<number>;
	destroy(): Promise<void>;
}
interface PdfJs {
	getDocument(src: { data: Uint8Array }): { promise: Promise<PdfJsDoc> };
}

/** A destination name as Chromium wrote it, in the form the page used for the id. */
function idOf(name: string): string {
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

/** The page count, and the page (from 1) of each id in `ids` and of `bodyAnchor`, when the PDF has a destination for it. */
export async function readPrintedPages(bytes: ArrayBuffer, ids: readonly string[], bodyAnchor: string): Promise<PrintedPages> {
	const pdfjs = (await loadPdfJs()) as PdfJs;
	const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
	try {
		const wanted = new Set([...ids, bodyAnchor]);
		const headings: Record<string, number> = {};
		let bodyStart: number | undefined;
		for (const [name, dest] of Object.entries((await doc.getDestinations()) ?? {})) {
			const id = idOf(name);
			if (!wanted.has(id) || !Array.isArray(dest) || dest[0] === undefined) continue;
			const page = (await doc.getPageIndex(dest[0])) + 1;
			if (id === bodyAnchor) bodyStart = page;
			else headings[id] = page;
		}
		return bodyStart === undefined ? { pages: doc.numPages, headings } : { pages: doc.numPages, headings, bodyStart };
	} finally {
		await doc.destroy();
	}
}
