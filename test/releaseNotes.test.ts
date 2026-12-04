import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { releaseNotes } from '../scripts/release-notes.mjs';

const SAMPLE = ['# Changelog', '', '## [Unreleased]', '', '## [0.2.0] - 2026-12-04', '', 'Summary line.', '', '### Added', '- One', '', '## [0.1.4] - 2026-12-03', '', '### Changed', '- Two', '', '[0.2.0]: https://example.com'].join('\r\n');

describe('release notes', () => {
	it('returns the section of one version, without its heading or the next version', () => {
		expect(releaseNotes(SAMPLE, '0.2.0')).toBe('Summary line.\n\n### Added\n- One');
	});

	it('stops the last section before nothing but still returns it', () => {
		expect(releaseNotes(SAMPLE, '0.1.4')).toContain('- Two');
	});

	it('returns null for a missing or empty version, so the release fails', () => {
		expect(releaseNotes(SAMPLE, '9.9.9')).toBeNull();
		expect(releaseNotes(SAMPLE, 'Unreleased')).toBeNull();
		expect(releaseNotes(SAMPLE, '0.2')).toBeNull();
	});

	it('finds notes in CHANGELOG.md for the version in manifest.json', () => {
		const version = (JSON.parse(readFileSync('manifest.json', 'utf8')) as { version: string }).version;
		const notes = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version);
		expect(notes, `CHANGELOG.md needs a "## [${version}]" section`).not.toBeNull();
		expect(notes).toMatch(/^### |^- /m);
	});
});
