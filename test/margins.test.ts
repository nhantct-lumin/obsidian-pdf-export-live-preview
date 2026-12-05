import { describe, expect, it } from 'vitest';
import { MARGIN_PRESETS, MAX_MARGIN_MM, marginPreset, parseMarginInput, sanitizeExportOptions } from '../src/shared/exportOptions';

describe('margins', () => {
	it('names the preset the margins match, or custom', () => {
		expect(marginPreset({ top: 20, right: 18, bottom: 20, left: 18 })).toBe('normal');
		expect(marginPreset({ ...MARGIN_PRESETS.narrow! })).toBe('narrow');
		expect(marginPreset({ ...MARGIN_PRESETS.wide! })).toBe('wide');
		expect(marginPreset({ top: 20, right: 18, bottom: 20, left: 19 })).toBe('custom');
	});

	it('reads a typed margin, with a dot or a comma', () => {
		expect(parseMarginInput('25')).toBe(25);
		expect(parseMarginInput(' 12.5 ')).toBe(12.5);
		expect(parseMarginInput('12,5')).toBe(12.5);
		expect(parseMarginInput('12.34')).toBe(12.3);
		expect(parseMarginInput('0')).toBe(0);
		expect(parseMarginInput('.5')).toBe(0.5);
	});

	it('keeps a typed margin inside the allowed range', () => {
		expect(parseMarginInput('999')).toBe(MAX_MARGIN_MM);
		expect(parseMarginInput(String(MAX_MARGIN_MM))).toBe(MAX_MARGIN_MM);
	});

	it('ignores a field that is empty or not a number', () => {
		for (const text of ['', '  ', '.', 'abc', '-5', '1e2', '1.2.3', '12mm']) expect(parseMarginInput(text), text).toBeNull();
	});

	it('round-trips custom margins through the saved options', () => {
		const o = sanitizeExportOptions({ margins: { top: 7.5, right: 0, bottom: 33, left: 12.25 } });
		expect(o.margins).toEqual({ top: 7.5, right: 0, bottom: 33, left: 12.3 });
		expect(marginPreset(o.margins)).toBe('custom');
		expect(sanitizeExportOptions(JSON.parse(JSON.stringify(o))).margins).toEqual(o.margins);
		expect(sanitizeExportOptions({ margins: { top: 500, right: -3, bottom: 'x', left: null } }).margins).toEqual({ top: MAX_MARGIN_MM, right: 0, bottom: 20, left: 18 });
	});
});
