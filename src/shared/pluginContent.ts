/**
 * What other plugins put in a note, made fit for print. The export asks no
 * plugin anything: it waits for their blocks, leaves out their controls, and
 * turns what only works on screen (a canvas, a scrolling grid) into something
 * that prints. Tried with Excalidraw, Kanban, Tasks, Dataview, Charts, Table
 * Extended and SQLSeal; the rules name a plugin's classes only where nothing
 * more general tells its parts apart.
 *
 * Pure: no Obsidian imports. The parts that touch elements are in
 * src/export/pluginContent.ts.
 */
import { splitFrontmatter } from './exportMarkdown';

/** Blocks whose plugin hasn't written anything yet. */
export const PENDING_PLUGIN_BLOCKS = ['dataview', 'dataviewjs', 'tasks', 'chart', 'sqlseal'].map((lang) => `.block-language-${lang}:empty`).join(', ');

/** Controls that do nothing on paper: Tasks' filter row and its edit and postpone buttons. */
export const PLUGIN_CONTROLS = '.plugin-tasks-toolbar, .tasks-edit, .tasks-postpone';

/** A table made from a plugin's grid, and the line under it when rows or columns are missing. */
export const GRID_TABLE_CLASS = 'lumin-grid-table';
export const GRID_NOTE_CLASS = 'lumin-grid-note';

export const PLUGIN_CSS = `.dataview.small-text { font-size: smaller; font-weight: normal; margin-left: 3px; }
.dataview.small-text::before { content: "("; } .dataview.small-text::after { content: ")"; }
.sqlseal-markdown-table { font-family: monospace; font-size: 0.85em; white-space: pre-wrap; }
.${GRID_NOTE_CLASS} { font-size: 0.85em; color: #57606a; margin: -0.6em 0 1em; }`;

/** How often the export looks whether a chart is still being drawn. */
export const CANVAS_POLL_MS = 120;
/** A canvas with nothing on it gets this long to start drawing. */
export const CANVAS_BLANK_MS = 1500;

/**
 * Whether to look at the canvases again: one changed since the last look
 * (charts are drawn with an animation), or one is still blank and may be about
 * to start.
 */
export function canvasesMoving(before: readonly string[], now: readonly string[], anyBlank: boolean, waitedMs: number): boolean {
	if (before.length !== now.length || now.some((s, i) => s !== before[i])) return true;
	return anyBlank && waitedMs < CANVAS_BLANK_MS;
}

/** One cell of a grid, as its ARIA attributes place it (both count from 1). */
export interface GridCell {
	row: number;
	col: number;
	text: string;
}

export interface GridTable {
	head: string[];
	rows: string[][];
	/** All rows and columns the grid says it has; more than are here when it shows one page of them. */
	totalRows: number;
	totalCols: number;
}

/**
 * A grid's cells as a table. A grid keeps its rows in the order it drew them
 * and pinned columns in a separate container, so cells are placed by their
 * numbers, not by where they are in the page. Null when it has no columns.
 */
export function gridTable(head: readonly GridCell[], cells: readonly GridCell[], ariaRows: number, ariaCols: number): GridTable | null {
	const cols = Array.from(new Set([...head, ...cells].map((c) => c.col))).sort((a, b) => a - b);
	if (cols.length === 0) return null;
	const names = new Map(head.map((c) => [c.col, c.text]));
	const byRow = new Map<number, Map<number, string>>();
	for (const c of cells) {
		const row = byRow.get(c.row) ?? new Map<number, string>();
		row.set(c.col, c.text);
		byRow.set(c.row, row);
	}
	const rows = Array.from(byRow.entries())
		.sort(([a], [b]) => a - b)
		.map(([, row]) => cols.map((c) => row.get(c) ?? ''));
	// The grid counts its header rows too.
	const headerRows = new Set(head.map((c) => c.row)).size;
	const total = (aria: number, here: number): number => (Number.isFinite(aria) ? Math.max(aria, here) : here);
	return { head: cols.map((c) => names.get(c) ?? ''), rows, totalRows: total(ariaRows - headerRows, rows.length), totalCols: total(ariaCols, cols.length) };
}

/** Whether a note's properties say it is an Excalidraw drawing. */
export function isDrawing(frontmatter: Record<string, unknown> | undefined): boolean {
	return frontmatter?.['excalidraw-plugin'] !== undefined;
}

/** Whether a note's properties say it is a Kanban board. */
export function isBoard(frontmatter: Record<string, unknown> | undefined): boolean {
	return frontmatter?.['kanban-plugin'] !== undefined;
}

/** Where Excalidraw's own data starts: "# Excalidraw Data", or "# Text Elements" in older files, or the drawing itself. */
const DRAWING_DATA = /^(?:%%[ \t]*\r?\n)?# (?:Excalidraw Data|Text Elements|Drawing|Embedded files)[ \t]*\r?$/m;
/** The line Excalidraw puts on top, telling people to switch the view. */
const DRAWING_NOTICE = /^==⚠.*⚠==.*$\r?\n?/gm;

/**
 * An Excalidraw file as a note to print: the drawing, then what the person
 * wrote on the note's back. The rest of the file is the plugin's own data.
 * The file is returned as it is when its path can't be written in a link.
 */
export function drawingMarkdown(md: string, path: string): string {
	if (/[[\]#|^]/.test(path)) return md;
	const { frontmatter, body } = splitFrontmatter(md);
	const at = body.search(DRAWING_DATA);
	const written = (at === -1 ? body : body.slice(0, at)).replace(DRAWING_NOTICE, '').trim();
	const head = frontmatter === null ? '' : `---\n${frontmatter}\n---\n`;
	return `${head}![[${path}]]\n${written === '' ? '' : `\n${written}\n`}`;
}
