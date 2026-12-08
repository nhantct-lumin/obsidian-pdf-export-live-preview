import { TEXT } from './text';
import { changeSinceUpload, type ChangeState } from './changes';
import { type ExportLink, sourceLabel } from './exportLinks';
import { basename } from './paths';
import { STATE_LABEL } from './state';
import type { DocState, TrackingRecord } from './types';

/**
 * The Lumin panel's Files list: every PDF in the vault, marked Local (never
 * uploaded) or Uploaded (a copy was uploaded to Lumin at some point), plus
 * uploaded documents whose local file was deleted. Pure, so it can be
 * unit-tested.
 *
 * The labels describe what the plugin did, not the state of Lumin: the API
 * can't read a document back, so "Last uploaded on 2 Dec" is all the plugin
 * knows.
 */

export type Zone = 'local' | 'uploaded';
/** The filters above the list. `exported`: PDFs this plugin exported on this device. */
export type ZoneFilter = 'all' | Zone | 'exported';

export interface PdfFile {
	path: string;
	size: number;
	mtime: number;
}

export interface PanelItem {
	/** Vault path of the PDF (may no longer exist when `missing`). */
	path: string;
	name: string;
	folder: string;
	zone: Zone;
	state: DocState;
	size: number | null;
	mtime: number | null;
	record: TrackingRecord | null;
	/** Uploaded document whose local PDF was deleted. */
	missing: boolean;
	/** Whether the local PDF differs from the copy last sent to Lumin. */
	change: ChangeState;
	/** When the file was last uploaded (epoch ms), or null when not recorded. */
	uploadedAt: number | null;
	/** The notes and options the PDF was exported from, when this plugin made it on this device. */
	exported: ExportLink | null;
	/**
	 * The original's path when this PDF is a signed copy downloaded from Lumin
	 * (found through the tracking notes, so a moved copy is still known).
	 * A signed copy isn't offered for upload and counts under All only.
	 */
	signedCopyOf: string | null;
}

export const ZONE_LABEL: Record<Zone, string> = TEXT.labels.zone;

/**
 * Fallback for notes written before `lumin_uploaded_at` existed: the time of
 * the last upload of a path, if known (from this device's Activity log).
 */
export type UploadDateLookup = (path: string) => string | null;

function folderOf(path: string): string {
	const i = path.lastIndexOf('/');
	return i > 0 ? path.slice(0, i) : '';
}

function parseMs(iso: string | null | undefined): number | null {
	if (!iso) return null;
	const ms = Date.parse(iso);
	return Number.isFinite(ms) ? ms : null;
}

/** Most recent activity first: the later of the file's mtime and the Lumin update. */
function activity(i: PanelItem): number {
	const updated = parseMs(i.record?.updatedAt) ?? 0;
	return Math.max(i.mtime ?? 0, updated);
}

export function buildPanelItems(
	pdfs: readonly PdfFile[],
	records: readonly TrackingRecord[],
	lookupUpload: UploadDateLookup = () => null,
	linkOf: (path: string) => ExportLink | null = () => null,
): PanelItem[] {
	const bySource = new Map(records.map((r) => [r.sourcePath, r]));
	const signedOf = new Map(records.filter((r) => r.signedCopyPath).map((r) => [r.signedCopyPath!, r.sourcePath]));
	const uploadedAt = (r: TrackingRecord): number | null => parseMs(r.uploadedAt) ?? parseMs(lookupUpload(r.sourcePath));
	const items: PanelItem[] = pdfs.map((f) => {
		const r = bySource.get(f.path) ?? null;
		return {
			path: f.path,
			name: basename(f.path),
			folder: folderOf(f.path),
			zone: r ? 'uploaded' : 'local',
			state: r?.status ?? 'local',
			size: f.size,
			mtime: f.mtime,
			record: r,
			missing: false,
			change: changeSinceUpload(r, f),
			uploadedAt: r ? uploadedAt(r) : null,
			exported: linkOf(f.path),
			signedCopyOf: r ? null : (signedOf.get(f.path) ?? null),
		};
	});
	const present = new Set(pdfs.map((f) => f.path));
	for (const r of records) {
		if (present.has(r.sourcePath)) continue;
		items.push({
			path: r.sourcePath,
			name: basename(r.sourcePath),
			folder: folderOf(r.sourcePath),
			zone: 'uploaded',
			state: r.status,
			size: null,
			mtime: null,
			record: r,
			missing: true,
			change: 'none',
			uploadedAt: uploadedAt(r),
			exported: null,
			signedCopyOf: null,
		});
	}
	return items.sort((a, b) => activity(b) - activity(a) || a.name.localeCompare(b.name));
}

export function filterItems(items: readonly PanelItem[], zone: ZoneFilter, query: string): PanelItem[] {
	const q = query.trim().toLowerCase();
	return items.filter(
		(i) =>
			(zone === 'all' || (zone === 'exported' ? i.exported !== null : i.zone === zone && i.signedCopyOf === null)) &&
			(q === '' || i.path.toLowerCase().includes(q) || (i.record?.title ?? '').toLowerCase().includes(q)),
	);
}

