import { getLanguage } from 'obsidian';
import { useLanguage } from './shared/i18n';

/**
 * Puts the UI text in Obsidian's language before any other module reads it.
 * `main.ts` imports this first: modules copy some text when they load, such
 * as command names and labels, so the table must be translated by then.
 * Obsidian applies a language change on restart, so this runs once.
 */
try {
	useLanguage(getLanguage());
} catch {
	// No language setting to read: stay in English.
}
