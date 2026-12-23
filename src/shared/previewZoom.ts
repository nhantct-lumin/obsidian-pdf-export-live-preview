/**
 * Zoom and page maths for the export preview, kept apart from the DOM so it
 * can be tested. Page sizes are in PDF points; the result is CSS pixels per point.
 */

export type Zoom = 'fit-width' | 'fit-page' | number;

/** The zoom levels offered, in percent of the printed size. */
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200] as const;
export const DEFAULT_ZOOM: Zoom = 'fit-width';

/** CSS pixels per PDF point at 100 %: 96 px and 72 pt to the inch. */
export const PX_PER_PT = 96 / 72;

const MIN_SCALE = 0.2;
const MAX_SCALE = 4;

export interface Size {
	width: number;
	height: number;
}

/**
 * CSS pixels per point for a zoom. Fit width makes the widest page fill the
 * view's width; fit page also keeps the tallest page inside its height. All
 * pages share one scale, so a turned page shows at the same size of text.
 */
export function zoomScale(zoom: Zoom, pages: readonly Size[], view: Size): number {
	if (typeof zoom === 'number') return clamp((zoom / 100) * PX_PER_PT);
	if (pages.length === 0 || view.width <= 0) return PX_PER_PT;
	const widest = Math.max(...pages.map((p) => p.width));
	const tallest = Math.max(...pages.map((p) => p.height));
	const byWidth = view.width / widest;
	if (zoom === 'fit-width' || view.height <= 0) return clamp(byWidth);
	return clamp(Math.min(byWidth, view.height / tallest));
}

/** The largest preview canvas: a long page at a high zoom would pass what the browser can draw, and show blank. */
const MAX_CANVAS_SIDE = 32_000;
const MAX_CANVAS_AREA = 64_000_000;

/** Canvas pixels per CSS pixel: the screen's own ratio, or less when the canvas would be too large. */
export function canvasRatio(page: Size, screenRatio: number): number {
	const { width, height } = page;
	if (width <= 0 || height <= 0) return screenRatio;
	return Math.min(screenRatio, MAX_CANVAS_SIDE / Math.max(width, height), Math.sqrt(MAX_CANVAS_AREA / (width * height)));
}

/** A scale as the percentage shown to the reader, rounded. */
export function zoomPercent(scale: number): number {
	return Math.round((scale / PX_PER_PT) * 100);
}

/**
 * The next zoom step in or out from where the preview is now. From a fit mode
 * the step starts at its current percentage, so "zoom in" always gets bigger.
 */
export function stepZoom(currentPercent: number, direction: 1 | -1): number {
	if (direction > 0) return ZOOM_STEPS.find((s) => s > currentPercent + 0.5) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]!;
	return [...ZOOM_STEPS].reverse().find((s) => s < currentPercent - 0.5) ?? ZOOM_STEPS[0];
}

/** Reads a zoom from the zoom menu's value. Anything unknown is the default. */
export function parseZoom(value: string): Zoom {
	if (value === 'fit-width' || value === 'fit-page') return value;
	const n = Number(value);
	return (ZOOM_STEPS as readonly number[]).includes(n) ? n : DEFAULT_ZOOM;
}

/** A page number typed by the reader, as a 0-based index, or null when it isn't a page. */
export function pageIndex(typed: string, pageCount: number): number | null {
	const t = typed.trim();
	const n = Number(t);
	if (t === '' || !Number.isInteger(n) || pageCount < 1) return null;
	return Math.min(pageCount, Math.max(1, n)) - 1;
}

function clamp(scale: number): number {
	return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}
