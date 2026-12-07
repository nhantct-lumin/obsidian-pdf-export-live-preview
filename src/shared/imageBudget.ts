import { formatBytes } from './paths';
import { TEXT } from './text';

/**
 * How much image data one export may put in the print page (step 13.5, D-44).
 * Images are inlined as base64, so the page holds about 1.3× their size, and
 * Chromium decodes them again to print. In the spike, 122 MB of JPEG photos
 * took 1.35 GB of memory and made a 123 MB PDF; past these limits an image is
 * left out with a note, instead of the export failing or the app running out
 * of memory.
 */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGES_TOTAL_BYTES = 250 * 1024 * 1024;

/** Lumin's upload limit on free plans: a bigger PDF is worth a word in the export window. */
export const FREE_UPLOAD_BYTES = 20 * 1024 * 1024;

export type ImageVerdict = { ok: true } | { ok: false; reason: string };

/** Counts the image bytes put into one export. Shared by every note of a combined PDF. */
export class ImageBudget {
	private used = 0;
	/** Images left out so far. */
	leftOut = 0;

	constructor(
		private readonly maxImage = MAX_IMAGE_BYTES,
		private readonly maxTotal = MAX_IMAGES_TOTAL_BYTES,
	) {}

	/** Takes an image of `size` bytes, or says why it is left out. */
	take(size: number): ImageVerdict {
		if (size > this.maxImage) {
			this.leftOut++;
			return { ok: false, reason: TEXT.images.overOne(formatBytes(size), formatBytes(this.maxImage)) };
		}
		if (this.used + size > this.maxTotal) {
			this.leftOut++;
			return { ok: false, reason: TEXT.images.overTotal(formatBytes(this.maxTotal)) };
		}
		this.used += size;
		return { ok: true };
	}
}

/** The notice after an export without the window, or null when every image went in. */
export function leftOutNotice(imagesLeftOut: number): string | null {
	return imagesLeftOut > 0 ? TEXT.images.leftOut(imagesLeftOut) : null;
}

/**
 * The end of the export window's status line: images left out, and a PDF too
 * big for a free Lumin upload. Empty when there is nothing to say.
 */
export function sizeNotes(pdfBytes: number, imagesLeftOut: number): string {
	const notes: string[] = [];
	if (imagesLeftOut > 0) notes.push(TEXT.images.leftOutShort(imagesLeftOut));
	if (pdfBytes > FREE_UPLOAD_BYTES) notes.push(TEXT.images.overUpload(formatBytes(pdfBytes), formatBytes(FREE_UPLOAD_BYTES)));
	return notes.map((n) => ` · ${n}`).join('');
}
