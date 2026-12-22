import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/shared/text';
import { TRANSLATIONS, applyTranslation, translationFor } from '../src/shared/i18n';
import { VI } from '../src/shared/text.vi';

type Node = Record<string, unknown>;

/** Every entry of a table, by path. */
function entries(node: unknown, path = ''): Array<[string, unknown]> {
	if (node && typeof node === 'object') return Object.entries(node).flatMap(([k, v]) => entries(v, path ? `${path}.${k}` : k));
	return [[path, node]];
}

function clone(node: unknown): unknown {
	if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, clone(v)]));
	return node;
}

/** Distinct sample values for a text function's parameters, so each one can be found in the result. */
function sample(fn: (...a: unknown[]) => unknown): unknown[] {
	return Array.from({ length: fn.length }, (_, i) => (i === 0 ? 17 : `«v${i}»`));
}

const placeholders = (s: string): string[] => [...s.matchAll(/\{\{(current|total|title|file|date)\}\}|\bpdf_[a-z_]+\b/g)].map((m) => m[0]).sort();

describe('translations', () => {
	const english = new Map(entries(TEXT));

	for (const [code, tr] of Object.entries(TRANSLATIONS)) {
		const translated = new Map(entries(tr));

		it(`${code}: has every entry, and nothing else`, () => {
			expect([...english.keys()].filter((k) => !translated.has(k))).toEqual([]);
			expect([...translated.keys()].filter((k) => !english.has(k))).toEqual([]);
		});

		it(`${code}: takes the same values, and shows them`, () => {
			for (const [path, en] of english) {
				const t = translated.get(path);
				expect(typeof t, path).toBe(typeof en);
				if (typeof en === 'function' && typeof t === 'function') {
					expect(t.length, path).toBe(en.length);
					const args = sample(en as (...a: unknown[]) => unknown);
					const out = String((t as (...a: unknown[]) => unknown)(...args));
					const enOut = String((en as (...a: unknown[]) => unknown)(...args));
					expect(out.trim(), path).not.toBe('');
					for (const a of args) if (typeof a === 'string' && enOut.includes(a)) expect(out, path).toContain(a);
					expect(placeholders(out), path).toEqual(placeholders(enOut));
				} else if (typeof t === 'string') {
					expect(t.trim(), path).not.toBe('');
					expect(placeholders(t), path).toEqual(placeholders(en as string));
				}
			}
		});
	}

	it('finds a language by its code, regional or not', () => {
		expect(translationFor('vi')).toBe(VI);
		expect(translationFor('VI-vn')).toBe(VI);
		expect(translationFor('vi_VN')).toBe(VI);
		expect(translationFor('en')).toBeNull();
		expect(translationFor('fr')).toBeNull();
		expect(translationFor('')).toBeNull();
		expect(translationFor(undefined)).toBeNull();
	});

	it('writes a translation in place, so sections kept by other modules change too', () => {
		const table = clone(TEXT) as Node;
		const labels = (table.labels as Node).style as Node;
		applyTranslation(table, VI);
		expect(labels.clean).toBe(VI.labels.style.clean);
		expect(((table.commands as Node).exportNote as string)).toBe('Xuất ghi chú ra PDF');
		expect(((table.notices as Node).saved as (p: string) => string)('A.pdf')).toBe('Đã lưu PDF vào A.pdf.');
	});

	it('leaves English where an entry is missing or of another kind', () => {
		const table = clone(TEXT) as Node;
		applyTranslation(table, { common: { back: 'Lùi', cancel: 5 }, nothing: { here: 'x' } });
		expect((table.common as Node).back).toBe('Lùi');
		expect((table.common as Node).cancel).toBe('Cancel');
		expect(table.nothing).toBeUndefined();
	});
});
