/**
 * Which notes go into a PDF made from an index note, and in what order. Pure:
 * the links come from Obsidian's metadata cache, already resolved to paths
 * (see `linkedNotes` in main.ts).
 */

/** One link or embed in the index note's text. */
export interface NoteRef {
	/** The vault path it points to, or null when no such file exists. */
	path: string | null;
	/** Where it is in the note, so links and embeds sort together. */
	offset: number;
	/** `![[Note]]`: its text already prints inside the index note. */
	embed: boolean;
}

/**
 * The notes to export for an index note, each once, in the order the index
 * first names them. With `withIndex` the index note comes first, and a note
 * it only embeds isn't repeated, because it already prints inside the index.
 */
export function compiledNotes(index: string, refs: readonly NoteRef[], withIndex: boolean): string[] {
	const out = withIndex ? [index] : [];
	for (const r of [...refs].sort((a, b) => a.offset - b.offset)) {
		if (r.path === null || r.path === index || out.includes(r.path)) continue;
		if (withIndex && r.embed) continue;
		out.push(r.path);
	}
	return out;
}

/** How many links point to notes that don't exist. */
export function missingLinks(refs: readonly NoteRef[]): number {
	return refs.filter((r) => r.path === null).length;
}

/** Names an index note goes by, besides its folder's own name. */
const INDEX_NAMES = ['index', '_index', 'readme'];

/**
 * The index note of a folder: the note directly in it that is named after the
 * folder, or `index`, `_index` or `README`, in that order. Null when there is none.
 */
export function folderIndexNote(folder: { path: string; name: string }, notes: readonly string[]): string | null {
	const prefix = folder.path === '' || folder.path === '/' ? '' : `${folder.path}/`;
	for (const name of [folder.name.toLowerCase(), ...INDEX_NAMES]) {
		const found = notes.find((p) => p.startsWith(prefix) && p.slice(prefix.length).toLowerCase() === `${name}.md`);
		if (found !== undefined) return found;
	}
	return null;
}

/**
 * A folder's notes in the order of its index note: the index, the notes it
 * names, then the others as they were. Null when the index names none of them.
 */
export function orderByIndex(notes: readonly string[], index: string, refs: readonly NoteRef[]): string[] | null {
	const named = compiledNotes(index, refs, false).filter((p) => notes.includes(p));
	if (named.length === 0) return null;
	const first = [index, ...named];
	return [...first, ...notes.filter((p) => !first.includes(p))];
}
