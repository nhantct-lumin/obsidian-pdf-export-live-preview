/**
 * Line-by-line changes to Markdown that leave fenced code alone. Pure.
 */

/** The opening of a fenced code block: three or more backticks or tildes. */
export const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Calls `fn` on each line outside fenced code and joins what it returns: one
 * line, or several in place of one. Lines inside fences, and the fence lines
 * themselves, are kept as they are; `onCode` is told when a fence opens.
 */
export function mapOutsideFences(body: string, fn: (line: string) => string | readonly string[], onCode?: () => void): string {
	const out: string[] = [];
	let fence: string | null = null;
	for (const line of body.split(/\r?\n/)) {
		const f = FENCE.exec(line);
		if (fence) {
			out.push(line);
			if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
			continue;
		}
		if (f) {
			fence = f[1]!;
			onCode?.();
			out.push(line);
			continue;
		}
		const r = fn(line);
		if (typeof r === 'string') out.push(r);
		else out.push(...r);
	}
	return out.join('\n');
}
