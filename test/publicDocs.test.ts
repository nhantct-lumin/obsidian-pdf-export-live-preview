import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/shared/text';

/**
 * The README is the plugin's page in Obsidian's plugin browser, and the other
 * files here are what the public repository shows. They describe the plugin
 * for the people who use it and contribute to it, and point only at files the
 * repository has.
 */
const PUBLIC = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/GUIDE.md', 'docs/TROUBLESHOOTING.md', 'docs/FORMATS.md'];
const INTERNAL = /\bD-\d{2}\b|\b(PRD|PLAN|DECISIONS|RESEARCH|UX_PLAN|INFORMATION_ARCHITECTURE|ARCHITECTURE|TESTING|AGENTS|CLAUDE)\.md\b/;
const read = (file: string) => readFileSync(file, 'utf8');

describe('public docs', () => {
	it.each(PUBLIC)('%s names no internal document or decision', (file) => {
		const hits = read(file).split(/\r?\n/).filter((line) => INTERNAL.test(line));
		expect(hits).toEqual([]);
	});

	it.each(PUBLIC)('%s links only to files that exist', (file) => {
		const links = [...read(file).matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!.split('#')[0]!);
		const local = links.filter((l) => l && !/^[a-z]+:/i.test(l));
		const missing = local.filter((l) => !existsSync(join(dirname(file), decodeURI(l))));
		expect(missing).toEqual([]);
	});
});

describe('README, the plugin page in Obsidian', () => {
	const readme = read('README.md');

	it('is about using the plugin: no developer sections or code paths', () => {
		expect(readme).not.toMatch(/^##+ (Development|Signing)/m);
		expect(readme).not.toMatch(/\bsrc\/|npm (run|install|test)|FEATURES\.|vault\.\w+\(/);
	});

	it('lists every command a user can run', () => {
		const shipped = [TEXT.commands.openPanel, TEXT.commands.exportNote, TEXT.commands.exportSelection, TEXT.commands.exportNoteNow, TEXT.commands.upload, TEXT.commands.openOnWeb, TEXT.commands.connect, TEXT.commands.disconnect];
		for (const name of shipped) expect(readme, name).toContain(name);
	});

	it("doesn't describe signing, which is switched off", () => {
		expect(readme).not.toMatch(/Send for signature|signature request|lumin_signed_copy|lumin_expires/);
	});
});
