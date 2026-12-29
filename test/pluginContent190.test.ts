import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANVAS_BLANK_MS, PENDING_PLUGIN_BLOCKS, canvasesMoving, drawingMarkdown, gridTable, isBoard, isDrawing } from '../src/shared/pluginContent';

describe('waiting for other plugins', () => {
	it('waits for blocks that are still empty', () => {
		for (const lang of ['dataview', 'dataviewjs', 'tasks', 'chart', 'sqlseal']) expect(PENDING_PLUGIN_BLOCKS).toContain(`.block-language-${lang}:empty`);
	});

	it('keeps looking while a chart is drawn', () => {
		expect(canvasesMoving([], ['a'], false, 0)).toBe(true);
		expect(canvasesMoving(['a'], ['b'], false, 5000)).toBe(true);
		expect(canvasesMoving(['b', 'c'], ['b', 'c'], false, 120)).toBe(false);
	});

	it('gives a blank canvas a moment to start, not forever', () => {
		expect(canvasesMoving(['a'], ['a'], true, 120)).toBe(true);
		expect(canvasesMoving(['a'], ['a'], true, CANVAS_BLANK_MS)).toBe(false);
	});

	it("renders where plugins can read the note's text and light colours", () => {
		const css = readFileSync('styles.css', 'utf8');
		const host = /\.lumin-export-render-host \{([^}]*)\}/.exec(css)![1]!;
		// innerText is empty under visibility: hidden and display: none, and Dataview reads inline queries from it.
		expect(host).not.toMatch(/visibility|display/);
		expect(host).toContain('--text-muted: #57606a');
	});
});

describe('grids', () => {
	const head = [
		{ row: 1, col: 2, text: 'Amount' },
		{ row: 1, col: 1, text: 'Name' },
	];

	it('places cells by their numbers, not by where they are in the page', () => {
		const cells = [
			{ row: 3, col: 1, text: 'Beta' },
			{ row: 3, col: 2, text: '20' },
			{ row: 2, col: 2, text: '10' },
			{ row: 2, col: 1, text: 'Alpha' },
		];
		expect(gridTable(head, cells, 3, 2)).toEqual({ head: ['Name', 'Amount'], rows: [['Alpha', '10'], ['Beta', '20']], totalRows: 2, totalCols: 2 });
	});

	it('says how many rows and columns there are when it shows some', () => {
		const t = gridTable(head, [{ row: 2, col: 1, text: 'Alpha' }], 61, 14)!;
		expect([t.rows, t.totalRows, t.totalCols]).toEqual([[['Alpha', '']], 60, 14]);
	});

	it('copes with missing counts and with no columns', () => {
		expect(gridTable(head, [{ row: 2, col: 1, text: 'A' }], NaN, NaN)).toMatchObject({ totalRows: 1, totalCols: 2 });
		expect(gridTable([], [], 1, 0)).toBeNull();
	});
});

describe('Excalidraw and Kanban files', () => {
	const FILE = '---\nexcalidraw-plugin: parsed\n---\n==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this document. ⚠== You can decompress Drawing data with the command palette\n\nMy notes.\n\n# Excalidraw Data\n\n## Text Elements\nHello ^t\n\n%%\n## Drawing\n```json\n{}\n```\n%%\n';

	it('prints the drawing and the notes on its back, not its data', () => {
		expect(drawingMarkdown(FILE, 'Art/Drawing.excalidraw.md')).toBe('---\nexcalidraw-plugin: parsed\n---\n![[Art/Drawing.excalidraw.md]]\n\nMy notes.\n');
	});

	it('reads older files and files with Windows line ends', () => {
		expect(drawingMarkdown('---\nexcalidraw-plugin: raw\n---\n# Text Elements\nHi ^a\n', 'a.md')).toBe('---\nexcalidraw-plugin: raw\n---\n![[a.md]]\n');
		expect(drawingMarkdown(FILE.replace(/\n/g, '\r\n'), 'a.md')).not.toMatch(/Excalidraw Data|Hello|EXCALIDRAW VIEW/);
	});

	it('leaves a file alone when a link cannot name it', () => {
		expect(drawingMarkdown(FILE, 'a#b.md')).toBe(FILE);
	});

	it('knows them by their properties', () => {
		expect([isDrawing({ 'excalidraw-plugin': 'parsed' }), isDrawing({}), isDrawing(undefined)]).toEqual([true, false, false]);
		expect([isBoard({ 'kanban-plugin': 'board' }), isBoard({ title: 'x' })]).toEqual([true, false]);
	});
});
