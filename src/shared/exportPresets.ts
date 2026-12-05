/**
 * Named sets of export options ("Contract", "Handout"). Pure data and
 * validation, no Obsidian imports. A preset is a full copy of the options, so
 * picking one replaces every option at once. The file name and the export
 * folder are not options and are not part of a preset.
 */
import { type ExportOptions, sanitizeExportOptions } from './exportOptions';

export interface ExportPreset {
	name: string;
	options: ExportOptions;
}

export const MAX_PRESETS = 20;
export const MAX_PRESET_NAME_LENGTH = 40;

/** A preset name as stored: one line, trimmed, at most MAX_PRESET_NAME_LENGTH. Empty when unusable. */
export function cleanPresetName(v: unknown): string {
	return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_PRESET_NAME_LENGTH).trim() : '';
}

function sameName(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

/** The preset with this name. Names are compared without regard to case. */
export function findPreset(list: readonly ExportPreset[], name: string): ExportPreset | undefined {
	const n = cleanPresetName(name);
	return list.find((p) => sameName(p.name, n));
}

/** Reads stored presets: drops entries without a name, repeated names and anything past MAX_PRESETS. */
export function sanitizePresets(raw: unknown): ExportPreset[] {
	const out: ExportPreset[] = [];
	if (!Array.isArray(raw)) return out;
	for (const item of raw as unknown[]) {
		if (out.length >= MAX_PRESETS) break;
		if (!item || typeof item !== 'object') continue;
		const r = item as Record<string, unknown>;
		const name = cleanPresetName(r.name);
		if (name === '' || findPreset(out, name)) continue;
		out.push({ name, options: sanitizeExportOptions(r.options) });
	}
	return out;
}

/**
 * Saves the options under a name. A preset with the same name is replaced in
 * place; a new one goes at the end. Returns null when the name is empty or the
 * list is full.
 */
export function savePreset(list: readonly ExportPreset[], name: string, options: ExportOptions): ExportPreset[] | null {
	const n = cleanPresetName(name);
	if (n === '') return null;
	const preset: ExportPreset = { name: n, options: sanitizeExportOptions(options) };
	if (findPreset(list, n)) return list.map((p) => (sameName(p.name, n) ? preset : p));
	return list.length >= MAX_PRESETS ? null : [...list, preset];
}

export function deletePreset(list: readonly ExportPreset[], name: string): ExportPreset[] {
	const n = cleanPresetName(name);
	return list.filter((p) => !sameName(p.name, n));
}

/** Renames a preset. Returns null when the new name is empty or belongs to another preset. */
export function renamePreset(list: readonly ExportPreset[], from: string, to: string): ExportPreset[] | null {
	const current = findPreset(list, from);
	const n = cleanPresetName(to);
	if (!current || n === '') return null;
	const other = findPreset(list, n);
	if (other && other !== current) return null;
	return list.map((p) => (p === current ? { ...p, name: n } : p));
}

/** The name of the first preset whose options are exactly these, or null. */
export function matchingPreset(list: readonly ExportPreset[], options: ExportOptions): string | null {
	const key = JSON.stringify(sanitizeExportOptions(options));
	return list.find((p) => JSON.stringify(sanitizeExportOptions(p.options)) === key)?.name ?? null;
}
