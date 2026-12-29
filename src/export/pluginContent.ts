import { TEXT } from '../shared/text';
import { CANVAS_POLL_MS, GRID_NOTE_CLASS, GRID_TABLE_CLASS, type GridCell, canvasesMoving, gridTable } from '../shared/pluginContent';

/** Makes what other plugins drew in a rendered note fit for print. The rules are in src/shared/pluginContent.ts. */

/** A canvas as a PNG address, or '' when it has no size or can't be read. */
function snapshot(canvas: HTMLCanvasElement): string {
	if (canvas.width === 0 || canvas.height === 0) return '';
	try {
		return canvas.toDataURL('image/png');
	} catch {
		return '';
	}
}

/** Whether nothing is drawn on a canvas yet. */
function isBlank(canvas: HTMLCanvasElement, png: string): boolean {
	if (png === '') return false;
	const empty = createEl('canvas');
	empty.width = canvas.width;
	empty.height = canvas.height;
	return empty.toDataURL('image/png') === png;
}

/**
 * Waits until charts have finished drawing: a canvas changes without the page
 * changing, so the note looks finished while a chart is still growing. Returns
 * false when one was still changing, or still blank, at the end.
 */
export async function settleCanvases(el: HTMLElement, deadline: number): Promise<boolean> {
	const canvases = Array.from(el.querySelectorAll('canvas'));
	if (canvases.length === 0) return true;
	const start = Date.now();
	let before: string[] = [];
	for (;;) {
		const now = canvases.map(snapshot);
		const blank = canvases.some((c, i) => isBlank(c, now[i]!));
		if (!canvasesMoving(before, now, blank, Date.now() - start)) return !blank;
		if (Date.now() >= deadline) return false;
		before = now;
		await new Promise((r) => window.setTimeout(r, CANVAS_POLL_MS));
	}
}

/** A canvas is empty once the page is written out as HTML, so each becomes an image. */
export function printCanvases(el: HTMLElement): void {
	for (const canvas of Array.from(el.querySelectorAll('canvas'))) {
		const width = canvas.getBoundingClientRect().width;
		const src = snapshot(canvas);
		if (src === '') {
			canvas.replaceWith(createSpan({ cls: 'lumin-missing-image', text: TEXT.images.chartNotIncluded }));
			continue;
		}
		const img = createEl('img', { attr: { src, alt: canvas.getAttribute('aria-label') ?? TEXT.images.chart } });
		if (width > 0) img.setAttribute('width', String(Math.round(width)));
		canvas.replaceWith(img);
	}
}

/**
 * Whether a box is ticked, and what is typed in a field, is kept on the
 * element and not in its attributes, so it is lost when the page is written
 * out as HTML. Dataview and Tasks tick their boxes this way.
 */
export function keepFormState(el: HTMLElement): void {
	for (const input of Array.from(el.querySelectorAll('input'))) {
		if (input.type === 'checkbox' || input.type === 'radio') input.toggleAttribute('checked', input.checked);
		else if (input.value !== '') input.setAttribute('value', input.value);
	}
}

const indexOf = (el: Element, name: string): number => Number(el.getAttribute(name) ?? NaN);
const textOf = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

function cellsOf(root: Element, role: string): GridCell[] {
	const out: GridCell[] = [];
	for (const cell of Array.from(root.querySelectorAll(`[role="row"] [role="${role}"]`))) {
		const row = indexOf(cell.closest('[role="row"]')!, 'aria-rowindex');
		const col = indexOf(cell, 'aria-colindex');
		if (Number.isFinite(row) && Number.isFinite(col)) out.push({ row, col, text: textOf(cell) });
	}
	return out;
}

/**
 * Turns an AG Grid (SQLSeal's results) into a plain table. The grid places
 * its cells with styles the PDF doesn't have, so it printed as a column of
 * words. It holds one page of rows; a line under the table says when there
 * are more.
 */
export function printGrids(el: HTMLElement): void {
	for (const root of Array.from(el.querySelectorAll('.ag-root[role="grid"], .ag-root[role="treegrid"]'))) {
		// Only the header row right above the cells; group headers over it span columns.
		const headers = cellsOf(root, 'columnheader');
		const last = Math.max(...headers.map((c) => c.row));
		const table = gridTable(
			headers.filter((c) => c.row === last),
			cellsOf(root, 'gridcell'),
			indexOf(root, 'aria-rowcount') - Math.max(0, new Set(headers.map((c) => c.row)).size - 1),
			indexOf(root, 'aria-colcount'),
		);
		let outer: Element = root.closest('.ag-root-wrapper') ?? root;
		while (outer.parentElement && el.contains(outer.parentElement) && /(^|\s)ag-theme-/.test(outer.parentElement.className)) outer = outer.parentElement;
		if (!table) {
			outer.remove();
			continue;
		}
		const out = createEl('table', { cls: GRID_TABLE_CLASS });
		const head = out.createEl('thead').createEl('tr');
		for (const name of table.head) head.createEl('th', { text: name });
		const body = out.createEl('tbody');
		for (const row of table.rows) {
			const tr = body.createEl('tr');
			for (const text of row) tr.createEl('td', { text });
		}
		outer.replaceWith(out);
		const notes: string[] = [];
		if (table.rows.length < table.totalRows) notes.push(TEXT.images.gridRows(table.rows.length, table.totalRows));
		if (table.head.length < table.totalCols) notes.push(TEXT.images.gridColumns(table.head.length, table.totalCols));
		if (notes.length > 0) out.insertAdjacentElement('afterend', createDiv({ cls: GRID_NOTE_CLASS, text: notes.join(' ') }));
	}
}

/** The most an image drawn again may measure, in pixels. */
const MAX_DRAWN_PX = 4000;

/**
 * An image another plugin made in memory (a `blob:` address, as Excalidraw
 * uses for its previews), drawn again as PNG so it can go into the PDF. Drawn
 * at three times its size on the page, so an SVG stays sharp in print. Null
 * when it didn't load or can't be read.
 */
export function drawnImage(img: HTMLImageElement): { src: string; width: number } | null {
	if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return null;
	const shown = img.getBoundingClientRect().width || img.naturalWidth;
	const width = Math.min(MAX_DRAWN_PX, Math.max(img.naturalWidth, Math.round(shown * 3)));
	const canvas = createEl('canvas');
	canvas.width = width;
	canvas.height = Math.min(MAX_DRAWN_PX * 2, Math.max(1, Math.round((width * img.naturalHeight) / img.naturalWidth)));
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.imageSmoothingQuality = 'high';
	try {
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
		return { src: canvas.toDataURL('image/png'), width: Math.round(shown) };
	} catch {
		return null;
	}
}
