import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGE_BREAK_HTML, prepareMarkdown } from '../src/shared/exportMarkdown';
import { DEFAULT_EXPORT_OPTIONS } from '../src/shared/exportOptions';

/**
 * Guards the fidelity fixture used by the manual checklist T-10.x. The
 * checklist is kept on the maintainer's machine, not in the repository, so the
 * check against it runs only where it exists. The PDF itself can only be
 * checked in Obsidian; this checks the Markdown step.
 */

const dir = new URL('./fixtures/fidelity/', import.meta.url);
const note = readFileSync(new URL('Fidelity.md', dir), 'utf8');
const checklist = new URL('../docs/TESTING.md', import.meta.url);
const testing = existsSync(checklist) ? readFileSync(checklist, 'utf8') : '';

describe('fidelity fixture', () => {
	it('numbers its sections 1, 2, 3 and so on', () => {
		const sections = [...note.matchAll(/^## (\d+)\. /gm)].map((m) => Number(m[1]));
		expect(sections.length).toBeGreaterThanOrEqual(10);
		expect(sections).toEqual(sections.map((_, i) => i + 1));
	});

	it.skipIf(!testing)('has one numbered section per T-10 item, in order', () => {
		const sections = [...note.matchAll(/^## (\d+)\. /gm)].map((m) => Number(m[1]));
		const items = [...testing.matchAll(/^- \[[ x]\] T-10\.(\d+) /gm)].map((m) => Number(m[1]));
		expect(sections).toEqual(sections.map((_, i) => i + 1));
		// The last T-10 item (no network) has no section of its own.
		expect(items).toEqual([...sections, sections.length + 1]);
	});

	it('has the files its embeds point to', () => {
		for (const name of ['Fidelity embed.md', 'fidelity-image.svg']) {
			expect(() => readFileSync(new URL(name, dir))).not.toThrow();
		}
		expect(readFileSync(new URL('Fidelity embed.md', dir), 'utf8')).toMatch(/\^fixture-block\r?$/m);
	});

	it('survives the Markdown step: one page break, code and diagrams untouched', () => {
		const out = prepareMarkdown(note, 'Fidelity', DEFAULT_EXPORT_OPTIONS);
		expect(out.split(PAGE_BREAK_HTML).length - 1).toBe(1);
		expect(out).not.toMatch(/^title: Export fidelity check$/m);
		expect(out).toContain('```mermaid\nflowchart LR');
		expect(out).toContain('$$\n\\int_0^\\infty');
		expect(out).toContain('![[Fidelity embed#^fixture-block]]');
	});
});
