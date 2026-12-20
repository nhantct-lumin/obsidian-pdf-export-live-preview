/**
 * Plugin settings persisted to data.json. The API key is NOT here: it lives in
 * Obsidian's SecretStorage (see src/cloud/credentials.ts).
 */
import { TEXT } from './shared/text';
import { type ActivityEntry, sanitizeActivity } from './shared/activity';
import { type ExportLink, sanitizeExportLinks } from './shared/exportLinks';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, sanitizeExportOptions } from './shared/exportOptions';
import { type ExportPreset, sanitizePresets } from './shared/exportPresets';
import { cleanFolder } from './shared/paths';

export type ApiEnvironment = 'production' | 'sandbox';
export type UploadLocation = 'workspace' | 'personal' | 'space';

export interface CachedWorkspace {
	id: string;
	name: string;
}

export interface CachedSpace {
	id: string;
	name: string;
}

/** Where an upload is saved in Lumin. `space` is set only when `type` is `space`. */
export interface UploadDestination {
	type: UploadLocation;
	space?: CachedSpace;
}

/** Stable key for a destination: `workspace`, `personal` or `space:<id>`. */
export function destinationKey(d: UploadDestination): string {
	return d.type === 'space' ? `space:${d.space?.id ?? ''}` : d.type;
}

/** Short label used in the confirmation and in settings. */
export function destinationLabel(d: UploadDestination): string {
	if (d.type === 'personal') return TEXT.upload.personalDocuments;
	if (d.type === 'space' && d.space) return TEXT.upload.space(d.space.name);
	return TEXT.upload.workspaceDocuments;
}

/** The default destination from settings. A space without a saved space falls back to the workspace. */
export function defaultDestination(s: Pick<LuminSettings, 'uploadLocation' | 'defaultSpace'>): UploadDestination {
	if (s.uploadLocation === 'space') return s.defaultSpace ? { type: 'space', space: { ...s.defaultSpace } } : { type: 'workspace' };
	return { type: s.uploadLocation };
}

export interface LuminSettings {
	environment: ApiEnvironment;
	/** Folder for tracking notes and the `.base` file. */
	trackingFolder: string;
	/** Folder for downloaded signed copies. */
	signedFolder: string;
	/** Minutes between status checks while the Lumin panel is open. */
	pollMinutes: number;
	/** Ask before "Share to workspace" uploads. Sending for signature always asks. */
	confirmShareUploads: boolean;
	/** Offer to upload a PDF right after it is exported. "Don't show this again" turns it off. */
	askUploadAfterExport: boolean;
	/** Default place for uploads in Lumin. The upload confirmation can change it for one upload. */
	uploadLocation: UploadLocation;
	/** The default Space, when `uploadLocation` is `space`. */
	defaultSpace: CachedSpace | null;
	/** Workspace seen at the last connection test, shown in the upload confirmation. */
	workspace: CachedWorkspace | null;
	/** Folder for exported PDFs. Empty saves each PDF next to its note. */
	exportFolder: string;
	/** Open the PDF in a new tab right after it is exported. */
	openAfterExport: boolean;
	/** Let exports show images from the web, downloaded from their sites. Off: the export uses only the vault. */
	webImages: boolean;
	/** Last options used in Export to PDF, preselected next time. */
	exportOptions: ExportOptions;
	/** The user's own CSS, added to every exported PDF after the plugin's styles. */
	exportCss: string;
	/** Named sets of export options, picked in the export window. */
	exportPresets: ExportPreset[];
	/** Activity log for the panel, newest first. On this device only; no signer details. */
	activity: ActivityEntry[];
	/** Which notes each exported PDF came from, and the options used. On this device only. */
	exports: ExportLink[];
}

export const DEFAULT_SETTINGS: LuminSettings = {
	environment: 'production',
	trackingFolder: 'Lumin/Tracking',
	signedFolder: 'Lumin/Signed',
	pollMinutes: 2,
	confirmShareUploads: true,
	askUploadAfterExport: true,
	uploadLocation: 'workspace',
	defaultSpace: null,
	workspace: null,
	exportFolder: '',
	openAfterExport: false,
	webImages: false,
	exportOptions: DEFAULT_EXPORT_OPTIONS,
	exportCss: '',
	exportPresets: [],
	activity: [],
	exports: [],
};

export const MAX_EXPORT_CSS_LENGTH = 20000;

export const MIN_POLL_MINUTES = 1;

