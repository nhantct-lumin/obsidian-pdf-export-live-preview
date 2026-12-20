/**
 * Bases (`.base` files, ```base blocks and `![[x.base]]` embeds) for print.
 *
 * Obsidian draws a base's table only as far as the screen shows, so printing
 * its own view leaves rows and columns out. Instead each view is rendered as
 * a ```base block whose view type is the plugin's print table (see
 * printTableView.ts): Obsidian still runs the filters, formulas, sorting,
 * grouping and limit, and the print table lists every result.
 *
 * Pure text, no Obsidian imports: the YAML is read by the caller.
 */
import { FENCE } from './markdownLines';
import { plainInline } from './canvasDocument';

/** The view type the plugin registers with Bases. */
export const PRINT_TABLE_VIEW = 'pdf-export-print-table';

export const BASE_TABLE_CLASS = 'lumin-base-table';
/** Set on a print table's container once its results are written. */
export const BASE_DONE_CLASS = 'lumin-base-done';
/** A base block still waiting for its results: no print table yet, and no error. */
export const PENDING_BASES = `.block-language-base:not(:has(.${BASE_DONE_CLASS}, .bases-error:not(:empty)))`;
/** The toolbar and search row above a base: buttons and menus, nothing to print. */
export const BASE_TOOLBAR = '.bases-header, .bases-search-row';

export const BASE_CSS = `.${BASE_TABLE_CLASS} { margin: 0.6em 0 1em; font-size: 0.92em; }
.${BASE_TABLE_CLASS} thead { display: table-header-group; }
.${BASE_TABLE_CLASS}-group th { background: rgba(31, 35, 40, 0.09); font-weight: 600; }
.${BASE_TABLE_CLASS}-empty { font-style: italic; color: #57606a; }
.bases-error:empty { display: none; }`;

export interface BaseConfig {
	views?: unknown[];
	[key: string]: unknown;
}

/** The base as an object, or null when it isn't one. */
export function asBaseConfig(raw: unknown): BaseConfig | null {
	if (raw === null || raw === undefined) return {};
	if (typeof raw !== 'object' || Array.isArray(raw)) return null;
	const c = raw as BaseConfig;
	if (c.views !== undefined && !Array.isArray(c.views)) return null;
	return c;
}

const viewName = (v: unknown): string => {
	const name = typeof v === 'object' && v !== null ? (v as { name?: unknown }).name : undefined;
	return typeof name === 'string' ? name : '';
};

/** The base's views; a base with none has one table of everything it finds. */
function viewsOf(config: BaseConfig): Array<Record<string, unknown>> {
	const views = (config.views ?? []).filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v));
	return views.length > 0 ? views : [{ type: 'table', name: 'Table' }];
}

/**
 * The source of a ```base block that shows `view` of the base as a print table.
 * JSON is YAML too, so the block needs no YAML writer.
 */
export function printViewSource(config: BaseConfig, view: Record<string, unknown>): string {
	return JSON.stringify({ ...config, views: [{ ...view, type: PRINT_TABLE_VIEW }] }, null, 2);
}

/** A fenced ```base block, with a fence longer than any run of backticks inside. */
export function baseBlock(source: string): string {
	const longest = Math.max(2, ...Array.from(source.matchAll(/`+/g), (m) => m[0].length));
	const fence = '`'.repeat(longest + 1);
	return `${fence}base\n${source}\n${fence}`;
}

/**
 * The view an embed or block shows: the one named, else the first. Returns
 * null when a name is given and no view has it.
 */
export function pickView(config: BaseConfig, name?: string): Record<string, unknown> | null {
	const views = viewsOf(config);
	if (name === undefined || name.trim() === '') return views[0]!;
	return views.find((v) => viewName(v) === name.trim()) ?? null;
}

/**
 * A whole `.base` file as Markdown: every view, each under its name as a
 * heading when there is more than one.
 */
export function baseToMarkdown(config: BaseConfig): string {
	const views = viewsOf(config);
	const blocks: string[] = [];
	for (const [i, v] of views.entries()) {
		if (views.length > 1) blocks.push(`## ${plainInline(viewName(v)) || `View ${i + 1}`}`);
		blocks.push(baseBlock(printViewSource(config, v)));
	}
	return `${blocks.join('\n\n')}\n`;
}

const BASE_OPEN = /^( {0,3})(`{3,}|~{3,})[ \t]*base[ \t]*$/;

/**
 * Turns every ```base block in a note into one that prints its view in full.
 * `parse` reads the block's YAML (Obsidian's parseYaml); a block it can't
 * read is left as it is, and Obsidian shows its error as usual.
 */
export function printableBaseBlocks(md: string, parse: (yaml: string) => unknown): string {
	if (!/base/.test(md)) return md;
	const lines = md.split('\n');
	const out: string[] = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		const open = BASE_OPEN.exec(line.replace(/\r$/, ''));
		if (!open) {
			// Skip over any other fenced block, so a ```base inside it stays text.
			const other = FENCE.exec(line);
			out.push(line);
			if (other) {
				const mark = other[1]!;
				for (i++; i < lines.length; i++) {
					out.push(lines[i]!);
					if (new RegExp(`^ {0,3}${mark[0] === '`' ? '`' : '~'}{${mark.length},}[ \\t]*\\r?$`).test(lines[i]!)) break;
				}
			}
			continue;
		}
		const mark = open[2]!;
		const close = new RegExp(`^ {0,3}${mark[0] === '`' ? '`' : '~'}{${mark.length},}[ \\t]*\\r?$`);
		let end = i + 1;
		while (end < lines.length && !close.test(lines[end]!)) end++;
		const body = lines.slice(i + 1, end).join('\n');
		let config: BaseConfig | null = null;
		try {
			config = asBaseConfig(parse(body));
		} catch {
			config = null;
		}
		const view = config ? pickView(config) : null;
		if (config && view) out.push(...baseBlock(printViewSource(config, view)).split('\n'));
		else out.push(...lines.slice(i, Math.min(end + 1, lines.length)));
		i = end;
	}
	return out.join('\n');
}

/** `X.base`, `X.base#View`, as written inside `![[…]]`: the file's link and the view's name. */
export function splitBaseEmbed(link: string): { path: string; view?: string } {
	const noAlias = link.split('|')[0]!;
	const hash = noAlias.indexOf('#');
	if (hash === -1) return { path: noAlias.trim() };
	return { path: noAlias.slice(0, hash).trim(), view: noAlias.slice(hash + 1).trim() };
}
