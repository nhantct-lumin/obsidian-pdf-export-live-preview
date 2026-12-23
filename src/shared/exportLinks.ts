import { TEXT } from './text';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from './exportOptions';
import { basename, cleanFolder, exportFileName } from './paths';

/**
 * Which notes each exported PDF came from, and the options used, so the panel
 * can link a PDF to its note and offer **Export again**. Kept in the
 * plugin's data.json on this device, never in the PDF.
 */

export interface ExportLink {
	/** Vault path of the PDF. */
	pdf: string;
	/** The note it was made from, or the notes of a combined PDF, in order. */
	notes: string[];
	/** The options used. Stored as the changes from the defaults, to keep data.json small. */
	options: ExportOptions;
	/** The file name asked for, without `.pdf`. A new export picks a free name from it. */
	name: string;
	/** ISO time of the export. */
	at: string;
	/** Made from selected text: there is nothing to export again. */
	selection?: boolean;
	/** A combined PDF: whether each note started with its name as a heading. */
	headingPerNote?: boolean;
	/** Made from an index note: its path. **Export again** follows the links the note has then. */
	index?: string;
	/** Made from an index note: whether the note itself is in the PDF. */
	withIndex?: boolean;
}

/** What an export hands over to be remembered; `at` is added when it is stored. */
export type NewExportLink = Omit<ExportLink, 'at'>;

export const MAX_EXPORT_LINKS = 200;
const MAX_NOTES = 200;
const MAX_PATH = 1000;

/** The link for a PDF, or null. */
export function linkFor(links: readonly ExportLink[], pdf: string): ExportLink | null {
	return links.find((l) => l.pdf === pdf) ?? null;
}

/** Adds a link, newest first, replacing any older link for the same PDF. */
export function addExportLink(links: readonly ExportLink[], link: ExportLink): ExportLink[] {
	return [link, ...links.filter((l) => l.pdf !== link.pdf)].slice(0, MAX_EXPORT_LINKS);
}

/** True when `path` is `from` or inside the folder `from`. */
function under(path: string, from: string): boolean {
	return path === from || path.startsWith(`${from}/`);
}

function moved(path: string, from: string, to: string): string {
	return path === from ? to : `${to}${path.slice(from.length)}`;
}

/**
 * Follows a renamed or moved file or folder: the PDFs and the notes in it.
 * Returns null when nothing changed.
 */
export function renameInExportLinks(links: readonly ExportLink[], from: string, to: string): ExportLink[] | null {
	let changed = false;
	const next = links.map((l) => {
		const pdf = under(l.pdf, from) ? moved(l.pdf, from, to) : l.pdf;
		const notes = l.notes.map((n) => (under(n, from) ? moved(n, from, to) : n));
		const index = l.index !== undefined && under(l.index, from) ? moved(l.index, from, to) : l.index;
		if (pdf === l.pdf && index === l.index && notes.every((n, i) => n === l.notes[i])) return l;
		changed = true;
		return { ...l, pdf, notes, ...(index === undefined ? {} : { index }) };
	});
	return changed ? next : null;
}

/** Forgets the PDFs that were deleted (a file, or every PDF in a deleted folder). Returns null when nothing changed. */
export function dropExportLinks(links: readonly ExportLink[], deleted: string): ExportLink[] | null {
	const next = links.filter((l) => !under(l.pdf, deleted));
	return next.length === links.length ? null : next;
}

/** The options as stored: only what differs from the defaults. */
export function storedOptions(o: ExportOptions): Partial<ExportOptions> {
	const out: Record<string, unknown> = {};
	const defaults: Record<string, unknown> = { ...DEFAULT_EXPORT_OPTIONS };
	for (const [k, v] of Object.entries(o)) {
		if (JSON.stringify(v) !== JSON.stringify(defaults[k])) out[k] = v;
	}
	return out;
}

/** For data.json: each link with its options reduced to the changes from the defaults. */
export function serializeExportLinks(links: readonly ExportLink[]): unknown[] {
	return links.map((l) => ({ ...l, options: storedOptions(l.options) }));
}

function cleanPath(v: unknown): string | null {
	return typeof v === 'string' && v.trim() !== '' && v.length <= MAX_PATH ? v : null;
}

export function sanitizeExportLinks(raw: unknown): ExportLink[] {
	if (!Array.isArray(raw)) return [];
	const out: ExportLink[] = [];
	const seen = new Set<string>();
	for (const e of raw) {
		if (!e || typeof e !== 'object') continue;
		const r = e as Record<string, unknown>;
		const pdf = cleanPath(r.pdf);
		if (!pdf || seen.has(pdf)) continue;
		if (typeof r.at !== 'string' || Number.isNaN(Date.parse(r.at))) continue;
		const notes = Array.isArray(r.notes) ? r.notes.map(cleanPath).filter((n): n is string => n !== null).slice(0, MAX_NOTES) : [];
		if (notes.length === 0) continue;
		seen.add(pdf);
		const index = cleanPath(r.index);
		out.push({
			pdf,
			notes,
			options: sanitizeExportOptions({ ...DEFAULT_EXPORT_OPTIONS, ...(r.options && typeof r.options === 'object' ? r.options : {}) }),
			name: exportFileName(typeof r.name === 'string' ? r.name : '', basename(pdf).replace(/\.pdf$/i, '')),
			at: r.at,
			...(r.selection === true ? { selection: true } : {}),
			...(typeof r.headingPerNote === 'boolean' ? { headingPerNote: r.headingPerNote } : {}),
			...(index === null ? {} : { index, withIndex: r.withIndex !== false }),
		});
	}
	return out.slice(0, MAX_EXPORT_LINKS);
}

/** "Plan", or "3 notes" for a combined PDF. */
export function sourceLabel(link: ExportLink): string {
	if (link.notes.length === 1) return basename(link.notes[0]!).replace(/\.(md|canvas|base)$/i, '');
	return TEXT.panelLines.notes(link.notes.length);
}

export function canExportAgain(link: ExportLink | null): link is ExportLink {
	return link !== null && link.selection !== true;
}

export interface AgainPlan {
	/** The notes that still exist, in order. */
	notes: string[];
	/** The notes that were moved out of reach or deleted. */
	missing: string[];
	/** The folder of the PDF being exported again: the new PDF goes next to it. */
	folder: string;
	name: string;
}

/**
 * What **Export again** does for a link: the notes still in the vault, and
 * where the new copy goes. Throws with a message for the notice when it can't.
 */
export function againPlan(link: ExportLink, exists: (path: string) => boolean): AgainPlan {
	if (link.selection) throw new Error(TEXT.notices.fromSelection);
	const notes = link.notes.filter(exists);
	const missing = link.notes.filter((n) => !exists(n));
	if (notes.length === 0) {
		throw new Error(
			link.notes.length === 1
				? TEXT.notices.noteGone(basename(link.notes[0]!))
				: TEXT.notices.notesGone,
		);
	}
	const i = link.pdf.lastIndexOf('/');
	return { notes, missing, folder: cleanFolder(i > 0 ? link.pdf.slice(0, i) : ''), name: link.name };
}
