import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../src/settings';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from '../src/shared/exportOptions';
import {
	type ExportPreset,
	MAX_PRESETS,
	MAX_PRESET_NAME_LENGTH,
	cleanPresetName,
	deletePreset,
	findPreset,
	matchingPreset,
	renamePreset,
	sanitizePresets,
	savePreset,
} from '../src/shared/exportPresets';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });
const contract = opts({ style: 'formal', pageSize: 'Letter', watermarkText: 'Draft' });
const handout = opts({ style: 'compact', landscape: true });
const two = (): ExportPreset[] => [
	{ name: 'Contract', options: contract },
	{ name: 'Handout', options: handout },
];

describe('export presets', () => {
	it('cleans names', () => {
		expect(cleanPresetName('  Contract \n v2 ')).toBe('Contract v2');
		expect(cleanPresetName('x'.repeat(100))).toHaveLength(MAX_PRESET_NAME_LENGTH);
		expect(cleanPresetName('   ')).toBe('');
		expect(cleanPresetName(42)).toBe('');
	});

	it('saves a new preset at the end and replaces one with the same name', () => {
		const one = savePreset([], ' Contract ', contract)!;
		expect(one).toEqual([{ name: 'Contract', options: contract }]);
		const both = savePreset(one, 'Handout', handout)!;
		expect(both.map((p) => p.name)).toEqual(['Contract', 'Handout']);
		const replaced = savePreset(both, 'contract', handout)!;
		expect(replaced.map((p) => p.name)).toEqual(['contract', 'Handout']);
		expect(replaced[0]!.options).toEqual(handout);
		expect(both[0]!.options).toEqual(contract);
	});

	it('refuses an empty name and a full list, but can still replace when full', () => {
		expect(savePreset([], '  ', contract)).toBeNull();
		const full = Array.from({ length: MAX_PRESETS }, (_, i) => ({ name: `P${i}`, options: contract }));
		expect(savePreset(full, 'One more', contract)).toBeNull();
		expect(savePreset(full, 'p3', handout)).toHaveLength(MAX_PRESETS);
	});

	it('stores a copy that goes through sanitizeExportOptions', () => {
		const dirty = { ...contract, fontSize: 999, pageSize: 'B5' } as unknown as ExportOptions;
		const saved = savePreset([], 'X', dirty)![0]!.options;
		expect(saved.fontSize).toBe(18);
		expect(saved.pageSize).toBe('A4');
		expect(saved.style).toBe('formal');
	});

	it('finds, renames and deletes', () => {
		expect(findPreset(two(), 'HANDOUT')?.options).toEqual(handout);
		expect(findPreset(two(), 'Nope')).toBeUndefined();
		expect(renamePreset(two(), 'Contract', 'Agreement')!.map((p) => p.name)).toEqual(['Agreement', 'Handout']);
		expect(renamePreset(two(), 'Contract', 'CONTRACT')!.map((p) => p.name)).toEqual(['CONTRACT', 'Handout']);
		expect(renamePreset(two(), 'Contract', 'handout')).toBeNull();
		expect(renamePreset(two(), 'Contract', '  ')).toBeNull();
		expect(renamePreset(two(), 'Nope', 'X')).toBeNull();
		expect(deletePreset(two(), 'contract').map((p) => p.name)).toEqual(['Handout']);
		expect(deletePreset(two(), 'Nope')).toHaveLength(2);
	});

	it('tells which preset the current options match', () => {
		expect(matchingPreset(two(), contract)).toBe('Contract');
		expect(matchingPreset(two(), { ...handout })).toBe('Handout');
		expect(matchingPreset(two(), opts())).toBeNull();
		expect(matchingPreset(two(), { ...contract, fontSize: 13 })).toBeNull();
		expect(matchingPreset([], contract)).toBeNull();
	});

	it('reads stored presets and drops bad ones', () => {
		const raw = [
			{ name: 'Contract', options: { style: 'formal', margins: { top: 999 } } },
			{ name: 'contract', options: {} },
			{ name: '', options: {} },
			{ options: {} },
			'nope',
			null,
			{ name: 'Empty' },
		];
		const list = sanitizePresets(raw);
		expect(list.map((p) => p.name)).toEqual(['Contract', 'Empty']);
		expect(list[0]!.options.style).toBe('formal');
		expect(list[0]!.options.margins.top).toBe(50);
		expect(list[1]!.options).toEqual(DEFAULT_EXPORT_OPTIONS);
		expect(sanitizePresets('x')).toEqual([]);
		expect(sanitizePresets(Array.from({ length: 50 }, (_, i) => ({ name: `P${i}` })))).toHaveLength(MAX_PRESETS);
	});

	it('round-trips through the settings in data.json', () => {
		expect(sanitizeSettings({}).exportPresets).toEqual([]);
		const s = sanitizeSettings({ exportPresets: two() });
		const again = sanitizeSettings(JSON.parse(JSON.stringify(s)));
		expect(again.exportPresets).toEqual(two());
		expect(sanitizeSettings({ exportPresets: 'x' }).exportPresets).toEqual([]);
	});
});
