import { describe, expect, it } from 'vitest';
import { CANVAS_GAP_HTML, canvasToMarkdown, cardName, parseCanvas, plainInline, readingOrder } from '../src/shared/canvasDocument';
import { PRINT_TABLE_VIEW, asBaseConfig, baseBlock, baseToMarkdown, pickView, printViewSource, printableBaseBlocks, splitBaseEmbed } from '../src/shared/baseDocument';

const box = (id: string, x: number, y: number, w = 100, h = 60) => ({ id, x, y, width: w, height: h });

describe('canvas: reading order', () => {
	it('reads rows top to bottom, each left to right', () => {
		const order = readingOrder([box('c', 300, 10), box('a', 0, 0), box('d', 0, 200), box('b', 150, 5)]);
		expect(order.map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('starts a new row once a card begins below the middle of the row', () => {
		const order = readingOrder([box('a', 0, 0, 100, 100), box('b', 500, 60), box('c', 200, 20)]);
		expect(order.map((b) => b.id)).toEqual(['a', 'c', 'b']);
	});
});

describe('canvas: parse', () => {
	it('keeps valid cards and connections only', () => {
		const data = parseCanvas(
			JSON.stringify({
				nodes: [{ id: 'a', type: 'text', text: 'Hi', x: 0, y: 0, width: 10, height: 10 }, { type: 'text' }, null, { id: 'b', type: 'link', url: 'https://example.com', x: 'bad' }],
				edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }, { id: 'f', fromNode: 'a', toNode: 'gone' }],
			}),
		);
		expect(data.nodes.map((n) => n.id)).toEqual(['a', 'b']);
		expect(data.nodes[1]!.x).toBe(0);
		expect(data.edges).toEqual([{ fromNode: 'a', toNode: 'b' }]);
	});

	it('reads an empty file as an empty canvas and refuses what is not one', () => {
		expect(parseCanvas('')).toEqual({ nodes: [], edges: [] });
		expect(() => parseCanvas('{oops')).toThrow(/could not be read/);
		expect(() => parseCanvas('[1,2]')).toThrow(/could not be read/);
	});
});

describe('canvas: to Markdown', () => {
	it('prints groups as headings with their cards, nested groups a level down', () => {
		const { markdown } = canvasToMarkdown(
			parseCanvas(
				JSON.stringify({
					nodes: [
						{ id: 'g1', type: 'group', label: 'Plan', x: 0, y: 0, width: 1000, height: 800 },
						{ id: 'g2', type: 'group', label: 'Week 1', x: 50, y: 300, width: 400, height: 400 },
						{ id: 't1', type: 'text', text: 'Goal', x: 50, y: 50, width: 200, height: 100 },
						{ id: 't2', type: 'text', text: 'Task A', x: 60, y: 350, width: 200, height: 100 },
						{ id: 't0', type: 'text', text: 'Outside', x: 0, y: 2000, width: 200, height: 100 },
					],
				}),
			),
		);
		expect(markdown).toBe(['## Plan', 'Goal', '### Week 1', 'Task A', CANVAS_GAP_HTML, 'Outside'].join('\n\n') + '\n');
	});

	it('keeps two cards apart, so lists in each stay separate lists', () => {
		const { markdown } = canvasToMarkdown(
			parseCanvas(
				JSON.stringify({
					nodes: [
						{ id: 'a', type: 'text', text: '- one\n- two\n', x: 0, y: 0, width: 100, height: 50 },
						{ id: 'b', type: 'text', text: '- three', x: 0, y: 200, width: 100, height: 50 },
					],
				}),
			),
		);
		expect(markdown).toBe(`- one\n- two\n\n${CANVAS_GAP_HTML}\n\n- three\n`);
	});

	it('embeds notes and images, links other files and web pages', () => {
		const doc = canvasToMarkdown(
			parseCanvas(
				JSON.stringify({
					nodes: [
						{ id: 'n', type: 'file', file: 'Notes/Plan.md', subpath: '#Goals', x: 0, y: 0, width: 10, height: 10 },
						{ id: 'i', type: 'file', file: 'img/a b.PNG', x: 0, y: 100, width: 10, height: 10 },
						{ id: 'p', type: 'file', file: 'docs/Spec.pdf', x: 0, y: 200, width: 10, height: 10 },
						{ id: 'w', type: 'link', url: 'https://example.com/x', x: 0, y: 300, width: 10, height: 10 },
						{ id: 'odd', type: 'file', file: 'Odd [1].md', x: 0, y: 400, width: 10, height: 10 },
						{ id: 'base', type: 'file', file: 'Lists/Books.base', x: 0, y: 500, width: 10, height: 10 },
					],
				}),
			),
		);
		const blocks = doc.markdown.trim().split(`\n\n${CANVAS_GAP_HTML}\n\n`);
		expect(blocks).toEqual(['![[Notes/Plan.md#Goals]]', '![[img/a b.PNG]]', '[[docs/Spec.pdf|Spec]]', '<https://example.com/x>', 'Odd \\[1\\]', '![[Lists/Books.base]]']);
		expect(doc.bases).toEqual([{ original: '![[Lists/Books.base]]', path: 'Lists/Books.base' }]);
		expect(doc.embeds).toEqual([{ original: '![[Notes/Plan.md#Goals]]', path: 'Notes/Plan.md' }]);
	});

	it('lists the connections with their arrows and labels', () => {
		const { markdown } = canvasToMarkdown(
			parseCanvas(
				JSON.stringify({
					nodes: [
						{ id: 'a', type: 'text', text: '# Start here\nmore', x: 0, y: 0, width: 10, height: 10 },
						{ id: 'b', type: 'file', file: 'Notes/Next.md', x: 100, y: 0, width: 10, height: 10 },
						{ id: 'c', type: 'link', url: 'https://example.com', x: 200, y: 0, width: 10, height: 10 },
					],
					edges: [
						{ id: '1', fromNode: 'a', toNode: 'b', label: 'then' },
						{ id: '2', fromNode: 'b', toNode: 'c', toEnd: 'none' },
						{ id: '3', fromNode: 'a', toNode: 'c', fromEnd: 'arrow' },
					],
				}),
			),
		);
		expect(markdown.split('## Connections\n\n')[1]).toBe('- Start here → Next: then\n- Next — https://example.com\n- Start here ↔ https://example.com\n');
	});

	it("doesn't let a first card that starts with --- become properties", () => {
		const { markdown } = canvasToMarkdown(parseCanvas(JSON.stringify({ nodes: [{ id: 'a', type: 'text', text: '---\ntitle: x\n---\nBody', x: 0, y: 0, width: 1, height: 1 }] })));
		expect(markdown.startsWith(`${CANVAS_GAP_HTML}\n\n---`)).toBe(true);
	});

	it('prints nothing for an empty canvas', () => {
		expect(canvasToMarkdown({ nodes: [], edges: [] }).markdown).toBe('');
	});

	it('names cards for the connections list', () => {
		expect(cardName({ ...box('a', 0, 0), type: 'text', text: '\n- [ ] **Buy** milk' })).toBe('**Buy** milk');
		expect(cardName({ ...box('a', 0, 0), type: 'text', text: '' })).toBe('Card');
		expect(cardName({ ...box('a', 0, 0), type: 'group' })).toBe('Group');
		expect(plainInline('**Buy** [[x]]')).toBe('\\*\\*Buy\\*\\* \\[\\[x\\]\\]');
	});
});

describe('bases', () => {
	const config = {
		filters: { and: ['file.hasTag("book")'] },
		formulas: { pages: 'number(pages)' },
		views: [
			{ type: 'table', name: 'All', order: ['file.name', 'author'] },
			{ type: 'cards', name: 'Read', filters: 'status == "read"', limit: 10 },
		],
	};

	it('reads a base, and refuses what is not one', () => {
		expect(asBaseConfig(config)).toBe(config);
		expect(asBaseConfig(null)).toEqual({});
		expect(asBaseConfig('text')).toBeNull();
		expect(asBaseConfig({ views: 'x' })).toBeNull();
	});

	it('shows one view as a print table, keeping its filters and the base settings', () => {
		const source = JSON.parse(printViewSource(config, config.views[1]!)) as typeof config;
		expect(source.views).toEqual([{ type: PRINT_TABLE_VIEW, name: 'Read', filters: 'status == "read"', limit: 10 }]);
		expect(source.filters).toEqual(config.filters);
		expect(source.formulas).toEqual(config.formulas);
	});

	it('prints every view of a base file under its name', () => {
		const md = baseToMarkdown(config);
		expect(md.match(/^## .+$/gm)).toEqual(['## All', '## Read']);
		expect(md.match(/^```base$/gm)).toHaveLength(2);
		expect(baseToMarkdown({ views: [{ type: 'table', name: 'Only' }] })).not.toMatch(/^## /m);
		expect(baseToMarkdown({})).toContain(PRINT_TABLE_VIEW);
	});

	it('picks a view by name, or the first', () => {
		expect(pickView(config)?.name).toBe('All');
		expect(pickView(config, 'Read')?.name).toBe('Read');
		expect(pickView(config, 'Nope')).toBeNull();
	});

	it('uses a fence longer than any backticks in the source', () => {
		expect(baseBlock('a ```` b')).toBe('`````base\na ```` b\n`````');
	});

	it('turns base blocks in a note into print tables, and leaves the rest alone', () => {
		const parse = (yaml: string): unknown => {
			if (yaml.includes('bad')) throw new Error('bad yaml');
			return { views: [{ type: 'table', name: yaml.trim() }] };
		};
		const md = ['Intro', '```base', 'First', '```', '', '````md', '```base', 'Inside', '```', '````', '~~~base', 'bad', '~~~', 'End'].join('\n');
		const out = printableBaseBlocks(md, parse);
		expect(out).toContain(`"type": "${PRINT_TABLE_VIEW}"`);
		expect(out).toContain('"name": "First"');
		expect(out).toContain('```base\nInside\n```');
		expect(out).toContain('~~~base\nbad\n~~~');
		expect(out.startsWith('Intro\n')).toBe(true);
		expect(out.endsWith('\nEnd')).toBe(true);
		expect(printableBaseBlocks('no blocks here', parse)).toBe('no blocks here');
	});

	it('splits a base embed into its file and view', () => {
		expect(splitBaseEmbed('Books.base')).toEqual({ path: 'Books.base' });
		expect(splitBaseEmbed('Books.base#Read|300')).toEqual({ path: 'Books.base', view: 'Read' });
	});
});
