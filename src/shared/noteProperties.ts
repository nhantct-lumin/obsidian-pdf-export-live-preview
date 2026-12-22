/**
 * A note's properties in the PDF: as a table under the title, and as
 * `{{prop:name}}` placeholders in the header, footer and page number text.
 * Pure, no Obsidian: the properties come in already parsed (Obsidian's
 * metadata cache), and come out as text and HTML.
 */
import { escapeHtml } from './html';
import { TEXT } from './text';

export const PROPERTIES_STYLES = ['table', 'yaml'] as const;
export type PropertiesStyle = (typeof PROPERTIES_STYLES)[number];

export const PROPERTIES_CLASS = 'lumin-properties';

/** The most properties a table lists, and the longest value it prints. */
export const MAX_PROPERTY_ROWS = 50;
export const MAX_PROPERTY_TEXT = 1000;

/**
 * Properties that are settings rather than content: the export's own `pdf_`
 * options, Obsidian's CSS classes and the cache's position data.
 */
export function isSettingProperty(key: string): boolean {
	const k = key.toLowerCase();
	return k.startsWith('pdf_') || k === 'cssclasses' || k === 'cssclass' || k === 'position';
}

/** `[[Note|Shown]]` → `Shown`, `[[Folder/Note#Part]]` → `Note#Part`, `[text](url)` → `text`. */
function plainLinks(s: string): string {
	return s
		.replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
		.replace(/!?\[\[([^\]]+)\]\]/g, (_, target: string) => target.split('/').pop() ?? target)
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}

/** A property value as one line of text: lists joined with commas, links as their text, yes or no. */
export function propertyText(value: unknown): string {
	let out: string;
	if (value === null || value === undefined) out = '';
	else if (typeof value === 'string') out = plainLinks(value);
	else if (typeof value === 'number') out = Number.isFinite(value) ? String(value) : '';
	else if (typeof value === 'boolean') out = value ? TEXT.pdf.yes : TEXT.pdf.no;
	else if (Array.isArray(value)) out = value.map(propertyText).filter((v) => v !== '').join(', ');
	else if (value instanceof Date) out = Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
	else {
		try {
			out = JSON.stringify(value) ?? '';
		} catch {
			out = '';
		}
	}
	out = out.replace(/\s+/g, ' ').trim();
	return out.length > MAX_PROPERTY_TEXT ? `${out.slice(0, MAX_PROPERTY_TEXT - 1)}…` : out;
}

/** `client, due date` or `[client, "due date"]` as a list of names. */
export function propertyNameList(names: string): string[] {
	return names
		.split(',')
		.map((n) => n.trim().replace(/^["']|["']$/g, '').trim())
		.filter((n) => n !== '');
}

/**
 * The rows of the properties table, in the note's order. With `names`, only
 * those properties, in the order given; names are compared without case.
 * Settings (`pdf_` and the like) and empty values are left out.
 */
export function propertyRows(frontmatter: Record<string, unknown> | null | undefined, names: readonly string[] = []): Array<[string, string]> {
	const fm = frontmatter ?? {};
	const keys = Object.keys(fm).filter((k) => !isSettingProperty(k));
	const picked =
		names.length === 0
			? keys
			: names.map((n) => keys.find((k) => k.toLowerCase() === n.toLowerCase())).filter((k, i, all): k is string => k !== undefined && all.indexOf(k) === i);
	const rows: Array<[string, string]> = [];
	for (const k of picked) {
		const text = propertyText(fm[k]);
		if (text !== '') rows.push([k, text]);
		if (rows.length >= MAX_PROPERTY_ROWS) break;
	}
	return rows;
}

/** The properties table as HTML, or '' when there is nothing to show. */
export function propertiesTableHtml(rows: ReadonlyArray<readonly [string, string]>): string {
	if (rows.length === 0) return '';
	const body = rows.map(([k, v]) => `<tr><th scope="row">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('');
	return `<table class="${PROPERTIES_CLASS}"><tbody>${body}</tbody></table>`;
}

/** Every property as placeholder text, by its name in lower case. Settings are left out. */
export function placeholderValues(frontmatter: Record<string, unknown> | null | undefined): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(frontmatter ?? {})) {
		if (isSettingProperty(k)) continue;
		out[k.toLowerCase()] = propertyText(v);
	}
	return out;
}

export const PROPERTIES_CSS = `table.${PROPERTIES_CLASS} { width: auto; min-width: 50%; margin: 0 0 1.4em; font-size: 0.92em; }
table.${PROPERTIES_CLASS} th { background: none; font-weight: 600; color: #57606a; white-space: nowrap; padding-right: 1.2em; }
table.${PROPERTIES_CLASS} th, table.${PROPERTIES_CLASS} td { border: 0; border-bottom: 1px solid #d0d7de; }`;
