/**
 * Making images smaller for the PDF: how large each image may be and how it
 * is saved. Pure numbers, no Obsidian; the drawing is done with a canvas in
 * src/export/renderNote.ts.
 *
 * Chromium keeps a JPEG as JPEG in the PDF, but stores every other image
 * without loss, so a large PNG photo makes a heavy PDF. Shrinking an image
 * to what the page can show, and saving photos as JPEG, is what makes the
 * file lighter.
 */
import { TEXT } from './text';

export const IMAGE_QUALITIES = ['original', 'print', 'screen'] as const;
export type ImageQuality = (typeof IMAGE_QUALITIES)[number];

export const IMAGE_QUALITY_LABELS: Record<ImageQuality, string> = TEXT.labels.imageQuality;

/** The longest side in pixels, and the JPEG quality. Print: about 200 dpi across an A4 page. */
const LIMITS: Record<Exclude<ImageQuality, 'original'>, { maxSide: number; jpeg: number }> = {
	print: { maxSide: 2400, jpeg: 0.85 },
	screen: { maxSide: 1400, jpeg: 0.72 },
};

/** Image types that can be drawn again smaller. GIF (may be animated) and SVG (drawn as shapes) are left alone. */
const RESIZABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'image/avif']);

export interface ImagePlan {
	width: number;
	height: number;
	/** JPEG; PNG; or JPEG unless the image has transparent pixels, which JPEG would turn black. */
	format: 'jpeg' | 'png' | 'jpeg-if-opaque';
	/** JPEG quality from 0 to 1. */
	quality: number;
}

/**
 * How to save an image of this type and size, or null to keep it as it is.
 * The result is used only when it is smaller than the original file.
 */
export function imagePlan(quality: ImageQuality, type: string, width: number, height: number): ImagePlan | null {
	if (quality === 'original' || !RESIZABLE.has(type) || !(width > 0) || !(height > 0)) return null;
	const limit = LIMITS[quality];
	const scale = Math.min(1, limit.maxSide / Math.max(width, height));
	const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
	if (type === 'image/jpeg') {
		// A JPEG that fits already is only saved again for the screen.
		return scale === 1 && quality === 'print' ? null : { ...size, format: 'jpeg', quality: limit.jpeg };
	}
	if (quality === 'screen') return { ...size, format: 'jpeg-if-opaque', quality: limit.jpeg };
	// For printing, other images keep a lossless format, so text in screenshots stays sharp.
	return scale === 1 && type !== 'image/bmp' ? null : { ...size, format: 'png', quality: 1 };
}

/** True when every pixel of RGBA data is fully opaque. */
export function isOpaque(rgba: ArrayLike<number>): boolean {
	for (let i = 3; i < rgba.length; i += 4) {
		if (rgba[i] !== 255) return false;
	}
	return true;
}
