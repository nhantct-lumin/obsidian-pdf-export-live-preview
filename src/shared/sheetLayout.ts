/**
 * Putting two pages on each sheet: side by side in reading order, or as a
 * booklet. Pure geometry and page order, no Obsidian and no PDF library; the
 * PDF is drawn from these numbers in src/export/pdfPages.ts.
 */
import { TEXT } from './text';

export const SHEET_LAYOUTS = ['single', 'two-up', 'booklet'] as const;
export type SheetLayout = (typeof SHEET_LAYOUTS)[number];

export const SHEET_LAYOUT_LABELS: Record<SheetLayout, string> = TEXT.labels.sheetLayout;

export interface Size {
	width: number;
	height: number;
}

export interface Box extends Size {
	x: number;
	y: number;
}

/** The pages on one side of a sheet, by index; null is a blank half. */
export type SheetSide = [number | null, number | null];

/**
 * Which pages go on each side of each sheet. Two-up keeps the reading order.
 * A booklet adds blank pages up to a multiple of four, then orders them so
 * the printed stack, folded in half, reads in order: for eight pages the
 * sides are 8·1, 2·7, 6·3, 4·5.
 */
export function sheetOrder(pageCount: number, layout: SheetLayout): SheetSide[] {
	const n = Math.max(0, Math.floor(pageCount));
	const page = (i: number): number | null => (i < n ? i : null);
	const sides: SheetSide[] = [];
	if (layout === 'single') return sides;
	if (layout === 'two-up') {
		for (let i = 0; i < n; i += 2) sides.push([i, page(i + 1)]);
		return sides;
	}
	const total = Math.ceil(n / 4) * 4;
	for (let i = 0; i < total / 2; i++) {
		const outer = page(total - 1 - i);
		const inner = page(i);
		sides.push(i % 2 === 0 ? [outer, inner] : [inner, outer]);
	}
	return sides;
}

/**
 * The sheet for pages of this size: the same paper turned a quarter, so two
 * pages fit on it. Portrait pages sit side by side on a landscape sheet;
 * landscape pages sit one above the other on a portrait sheet.
 */
export function sheetFor(page: Size): Size & { split: 'columns' | 'rows' } {
	return { width: page.height, height: page.width, split: page.width <= page.height ? 'columns' : 'rows' };
}

/** The half of the sheet that holds the first (0) or second (1) page, in PDF units from the bottom left. */
export function slotOf(sheet: Size & { split: 'columns' | 'rows' }, slot: 0 | 1): Box {
	if (sheet.split === 'columns') {
		const width = sheet.width / 2;
		return { x: slot * width, y: 0, width, height: sheet.height };
	}
	const height = sheet.height / 2;
	return { x: 0, y: slot === 0 ? height : 0, width: sheet.width, height };
}

/** Where a page goes in a box: as large as fits, centred, never stretched. */
export function fitInto(page: Size, box: Box): { x: number; y: number; scale: number } {
	const scale = page.width > 0 && page.height > 0 ? Math.min(box.width / page.width, box.height / page.height) : 1;
	return { x: box.x + (box.width - page.width * scale) / 2, y: box.y + (box.height - page.height * scale) / 2, scale };
}