/**
 * The version of the format of `data.json`. Stored as
 * `dataVersion`. Data from 0.1.0 to 0.8.x has no version and counts as 0.
 * Raise it, and add a step to `MIGRATIONS`, whenever a stored field is renamed,
 * removed or changes meaning; new fields with defaults need no step.
 */
export const SETTINGS_VERSION = 1;

type RawData = Record<string, unknown>;

/**
 * `MIGRATIONS[n]` turns data of version n into version n + 1. 0 → 1 changes
 * nothing: from 0.1.0 to 0.8.x every change to `data.json` added a field with a
 * default, and `sanitizeSettings` fills in what is missing (tested with the
 * data of every release in test/settingsMigration.test.ts).
 */
const MIGRATIONS: ReadonlyArray<(data: RawData) => RawData> = [(data) => data];

/** The stored format version: 0 for data without one, the number otherwise. */
export function dataVersionOf(raw: unknown): number {
	if (!raw || typeof raw !== 'object') return SETTINGS_VERSION;
	const v = (raw as RawData).dataVersion;
	return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
}

/**
 * Brings stored data up to `SETTINGS_VERSION`, one step at a time. Data from a
 * newer version of the plugin is left as it is: `sanitizeSettings` reads the
 * fields it knows, and `unknownFields` keeps the rest when saving.
 */
export function migrateSettings(raw: unknown): RawData {
	if (!raw || typeof raw !== 'object') return {};
	let data: RawData = { ...(raw as RawData) };
	for (let v = dataVersionOf(raw); v < SETTINGS_VERSION; v++) data = MIGRATIONS[v]!(data);
	return data;
}

/** The fields of stored data that this version doesn't know, kept as they are when saving. */
export function unknownFields(raw: unknown): RawData {
	if (!raw || typeof raw !== 'object') return {};
	const known = new Set<string>([...Object.keys(DEFAULT_SETTINGS), 'dataVersion']);
	return Object.fromEntries(Object.entries(raw as RawData).filter(([k]) => !known.has(k)));
}

/** Merges stored data over defaults and drops unknown or invalid fields. Migrates older data first. */
export function sanitizeSettings(raw: unknown): LuminSettings {
	const s: LuminSettings = { ...DEFAULT_SETTINGS, exportOptions: sanitizeExportOptions(null), exportPresets: [], activity: [], exports: [] };
	if (!raw || typeof raw !== 'object') return s;
	const r = migrateSettings(raw);
	if (r.environment === 'production' || r.environment === 'sandbox') s.environment = r.environment;
	if (typeof r.trackingFolder === 'string' && r.trackingFolder.trim() !== '') s.trackingFolder = r.trackingFolder.trim();
	if (typeof r.signedFolder === 'string' && r.signedFolder.trim() !== '') s.signedFolder = r.signedFolder.trim();
	if (typeof r.pollMinutes === 'number' && Number.isFinite(r.pollMinutes)) {
		s.pollMinutes = Math.max(MIN_POLL_MINUTES, Math.round(r.pollMinutes));
	}
	if (typeof r.confirmShareUploads === 'boolean') s.confirmShareUploads = r.confirmShareUploads;
	if (typeof r.askUploadAfterExport === 'boolean') s.askUploadAfterExport = r.askUploadAfterExport;
	if (r.uploadLocation === 'workspace' || r.uploadLocation === 'personal' || r.uploadLocation === 'space') {
		s.uploadLocation = r.uploadLocation;
	}
	const sp = r.defaultSpace as Record<string, unknown> | null | undefined;
	if (sp && typeof sp.id === 'string' && typeof sp.name === 'string') s.defaultSpace = { id: sp.id, name: sp.name };
	if (s.uploadLocation === 'space' && !s.defaultSpace) s.uploadLocation = 'workspace';
	const w = r.workspace as Record<string, unknown> | null | undefined;
	if (w && typeof w.id === 'string' && typeof w.name === 'string') s.workspace = { id: w.id, name: w.name };
	s.exportFolder = cleanFolder(r.exportFolder);
	if (typeof r.openAfterExport === 'boolean') s.openAfterExport = r.openAfterExport;
	if (typeof r.webImages === 'boolean') s.webImages = r.webImages;
	s.exportOptions = sanitizeExportOptions(r.exportOptions);
	if (typeof r.exportCss === 'string') s.exportCss = r.exportCss.slice(0, MAX_EXPORT_CSS_LENGTH);
	s.exportPresets = sanitizePresets(r.exportPresets);
	s.activity = sanitizeActivity(r.activity);
	s.exports = sanitizeExportLinks(r.exports);
	return s;
}
