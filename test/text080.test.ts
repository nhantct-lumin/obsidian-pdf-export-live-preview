import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/shared/text';

/** Every string in the table, with functions called on sample values. */
function strings(node: unknown, path = 'TEXT'): Array<[string, string]> {
	if (typeof node === 'string') return [[path, node]];
	if (typeof node === 'function') {
		const args = Array.from({ length: node.length }, (_, i) => (i === 0 ? 2 : 'x'));
		return strings((node as (...a: unknown[]) => unknown)(...args), path);
	}
	if (node && typeof node === 'object') return Object.entries(node).flatMap(([k, v]) => strings(v, `${path}.${k}`));
	return [];
}

// Names of things, and of controls the text points at ("next to Preset").
const PROPER = new Set(['PDF', 'PDFs', 'Lumin', 'Space', 'README', 'API', 'CSS', 'XY', 'Advanced', 'Preset', 'Local', 'H1', 'Obsidian', 'Bases', 'Spaces', 'Settings', 'Developer', 'Upload', 'MB', 'PNG', 'JPEG', 'GIF', 'WebP', 'SVG', 'TTF', 'OTF', 'WOFF']);

/** Capitalised words that don't start a sentence, a quote or a bracket: Obsidian's UI is in sentence case. */
function titleCaseWords(s: string): string[] {
	const out: string[] = [];
	for (const m of s.matchAll(/\b[A-Z][A-Za-z0-9]*/g)) {
		const before = s.slice(0, m.index);
		if (before.trim() === '' || /[.:?!·…]\s+$/.test(before) || /["([]$/.test(before) || PROPER.has(m[0]) || PROPER.has(m[0].replace(/\d+$/, ''))) continue;
		out.push(m[0]);
	}
	return out;
}

describe('UI text table', () => {
	const all = strings(TEXT);

	it('has text for every entry', () => {
		expect(all.length).toBeGreaterThan(80);
		for (const [path, s] of all) expect(s.trim(), path).not.toBe('');
	});

	it('is in sentence case', () => {
		const offenders = all.filter(([, s]) => titleCaseWords(s).length > 0).map(([p, s]) => `${p}: ${s}`);
		expect(offenders).toEqual([]);
	});

	it('names every panel filter', () => {
		expect(Object.keys(TEXT.panel.filter)).toEqual(Object.keys(TEXT.panel.filterTip));
	});
});
