import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../src/settings';
import { MAX_EXPORT_NAME_LENGTH, availablePath, cleanFolder, exportFileName } from '../src/shared/paths';

describe('export folder setting', () => {
	it('is empty by default, which means next to the note', () => {
		expect(sanitizeSettings({}).exportFolder).toBe('');
		expect(sanitizeSettings({}).openAfterExport).toBe(false);
	});

	it('tidies a typed folder', () => {
		expect(cleanFolder('Exports')).toBe('Exports');
		expect(cleanFolder('/Exports/PDF/')).toBe('Exports/PDF');
		expect(cleanFolder('Exports\\PDF')).toBe('Exports/PDF');
		expect(cleanFolder('  Exports // 2026 ')).toBe('Exports/2026');
		expect(cleanFolder('/')).toBe('');
		expect(cleanFolder('   ')).toBe('');
	});

	it('never points outside the vault', () => {
		expect(cleanFolder('../../Outside')).toBe('Outside');
		expect(cleanFolder('./a/../b')).toBe('a/b');
	});

	it('round-trips through the settings and ignores bad values', () => {
		const s = sanitizeSettings({ exportFolder: '/Exports/PDF/', openAfterExport: true });
		expect(s.exportFolder).toBe('Exports/PDF');
		expect(s.openAfterExport).toBe(true);
		expect(sanitizeSettings(JSON.parse(JSON.stringify(s))).exportFolder).toBe('Exports/PDF');
		expect(sanitizeSettings({ exportFolder: 42, openAfterExport: 'yes' })).toMatchObject({ exportFolder: '', openAfterExport: false });
	});
});

describe('export file name', () => {
	it('uses what was typed, without a .pdf ending', () => {
		expect(exportFileName('Contract v2', 'Note')).toBe('Contract v2');
		expect(exportFileName('  Contract.pdf ', 'Note')).toBe('Contract');
		expect(exportFileName('Contract.PDF', 'Note')).toBe('Contract');
		expect(exportFileName('v1.2 final', 'Note')).toBe('v1.2 final');
	});

	it('falls back to the note name when nothing usable was typed', () => {
		expect(exportFileName('', 'Note')).toBe('Note');
		expect(exportFileName('   ', 'Note')).toBe('Note');
		expect(exportFileName('.pdf', 'Note')).toBe('Note');
		expect(exportFileName('...', 'Note')).toBe('Note');
		expect(exportFileName('', '')).toBe('Untitled');
	});

	it('replaces characters Obsidian rejects, so the name cannot change the folder', () => {
		expect(exportFileName('a/b', 'Note')).toBe('a-b');
		expect(exportFileName('..\\..\\x', 'Note')).toBe('-..-x');
		expect(exportFileName('Q1: plan [draft] #1?', 'Note')).toBe('Q1- plan -draft- -1-');
		expect(exportFileName('.hidden', 'Note')).toBe('hidden');
	});

	it('keeps the name to a sensible length', () => {
		expect(exportFileName('x'.repeat(500), 'Note')).toHaveLength(MAX_EXPORT_NAME_LENGTH);
	});

	it('never overwrites: a taken name gets a number, in the export folder too', () => {
		const taken = new Set(['Exports/Contract.pdf', 'Exports/Contract 2.pdf']);
		const path = availablePath(cleanFolder('/Exports/'), exportFileName('Contract.pdf', 'Note'), 'pdf', (p) => taken.has(p));
		expect(path).toBe('Exports/Contract 3.pdf');
		expect(availablePath('', exportFileName('', 'Note'), 'pdf', () => false)).toBe('Note.pdf');
	});
});
