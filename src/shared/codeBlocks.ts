/**
 * Code blocks in rendered note HTML, prepared for line numbers and for
 * "shrink to fit" (step 11.7). Pure string work, no Obsidian.
 *
 * Each `<pre><code>` gets its lines wrapped in `<span class="lumin-code-line">`
 * (a highlighted token that runs over several lines is closed at the end of a
 * line and opened again on the next), and the `<pre>` gets `--lumin-cols`, its
 * longest line in characters, and `--lumin-digits`, the digits of its line
 * count. The CSS decides what to do with them (see codeCss in exportHtml.ts),
 * so changing those options doesn't render the note again.
 */

export const CODE_LINE_CLASS = 'lumin-code-line';

/** Tab width in characters, as set on code blocks in the printed page. */
export const TAB_COLUMNS = 4;

const ENTITY = /&(?:#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi;

/** Characters a line takes on the page: an entity is one character, a tab moves to the next tab stop. */
export function lineColumns(lineHtml: string): number {
	const text = lineHtml.replace(/<[^>]*>/g, '').replace(ENTITY, '_');
	let col = 0;
	for (const ch of Array.from(text)) col = ch === '\t' ? col + TAB_COLUMNS - (col % TAB_COLUMNS) : col + 1;
	return col;
}

/**
 * Splits the inside of a `<code>` element into lines. Tags open at a line break
 * are closed before it and opened again after it, so every line is complete
 * HTML. A last empty line (the code's closing newline) is dropped.
 */
export function splitCodeLines(inner: string): string[] {
	const lines: string[] = [];
	const open: string[] = [];
	let line = '';
	for (const token of inner.match(/<[^>]*>|[^<]+/g) ?? []) {
		if (token.startsWith('</')) {
			open.pop();
			line += token;
		} else if (token.startsWith('<')) {
			if (!token.endsWith('/>')) open.push(token);
			line += token;
		} else {
			const pieces = token.split('\n');
			pieces.forEach((piece, i) => {
				if (i > 0) {
					lines.push(line + closeAll(open) + '\n');
					line = open.join('');
				}
				line += piece;
			});
		}
	}
	lines.push(line);
	const last = lines[lines.length - 1]!;
	if (lines.length > 1 && last.replace(/<[^>]*>/g, '') === '') lines.pop();
	return lines;
}

/** Closing tags for every open element, innermost first. */
function closeAll(open: readonly string[]): string {
	return open
		.map((tag) => `</${/^<\s*([a-zA-Z0-9-]+)/.exec(tag)?.[1] ?? 'span'}>`)
		.reverse()
		.join('');
}

const CODE_BLOCK = /<pre(\s[^>]*)?>(\s*)<code(\s[^>]*)?>([\s\S]*?)<\/code>/g;

/** Every code block with its lines marked and its size noted. Other HTML is left as it is. */
export function prepareCodeBlocks(html: string): string {
	return html.replace(CODE_BLOCK, (_m, preAttrs: string | undefined, gap: string, codeAttrs: string | undefined, inner: string) => {
		const lines = splitCodeLines(inner);
		const cols = Math.max(1, ...lines.map((l) => lineColumns(l.replace(/\n$/, ''))));
		const digits = String(lines.length).length;
		const body = lines.map((l) => `<span class="${CODE_LINE_CLASS}">${l}</span>`).join('');
		return `<pre${withStyle(preAttrs ?? '', `--lumin-cols: ${cols}; --lumin-digits: ${digits};`)}>${gap}<code${codeAttrs ?? ''}>${body}</code>`;
	});
}

/** Attributes with `css` added to their style attribute (or a new one). */
function withStyle(attrs: string, css: string): string {
	const m = /\sstyle=(["'])([\s\S]*?)\1/i.exec(attrs);
	if (!m) return `${attrs} style="${css}"`;
	const before = m[2]!.trim();
	const joined = before === '' ? css : `${before.replace(/;?$/, ';')} ${css}`;
	return attrs.replace(m[0], ` style=${m[1]}${joined}${m[1]}`);
}
