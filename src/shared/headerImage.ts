/**
 * An image from the vault in the page header, such as a logo. The size comes
 * from the top margin, so a bigger margin gives a bigger image. Pure numbers
 * and SVG, no Obsidian.
 */
import type { Alignment, Margins } from './exportOptions';
import { escapeHtml } from './html';

/** Which pages have it. With a title page, `first` is the title page. */
export const HEADER_IMAGE_PAGES = ['all', 'first'] as const;
export type HeaderImagePages = (typeof HEADER_IMAGE_PAGES)[number];

/** An image as a `data:` URL, and its width divided by its height. */
export interface HeaderImage {
	url: string;
	ratio: number;
}

/** The share of the top margin the image may fill, and the tallest it gets, in mm. */
const MARGIN_SHARE = 0.6;
const MAX_HEIGHT_MM = 25;
/** The share of the width between the margins it may fill. */
const WIDTH_SHARE = 1 / 3;

const round = (n: number): number => Math.round(n * 100) / 100;

/** The image's size in mm for these margins and paper width. */
export function headerImageSize(ratio: number, m: Margins, paperWidth: number): { width: number; height: number } {
	const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
	const maxWidth = Math.max(5, (paperWidth - m.left - m.right) * WIDTH_SHARE);
	const height = Math.min(MAX_HEIGHT_MM, m.top * MARGIN_SHARE, maxWidth / r);
	return { width: round(height * r), height: round(height) };
}

/** The image at that size, as a CSS `url()`. An SVG around it carries the size, which a margin box can't set. */
export function headerImageUrl(image: HeaderImage, size: { width: number; height: number }): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}mm" height="${size.height}mm" viewBox="0 0 ${size.width} ${size.height}"><image href="${escapeHtml(image.url)}" width="${size.width}" height="${size.height}" preserveAspectRatio="xMidYMid meet"/></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The image on the title page, which has no margins or header: at the top, where the header would be. */
export function coverImageCss(coverClass: string, url: string, align: Alignment, m: Margins, size: { height: number }): string {
	const side = Math.max(m.left, 20);
	const place = align === 'center' ? 'left: 0; right: 0; text-align: center;' : align === 'left' ? `left: ${side}mm;` : `right: ${side}mm;`;
	return `.${coverClass} { position: relative; } .${coverClass}::before { content: ${url}; position: absolute; top: ${round((m.top - size.height) / 2)}mm; ${place} line-height: 0; }`;
}
