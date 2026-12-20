/**
 * A canvas (`.canvas`, JSON Canvas) as a document to print: its cards in
 * reading order, top to bottom and left to right, groups as headings, and the
 * connections between cards listed at the end. Pure text, no Obsidian imports.
 *
 * The board itself is not drawn: Obsidian's own "Export as image" does that.
 * This gives every card's whole text, the notes and images it shows, on pages.
 */
import { TEXT } from './text';

export const CANVAS_GAP_CLASS = 'lumin-canvas-gap';
/** Between two cards, so the end of one (a list, a quote) doesn't run into the next. */
export const CANVAS_GAP_HTML = `<div class="${CANVAS_GAP_CLASS}"></div>`;
export const CANVAS_CSS = `.${CANVAS_GAP_CLASS} { height: 0; margin: 1.1em 0; border-top: 1px dashed #d0d7de; }`;

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CanvasNode extends Box {
	id: string;
	type: string;
	text?: string;
	file?: string;
	subpath?: string;
	url?: string;
	label?: string;
}

export interface CanvasEdge {
	fromNode: string;
	toNode: string;
	label?: string;
	toEnd?: string;
	fromEnd?: string;
}

export interface CanvasData {
	nodes: CanvasNode[];
	edges: CanvasEdge[];
}

export interface CanvasDocument {
	markdown: string;
	/** The notes the cards show, as embedded in `markdown` (`original`) and by vault path. */
	embeds: Array<{ original: string; path: string }>;
	/** The bases the cards show, the same way: the export prints them as tables. */
	bases: Array<{ original: string; path: string }>;
}

/** Files a card shows as a picture. */
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'];

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/**
 * Reads a canvas file. Cards without an id or a type are skipped, as are
 * connections to cards that aren't there. Throws when the file isn't a canvas.
 */
export function parseCanvas(json: string): CanvasData {
	let raw: unknown;
	try {
		raw = json.trim() === '' ? {} : JSON.parse(json);
	} catch {
		throw new Error(TEXT.errors.canvasUnreadable);
	}
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(TEXT.errors.canvasUnreadable);
	const r = raw as { nodes?: unknown; edges?: unknown };
	const nodes: CanvasNode[] = [];
	for (const n of Array.isArray(r.nodes) ? (r.nodes as unknown[]) : []) {
		if (typeof n !== 'object' || n === null) continue;
		const o = n as Record<string, unknown>;
		const id = str(o.id);
		const type = str(o.type);
		if (!id || !type) continue;
		const node: CanvasNode = { id, type, x: num(o.x), y: num(o.y), width: Math.max(0, num(o.width)), height: Math.max(0, num(o.height)) };
		for (const key of ['text', 'file', 'subpath', 'url', 'label'] as const) {
			const v = str(o[key]);
			if (v !== undefined) node[key] = v;
		}
		nodes.push(node);
	}
	const ids = new Set(nodes.map((n) => n.id));
	const edges: CanvasEdge[] = [];
	for (const e of Array.isArray(r.edges) ? (r.edges as unknown[]) : []) {
		if (typeof e !== 'object' || e === null) continue;
		const o = e as Record<string, unknown>;
		const fromNode = str(o.fromNode);
		const toNode = str(o.toNode);
		if (!fromNode || !toNode || !ids.has(fromNode) || !ids.has(toNode)) continue;
		const edge: CanvasEdge = { fromNode, toNode };
		for (const key of ['label', 'toEnd', 'fromEnd'] as const) {
			const v = str(o[key]);
			if (v !== undefined) edge[key] = v;
		}
		edges.push(edge);
	}
	return { nodes, edges };
}

const inside = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const area = (b: Box): number => b.width * b.height;

/** Each card's group: the smallest group it lies wholly inside, or null. */
function parents(nodes: readonly CanvasNode[]): Map<string, string | null> {
	const groups = nodes.filter((n) => n.type === 'group');
	const out = new Map<string, string | null>();
	for (const n of nodes) {
		let best: CanvasNode | null = null;
		for (const g of groups) {
			if (g === n || !inside(n, g)) continue;
			// Two groups of the same size and place: the one listed first holds the other.
			if (g.type === n.type && area(g) === area(n) && nodes.indexOf(g) > nodes.indexOf(n)) continue;
			if (!best || area(g) < area(best)) best = g;
		}
		out.set(n.id, best?.id ?? null);
	}
	return out;
}

/**
 * Cards in reading order: rows from the top, each row left to right. A card
 * is in the row when it starts above the middle of the row's first card.
 */
export function readingOrder<T extends Box>(boxes: readonly T[]): T[] {
	const byTop = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
	const out: T[] = [];
	let row: T[] = [];
	let rowLimit = -Infinity;
	for (const b of byTop) {
		if (row.length > 0 && b.y >= rowLimit) {
			out.push(...row.sort((a, c) => a.x - c.x));
			row = [];
		}
		if (row.length === 0) rowLimit = b.y + Math.max(b.height / 2, 1);
		row.push(b);
	}
	out.push(...row.sort((a, c) => a.x - c.x));
	return out;
}

