import { TEXT } from './text';
import { VI } from './text.vi';

/**
 * Translations of the UI text table. Pure data, no Obsidian import: the
 * language comes from `src/language.ts`, which reads Obsidian's own setting.
 *
 * A translation has the shape of `TEXT`, with any text for the plain strings
 * and functions taking the same values. A missing entry stays in English.
 */
export type Translation = Translated<typeof TEXT>;

type Translated<T> = T extends string
	? string
	: T extends (...args: infer A) => string
		? (...args: A) => string
		: { readonly [K in keyof T]?: Translated<T[K]> };

/** The languages shipped, by Obsidian's language code. English is the table itself. */
export const TRANSLATIONS: Readonly<Record<string, Translation>> = { vi: VI };

/** The translation for Obsidian's language code (`vi`, or a regional one like `vi-VN`), or null for English. */
export function translationFor(code: string | null | undefined): Translation | null {
	if (typeof code !== 'string') return null;
	const c = code.trim().toLowerCase();
	return TRANSLATIONS[c] ?? TRANSLATIONS[c.split(/[-_]/)[0]!] ?? null;
}

/**
 * Writes a translation into a text table in place, entry by entry. In place,
 * because modules keep references to its sections (`TEXT.labels.style`) from
 * when they load. An entry whose kind doesn't match the English one is skipped.
 */
export function applyTranslation(table: object, tr: object): void {
	const target = table as Record<string, unknown>;
	for (const [key, value] of Object.entries(tr as Record<string, unknown>)) {
		const current = target[key];
		if (current === undefined || value === undefined) continue;
		if (typeof current === 'object' && current !== null && typeof value === 'object' && value !== null) applyTranslation(current, value);
		else if (typeof current === typeof value) target[key] = value;
	}
}

/** Switches `TEXT` to the language with this code. English, or a language not shipped, changes nothing. Returns whether it did. */
export function useLanguage(code: string | null | undefined): boolean {
	const tr = translationFor(code);
	if (!tr) return false;
	applyTranslation(TEXT, tr);
	return true;
}