export function countByZone(items: readonly PanelItem[]): Record<ZoneFilter, number> {
	const uploaded = items.filter((i) => i.zone === 'uploaded').length;
	const local = items.filter((i) => i.zone === 'local' && i.signedCopyOf === null).length;
	const exported = items.filter((i) => i.exported !== null).length;
	return { all: items.length, uploaded, local, exported };
}

/** Only Local PDFs that are in the vault, and aren't signed copies, can be picked for an upload of several. */
export function canSelectForUpload(i: PanelItem): boolean {
	return i.zone === 'local' && !i.missing && i.signedCopyOf === null;
}

/** The picked paths that can still be uploaded, in list order. */
export function selectedForUpload(items: readonly PanelItem[], picked: ReadonlySet<string>): string[] {
	return items.filter((i) => canSelectForUpload(i) && picked.has(i.path)).map((i) => i.path);
}

/** "2 Dec", or "2 Dec 2025" when not this year. */
export function shortDate(ms: number, now: number): string {
	const d = new Date(ms);
	const sameYear = d.getFullYear() === new Date(now).getFullYear();
	return d.toLocaleDateString(undefined, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "2 Dec 2026", always with the year (for tooltips). */
export function longDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The label at the start of a row's line: "Local", "Last uploaded on 2 Dec" or "Uploaded". */
export function zoneLabel(i: PanelItem, now: number): string {
	if (i.signedCopyOf !== null) return TEXT.panelLines.signedCopy;
	if (i.zone === 'local') return ZONE_LABEL.local;
	return i.uploadedAt !== null ? TEXT.panelLines.lastUploaded(shortDate(i.uploadedAt, now)) : ZONE_LABEL.uploaded;
}

/**
 * The one line under a file's name on the Files tab, starting with its label.
 * Local: the label and the folder. Uploaded: the label, any status left from
 * signing, and "Edited since upload". Kept short; history is on the Activity tab.
 */
export function describeItem(i: PanelItem, now: number): string {
	if (i.signedCopyOf !== null) return TEXT.panelLines.signedCopyOf(basename(i.signedCopyOf));
	const parts = [zoneLabel(i, now)];
	const r = i.record;
	if (!r) {
		parts.push(i.exported ? TEXT.panelLines.exportedFrom(sourceLabel(i.exported)) : i.folder || TEXT.panelLines.vaultRoot);
		return parts.join(' · ');
	}
	if (r.status !== 'shared') parts.push(STATE_LABEL[r.status]);
	if (r.status === 'signing' && r.expiresAt) {
		const due = Date.parse(r.expiresAt);
		if (Number.isFinite(due)) parts.push(TEXT.panelLines.due(shortDate(due, now)));
	}
	if (i.missing) parts.push(TEXT.panelLines.deleted);
	else if (i.change === 'edited') parts.push(TEXT.panelLines.edited);
	return parts.join(' · ');
}

/** "Exported from Notes/Plan.md on 7 Dec 2026.", or null for a PDF the plugin didn't export here. */
export function exportedFrom(i: PanelItem): string | null {
	const l = i.exported;
	if (!l) return null;
	const what = l.notes.length === 1 ? l.notes[0]! : TEXT.panelLines.notes(l.notes.length);
	const ms = Date.parse(l.at);
	return TEXT.panelLines.exportedFromTip(what, l.selection === true, Number.isFinite(ms) ? longDate(ms) : null);
}

/** Tooltip for a row's label: what "Local" or "Uploaded" means for this file. */
export function zoneTooltip(i: PanelItem): string {
	if (i.signedCopyOf !== null) return TEXT.panelLines.signedCopyTip(i.signedCopyOf);
	const from = exportedFrom(i);
	if (i.zone === 'local') return from ? `${TEXT.panelLines.localTip} ${from}` : TEXT.panelLines.localTip;
	const where = i.record?.location ? ` (${i.record.location})` : '';
	const when = i.uploadedAt !== null ? TEXT.panelLines.lastUploadedTip(longDate(i.uploadedAt), where) : TEXT.panelLines.uploadedTip(where);
	const parts = [when, TEXT.panelLines.separate];
	if (from) parts.push(from);
	if (i.missing) parts.push(TEXT.panelLines.deletedTip);
	else if (i.change === 'edited') parts.push(TEXT.panelLines.editedTip);
	else if (i.change === 'unknown') parts.push(TEXT.panelLines.unknownTip);
	return parts.join(' ');
}

/** Tooltip and accessible name for the View button: which copy it opens. */
/** Whether the row's main button opens the signature request instead of the document. */
export function opensRequest(i: PanelItem): boolean {
	return i.record?.status === 'signing' && !!i.record.requestUrl;
}

export function viewHint(i: PanelItem, now: number): string {
	if (!i.record?.url) return TEXT.panelLines.noLink;
	const base = TEXT.panelLines.view(i.uploadedAt !== null ? shortDate(i.uploadedAt, now) : null);
	return i.change === 'edited' ? `${base}. ${TEXT.panelLines.editedTip}` : base;
}