/** Text that reads as itself in Markdown, on one line. */
export function plainInline(s: string): string {
	return s
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\\`*_[\]<>#|~=$%^]/g, (c) => `\\${c}`);
}

const extensionOf = (path: string): string => {
	const name = path.split('/').pop() ?? path;
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};
const nameOf = (path: string): string => {
	const name = path.split('/').pop() ?? path;
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(0, dot) : name;
};

/** A short name for a card in the list of connections. */
export function cardName(n: CanvasNode): string {
	switch (n.type) {
		case 'text': {
			const line = (n.text ?? '')
				.split(/\r?\n/)
				.map((l) => l.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[.\]\s+)?|\d+[.)]\s+|>\s*)+/, '').trim())
				.find((l) => l !== '' && !/^(?:-{3,}|`{3,}|~{3,})/.test(l));
			if (!line) return TEXT.pdf.canvasCard;
			return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
		}
		case 'file':
			return n.file ? nameOf(n.file) : TEXT.pdf.canvasCard;
		case 'link':
			return n.url ?? TEXT.pdf.canvasCard;
		case 'group':
			return n.label?.trim() || TEXT.pdf.canvasGroup;
		default:
			return TEXT.pdf.canvasCard;
	}
}

/** `[[…]]` can't hold these. */
const LINK_UNSAFE = /[|#^[\]]/;

function fileCard(n: CanvasNode, doc: Pick<CanvasDocument, 'embeds' | 'bases'>): string {
	const path = n.file ?? '';
	if (path === '') return '';
	const ext = extensionOf(path);
	// Obsidian doesn't allow these in file names; a path with one can't be linked, so its name is printed.
	if (LINK_UNSAFE.test(path)) return plainInline(nameOf(path));
	const target = path;
	const sub = n.subpath && /^#[^\]|]*$/.test(n.subpath) ? n.subpath : '';
	if (ext === 'md') {
		const original = `![[${target}${sub}]]`;
		doc.embeds.push({ original, path });
		return original;
	}
	if (ext === 'base') {
		const original = `![[${path}]]`;
		doc.bases.push({ original, path });
		return original;
	}
	if (IMAGE_EXTENSIONS.includes(ext)) return `![[${target}]]`;
	// A canvas, a PDF or any other file: a link with its name. Its contents aren't printed.
	return `[[${target}${sub}|${plainInline(nameOf(path))}]]`;
}

function linkCard(n: CanvasNode): string {
	const url = (n.url ?? '').trim();
	if (url === '') return '';
	return /[\s<>]/.test(url) ? plainInline(url) : `<${url}>`;
}

/**
 * The canvas as Markdown, to be rendered like a note. Group headings start at
 * level 2 and go one level down for each group inside a group.
 */
export function canvasToMarkdown(data: CanvasData): CanvasDocument {
	const found: Pick<CanvasDocument, 'embeds' | 'bases'> = { embeds: [], bases: [] };
	const parentOf = parents(data.nodes);
	const children = new Map<string | null, CanvasNode[]>();
	for (const n of data.nodes) {
		const p = parentOf.get(n.id) ?? null;
		children.set(p, [...(children.get(p) ?? []), n]);
	}
	const blocks: string[] = [];
	let lastWasCard = false;
	const card = (text: string): void => {
		if (text.trim() === '') return;
		if (lastWasCard) blocks.push(CANVAS_GAP_HTML);
		blocks.push(text.replace(/\s+$/, ''));
		lastWasCard = true;
	};
	const walk = (parent: string | null, depth: number): void => {
		for (const n of readingOrder(children.get(parent) ?? [])) {
			if (n.type === 'group') {
				const label = n.label?.trim();
				if (label) {
					blocks.push(`${'#'.repeat(Math.min(depth + 2, 6))} ${plainInline(label)}`);
					lastWasCard = false;
				}
				walk(n.id, label ? depth + 1 : depth);
				continue;
			}
			if (n.type === 'text') card(n.text ?? '');
			else if (n.type === 'file') card(fileCard(n, found));
			else if (n.type === 'link') card(linkCard(n));
		}
	};
	walk(null, 0);
	if (data.edges.length > 0) {
		const byId = new Map(data.nodes.map((n) => [n.id, n]));
		blocks.push(`## ${TEXT.pdf.canvasConnections}`);
		const lines = data.edges.map((e) => {
			const from = plainInline(cardName(byId.get(e.fromNode)!));
			const to = plainInline(cardName(byId.get(e.toNode)!));
			// JSON Canvas: an arrow at the "to" end unless toEnd is "none"; at the "from" end only when fromEnd is "arrow".
			const toArrow = e.toEnd !== 'none';
			const fromArrow = e.fromEnd === 'arrow';
			const arrow = toArrow && fromArrow ? '↔' : toArrow ? '→' : fromArrow ? '←' : '—';
			const label = e.label?.trim() ? `: ${plainInline(e.label)}` : '';
			return `- ${from} ${arrow} ${to}${label}`;
		});
		blocks.push(lines.join('\n'));
	}
	let markdown = blocks.join('\n\n');
	// A first card that starts with --- would be read as the note's properties.
	if (/^---[ \t]*\r?\n/.test(markdown)) markdown = `${CANVAS_GAP_HTML}\n\n${markdown}`;
	return { markdown: markdown === '' ? '' : `${markdown}\n`, ...found };
}
